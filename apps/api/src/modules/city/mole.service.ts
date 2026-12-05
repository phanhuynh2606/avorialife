import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import { randomInt, randomUUID } from "node:crypto";
import type { MoleFinishRequest } from "@avoria/contracts";
import {
  PrismaClient,
  applyLedger,
  earnedTicketsToday,
} from "@avoria/database";
import { replayMoleRound } from "@avoria/domain";
import {
  MOLE_GAME_POI,
  POIS,
  getGameDayStart,
  type MoleGameConfig,
} from "@avoria/game-config";
import { withIdempotency } from "../../common/idempotency";
import { lockPlayerRow } from "../../common/player-state";
import { assertNearPoi } from "../../common/poi-range";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { GameConfigService } from "../game-config/game-config.service";

const SUBMIT_GRACE_SECONDS = 30;
const roundKey = (playerId: string, roundId: string) =>
  `minigame:mole:${playerId}:${roundId}`;

interface MoleRound {
  seed: number;
  rules: MoleGameConfig;
  endsAt: number;
}

@Injectable()
export class MoleService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    private readonly redis: RedisTokenService,
  ) {}

  public async start(playerId: string, now = Date.now()) {
    await assertNearPoi(this.redis, playerId, MOLE_GAME_POI);
    const [{ data: config }, player] = await Promise.all([
      this.config.get("minigame"),
      this.prisma.player.findUniqueOrThrow({
        where: { id: playerId },
        select: { level: true },
      }),
    ]);
    const rules = config.mole;
    if (!rules.enabled)
      throw new BadRequestException("Đuổi Chuột Đồng đang đóng");
    const level = POIS.find(({ code }) => code === MOLE_GAME_POI)!.minLevel;
    if (player.level < level)
      throw new BadRequestException(`Khu Trò Chơi mở ở Cấp ${level}`);

    const durationSeconds = Math.ceil(rules.durationMs / 1000);
    const roundId = randomUUID();
    if (
      !(await this.redis.set(
        `minigame:mole:active:${playerId}`,
        roundId,
        durationSeconds,
        true,
      ))
    ) {
      throw new ConflictException("Bạn đang có một lượt Đuổi Chuột Đồng");
    }
    const round: MoleRound = {
      seed: randomInt(0x100000000),
      rules,
      endsAt: now + rules.durationMs,
    };
    await this.redis.set(
      roundKey(playerId, roundId),
      JSON.stringify(round),
      durationSeconds + SUBMIT_GRACE_SECONDS,
    );
    return { roundId, seed: round.seed, rules };
  }

  public async finish(
    playerId: string,
    { roundId, inputs }: MoleFinishRequest,
    now = Date.now(),
  ) {
    return withIdempotency(
      this.redis,
      "minigame-mole",
      playerId,
      roundId,
      async (ledgerKey) => {
        await assertNearPoi(this.redis, playerId, MOLE_GAME_POI);
        const raw = await this.redis.get(roundKey(playerId, roundId));
        if (!raw)
          throw new BadRequestException(
            "Lượt chơi không tồn tại hoặc đã hết hạn",
          );
        const round = JSON.parse(raw) as MoleRound;
        if (now < round.endsAt)
          throw new BadRequestException("Lượt chơi chưa kết thúc");
        if (now > round.endsAt + SUBMIT_GRACE_SECONDS * 1000)
          throw new BadRequestException("Lượt chơi đã hết hạn");
        const result = replayMoleRound(round.seed, round.rules, inputs);
        if (!result)
          throw new BadRequestException(
            "Thao tác trong lượt chơi không hợp lệ",
          );
        if (result.tickets === 0) return result;

        const { data: config } = await this.config.get("minigame");
        return this.prisma.$transaction(async (tx) => {
          // Dùng cùng khóa với làm thêm và PvP để các nguồn cùng nhìn một trần ngày.
          await lockPlayerRow(tx, playerId);
          const previous = await tx.ledgerTransaction.findUnique({
            where: {
              playerId_idempotencyKey: { playerId, idempotencyKey: ledgerKey },
            },
            select: {
              entries: {
                where: { currency: "TICKET" },
                select: { amount: true },
              },
            },
          });
          if (previous)
            return {
              score: result.score,
              tickets: Number(previous.entries[0]?.amount ?? 0n),
            };
          const completedAt = new Date(round.endsAt);
          const earned = await earnedTicketsToday(
            tx,
            playerId,
            getGameDayStart(completedAt),
          );
          const tickets = Math.max(
            0,
            Math.min(result.tickets, config.economy.ticket.dailyCap - earned),
          );
          if (tickets > 0) {
            await applyLedger(
              tx,
              playerId,
              [{ currency: "TICKET", delta: BigInt(tickets) }],
              "TICKET_REWARD",
              { type: "minigame_mole", id: roundId },
              ledgerKey,
              completedAt,
            );
          }
          return { score: result.score, tickets };
        });
      },
    );
  }
}
