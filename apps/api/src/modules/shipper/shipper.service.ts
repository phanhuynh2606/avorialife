import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  SHIPPER_ACTION,
  ShipperBoardSchema,
  ShipperDeliverySchema,
  ShipperOfferSchema,
  type ShipperAction,
  type ShipperBoard,
  type ShipperProfileOp,
  type ShipperDelivery,
  type ShipperOffer,
} from "@avoria/contracts";
import {
  applyLedger,
  trackStoryQuest,
  Prisma,
  PrismaClient,
  ShipperOrderStatus,
} from "@avoria/database";
import {
  SHIPPER_RANK,
  shipperExpired,
  shipperRank,
  shipperSpeedTip,
} from "@avoria/domain";
import {
  DAY_MS,
  getGameDayStart,
  orderGoods,
  SHIPPER_CLASS,
  SHIPPER_CLASS_LICENSE,
  SHIPPER_GEAR_POI,
  SHIPPER_REGISTER_POI,
  SHIPPER_VEHICLE_TIER,
  shipperClassAtLeast,
  shipperClassForVehicle,
  shipperFarePct,
  shipperUnlockLevel,
  shipperVehicleAllowed,
  type ShipperClass,
  type ShipperConfig,
  SIDE_QUESTS,
} from "@avoria/game-config";
import {
  countInventoryItem,
  removeInventoryItem,
} from "../../common/inventory";
import { withIdempotency } from "../../common/idempotency";
import { grantXp, lockPlayer } from "../../common/player-state";
import { assertNearPoi } from "../../common/poi-range";
import { withAnalyticsTransaction } from "../analytics/record-event";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { GameConfigService } from "../game-config/game-config.service";
import { buildShipperOffers } from "./shipper-offers";

type Tx = Prisma.TransactionClient;
const { ACTIVE, CANCELLED, COMPLETED, EXPIRED } = ShipperOrderStatus;
const { ACCEPT, PICKUP, DELIVER, CANCEL } = SHIPPER_ACTION;
const offerList = ShipperOfferSchema.array();
const classMessage = (required: ShipperClass) =>
  required === "CAR"
    ? "Xe này cần hồ sơ Hạng Ô tô (bằng B)"
    : "Xe này cần hồ sơ Hạng Máy (bằng A1)";

