import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import {
  type MarriageChestDeposit,
  type MarriageChestWithdraw,
  type MarriageCommandResult,
  type MarriageProposalInput,
  type FillTroughRequest,
} from "@avoria/contracts";
import { applyLedger, Prisma, PrismaClient } from "@avoria/database";
import { coupleCareXp, marriagePair } from "@avoria/domain";
import { PARK_POI_CODE, type GameplayConfig } from "@avoria/game-config";
import { withIdempotency } from "../../common/idempotency";
import { addInventoryItem, removeInventoryItem } from "../../common/inventory";
import { assertNearPoi } from "../../common/poi-range";
import { grantXp } from "../../common/player-state";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { GameConfigService } from "../game-config/game-config.service";
import { sendMail } from "../mail/mail.service";
import { withAnalyticsTransaction } from "../analytics/record-event";
import { LivestockService } from "../livestock/livestock.service";
import {
  findPairBlock,
  lockMarriagePair,
  trackCoupleCare,
} from "./marriage-progress";
import {
  announceMarriage,
  refundMarriageProposal,
  sweepMarriageDelivery,
} from "./marriage-delivery";
import { member, partnerId, readMarriageState } from "./marriage-state";

type Tx = Prisma.TransactionClient;
type Config = GameplayConfig["marriage"];
const ok = { ok: true } as const;

