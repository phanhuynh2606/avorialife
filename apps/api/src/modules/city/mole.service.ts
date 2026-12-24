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
  MOLE_MIN_LEVEL,
  getGameDayStart,
  type MoleGameConfig,
} from "@avoria/game-config";
import { withIdempotency } from "../../common/idempotency";
import { lockPlayerRow } from "../../common/player-state";
import { assertNearPoi } from "../../common/poi-range";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { GameConfigService } from "../game-config/game-config.service";

const SUBMIT_GRACE_SECONDS = 30;
const activeKey = (playerId: string) => `minigame:mole:active:${playerId}`;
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
    if (player.level < MOLE_MIN_LEVEL)
      throw new BadRequestException(
        `Đuổi Chuột Đồng mở ở Cấp ${MOLE_MIN_LEVEL}`,
      );

    const durationSeconds = Math.ceil(rules.durationMs / 1000);
    const roundId = randomUUID();
    if (
      !(await this.redis.set(
        activeKey(playerId),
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
    // Ghi sẵn là bỏ dở, chơi xong mới đổi: đóng tab giữa chừng vẫn được đếm mà không cần dọn.
    void this.prisma.minigameMatch
      .create({
        data: {
          id: roundId,
          tableId: roundId,
          game: "mole",
          venue: MOLE_GAME_POI,
          economy: "free_chips",
          stake: 0,
          status: "REFUNDED",
          startedAt: new Date(now),
          endedAt: new Date(round.endsAt),
        },
        select: { id: true },
      })
      .catch((error: unknown) =>
        console.error("[API] Không lưu được ván Đuổi Chuột Đồng", error),
      );
    return { roundId, seed: round.seed, rules };
  }

  public async finish(
    playerId: string,
    { roundId, inputs, cancel }: MoleFinishRequest,
    now = Date.now(),
  ) {
    const result = await withIdempotency(
      this.redis,
      "minigame-mole",
      playerId,
      roundId,
      async (ledgerKey) => {
        const raw = await this.redis.get(roundKey(playerId, roundId));
        if (!raw)
          throw new BadRequestException(
            "Lượt chơi không tồn tại hoặc đã hết hạn",
          );
        if (cancel) {
          await this.redis.del(roundKey(playerId, roundId));
          return { score: 0, tickets: 0 };
        }
        await assertNearPoi(this.redis, playerId, MOLE_GAME_POI);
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
    await this.redis.deleteIfEqual(activeKey(playerId), roundId);
    if (!cancel)
      void this.prisma.minigameMatch
        .updateMany({ where: { id: roundId }, data: { status: "SETTLED" } })
        .catch((error: unknown) =>
          console.error("[API] Không cập nhật được ván Đuổi Chuột Đồng", error),
        );
    return result;
  }
}