@Injectable()
export class ShipperService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    private readonly redis: RedisTokenService,
  ) {}

  async getBoard(playerId: string, at?: Date): Promise<ShipperBoard> {
    const [{ data: cfg }, { data: vehicles }] = await this.settings();
    return this.prisma.$transaction(async (tx) => {
      const player = await lockPlayer(tx, playerId);
      const now = at ?? new Date();
      const owned = await this.ownedVehicles(tx, playerId);
      const hasVehicle = owned.some(({ kind }) =>
        Object.hasOwn(vehicles, kind),
      );
      const canCarryPassenger =
        player.level >= shipperUnlockLevel(cfg, SHIPPER_CLASS.MOTO) &&
        owned.some(
          ({ kind }) =>
            kind === player.activeVehicle &&
            shipperVehicleAllowed(SHIPPER_VEHICLE_TIER.MOTORBIKE, vehicles[kind]),
        );
      const unlocked = player.level >= cfg.unlockLevel && hasVehicle;
      const requiredClass = this.requiredClass(owned, player.activeVehicle, vehicles);
      const active = await tx.shipperOrder.findFirst({
        where: { playerId, status: ACTIVE },
      });
      const expired =
        active && shipperExpired(now.getTime(), active.deadlineAt.getTime());
      if (expired)
        await tx.shipperOrder.update({
          where: { id: active.id },
          data: { status: EXPIRED },
        });
      let profile = await tx.shipperProfile.findUnique({ where: { playerId } });
      const reputation = profile?.reputation ?? 0;
      const rank = shipperRank(reputation, cfg.vipReputation);
      // Chưa đăng ký/chưa nhận đồ nghề/tạm nghỉ/xe cao hơn hạng hồ sơ thì không phát đơn
      const canWork =
        unlocked && player.level >= shipperUnlockLevel(cfg, requiredClass) &&
        !this.blocked(profile, requiredClass);
      let offers: ShipperOffer[] = [];
      if (canWork && (!active || expired)) {
        const cached = !expired && profile?.boardExpiresAt && profile.boardExpiresAt > now
          ? offerList.parse(profile.board)
          : null;
        if (cached && cached.every((offer) => this.offerAllowed(offer, cfg, requiredClass))) {
          offers = cached;
        } else {
          const [{ data: crops }, { data: livestock }, { data: cooking }] =
            await Promise.all([
              this.config.get("crops"),
              this.config.get("livestock"),
              this.config.get("cooking"),
            ]);
          const goods = orderGoods(player.level, crops, livestock, cooking);
          const definitions = await tx.itemDefinition.findMany({
            where: {
              code: {
                in: [...goods.normal, ...goods.vip].map(({ code }) => code),
              },
            },
            select: { code: true, sellPriceGold: true },
          });
          const prices = new Map(
            definitions.map(({ code, sellPriceGold }) => [
              code,
              Number(sellPriceGold),
            ]),
          );
          const priced = (list: typeof goods.normal) =>
            list.map((good) => ({
              ...good,
              sellXu: prices.get(good.code) ?? good.sellXu,
            }));
          offers = buildShipperOffers(
            cfg,
            vehicles,
            {
              normal: priced(goods.normal),
              vip: priced(goods.vip),
            },
            rank === SHIPPER_RANK.VIP,
            player.level,
            requiredClass,
          );
          const boardExpiresAt = new Date(
            now.getTime() + cfg.boardRefreshSeconds * 1000,
          );
          profile = await tx.shipperProfile.upsert({
            where: { playerId },
            create: { playerId, board: offers, boardExpiresAt },
            update: { board: offers, boardExpiresAt },
          });
        }
      }
      return this.board(tx, playerId, now, cfg, {
        profile,
        requiredClass,
        licenses: player.drivingLicenses,
        reputation,
        rank,
        hasVehicle,
        canCarryPassenger,
        unlocked,
        offers,
        active:
          active && !expired
            ? {
                ...ShipperOfferSchema.parse(active.offer),
                pickedUp: active.pickedUpAt !== null,
                deadlineAt: active.deadlineAt.toISOString(),
              }
            : null,
        refreshAt:
          canWork && (!active || expired)
            ? (profile?.boardExpiresAt?.toISOString() ?? null)
            : null,
      });
    });
  }

  public command(
    playerId: string,
    action: ShipperAction,
    orderId: string,
    key: string,
    at?: Date,
  ) {
    return withIdempotency(
      this.redis,
      `shipper-${action}:${orderId}`,
      playerId,
      key,
      async () => {
        const [{ data: cfg }, { data: vehicles }] = await this.settings();
        return withAnalyticsTransaction(this.prisma, async (tx) => {
          const player = await lockPlayer(tx, playerId);
          const now = at ?? new Date();
          const profile = await tx.shipperProfile.findUnique({
            where: { playerId },
          });
          const {
            reputation = 0,
            boardExpiresAt,
            cooldownUntil,
          } = profile ?? {};
          if (action === ACCEPT) {
            const active = await tx.shipperOrder.findFirst({
              where: { playerId, status: ACTIVE },
            });
            if (active) {
              if (!shipperExpired(now.getTime(), active.deadlineAt.getTime())) {
                if (active.id === orderId) return { orderId };
                throw new ConflictException("Bạn đang có đơn Shipper");
              }
              await tx.shipperOrder.update({
                where: { id: active.id },
                data: { status: EXPIRED },
              });
            }
            if (cooldownUntil && cooldownUntil > now)
              throw new ConflictException(
                "Bạn đang trong thời gian chờ sau khi hủy đơn",
              );
            const offer =
              profile &&
              boardExpiresAt &&
              boardExpiresAt > now &&
              offerList
                .parse(profile.board)
                .find((item) => item.id === orderId);
            if (
              !offer ||
              (await tx.shipperOrder.findUnique({
                where: { id: orderId },
                select: { id: true },
              }))
            )
              throw new ConflictException(
                "Bảng đơn đã đổi. Hãy tải lại bảng đơn",
              );
            if (player.level < cfg.unlockLevel)
              throw new BadRequestException(
                `Shipper mở ở cấp ${cfg.unlockLevel}`,
              );
            const owned = await this.ownedVehicles(tx, playerId);
            if (!owned.some(({ kind }) => Object.hasOwn(vehicles, kind)))
              throw new BadRequestException("Bạn cần sở hữu xe để nhận đơn");
            if (
              offer.vip &&
              shipperRank(reputation, cfg.vipReputation) !== SHIPPER_RANK.VIP
            ) {
              throw new BadRequestException("Chưa đủ uy tín để nhận đơn VIP");
            }
            this.assertVehicle(offer, owned, player.activeVehicle, vehicles);
            const required = this.requiredClass(owned, player.activeVehicle, vehicles);
            this.requireClassLevel(cfg, required, player.level);
            if (!this.offerAllowed(offer, cfg, required))
              throw new ConflictException("Đơn không phù hợp với xe đang chọn. Hãy tải lại bảng đơn.");
            const blocked = this.blocked(profile, required);
            if (blocked) throw new BadRequestException(blocked);
            await tx.shipperOrder.create({
              data: {
                id: orderId,
                playerId,
                offer,
                firstTripReward: cfg.firstTrip,
                acceptedAt: now,
                deadlineAt: new Date(
                  now.getTime() + offer.durationSeconds * 1000,
                ),
              },
            });
            return { orderId };
          }

          const order = await tx.shipperOrder.findFirst({
            where: { id: orderId, playerId },
          });
          if (!order || !profile)
            throw new NotFoundException("Không tìm thấy đơn Shipper");
          if (
            action === DELIVER &&
            order.status === COMPLETED &&
            order.deliveryKey === key
          ) {
            return ShipperDeliverySchema.parse(order.deliveryReceipt);
          }
          if (action === CANCEL && order.status === CANCELLED)
            return { orderId };
          if (
            order.status === EXPIRED ||
            (order.status === ACTIVE &&
              shipperExpired(now.getTime(), order.deadlineAt.getTime()))
          ) {
            throw new ConflictException("Đơn Shipper đã hết hạn");
          }
          if (order.status !== ACTIVE)
            throw new ConflictException("Đơn Shipper đã kết thúc");
          if (action === CANCEL) {
            await tx.shipperOrder.update({
              where: { id: orderId },
              data: { status: CANCELLED },
            });
            // Đơn dính lịch bảo trì (người chơi không chạy được) thì hủy không bị chờ phạt
            const maintenance =
              cfg.maintenanceNoPenalty &&
              (await tx.maintenanceWindow.count({
                where: {
                  cancelledAt: null,
                  startsAt: { lte: now },
                  endsAt: { gte: order.acceptedAt },
                },
              })) > 0;
            await tx.shipperProfile.update({
              where: { playerId },
              data: {
                cooldownUntil: maintenance
                  ? null
                  : new Date(now.getTime() + cfg.cancelCooldownSeconds * 1000),
                boardExpiresAt: null,
              },
            });
            return { orderId };
          }

          const offer = ShipperOfferSchema.parse(order.offer);
          const owned = await this.ownedVehicles(tx, playerId);
          if (offer.minVehicleTier === SHIPPER_VEHICLE_TIER.MOTORBIKE)
            this.assertVehicle(offer, owned, player.activeVehicle, vehicles);
          // Nhận đơn bằng xe đạp rồi đổi sang xe cao hơn hạng hồ sơ để chạy nhanh thì không cho đón/giao
          const required = this.requiredClass(owned, player.activeVehicle, vehicles);
          this.requireClassLevel(cfg, required, player.level);
          if (!shipperClassAtLeast(profile.vehicleClass as ShipperClass, required))
            throw new BadRequestException(classMessage(required));
          if (action === DELIVER && !order.pickedUpAt)
            throw new ConflictException("Bạn chưa đón hàng hoặc khách");
          if (action === PICKUP && order.pickedUpAt) return { orderId };
          // Đơn tính theo một tọa độ cụ thể dù POI có nhiều cơ sở cùng mã.
          await assertNearPoi(
            this.redis,
            playerId,
            action === PICKUP ? offer.pickupPoi : offer.dropoffPoi,
            { exactPlacement: true },
          );
          const arrivedAt = at ?? new Date();
          if (shipperExpired(arrivedAt.getTime(), order.deadlineAt.getTime()))
            throw new ConflictException("Đơn Shipper đã hết hạn");
          if (action === PICKUP) {
            await tx.shipperOrder.update({
              where: { id: orderId },
              data: { pickedUpAt: arrivedAt },
            });
            return { orderId };
          }
          if (offer.item) {
            const { code, name, quantity } = offer.item;
            if ((await countInventoryItem(tx, playerId, code)) < quantity)
              throw new BadRequestException(`Chưa đủ ${quantity} ${name}`);
            await removeInventoryItem(tx, playerId, code, quantity);
          }
          const firstTrip = !profile.firstTripCompleted;
          const bonus = firstTrip
            ? ShipperBoardSchema.shape.firstTripReward.parse(
                order.firstTripReward,
              )
            : { xu: 0, xp: 0, reputation: 0 };
          const fast = shipperSpeedTip(
            arrivedAt.getTime() - order.acceptedAt.getTime(),
            order.deadlineAt.getTime() - order.acceptedAt.getTime(),
            offer.tipBefore,
          );
          // Cước giảm dần theo số đơn đã giao trong ngày game (thay cho chặn cứng); thưởng chuyến đầu giữ nguyên
          const farePct = shipperFarePct(
            cfg,
            (await this.completedToday(tx, playerId, arrivedAt)) + 1,
          );
          const fee = (fast ? offer.fastRewardXu : offer.rewardXu) - offer.goodsXu;
          const rewardXu =
            offer.goodsXu + Math.round(fee * farePct) + bonus.xu;
          const reputationGained = offer.reputation + bonus.reputation;
          const wallet = await applyLedger(
            tx,
            playerId,
            [{ currency: "GOLD", delta: BigInt(rewardXu) }],
            "SHIPPER_REWARD",
            { type: "shipper", id: orderId },
            `shipper:${orderId}`,
          );
          const { data: energyCfg } = await this.config.get("energy");
          const { player: leveled, xp: xpGained } = await grantXp(
            tx,
            playerId,
            offer.xp + bonus.xp,
            energyCfg.needs,
          );
          await tx.player.update({
            where: { id: playerId },
            data: { reputation: { increment: reputationGained } },
          });
          await tx.shipperProfile.update({
            where: { playerId },
            data: {
              reputation: { increment: reputationGained },
              firstTripCompleted: true,
              completedTotal: { increment: 1 },
              boardExpiresAt: null,
            },
          });
          const receipt: ShipperDelivery = {
            orderId,
            rewardXu,
            xpGained,
            reputationGained,
            firstTrip,
            remainingGold: Number(wallet.gold),
            level: leveled.level,
          };
          await tx.shipperOrder.update({
            where: { id: orderId },
            data: {
              status: COMPLETED,
              completedAt: arrivedAt,
              deliveryKey: key,
              deliveryReceipt: receipt,
            },
          });
          // Cốt truyện/nhiệm vụ NPC đếm chuyến giao xong (cùng transaction, giao lại cùng key không đếm 2 lần)
          const { data: quest } = await this.config.get("quest");
          await trackStoryQuest(tx, playerId, [...quest.story, ...SIDE_QUESTS], "ship_done", 1, offer.kind);
          return receipt;
        });
      },
    );
  }

  private settings() {
    return Promise.all([
      this.config.get("shipper"),
      this.config.get("vehicles"),
    ]);
  }

  private ownedVehicles(tx: Tx, playerId: string) {
    return tx.playerVehicle.findMany({
      where: { playerId },
      select: { kind: true },
    });
  }

  private assertVehicle(
    offer: ShipperOffer,
    owned: { kind: string }[],
    selected: string | null,
    vehicles: Record<string, Parameters<typeof shipperVehicleAllowed>[1]>,
  ) {
    if (
      offer.minVehicleTier === SHIPPER_VEHICLE_TIER.MOTORBIKE &&
      (!selected ||
        !owned.some(({ kind }) => kind === selected) ||
        !shipperVehicleAllowed(offer.minVehicleTier, vehicles[selected]))
    ) {
      throw new BadRequestException(
        "Bạn cần sở hữu và chọn xe máy hoặc ô tô để chở khách",
      );
    }
  }

  private completedToday(tx: Tx, playerId: string, now: Date) {
    const day = getGameDayStart(now);
    return tx.shipperOrder.count({
      where: {
        playerId,
        status: COMPLETED,
        completedAt: { gte: day, lt: new Date(day.getTime() + DAY_MS) },
      },
    });
  }

  private requiredClass(
    owned: { kind: string }[],
    selected: string | null,
    vehicles: Record<string, Parameters<typeof shipperVehicleAllowed>[1]>,
  ): ShipperClass {
    return selected && owned.some(({ kind }) => kind === selected)
      ? shipperClassForVehicle(vehicles[selected])
      : SHIPPER_CLASS.BIKE;
  }

  private requireClassLevel(cfg: ShipperConfig, rank: ShipperClass, level: number) {
    const unlock = shipperUnlockLevel(cfg, rank);
    if (level < unlock)
      throw new BadRequestException(`Hạng xe này mở ở Cấp ${unlock}`);
  }

  private offerAllowed(offer: ShipperOffer, cfg: ShipperConfig, rank: ShipperClass) {
    if (rank !== SHIPPER_CLASS.BIKE) return true;
    const { routeMeters, maxFeeXu } = cfg.bikeOrders;
    return (
      offer.minVehicleTier === SHIPPER_VEHICLE_TIER.BICYCLE &&
      offer.distanceM >= routeMeters.min &&
      offer.distanceM <= routeMeters.max &&
      Math.max(offer.rewardXu, offer.fastRewardXu) - offer.goodsXu <= maxFeeXu
    );
  }

  /** Lý do chưa chạy đơn được (null = được chạy). */
  private blocked(
    profile: {
      registeredAt: Date | null;
      gearIssuedAt: Date | null;
      pausedAt: Date | null;
      vehicleClass: string;
    } | null,
    required: ShipperClass,
  ): string | null {
    if (!profile?.registeredAt)
      return "Bạn chưa đăng ký nghề Shipper ở Văn phòng Phường";
    if (!profile.gearIssuedAt)
      return "Ghé tiệm xe Chú Bảy nhận đồ nghề trước khi chạy đơn";
    if (profile.pausedAt) return "Bạn đang tạm nghỉ nghề Shipper";
    if (!shipperClassAtLeast(profile.vehicleClass as ShipperClass, required))
      return classMessage(required);
    return null;
  }

  /** Hồ sơ nghề: đăng ký, nhận đồ nghề, nâng hạng, tạm nghỉ/quay lại. */
  public profileOp(
    playerId: string,
    op: ShipperProfileOp,
    key: string,
    vehicleClass?: Exclude<ShipperClass, "BIKE">,
  ) {
    return withIdempotency(
      this.redis,
      `shipper-profile-${op}`,
      playerId,
      key,
      async (ledgerKey) => {
        if (op === "register")
          await assertNearPoi(this.redis, playerId, SHIPPER_REGISTER_POI);
        if (op === "gear")
          await assertNearPoi(this.redis, playerId, SHIPPER_GEAR_POI);
        if (op === "rank")
          await assertNearPoi(this.redis, playerId, SHIPPER_REGISTER_POI);
        const [{ data: cfg }, { data: vehicles }] = await this.settings();
        await this.prisma.$transaction(async (tx) => {
          const player = await lockPlayer(tx, playerId);
          const profile = await tx.shipperProfile.findUnique({
            where: { playerId },
          });
          const now = new Date();
          if (op === "register") {
            if (profile?.registeredAt)
              throw new ConflictException("Bạn đã đăng ký nghề Shipper");
            if (player.level < cfg.unlockLevel)
              throw new BadRequestException(
                `Shipper mở ở cấp ${cfg.unlockLevel}`,
              );
            const owned = await this.ownedVehicles(tx, playerId);
            if (!owned.some(({ kind }) => Object.hasOwn(vehicles, kind)))
              throw new BadRequestException(
                "Bạn cần có xe (xe đạp trở lên) để đăng ký nghề",
              );
            if (cfg.registrationFeeXu > 0)
              await applyLedger(
                tx,
                playerId,
                [{ currency: "GOLD", delta: -BigInt(cfg.registrationFeeXu) }],
                "SHIPPER_REGISTRATION",
                { type: "shipper", id: "register" },
                ledgerKey,
              );
            return tx.shipperProfile.upsert({
              where: { playerId },
              create: { playerId, registeredAt: now },
              update: { registeredAt: now },
            });
          }
          if (!profile?.registeredAt)
            throw new BadRequestException(
              "Bạn chưa đăng ký nghề Shipper ở Văn phòng Phường",
            );
          if (op === "gear") {
            if (profile.gearIssuedAt) return;
            return tx.shipperProfile.update({
              where: { playerId },
              data: { gearIssuedAt: now },
            });
          }
          if (op === "pause" || op === "resume")
            return tx.shipperProfile.update({
              where: { playerId },
              data: { pausedAt: op === "pause" ? (profile.pausedAt ?? now) : null },
            });
          // Nâng hạng: cần bằng lái tương ứng (thi ở Trung tâm sát hạch, S2-13)
          if (!vehicleClass)
            throw new BadRequestException("Thiếu hạng cần nâng");
          this.requireClassLevel(cfg, vehicleClass, player.level);
          if (shipperClassAtLeast(profile.vehicleClass as ShipperClass, vehicleClass))
            throw new ConflictException("Hồ sơ đã ở hạng này");
          const license = SHIPPER_CLASS_LICENSE[vehicleClass];
          if (!player.drivingLicenses.includes(license))
            throw new BadRequestException(`Cần bằng lái ${license} để nâng hạng`);
          const fee = cfg.rankUpFeeXu[vehicleClass];
          if (fee > 0)
            await applyLedger(
              tx,
              playerId,
              [{ currency: "GOLD", delta: -BigInt(fee) }],
              "SHIPPER_REGISTRATION",
              { type: "shipper", id: `rank:${vehicleClass}` },
              ledgerKey,
            );
          return tx.shipperProfile.update({
            where: { playerId },
            data: { vehicleClass, boardExpiresAt: null },
          });
        });
        return { op };
      },
    );
  }

  private async board(
    tx: Tx,
    playerId: string,
    now: Date,
    cfg: ShipperConfig,
    state: Pick<
      ShipperBoard,
      | "reputation"
      | "rank"
      | "hasVehicle"
      | "canCarryPassenger"
      | "unlocked"
      | "offers"
      | "active"
      | "refreshAt"
    > & {
      profile: {
        firstTripCompleted: boolean;
        cooldownUntil: Date | null;
        registeredAt: Date | null;
        gearIssuedAt: Date | null;
        pausedAt: Date | null;
        vehicleClass: string;
      } | null;
      requiredClass: ShipperClass;
      licenses: string[];
    },
  ): Promise<ShipperBoard> {
    const { profile, ...view } = state;
    const completedToday = view.unlocked
      ? await this.completedToday(tx, playerId, now)
      : 0;
    return {
      ...view,
      serverNow: now.toISOString(),
      unlockLevel: cfg.unlockLevel,
      advancedUnlockLevel: shipperUnlockLevel(cfg, SHIPPER_CLASS.MOTO),
      vipReputation: cfg.vipReputation,
      completedToday,
      farePct: shipperFarePct(cfg, completedToday + 1),
      fareTiers: cfg.fareTiers,
      registered: !!profile?.registeredAt,
      gearIssued: !!profile?.gearIssuedAt,
      paused: !!profile?.pausedAt,
      vehicleClass: (profile?.vehicleClass ?? "BIKE") as ShipperClass,
      registrationFeeXu: cfg.registrationFeeXu,
      rankUpFeeXu: cfg.rankUpFeeXu,
      firstTripCompleted: profile?.firstTripCompleted ?? false,
      firstTripReward: cfg.firstTrip,
      cooldownUntil: profile?.cooldownUntil?.toISOString() ?? null,
    };
  }
}
