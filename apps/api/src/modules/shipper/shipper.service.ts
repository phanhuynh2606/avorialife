import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  SHIPPER_ACTION,
  SHIPPER_RUNNING,
  ShipperActiveSchema,
  ShipperBoardSchema,
  ShipperDeliverySchema,
  ShipperOfferSchema,
  type ShipperAction,
  type ShipperBoard,
  type ShipperProfileOp,
  type ShipperDelivery,
  type ShipperOffer,
  type ShipperShift,
} from "@avoria/contracts";
import {
  applyLedger,
  closeShipperShift,
  expireShipperOffer,
  addShipperShiftDelivery,
  withdrawShipperOffers,
  ShipperEndReason,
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
import { assertStopped, getCityVisit, shiftView } from "./shipper-shift";

type Tx = Prisma.TransactionClient;
const { ACTIVE, AT_PICKUP, CARRYING, AT_DROPOFF, RETURNING, OFFERED, CANCELLED, COMPLETED, EXPIRED, FAILED } = ShipperOrderStatus;
const {
  DELIVERED, DRIVER_CANCELLED, DEADLINE_PASSED, MAINTENANCE,
  CUSTOMER_NO_SHOW, CUSTOMER_REFUSED, MERCHANT_CANCELLED,
} = ShipperEndReason;
const { ACCEPT, PICKUP, DELIVER, CANCEL, ARRIVE, SKIP } = SHIPPER_ACTION;
const running = { in: [...SHIPPER_RUNNING] };
const ORDER_EXPIRED = Symbol("order-expired");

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

  public setShift(playerId: string, receiving: boolean, key: string) {
    return withIdempotency(this.redis, receiving ? "shipper-shift-start" : "shipper-shift-end", playerId, key,
      () => this.changeShift(playerId, receiving));
  }

  private async changeShift(playerId: string, receiving: boolean) {
    if (receiving) await this.getBoard(playerId);
    const [{ data: cfg }, { data: vehicles }] = await this.settings();
    return this.prisma.$transaction(async (tx) => {
      const player = await lockPlayer(tx, playerId);
      const open = await tx.shipperShift.findFirst({ where: { playerId, endedAt: null } });
      const now = new Date();
      if (!receiving) return shiftView(open && await closeShipperShift(tx, open, now));

      const visit = await getCityVisit(this.redis, playerId);
      const owned = await this.ownedVehicles(tx, playerId);
      const selected = player.activeVehicle;
      if (!visit || !selected || visit.vehicle !== selected ||
          !owned.some((entry) => entry.kind === selected) || !vehicles[selected]) {
        throw new BadRequestException("Hãy ra phố và lên xe đúng hạng đã đăng ký để bật ca");
      }
      const rank = shipperClassForVehicle(vehicles[selected]);
      const profile = await tx.shipperProfile.findUnique({ where: { playerId } });
      const blocked = this.blocked(profile, rank);
      if (blocked) throw new BadRequestException(blocked);
      if (profile?.vehicleClass !== rank) throw new BadRequestException("Xe phải đúng hạng đã đăng ký");
      this.requireClassLevel(cfg, rank, player.level);
      if (open?.cityVisit === visit.cityVisit) return shiftView(open);
      if (open) await closeShipperShift(tx, open, now, true);
      return shiftView(await tx.shipperShift.create({ data: { playerId, cityVisit: visit.cityVisit } }));
    });
  }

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
        where: { playerId, status: running },
      });
      const expired =
        active && shipperExpired(now.getTime(), active.deadlineAt.getTime());
      if (expired)
        await tx.shipperOrder.update({
          where: { id: active.id },
          data: { status: EXPIRED, endReason: DEADLINE_PASSED },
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
        shift: shiftView(await tx.shipperShift.findFirst({
          where: { playerId },
          orderBy: { startedAt: "desc" },
        })),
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
                status: ShipperActiveSchema.shape.status.parse(active.status),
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
        const result = await withAnalyticsTransaction(this.prisma, async (tx) => {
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
          const lease = action === ACCEPT || action === SKIP
            ? await tx.shipperOrder.findFirst({ where: { id: orderId, playerId, status: OFFERED } })
            : null;
          if (lease && shipperExpired(now.getTime(), lease.deadlineAt.getTime())) {
            await expireShipperOffer(tx, lease, cfg.skipBackoffSeconds);
            return ORDER_EXPIRED;
          }
          if (action === SKIP) {
            if (!lease?.shiftId) return { orderId };
            await tx.shipperOrder.update({ where: { id: orderId }, data: { status: EXPIRED } });
            await tx.shipperShift.update({
              where: { id: lease.shiftId },
              data: { nextOfferAt: new Date(now.getTime() + cfg.skipBackoffSeconds * 1000) },
            });
            return { orderId };
          }
          if (action === ACCEPT) {
            const active = await tx.shipperOrder.findFirst({
              where: { playerId, status: running },
            });
            if (active) {
              if (!shipperExpired(now.getTime(), active.deadlineAt.getTime())) {
                if (active.id === orderId) return { orderId };
                throw new ConflictException("Bạn đang có đơn Shipper");
              }
              await tx.shipperOrder.update({
                where: { id: active.id },
                data: { status: EXPIRED, endReason: DEADLINE_PASSED },
              });
            }
            if (cooldownUntil && cooldownUntil > now)
              throw new ConflictException(
                "Bạn đang trong thời gian chờ sau khi hủy đơn",
              );
            const offer = lease ? ShipperOfferSchema.parse(lease.offer) : (
              profile &&
              boardExpiresAt &&
              boardExpiresAt > now &&
              offerList
                .parse(profile.board)
                .find((item) => item.id === orderId));
            if (
              !offer ||
              (!lease && await tx.shipperOrder.findUnique({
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
            const shift = await tx.shipperShift.findFirst({ where: { playerId, endedAt: null } });
            const visit = shift && await getCityVisit(this.redis, playerId);
            const currentShift = visit?.cityVisit === shift?.cityVisit ? shift : null;
            if (lease && (!currentShift || lease.shiftId !== currentShift.id ||
                visit?.vehicle !== player.activeVehicle || profile?.vehicleClass !== required)) {
              throw new ConflictException("Lời mời này cần một ca làm đang hoạt động trên xe đúng hạng");
            }
            const dates = { acceptedAt: now, deadlineAt: new Date(now.getTime() + offer.durationSeconds * 1000) };
            if (lease) {
              await tx.shipperOrder.update({ where: { id: orderId }, data: { ...dates, status: ACTIVE } });
            } else {
              await tx.shipperOrder.create({
                data: { ...dates, id: orderId, playerId, offer, firstTripReward: cfg.firstTrip, shiftId: currentShift?.id },
              });
              if (currentShift) await withdrawShipperOffers(tx, currentShift.id, now);
            }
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
          if (order.status === EXPIRED) return ORDER_EXPIRED;
          if (!SHIPPER_RUNNING.some((status) => status === order.status))
            throw new ConflictException("Đơn Shipper đã kết thúc");
          if (shipperExpired(now.getTime(), order.deadlineAt.getTime())) {
            await tx.shipperOrder.update({
              where: { id: orderId }, data: { status: EXPIRED, endReason: DEADLINE_PASSED },
            });
            await tx.shipperProfile.update({ where: { playerId }, data: { boardExpiresAt: null } });
            return ORDER_EXPIRED;
          }
          if (action === CANCEL) {
            if (order.status === RETURNING) {
              await tx.shipperOrder.update({ where: { id: orderId }, data: { status: FAILED } });
              return { orderId };
            }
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
            await tx.shipperOrder.update({
              where: { id: orderId },
              data: { status: CANCELLED, endReason: maintenance ? MAINTENANCE : DRIVER_CANCELLED },
            });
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
          const returning = order.status === RETURNING;
          const atDropoff = !!order.pickedUpAt && !returning;
          await assertStopped(
            this.redis, playerId, orderId, atDropoff ? offer.dropoffPoi : offer.pickupPoi,
            order.pickedUpAt ?? order.acceptedAt, at, cfg,
          );
          const arrivedAt = at ?? new Date();
          if (shipperExpired(arrivedAt.getTime(), order.deadlineAt.getTime())) {
            await tx.shipperOrder.update({
              where: { id: orderId }, data: { status: EXPIRED, endReason: DEADLINE_PASSED },
            });
            await tx.shipperProfile.update({ where: { playerId }, data: { boardExpiresAt: null } });
            return ORDER_EXPIRED;
          }
          if (!returning) {
            const arrivalStatus = atDropoff ? AT_DROPOFF : AT_PICKUP;
            if (order.status !== arrivalStatus) {
              await tx.shipperOrder.update({ where: { id: orderId }, data: { status: arrivalStatus } });
            }
            if (action === ARRIVE) return { orderId };
          }
          if (returning) {
            await tx.shipperOrder.update({ where: { id: orderId }, data: { status: FAILED } });
            return { orderId };
          }
          if (action === PICKUP) {
            await tx.shipperOrder.update({
              where: { id: orderId },
              data: { status: CARRYING, pickedUpAt: arrivedAt },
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
          const baseFare = Math.round((offer.rewardXu - offer.goodsXu) * farePct);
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
              endReason: DELIVERED,
              completedAt: arrivedAt,
              deliveryKey: key,
              deliveryReceipt: receipt,
            },
          });
          if (order.shiftId) await addShipperShiftDelivery(
            tx, order.shiftId, baseFare, Math.max(0, Math.round(fee * farePct) - baseFare),
          );
          // Cốt truyện/nhiệm vụ NPC đếm chuyến giao xong (cùng transaction, giao lại cùng key không đếm 2 lần)
          const { data: quest } = await this.config.get("quest");
          await trackStoryQuest(tx, playerId, [...quest.story, ...SIDE_QUESTS], "ship_done", 1, offer.kind);
          return receipt;
        });
        if (result === ORDER_EXPIRED) throw new ConflictException("Đơn Shipper hoặc lời mời đã hết hạn");
        return result;
      },
    );
  }

  public async endFromIncident(playerId: string, orderId: string, reason: typeof CUSTOMER_NO_SHOW | typeof CUSTOMER_REFUSED | typeof MERCHANT_CANCELLED) {
    return this.prisma.$transaction(async (tx) => {
      await lockPlayer(tx, playerId);
      const order = await tx.shipperOrder.findFirst({ where: { id: orderId, playerId, status: running } });
      if (!order || order.status === RETURNING || order.deadlineAt <= new Date()) return;
      await tx.shipperOrder.update({
        where: { id: orderId },
        data: { status: order.pickedUpAt && reason !== MERCHANT_CANCELLED ? RETURNING : FAILED, endReason: reason },
      });
    });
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
          if (op === "pause" || op === "resume") {
            if (op === "pause") {
              const shift = await tx.shipperShift.findFirst({ where: { playerId, endedAt: null } });
              if (shift) await closeShipperShift(tx, shift, now);
            }
            return tx.shipperProfile.update({
              where: { playerId },
              data: { pausedAt: op === "pause" ? (profile.pausedAt ?? now) : null },
            });
          }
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
      shift: ShipperShift | null;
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
