import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  SHIPPER_ACTION,
  SHIPPER_CAR_KIND,
  SHIPPER_GOODS_SOURCE,
  SHIPPER_RUNNING,
  ShipperActiveSchema,
  ShipperBoardSchema,
  ShipperDeliverySchema,
  ShipperIncidentReceiptSchema,
  ShipperRefusalReceiptSchema,
  ShipperOfferSchema,
  type ShipperAction,
  type ShipperCommand,
  type ShipperHandoffInput,
  type ShipperIncidentAction,
  type ShipperBoard,
  type ShipperProfileOp,
  type ShipperWeeklyLeaderboard,
  type ShipperDelivery,
  type ShipperOffer,
} from "@avoria/contracts";
import {
  averageShipperRating,
  listShipperWeeklyLeaders,
  closeShipperShift,
  expireShipperOffer,
  addShipperShiftDelivery,
  removeShipperCargo,
  refuseLateShipperOrder,
  withdrawShipperOffers,
  findLiveNpcRide,
  ShipperEndReason,
  trackStoryQuest,
  PrismaClient,
  ShipperOrderStatus,
} from "@avoria/database";
import {
  SHIPPER_RANK,
  advanceShipperHandoff,
  blocksShipperIncident,
  drawShipperIncident,
  resolveWeatherAt,
  SHIPPER_INCIDENT_PHASE,
  ShipperHandoffStateSchema,
  shipperExpired,
  shipperOrderExpiresAt,
  shipperCarEligible,
  shipperMissionAllowed,
  shipperMissionDelivery,
  shipperPromisedAt,
  shipperRank,
} from "@avoria/domain";
import {
  FUEL_CONFIG,
  orderGoods,
  SHIPPER_CLASS,
  SHIPPER_CLASS_LICENSE,
  SHIPPER_KIND,
  SHIPPER_APPRENTICE_TITLE,
  SHIPPER_MISSION,
  SHIPPER_PRACTICE_STEP,
  SHIPPER_TIRED_MESSAGE,
  SHIPPER_VEHICLE_TIER,
  shipperClassAtLeast,
  shipperClassForVehicle,
  shipperCareerTier,
  shipperWeekWindow,
  SHIPPER_QUALIFYING_STARS,
  shipperDailyXpMilestone,
  shipperFarePct,
  shipperFareAndFee,
  shipperDemandAt,
  WEATHER,
  shipperUnlockLevel,
  shipperVehicleAllowed,
  type ShipperClass,
  SIDE_QUESTS,
} from "@avoria/game-config";
import {
  removeInventoryItem,
} from "../../common/inventory";
import { withIdempotency } from "../../common/idempotency";
import { changeEnergy, getEffectiveEnergy, grantXp, lockPlayer } from "../../common/player-state";
import { withAnalyticsTransaction } from "../analytics/record-event";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { GameConfigService } from "../game-config/game-config.service";
import { buildShipperMissionOffer, buildShipperOffers, shipperBoardView } from "./shipper-offers";
import { shipperDeliveryRating } from "./shipper-rating";
import { activeShipperHandoff, assertShipperHandoffPosition, newShipperHandoff, shipperArrivalView, shipperDeliveryParking, shipperNeedsCurb, shipperPassengerDropoff } from "./shipper-handoff";
import {
  assertShipperVehicle, ownedShipperVehicles, requiredShipperClass, requireShipperClassLevel,
  shipperVehicleBlocked, shipperOfferAllowed, shipperProfileBlocked, updateShipperProfile,
} from "./shipper-profile";
import { assertStopped, getCityVisit, shiftView } from "./shipper-shift";
import { assertGardenGoods, endShipperOrder, expireShipperOrder, pickUpMerchantGoods } from "./shipper-cargo";
import { randomInt } from "node:crypto";
import { incidentOrderView, respondToShipperIncident, settleShipperNoShow, syncShipperIncident } from "./shipper-incident";
import {
  completedShipperOrdersToday, nextShipperOfferAt, settleShipperDeliveryLedger,
  shipperCalendar, shipperLockedFare, shipperTripCost,
} from "./shipper-economy";
import { grantShipperCareerTitles, personalizeShipperOffer, recordShipperRegularDelivery, shipperCareerView } from "./shipper-regular";
import { claimableParcel, completeParcel, parcelOffers } from "./shipper-parcel.service";