@Injectable()
export class MarriageService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MarriageService.name);
  private timer?: ReturnType<typeof setInterval>;
  private sweeping = false;

  constructor(
    private readonly db: PrismaClient,
    private readonly config: GameConfigService,
    private readonly livestock: LivestockService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.sweep(), 60_000).unref();
    void this.sweep();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  state(id: string) {
    return readMarriageState(this.db, this.config, id);
  }

  async propose(id: string, input: MarriageProposalInput, key: string) {
    const [{ data: cfg }, { data: mail }] = await Promise.all([
      this.config.get("marriage"),
      this.config.get("mail"),
    ]);
    const other = input.partnerId;
    if (id === other) throw new BadRequestException("Không thể tự cầu hôn");
    const ring = Object.entries(cfg.rings).find(
      ([code]) => code === input.ringCode,
    )?.[1];
    if (!ring) throw new BadRequestException("Nhẫn cưới không hợp lệ");
    return this.command(
      id,
      other,
      "propose",
      key,
      async (tx, now, ledgerKey) => {
        const pair = marriagePair(id, other);
        await this.eligible(tx, id, other, cfg);
        const previous = await tx.marriageProposal.findFirst({
          where: { ...pair, closedAt: null },
        });
        if (previous && previous.expiresAt > now)
          throw new ConflictException("Đã có lời cầu hôn giữa hai người");
        if (previous) await refundMarriageProposal(tx, previous, mail, now);
        const proposalId = randomUUID();
        await applyLedger(
          tx,
          id,
          [{ currency: "GOLD", delta: -BigInt(ring.priceXu) }],
          "MARRIAGE_FEE",
          { type: "marriage_proposal", id: proposalId },
          ledgerKey,
        );
        await tx.marriageProposal.create({
          data: {
            id: proposalId,
            ...pair,
            senderId: id,
            ringCode: input.ringCode,
            feeXu: ring.priceXu,
            expiresAt: new Date(+now + cfg.proposalExpireHours * 3_600_000),
          },
        });
      },
    );
  }

  async reply(
    id: string,
    proposalId: string,
    action: "accept" | "reject" | "cancel",
    key: string,
  ) {
    const [proposal, { data: cfg }, { data: mail }] = await Promise.all([
      this.proposal(id, proposalId),
      this.config.get("marriage"),
      this.config.get("mail"),
    ]);
    const other = partnerId(id, proposal);
    if ((action === "cancel") !== (proposal.senderId === id))
      throw new ForbiddenException();
    return this.command(id, other, action, key, async (tx, now) => {
      const current = await this.proposal(id, proposalId, tx);
      const expired = action === "accept" && current.expiresAt <= now;
      if (expired && current.closedAt && current.closedAt >= current.expiresAt)
        return true;
      if (current.closedAt) throw new ConflictException("Lời cầu hôn đã đóng");
      if (action !== "accept" || expired) {
        await refundMarriageProposal(tx, current, mail, now);
        if (expired) return true;
        return;
      }
      await this.eligible(tx, id, other, cfg);
      if (!current.acceptedAt)
        await tx.marriageProposal.update({
          where: { id: proposalId },
          data: { acceptedAt: now },
        });
      return;
    });
  }

  async wed(id: string, proposalId: string, key: string) {
    const [proposal, { data: cfg }] = await Promise.all([
      this.proposal(id, proposalId),
      this.config.get("marriage"),
    ]);
    const other = partnerId(id, proposal);
    const result = await this.command(
      id,
      other,
      "wed",
      key,
      async (tx, now) => {
        const current = await this.proposal(id, proposalId, tx);
        if (current.closedAt || !current.acceptedAt || current.expiresAt <= now)
          throw new ConflictException("Cần lời cầu hôn đã nhận và còn hạn");
        await Promise.all([
          assertNearPoi(this.redis, id, PARK_POI_CODE, true),
          assertNearPoi(this.redis, other, PARK_POI_CODE, true),
        ]);
        const friendship = await this.eligible(tx, id, other, cfg);
        const pair = marriagePair(id, other);
        await tx.marriage.create({
          data: {
            id: proposalId,
            ...pair,
            ringCode: current.ringCode,
            marriedAt: now,
            intimacy: friendship.intimacy,
          },
        });
        await tx.player.update({ where: { id }, data: { spouseId: other } });
        await tx.player.update({
          where: { id: other },
          data: { spouseId: id },
        });
        await tx.playerTitle.createMany({
          data: [id, other].map((playerId) => ({
            playerId,
            titleCode: current.ringCode,
          })),
          skipDuplicates: true,
        });
        await tx.marriageProposal.update({
          where: { id: proposalId },
          data: { closedAt: now },
        });
      },
    );
    await announceMarriage(this.db, this.redis, proposalId).catch(
      (error: unknown) => this.logger.warn(String(error)),
    );
    return result;
  }

  async divorce(id: string, key: string) {
    const { data: mail } = await this.config.get("mail");
    return this.currentCommand(
      id,
      "divorce",
      key,
      async (tx, now, other, marriageId) => {
        const chest = await tx.marriageChestItem.findMany({
          where: { marriageId },
          include: { item: true },
        });
        for (const slot of chest) {
          const { code, name, type, isTradeable, sellPriceGold } = slot.item;
          await sendMail(
            tx,
            slot.depositedBy,
            {
              kind: "SYSTEM",
              title: "Hoàn trả vật phẩm Rương Tân Hôn",
              dedupeKey: `marriage:divorce:${marriageId}:${slot.id}`,
              keepUntilClaimed: true,
              attachments: {
                items: [
                  {
                    code,
                    name,
                    type,
                    isTradeable,
                    sellPriceGold: Number(sellPriceGold),
                    quantity: slot.quantity,
                  },
                ],
              },
            },
            mail,
            now,
          );
        }
        await tx.marriageChestItem.deleteMany({ where: { marriageId } });
        await tx.marriage.update({
          where: { id: marriageId },
          data: { divorcedAt: now, announcedAt: null },
        });
        await tx.player.updateMany({
          where: { id: { in: [id, other] } },
          data: { spouseId: null },
        });
      },
    ).then(async (result) => {
      if (result.other) void this.sweep();
      return ok;
    });
  }

  async deposit(id: string, input: MarriageChestDeposit, key: string) {
    const [{ data: cfg }, { data: inv }] = await Promise.all([
      this.config.get("marriage"),
      this.config.get("inventory"),
    ]);
    return this.currentCommand(
      id,
      "deposit",
      key,
      async (tx, _now, _other, marriageId) => {
        const item = await tx.itemDefinition.findUnique({
          where: { code: input.itemCode },
        });
        if (!item?.isTradeable)
          throw new BadRequestException(
            "Chỉ gửi được vật phẩm có thể giao dịch",
          );
        const chest = await tx.marriageChestItem.findMany({
          where: { marriageId },
        });
        let remaining = input.quantity;
        for (const slot of chest) {
          if (
            slot.itemCode !== item.code ||
            slot.depositedBy !== id ||
            slot.quantity >= inv.MAX_STACK
          )
            continue;
          const fill = Math.min(remaining, inv.MAX_STACK - slot.quantity);
          if (!fill) break;
          await tx.marriageChestItem.update({
            where: { id: slot.id },
            data: { quantity: { increment: fill } },
          });
          remaining -= fill;
        }
        const slots = Math.ceil(remaining / inv.MAX_STACK);
        if (slots > Math.max(0, cfg.sharedChestSlots - chest.length))
          throw new BadRequestException("Rương Tân Hôn đã đầy");
        await removeInventoryItem(tx, id, item.code, input.quantity);
        if (slots)
          await tx.marriageChestItem.createMany({
            data: Array.from({ length: slots }, (_, index) => ({
              marriageId,
              itemCode: item.code,
              depositedBy: id,
              quantity: Math.min(
                inv.MAX_STACK,
                remaining - index * inv.MAX_STACK,
              ),
            })),
          });
      },
    ).then(() => ok);
  }

  async withdraw(id: string, input: MarriageChestWithdraw, key: string) {
    const { data: inv } = await this.config.get("inventory");
    return this.currentCommand(
      id,
      "withdraw",
      key,
      async (tx, _now, _other, marriageId) => {
        const slot = await tx.marriageChestItem.findFirst({
          where: { id: input.slotId, marriageId },
          include: { item: true },
        });
        if (!slot || slot.quantity < input.quantity)
          throw new BadRequestException("Không đủ vật phẩm trong ô rương");
        const { code, name, type, isTradeable, sellPriceGold } = slot.item;
        await addInventoryItem(
          tx,
          id,
          {
            code,
            name,
            type,
            isTradeable,
            sellPriceGold: Number(sellPriceGold),
          },
          input.quantity,
          inv,
        );
        if (slot.quantity === input.quantity)
          await tx.marriageChestItem.delete({ where: { id: slot.id } });
        else
          await tx.marriageChestItem.update({
            where: { id: slot.id },
            data: { quantity: { decrement: input.quantity } },
          });
      },
    ).then(() => ok);
  }

  async feed(id: string, input: FillTroughRequest, key: string) {
    const [{ data: cfg }, { data: energy }] = await Promise.all([
      this.config.get("marriage"),
      this.config.get("energy"),
    ]);
    await this.currentCommand(
      id,
      "feed",
      key,
      async (tx, now, other, marriageId) => {
        await this.livestock.fillFor(
          tx,
          id,
          other,
          input.type,
          input.useCrops,
          energy,
          cfg.coupleCareEnergy,
          now,
        );
        const count = await trackCoupleCare(
          tx,
          marriageId,
          id,
          other,
          cfg,
          now,
        );
        await grantXp(
          tx,
          id,
          coupleCareXp(energy.CARE_PLOT_XP, cfg.coupleXpBonusPct, count),
          energy.needs,
        );
      },
    );
    return ok;
  }

  private async eligible(tx: Tx, id: string, other: string, cfg: Config) {
    const [players, friendship, blocked] = await Promise.all([
      tx.player.findMany({
        where: { id: { in: [id, other] } },
        select: { level: true, spouseId: true },
      }),
      tx.friendship.findUnique({
        where: { playerAId_playerBId: marriagePair(id, other) },
      }),
      findPairBlock(tx, id, other),
    ]);
    if (players.length !== 2)
      throw new NotFoundException("Không tìm thấy người chơi");
    if (blocked || friendship?.state !== "ACCEPTED")
      throw new ForbiddenException(
        "Hai người cần là bạn bè và không chặn nhau",
      );
    if (players.some((p) => p.spouseId !== null))
      throw new ConflictException("Một trong hai đã kết hôn");
    if (
      players.some((p) => p.level < cfg.unlockLevel) ||
      friendship.intimacy < cfg.minIntimacy
    )
      throw new BadRequestException(
        `Cả hai cần Cấp ${cfg.unlockLevel} và ${cfg.minIntimacy} điểm thân thiết`,
      );
    return friendship;
  }

  private async proposal(id: string, proposalId: string, db: Tx = this.db) {
    const found = await db.marriageProposal.findFirst({
      where: { id: proposalId, ...member(id) },
    });
    if (!found) throw new NotFoundException("Không tìm thấy lời cầu hôn");
    return found;
  }

  private async command(
    id: string,
    other: string,
    scope: string,
    key: string,
    run: (tx: Tx, now: Date, ledgerKey: string) => Promise<true | void>,
  ): Promise<MarriageCommandResult> {
    return withIdempotency(
      this.redis,
      `marriage-${scope}`,
      id,
      key,
      (ledgerKey) =>
        withAnalyticsTransaction(
          this.db,
          async (tx) => {
            await lockMarriagePair(tx, id, other);
            const where = { playerId_key: { playerId: id, key: ledgerKey } };
            const used = await tx.marriageCommand.findUnique({ where });
            if (used) {
              const saved = used.result;
              return saved && typeof saved === "object" && "proposalExpired" in saved && saved.proposalExpired === true
                ? { ...ok, proposalExpired: true as const }
                : ok;
            }
            const proposalExpired = await run(tx, new Date(), ledgerKey);
            const result: MarriageCommandResult = proposalExpired
              ? { ...ok, proposalExpired }
              : ok;
            await tx.marriageCommand.create({
              data: { ...where.playerId_key, result: { other, ...result } },
            });
            return result;
          },
          { timeout: 15_000 },
        ),
    );
  }

  private async currentCommand(
    id: string,
    scope: string,
    key: string,
    run: (
      tx: Tx,
      now: Date,
      other: string,
      marriageId: string,
    ) => Promise<void>,
  ) {
    const used = await this.db.marriageCommand.findUnique({
      where: {
        playerId_key: { playerId: id, key: `marriage-${scope}:${key}` },
      },
    });
    if (used) return { other: null };
    const player = await this.db.player.findUniqueOrThrow({
      where: { id },
      select: { spouseId: true },
    });
    const other = player.spouseId;
    if (!other) throw new ConflictException("Bạn chưa kết hôn");
    await this.command(id, other, scope, key, async (tx, now) => {
      const marriage = await tx.marriage.findFirst({
        where: { ...marriagePair(id, other), divorcedAt: null },
      });
      if (!marriage) throw new ConflictException("Hôn nhân đã kết thúc");
      await tx.$queryRaw`SELECT id FROM marriages WHERE id = ${marriage.id} FOR UPDATE`;
      if (scope !== "divorce" && (await findPairBlock(tx, id, other)))
        throw new ForbiddenException();
      await run(tx, now, other, marriage.id);
    });
    return { other };
  }

  private async sweep() {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      await sweepMarriageDelivery(this.db, this.config, this.redis, (error) =>
        this.logger.warn(String(error)),
      );
    } catch (error) {
      this.logger.warn(String(error));
    } finally {
      this.sweeping = false;
    }
  }
}