const { ACTIVE, AT_PICKUP, CARRYING, AT_DROPOFF, RETURNING, OFFERED, CANCELLED, COMPLETED, EXPIRED, FAILED } = ShipperOrderStatus;
const {
  DELIVERED, DRIVER_CANCELLED, MAINTENANCE,
  CUSTOMER_NO_SHOW, CUSTOMER_REFUSED,
} = ShipperEndReason;
const { ACCEPT, PICKUP, DELIVER, CANCEL, ARRIVE, SKIP, HANDOFF, INCIDENT } = SHIPPER_ACTION;
const IP = SHIPPER_INCIDENT_PHASE;
const running = { in: [...SHIPPER_RUNNING] };
const ORDER_EXPIRED = Symbol("order-expired");
const PARCEL_BOARD_REFRESH_MS = 10_000;

const offerList = ShipperOfferSchema.array();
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
      if (receiving && await tx.careerShift.findFirst({ where: { playerId, closedAt: null } }))
        throw new ConflictException("Hãy kết thúc ca nghề trước.");
      const open = await tx.shipperShift.findFirst({ where: { playerId, endedAt: null } });
      const now = new Date();
      if (!receiving) return shiftView(open && await closeShipperShift(tx, open, now));

      const visit = await getCityVisit(this.redis, playerId);
      const owned = await ownedShipperVehicles(tx, playerId);
      const selected = player.activeVehicle;
      if (!visit || !selected || visit.vehicle !== selected ||
          !owned.some((entry) => entry.kind === selected) || !vehicles[selected]) {
        throw new BadRequestException("Hãy ra phố và lên xe đúng hạng đã đăng ký để bật ca");
      }
      const rank = shipperClassForVehicle(vehicles[selected]);
      const profile = await tx.shipperProfile.findUnique({ where: { playerId } });
      const blocked = shipperProfileBlocked(profile, rank, player.drivingLicenses);
      if (blocked) throw new BadRequestException(blocked);
      const apprentice = (profile?.missionStep ?? SHIPPER_MISSION.M1) < SHIPPER_MISSION.M5;
      if (apprentice ? rank !== SHIPPER_CLASS.BIKE : profile?.vehicleClass !== rank)
        throw new BadRequestException(apprentice ? "Hãy dùng xe đạp để hoàn thành nhập môn" : "Xe phải đúng hạng đã đăng ký");
      if (apprentice && (profile?.tutorialStep ?? SHIPPER_PRACTICE_STEP.MOUNT) < SHIPPER_PRACTICE_STEP.APP)
        throw new BadRequestException("Hãy chạy thử và đỗ xe với Chú Bảy trước khi bật ca");
      requireShipperClassLevel(cfg, rank, player.level);
      if (profile?.tutorialStep === SHIPPER_PRACTICE_STEP.APP)
        await tx.shipperProfile.update({
          where: { playerId },
          data: { tutorialStep: SHIPPER_PRACTICE_STEP.COMPLETE, boardExpiresAt: null },
        });
      if (open?.cityVisit === visit.cityVisit) return shiftView(open);
      if (open) await closeShipperShift(tx, open, now, true);
      return shiftView(await tx.shipperShift.create({ data: { playerId, cityVisit: visit.cityVisit } }));
    });
  }

  async leaderboard(now = new Date()): Promise<ShipperWeeklyLeaderboard> {
    const { data: { minTrips } } = await this.config.get("shipper");
    const { start, end } = shipperWeekWindow(now);
    const leaders = await listShipperWeeklyLeaders(this.prisma, start, end, minTrips);
    return {
      weekStart: start.toISOString(), weekEnd: end.toISOString(), minTrips,
      qualifyingStars: SHIPPER_QUALIFYING_STARS,
      entries: leaders.map(({ name, trips }, index) => ({ rank: index + 1, name, trips })),
    };
  }

  async getBoard(playerId: string, at?: Date): Promise<ShipperBoard> {
    const [[{ data: cfg }, { data: vehicles }], { data: weather }, { data: energy }] = await Promise.all([
      this.settings(), this.config.get("weather"), this.config.get("energy"),
    ]);
    return this.prisma.$transaction(async (tx) => {
      const player = await lockPlayer(tx, playerId);
      const now = at ?? new Date();
      const owned = await ownedShipperVehicles(tx, playerId);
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
      const requiredClass = requiredShipperClass(owned, player.activeVehicle, vehicles);
      let active = await tx.shipperOrder.findFirst({
        where: { playerId, status: running },
      });
      const expired = active && +now >= shipperOrderExpiresAt(active);
      if (active && expired) {
        const refusal = await expireShipperOrder(tx, active, now);
        active = refusal ? await tx.shipperOrder.findFirst({ where: { playerId, status: RETURNING } }) : null;
      }
      const expiresAt = active ? shipperOrderExpiresAt(active) : Infinity;
      let profile = await tx.shipperProfile.findUnique({ where: { playerId } });
      const career = profile?.registeredAt
        ? await shipperCareerView(tx, playerId, profile.completedTotal, cfg) : undefined;
      if (career?.tier) await grantShipperCareerTitles(tx, playerId, career.tier);
      const regulars = new Set(career?.customers.filter(({ deliveries }) => deliveries >= cfg.regularAfter).map(({ code }) => code));
      const mission = profile?.missionStep ?? SHIPPER_MISSION.M1;
      const apprentice = mission < SHIPPER_MISSION.M5;
      const canDrivePassengerMission = requiredClass === SHIPPER_CLASS.MOTO &&
        !!profile && shipperClassAtLeast(profile.vehicleClass as ShipperClass, SHIPPER_CLASS.MOTO) &&
        player.drivingLicenses.includes(SHIPPER_CLASS_LICENSE.MOTO) && player.level >= shipperUnlockLevel(cfg, SHIPPER_CLASS.MOTO);
      const missionAvailable = (profile?.tutorialStep ?? SHIPPER_PRACTICE_STEP.MOUNT) >= SHIPPER_PRACTICE_STEP.COMPLETE &&
        (mission === SHIPPER_MISSION.M5 ? canDrivePassengerMission : mission < SHIPPER_MISSION.M5 && requiredClass === SHIPPER_CLASS.BIKE);
      const reputation = profile?.reputation ?? 0;
      const averageRating = profile ? await averageShipperRating(tx, playerId, cfg.ratingWindow) : null;
      const rank = shipperRank(reputation, averageRating, cfg);
      // Chưa đăng ký/chưa nhận đồ nghề/tạm nghỉ/xe cao hơn hạng hồ sơ thì không phát đơn
      const canWork =
        unlocked && player.level >= shipperUnlockLevel(cfg, requiredClass) &&
        !shipperProfileBlocked(profile, requiredClass, player.drivingLicenses) && (!apprentice || missionAvailable);
      let offers: ShipperOffer[] = [];
      if (canWork && !active) {
        const cached = !expired && profile?.boardExpiresAt && profile.boardExpiresAt > now
          ? offerList.parse(profile.board)
          : null;
        if (cached && cached.some((offer) => offer.mission === mission) === missionAvailable && cached.every((offer) =>
          shipperMissionAllowed(mission, offer.mission, requiredClass) &&
          (offer.mission ? missionAvailable : shipperOfferAllowed(offer, cfg, requiredClass)) &&
          (!offer.vip || rank === SHIPPER_RANK.VIP))) {
          offers = cached.map((offer) => personalizeShipperOffer(offer, now, regulars));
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
          offers = apprentice ? [] : buildShipperOffers(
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
          if (missionAvailable) {
            const missionGoods = orderGoods(Number.MAX_SAFE_INTEGER, crops, {}, cooking);
            const missionOffer = buildShipperMissionOffer(cfg, vehicles, missionGoods, mission);
            if (missionOffer) offers.unshift(missionOffer);
          }
          offers = offers.map((offer) => personalizeShipperOffer(offer, now, regulars));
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
      const completedToday = unlocked ? await completedShipperOrdersToday(tx, playerId, now) : 0;
      const activeOffer = active ? ShipperOfferSchema.parse(active.offer) : null;
      const incident = active && activeOffer && (active.status === RETURNING || +now < +active.deadlineAt)
        ? await syncShipperIncident(tx, this.config, active, activeOffer, now, cfg, player.level, requiredClass, vehicles[player.activeVehicle ?? ""])
        : null;
      const shifts = unlocked || profile?.registeredAt ? await tx.shipperShift.findMany({
        where: { playerId },
        orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        take: 21,
      }) : [];
      const parcelDuty = canWork && !apprentice && !active && shifts[0] && !shifts[0].endedAt &&
        (await getCityVisit(this.redis, playerId))?.cityVisit === shifts[0].cityVisit;
      if (parcelDuty) {
        offers = [...await parcelOffers(tx, playerId, now), ...offers];
      }
      return shipperBoardView(now, cfg, completedToday, {
        profile,
        career,
        tired: unlocked && (await getEffectiveEnergy(tx, player, energy, now)).newEnergy < cfg.energyPerOrder,
        shift: shiftView(shifts[0] ?? null),
        shiftHistory: shifts.filter((shift) => shift.endedAt).slice(0, 20).map((shift) => shiftView(shift)),
        demand: unlocked ? shipperCalendar(now, cfg, weather) : undefined,
        requiredClass,
        licenses: player.drivingLicenses,
        reputation,
        averageRating,
        rank,
        hasVehicle,
        canCarryPassenger,
        canDrivePassengerMission,
        unlocked,
        offers,
        active:
          active && activeOffer
            ? {
                ...activeOffer,
                fareMultiplier: active.fareMultiplier ?? undefined,
                fareQuoteXu: shipperFareAndFee(
                  shipperLockedFare(activeOffer.rewardXu - activeOffer.goodsXu, active.fareMultiplier, active.fareCapXu ?? Infinity),
                  activeOffer.mission || activeOffer.parcelStops ? 1 : shipperFarePct(cfg, completedToday + 1), 0,
                ).fareXu + activeOffer.goodsXu,
                platformFeePct: active.platformFeePct ?? undefined,
                pickedUp: active.pickedUpAt !== null,
                status: ShipperActiveSchema.shape.status.parse(active.status),
                handoffEnabled: active.handoff != null,
                arrival: blocksShipperIncident(incident) ? undefined : shipperArrivalView(
                  activeOffer, ShipperActiveSchema.shape.status.parse(active.status), active.pickedUpAt !== null, active.handoff != null,
                  incidentOrderView(incident, activeOffer, cfg)?.waypoint ?? null, cfg,
                ),
                handoff: blocksShipperIncident(incident) ? null : activeShipperHandoff(active.handoff, activeOffer, active.status, cfg),
                incident: incidentOrderView(incident, activeOffer, cfg),
                deadlineAt: active.deadlineAt.toISOString(),
                expiresAt: Number.isFinite(expiresAt) ? new Date(expiresAt).toISOString() : null,
                promisedAt: new Date(shipperPromisedAt(+active.acceptedAt, +active.deadlineAt, cfg)).toISOString(),
              }
            : null,
        refreshAt:
          parcelDuty ? new Date(+now + PARCEL_BOARD_REFRESH_MS).toISOString()
          : canWork && !active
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
    gesture?: ShipperHandoffInput,
    incidentAction?: ShipperIncidentAction,
    expectedArrival?: ShipperCommand["arrival"],
  ) {
    if ((action === HANDOFF) !== !!gesture) throw new BadRequestException("Thao tác giao nhận không hợp lệ.");
    if ((action === INCIDENT) !== !!incidentAction) throw new BadRequestException("Thao tác tình huống không hợp lệ.");
    if (expectedArrival && action !== ARRIVE) throw new BadRequestException("Điểm dừng không hợp lệ.");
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
            if (await tx.careerShift.findFirst({ where: { playerId, closedAt: null } }))
              throw new ConflictException("Hãy kết thúc ca nghề trước.");
            if (await findLiveNpcRide(tx, playerId, now))
              throw new ConflictException("Hãy kết thúc chuyến Crab trước khi nhận đơn.");
            const active = await tx.shipperOrder.findFirst({
              where: { playerId, status: running },
            });
            if (active) {
              if (+now < shipperOrderExpiresAt(active)) {
                if (active.id === orderId) return { orderId };
                throw new ConflictException("Bạn đang có đơn Shipper");
              }
              const refusal = await expireShipperOrder(tx, active, now);
              if (refusal) return refusal;
            }
            if (cooldownUntil && cooldownUntil > now)
              throw new ConflictException(
                "Bạn đang trong thời gian chờ sau khi hủy đơn",
              );
            const boardOffer = lease ? ShipperOfferSchema.parse(lease.offer) : (
              profile &&
              boardExpiresAt &&
              boardExpiresAt > now &&
              offerList
                .parse(profile.board)
                .find((item) => item.id === orderId));
            const parcel = !boardOffer && await claimableParcel(tx, orderId, playerId, now, cfg);
            const offer = boardOffer || parcel;
            if (
              !offer ||
              (!lease && !parcel && await tx.shipperOrder.findUnique({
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
            const owned = await ownedShipperVehicles(tx, playerId);
            if (!owned.some(({ kind }) => Object.hasOwn(vehicles, kind)))
              throw new BadRequestException("Bạn cần sở hữu xe để nhận đơn");
            if (
              offer.vip &&
              (reputation < cfg.vipReputation ||
                shipperRank(reputation, await averageShipperRating(tx, playerId, cfg.ratingWindow), cfg) !== SHIPPER_RANK.VIP)
            ) {
              throw new BadRequestException("Cần đủ uy tín và sao trung bình để nhận đơn VIP");
            }
            assertShipperVehicle(offer, owned, player.activeVehicle, vehicles);
            const required = requiredShipperClass(owned, player.activeVehicle, vehicles);
            requireShipperClassLevel(cfg, required, player.level);
            const mission = profile?.missionStep ?? SHIPPER_MISSION.M1;
            if (!shipperMissionAllowed(mission, offer.mission, required) ||
                (offer.mission && (profile?.tutorialStep ?? SHIPPER_PRACTICE_STEP.MOUNT) < SHIPPER_PRACTICE_STEP.COMPLETE))
              throw new BadRequestException("Hãy hoàn thành bước nhập môn hiện tại trước khi nhận đơn này");
            if (offer.mission === SHIPPER_MISSION.M5 && !player.drivingLicenses.includes(SHIPPER_CLASS_LICENSE.MOTO))
              throw new BadRequestException("Chuyến của Ông Năm cần Hạng Máy và bằng A1");
            if (!offer.mission && !parcel && !shipperOfferAllowed(offer, cfg, required))
              throw new ConflictException("Đơn không phù hợp với xe đang chọn. Hãy tải lại bảng đơn.");
            const blocked = shipperProfileBlocked(profile, required, player.drivingLicenses);
            if (blocked) throw new BadRequestException(blocked);
            const { data: energyCfg } = await this.config.get("energy");
            if ((await getEffectiveEnergy(tx, player, energyCfg, now)).newEnergy < cfg.energyPerOrder)
              throw new BadRequestException(SHIPPER_TIRED_MESSAGE);
            const shift = await tx.shipperShift.findFirst({ where: { playerId, endedAt: null } });
            const visit = shift && await getCityVisit(this.redis, playerId);
            const currentShift = visit?.cityVisit === shift?.cityVisit ? shift : null;
            if (parcel && (!currentShift || !visit?.vehicle || visit.vehicle !== player.activeVehicle))
              throw new ConflictException("Hãy lên xe đang chọn và bật ca Crab để nhận đơn gửi quà.");
            if (offer.minVehicleTier === SHIPPER_VEHICLE_TIER.CAR &&
                (!lease || !visit?.vehicle || visit.vehicle !== player.activeVehicle ||
                  !shipperCarEligible(profile?.vehicleClass, vehicles[visit.vehicle])))
              throw new BadRequestException("Đơn này cần hồ sơ Hạng Ô tô và đang lái ô tô trong ca Crab.");
            if (offer.mission && offer.mission < SHIPPER_MISSION.M5 &&
                (!currentShift || visit?.vehicle !== player.activeVehicle))
              throw new BadRequestException("Hãy lên xe đạp và bật ca Crab trước khi nhận đơn nhiệm vụ");
            if (lease && (!currentShift || lease.shiftId !== currentShift.id ||
                visit?.vehicle !== player.activeVehicle || profile?.vehicleClass !== required)) {
              throw new ConflictException("Lời mời này cần một ca làm đang hoạt động trên xe đúng hạng");
            }
            await assertGardenGoods(tx, playerId, offer);
            const rolled = drawShipperIncident(cfg, offer, () => randomInt(1_000_000) / 1_000_000);
            const weather = offer.mission ? WEATHER.SUNNY : resolveWeatherAt(now, (await this.config.get("weather")).data).code;
            const energy = vehicles[player.activeVehicle ?? ""]?.energy;
            const dates = {
              acceptedAt: now,
              deadlineAt: new Date(now.getTime() + offer.durationSeconds * 1000),
              handoff: newShipperHandoff(cfg, offer),
              fareMultiplier: offer.mission || parcel ? 1 : shipperDemandAt(cfg, now, weather).multiplier,
              fareCapXu: !parcel && required === SHIPPER_CLASS.BIKE ? cfg.bikeOrders.maxFeeXu : null,
              platformFeePct: parcel ? 0 : cfg.platformFeePct,
              fuelMetersPerXu: energy && energy !== "none" ? FUEL_CONFIG.metersPerXu[energy] : null,
              ...(rolled && { incident: rolled }),
            };
            if (lease) {
              await tx.shipperOrder.update({ where: { id: orderId }, data: { ...dates, status: ACTIVE } });
            } else {
              await tx.shipperOrder.create({
                data: { ...dates, id: orderId, playerId, offer, onboardingMission: offer.mission, firstTripReward: cfg.firstTrip, shiftId: currentShift?.id },
              });
              if (parcel) await tx.shipperParcel.update({ where: { id: orderId }, data: { orderId } });
              if (currentShift) await withdrawShipperOffers(tx, currentShift.id, now);
            }
            return { orderId };
          }

          const order = await tx.shipperOrder.findFirst({
            where: { id: orderId, playerId },
          });
          if (!order || !profile)
            throw new NotFoundException("Không tìm thấy đơn Shipper");
          if ((action === INCIDENT || action === ARRIVE || action === DELIVER) &&
              order.status === FAILED && order.endReason === CUSTOMER_NO_SHOW && order.deliveryKey === key)
            return ShipperIncidentReceiptSchema.parse(order.deliveryReceipt);
          if (order.endReason === CUSTOMER_REFUSED && order.deliveryKey === key && (action === ARRIVE || action === DELIVER))
            return ShipperRefusalReceiptSchema.parse(order.deliveryReceipt);
          if (
            (action === DELIVER || action === HANDOFF) &&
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
          if (+now >= shipperOrderExpiresAt(order)) {
            const refusal = await expireShipperOrder(tx, order, now, key);
            if (refusal) return refusal;
            await tx.shipperProfile.update({ where: { playerId }, data: { boardExpiresAt: null } });
            return ORDER_EXPIRED;
          }
          if (action === CANCEL) {
            if (order.status === RETURNING) {
              await endShipperOrder(tx, order, FAILED);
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
            await endShipperOrder(tx, order, CANCELLED, maintenance ? MAINTENANCE : DRIVER_CANCELLED);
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
          const owned = await ownedShipperVehicles(tx, playerId);
          if (offer.minVehicleTier !== SHIPPER_VEHICLE_TIER.BICYCLE)
            assertShipperVehicle(offer, owned, player.activeVehicle, vehicles);
          // Nhận đơn bằng xe đạp rồi đổi sang xe cao hơn hạng hồ sơ để chạy nhanh thì không cho đón/giao
          const required = requiredShipperClass(owned, player.activeVehicle, vehicles);
          requireShipperClassLevel(cfg, required, player.level);
          if (offer.mission === SHIPPER_MISSION.M5 &&
              (required !== SHIPPER_CLASS.MOTO || !player.drivingLicenses.includes(SHIPPER_CLASS_LICENSE.MOTO)))
            throw new BadRequestException("Chuyến của Ông Năm cần Hạng Máy và bằng A1");
          if (offer.mission && offer.mission < SHIPPER_MISSION.M5 && required !== SHIPPER_CLASS.BIKE)
            throw new BadRequestException("Đơn nhập môn này phải chạy bằng xe đạp");
          const blocked = shipperVehicleBlocked(profile.vehicleClass, required, player.drivingLicenses);
          if (blocked) throw new BadRequestException(blocked);
          const incident = order.status === RETURNING || +now < +order.deadlineAt
            ? await syncShipperIncident(tx, this.config, order, offer, now, cfg, player.level, required, vehicles[player.activeVehicle ?? ""])
            : null;
          if (action === INCIDENT && incidentAction)
            return respondToShipperIncident(tx, this.config, this.redis, order, offer, incident, incidentAction, key, now, cfg, player.activeVehicle);
          if (blocksShipperIncident(incident))
            throw new ConflictException("Hãy xử lý tình huống trong Crab trước.");
          const waypoint = incident?.phase === IP.DETOUR ? incident.route?.poi ?? null : null;
          if (action === ARRIVE && (
            (expectedArrival && (order.status !== expectedArrival.status || waypoint !== expectedArrival.waypoint)) ||
            (!waypoint && (order.status === AT_PICKUP || order.status === AT_DROPOFF))
          )) return { orderId };
          if (incident?.phase === IP.DETOUR && incident.route) {
            if (action !== ARRIVE) throw new ConflictException("Hãy xác nhận dừng ở điểm ghé thêm trước.");
            await assertStopped(this.redis, playerId, orderId, incident.route.poi, order.pickedUpAt ?? order.acceptedAt, at, cfg);
            await tx.shipperOrder.update({ where: { id: orderId }, data: { incident: { ...incident, phase: IP.DONE } } });
            return { orderId };
          }
          if (action === DELIVER && !order.pickedUpAt)
            throw new ConflictException("Bạn chưa đón hàng hoặc khách");
          if (action === PICKUP && order.pickedUpAt) return { orderId };
          const returning = order.status === RETURNING;
          const atDropoff = !!order.pickedUpAt && !returning;
          let fulfillment: ShipperAction = action;
          let handoff = order.handoff == null ? null : ShipperHandoffStateSchema.parse(order.handoff);
          if (action === HANDOFF) {
            if (!handoff || order.status !== (atDropoff ? AT_DROPOFF : AT_PICKUP) || !gesture)
              throw new ConflictException("Hãy xác nhận đã dừng tại điểm giao nhận trước.");
            const next = advanceShipperHandoff(handoff, offer, atDropoff, gesture, at?.getTime() ?? Date.now());
            if ("error" in next) throw new BadRequestException(next.error);
            await assertShipperHandoffPosition(this.redis, playerId, orderId, offer, atDropoff, at, cfg,
              player.activeVehicle, { handoff, since: order.pickedUpAt ?? order.acceptedAt });
            handoff = { ...next.state, lastStep: gesture.step };
            await tx.shipperOrder.update({ where: { id: orderId }, data: { handoff } });
            if (!next.finish) return { orderId };
            fulfillment = atDropoff ? DELIVER : PICKUP;
          } else {
            if (handoff && !returning && (action === PICKUP || action === DELIVER))
              throw new ConflictException("Hoàn thành các thao tác giao nhận trong Crab.");
            const parking = shipperPassengerDropoff(offer, atDropoff) ??
              (handoff ? shipperDeliveryParking(offer, atDropoff) : undefined);
            if (handoff && (parking || shipperNeedsCurb(offer))) {
              const vehicle = (await getCityVisit(this.redis, playerId))?.vehicle;
              if (!vehicle || vehicle !== player.activeVehicle)
                throw new BadRequestException("Hãy ngồi trên xe đang chọn và dừng đúng điểm trước khi xác nhận.");
            }
            await assertStopped(
              this.redis, playerId, orderId, atDropoff ? offer.dropoffPoi : offer.pickupPoi,
              order.pickedUpAt ?? order.acceptedAt, at, cfg, parking,
              handoff?.car ? player.activeVehicle ?? undefined : undefined,
              atDropoff ? offer.parcelStops?.dropoff : offer.parcelStops?.pickup,
            );
          }
          const arrivedAt = at ?? new Date();
          if (+arrivedAt >= shipperOrderExpiresAt(order)) {
            const refusal = await expireShipperOrder(tx, order, arrivedAt, key);
            if (refusal) return refusal;
            await tx.shipperProfile.update({ where: { playerId }, data: { boardExpiresAt: null } });
            return ORDER_EXPIRED;
          }
          if (atDropoff && order.status !== AT_DROPOFF && +arrivedAt >= +order.deadlineAt)
            return refuseLateShipperOrder(tx, order, offer, arrivedAt, key);
          if (!returning) {
            const arrivalStatus = atDropoff ? AT_DROPOFF : AT_PICKUP;
            if (order.status !== arrivalStatus) {
              const wait = !atDropoff && handoff?.readyAt === null &&
                (offer.kind === SHIPPER_CAR_KIND.GROUP ? handoff.car?.seconds
                  : handoff.full && offer.kind === SHIPPER_KIND.FOOD ? handoff.prepSeconds : undefined);
              const prep = wait ? { ...handoff, readyAt: +arrivedAt + wait * 1000 } : undefined;
              await tx.shipperOrder.update({ where: { id: orderId }, data: { status: arrivalStatus, ...(prep && { handoff: prep }) } });
            }
            if (action === ARRIVE) return { orderId };
          }
          if (returning) {
            if (incident?.phase === IP.RETURN && order.endReason === CUSTOMER_NO_SHOW)
              return settleShipperNoShow(tx, this.config, order, offer, incident, key, arrivedAt, cfg);
            await endShipperOrder(tx, order, FAILED);
            return { orderId };
          }
          if (fulfillment === PICKUP) {
            await pickUpMerchantGoods(tx, this.config, playerId, offer);
            await tx.shipperOrder.update({
              where: { id: orderId },
              data: { status: CARRYING, pickedUpAt: arrivedAt },
            });
            return { orderId };
          }
          const parcelDelivery = offer.goodsSource === SHIPPER_GOODS_SOURCE.PARCEL;
          if (parcelDelivery) await completeParcel(tx, orderId, arrivedAt);
          else if (offer.item) {
            const { code, quantity } = offer.item;
            if (offer.goodsSource === SHIPPER_GOODS_SOURCE.GARDEN) {
              await assertGardenGoods(tx, playerId, offer, "giao");
              await removeInventoryItem(tx, playerId, code, quantity);
            } else if (!(await removeShipperCargo(tx, order)).count) {
              throw new ConflictException("Không tìm thấy hàng quán đã giao cho đơn này");
            }
          }
          const firstTrip = !parcelDelivery && !profile.firstTripCompleted && (!offer.mission || offer.mission === SHIPPER_MISSION.M1);
          const bonus = firstTrip
            ? ShipperBoardSchema.shape.firstTripReward.parse(
                order.firstTripReward,
              )
            : { xu: 0, xp: 0, reputation: 0 };
          // Khóa người chơi giữ thứ tự đơn ổn định cho tới khi lưu biên nhận.
          const orderNumber = offer.mission ? 0 : (await completedShipperOrdersToday(tx, playerId, arrivedAt)) + 1;
          const farePct = parcelDelivery ? 1 : shipperFarePct(cfg, orderNumber);
          const dailyXpMilestone = shipperDailyXpMilestone(cfg, orderNumber);
          const fare = offer.rewardXu - offer.goodsXu;
          const { fareXu, platformFeeXu } = shipperFareAndFee(
            shipperLockedFare(fare, order.fareMultiplier, order.fareCapXu ?? Infinity),
            farePct, order.platformFeePct ?? 0,
          );
          const rating = await shipperDeliveryRating(this.redis, order, arrivedAt, parcelDelivery ? 0 : fare, farePct, cfg, handoff, incident);
          const progress = shipperMissionDelivery(profile.missionStep, profile.missionStreak, offer.mission, rating.stars);
          const missionCompleted = progress.step > profile.missionStep ? offer.mission : undefined;
          const missionBonus = (missionCompleted ? offer.missionBonus : undefined) ?? { xu: 0, xp: 0 };
          const goodsXu = offer.goodsSource === SHIPPER_GOODS_SOURCE.GARDEN ? offer.goodsXu : 0;
          const bonusXu = parcelDelivery ? 0 : bonus.xu + missionBonus.xu + Math.round((incident?.bonusXu ?? 0) * farePct);
          const reputationGained = offer.reputation + bonus.reputation;
          const payout = { fareXu, goodsXu, tipXu: rating.tipXu, bonusXu, platformFeeXu };
          const wallet = await settleShipperDeliveryLedger(tx, playerId, orderId, payout);
          const { data: energyCfg } = await this.config.get("energy");
          const { player: leveled, xp: xpGained, reputationGained: xpConvertedToReputation } = await grantXp(
            tx,
            playerId,
            offer.xp + bonus.xp + missionBonus.xp,
            energyCfg.needs,
            ...(dailyXpMilestone ? [dailyXpMilestone.xp] : []),
          );
          await changeEnergy(tx, playerId, -cfg.energyPerOrder, energyCfg, arrivedAt, { allowPartialSpend: true });
          await tx.player.update({
            where: { id: playerId },
            data: { reputation: { increment: reputationGained } },
          });
          await tx.shipperProfile.update({
            where: { playerId },
            data: {
              reputation: { increment: reputationGained },
              firstTripCompleted: profile.firstTripCompleted || firstTrip,
              ...(offer.mission && { missionStep: progress.step, missionStreak: progress.streak }),
              completedTotal: { increment: 1 },
              boardExpiresAt: null,
            },
          });
          if (missionCompleted === SHIPPER_MISSION.M3)
            await tx.playerTitle.createMany({ data: [{ playerId, titleCode: SHIPPER_APPRENTICE_TITLE.code }], skipDuplicates: true });
          const careerTier = shipperCareerTier(profile.completedTotal + 1, cfg.tiers);
          if (careerTier > shipperCareerTier(profile.completedTotal, cfg.tiers))
            await grantShipperCareerTitles(tx, playerId, careerTier);
          if (!parcelDelivery) await recordShipperRegularDelivery(tx, this.config, playerId, offer, order.acceptedAt, arrivedAt, cfg);
          const receipt: ShipperDelivery = {
            orderId,
            ...rating,
            fareXu, bonusXu, platformFeeXu,
            rewardXu: goodsXu + fareXu + bonusXu + rating.tipXu - platformFeeXu,
            xpGained,
            ...(xpConvertedToReputation > 0 && { xpConvertedToReputation }),
            ...(dailyXpMilestone && { dailyXpMilestone }),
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
              stars: rating.stars,
              review: rating.review,
              deliveryKey: key,
              deliveryReceipt: receipt,
            },
          });
          if (order.shiftId) {
            await addShipperShiftDelivery(tx, order.shiftId, {
              ...payout, ...shipperTripCost(offer.distanceM, order.fuelMetersPerXu),
              stars: rating.stars, drivingFaults: rating.drivingFaults,
            }, offer.mission ? undefined : nextShipperOfferAt(cfg, arrivedAt));
          }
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

  private settings() {
    return Promise.all([
      this.config.get("shipper"),
      this.config.get("vehicles"),
    ]);
  }

  public profileOp(playerId: string, op: ShipperProfileOp, key: string, vehicleClass?: Exclude<ShipperClass, "BIKE">) {
    return updateShipperProfile(this.prisma, this.config, this.redis, playerId, op, key, vehicleClass);
  }
}
