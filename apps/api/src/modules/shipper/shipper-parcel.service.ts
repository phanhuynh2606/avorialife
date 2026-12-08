import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  SHIPPER_GOODS_SOURCE,
  SHIPPER_PARCEL_STOP,
  ShipperOfferSchema,
  type ShipperOffer,
  type ShipperParcelBoard,
  type ShipperParcelPlace,
  type ShipperParcelRequest,
  type ShipperParcelView,
} from "@avoria/contracts";
import {
  applyLedger,
  lockShipperParcel,
  mailShipperParcel,
  Prisma,
  PrismaClient,
  type ShipperParcel,
} from "@avoria/database";
import { shipperDeadlineSeconds, shipperParcelRoute } from "@avoria/domain";
import {
  DAY_MS,
  getGameDayStart,
  SHIPPER_KIND,
  SHIPPER_VEHICLE_TIER,
  type ShipperConfig,
} from "@avoria/game-config";
import {
  addInventoryItem,
  inventoryRoom,
  type ItemDefInput,
} from "../../common/inventory";
import { lockPlayer } from "../../common/player-state";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { GameConfigService } from "../game-config/game-config.service";
import { getCityVisit } from "./shipper-shift";

type Tx = Prisma.TransactionClient;
export async function parcelOffers(tx: Tx, playerId: string, now: Date) {
  const rows = await tx.shipperParcel.findMany({
    where: {
      senderId: { not: playerId },
      recipientId: { not: playerId },
      orderId: null,
      cancelledAt: null,
      deliveredAt: null,
      offerUntil: { gt: now },
    },
    orderBy: { offerUntil: "asc" },
    take: 20,
    select: { offer: true },
  });
  return rows.map(({ offer }) => ShipperOfferSchema.parse(offer));
}

export async function claimableParcel(
  tx: Tx,
  id: string,
  driverId: string,
  now: Date,
  cfg: ShipperConfig,
) {
  const parcel = await lockShipperParcel(tx, id);
  if (!parcel) return null;
  if (
    parcel.orderId ||
    parcel.cancelledAt ||
    parcel.deliveredAt ||
    parcel.offerUntil <= now
  )
    throw new ConflictException(
      "Đơn gửi quà đã có người nhận hoặc đã hết hạn.",
    );
  if (parcel.senderId === driverId || parcel.recipientId === driverId)
    throw new BadRequestException(
      "Bạn không thể nhận giao quà do mình gửi hoặc nhận.",
    );
  const day = getGameDayStart(now);
  // Khóa tài xế của lệnh nhận đơn giữ bộ đếm nhất quán cho cả cặp trong ngày.
  const count = await tx.shipperParcel.count({
    where: {
      senderId: parcel.senderId,
      order: {
        playerId: driverId,
        acceptedAt: { gte: day, lt: new Date(+day + DAY_MS) },
      },
    },
  });
  if (count >= cfg.parcel.pairDailyLimit)
    throw new ConflictException(
      "Bạn đã nhận đủ số đơn của người gửi này trong hôm nay.",
    );
  return ShipperOfferSchema.parse(parcel.offer);
}

export async function completeParcel(tx: Tx, orderId: string, at: Date) {
  const parcel = await lockShipperParcel(tx, orderId);
  if (
    !parcel ||
    parcel.orderId !== orderId ||
    parcel.cancelledAt ||
    parcel.deliveredAt
  )
    throw new ConflictException("Đơn gửi quà đã được xử lý.");
  await mailShipperParcel(tx, parcel, "courier", at);
}
const itemFilter: Prisma.InventoryItemWhereInput = {
  storageType: "INVENTORY",
  shipperOrderId: null,
  expiresAt: null,
  isEquipped: false,
  metadata: { equals: Prisma.DbNull },
};
const giftableItem: Prisma.ItemDefinitionWhereInput = {
  isTradeable: true,
  type: { in: ["CROP", "FOOD"] },
};

function parcelView(
  parcel: ShipperParcel,
  recipientName: string,
  now = new Date(),
): ShipperParcelView {
  const offer = ShipperOfferSchema.parse(parcel.offer);
  return {
    id: parcel.id,
    itemName: offer.item!.name,
    recipientName,
    fareXu: offer.rewardXu,
    feeXu: parcel.feeXu,
    distanceM: offer.distanceM,
    offerUntil: parcel.offerUntil.toISOString(),
    claimed: !!parcel.orderId,
    canCancel:
      !parcel.orderId &&
      !parcel.cancelledAt &&
      !parcel.deliveredAt &&
      parcel.offerUntil > now,
    cancelled: !!parcel.cancelledAt,
    delivered: !!parcel.deliveredAt,
  };
}

@Injectable()
export class ShipperParcelService {
  constructor(
    private readonly db: PrismaClient,
    private readonly config: GameConfigService,
    private readonly redis: RedisTokenService,
  ) {}

  async board(playerId: string): Promise<ShipperParcelBoard> {
    const {
      data: { parcel },
    } = await this.config.get("shipper");
    const [player, sent] = await Promise.all([
      this.db.player.findUniqueOrThrow({
        where: { id: playerId },
        select: { level: true },
      }),
      this.db.shipperParcel.findMany({
        where: { senderId: playerId },
        include: { recipient: { select: { displayName: true } } },
        orderBy: { offerUntil: "desc" },
        take: 30,
      }),
    ]);
    const eligible = player.level >= parcel.unlockLevel;
    const [items, friends] = eligible
      ? await Promise.all([
          this.db.inventoryItem.findMany({
            where: { ...itemFilter, playerId, itemDefinition: giftableItem },
            distinct: ["itemDefinitionId"],
            select: { itemDefinition: { select: { code: true, name: true } } },
          }),
          this.db.friendship.findMany({
            where: {
              state: "ACCEPTED",
              OR: [{ playerAId: playerId }, { playerBId: playerId }],
            },
            select: {
              playerA: {
                select: {
                  id: true,
                  displayName: true,
                  home: { select: { id: true } },
                },
              },
              playerB: {
                select: {
                  id: true,
                  displayName: true,
                  home: { select: { id: true } },
                },
              },
            },
          }),
        ])
      : [[], []];
    return {
      unlockLevel: parcel.unlockLevel,
      eligible,
      items: items.map(({ itemDefinition }) => itemDefinition),
      friends: friends.flatMap(({ playerA, playerB }) => {
        const friend = playerA.id === playerId ? playerB : playerA;
        return friend.home ? [{ id: friend.id, name: friend.displayName }] : [];
      }),
      sent: sent.map((row) => parcelView(row, row.recipient.displayName)),
    };
  }

  async quote(playerId: string, request: ShipperParcelRequest) {
    const [{ data: cfg }, { data: vehicles }] = await Promise.all([
      this.config.get("shipper"),
      this.config.get("vehicles"),
    ]);
    const player = await this.db.player.findUniqueOrThrow({
      where: { id: playerId },
      select: { level: true },
    });
    const { fareXu, feeXu, distanceM } = await this.prepare(
      this.db,
      playerId,
      player.level,
      request,
      cfg,
      vehicles[SHIPPER_VEHICLE_TIER.MOTORBIKE]!.speed,
    );
    return { fareXu, feeXu, distanceM };
  }

  async place(
    playerId: string,
    request: ShipperParcelPlace,
    key: string,
    at?: Date,
  ) {
    const [{ data: cfg }, { data: vehicles }] = await Promise.all([
      this.config.get("shipper"),
      this.config.get("vehicles"),
    ]);
    return this.db.$transaction(async (tx) => {
      const { level } = await lockPlayer(tx, playerId);
      const prior = await tx.shipperParcel.findUnique({
        where: { senderId_requestKey: { senderId: playerId, requestKey: key } },
        include: { recipient: { select: { displayName: true } } },
      });
      if (prior) return parcelView(prior, prior.recipient.displayName);
      const prepared = await this.prepare(
        tx,
        playerId,
        level,
        request,
        cfg,
        vehicles[SHIPPER_VEHICLE_TIER.MOTORBIKE]!.speed,
      );
      const {
        stack,
        recipient,
        pickup,
        dropoff,
        distanceM,
        fareXu,
        feeXu,
        botTravelMs,
      } = prepared;
      if (fareXu + feeXu > request.maxTotalXu)
        throw new ConflictException(
          "Cước đã đổi. Hãy xem lại giá trước khi đặt.",
        );
      const kind =
        stack.itemDefinition.type === "FOOD"
          ? SHIPPER_KIND.FOOD
          : SHIPPER_KIND.AGRI;
      const speeds = Object.values(vehicles)
        .filter(({ kind }) => kind === SHIPPER_VEHICLE_TIER.BICYCLE)
        .map(({ speed }) => speed);
      if (!speeds.length)
        throw new BadRequestException("Crab chưa có xe phù hợp để giao quà.");
      const { code, name, type, isTradeable } = stack.itemDefinition;
      const item = { code, name, type, isTradeable, quantity: 1 };
      const offer = {
        id: crypto.randomUUID(),
        kind,
        pickupPoi: SHIPPER_PARCEL_STOP.PICKUP,
        dropoffPoi: SHIPPER_PARCEL_STOP.DROPOFF,
        parcelStops: { pickup, dropoff: { ...dropoff } },
        minVehicleTier: SHIPPER_VEHICLE_TIER.BICYCLE,
        distanceM,
        durationSeconds: shipperDeadlineSeconds(
          distanceM,
          Math.min(...speeds),
          cfg.rules[kind],
          cfg.timeMultiplier,
        ),
        goodsSource: SHIPPER_GOODS_SOURCE.PARCEL,
        item: { code, name, quantity: item.quantity },
        rewardXu: fareXu,
        xp: cfg.normal.xp,
        reputation: cfg.normal.reputation,
        goodsXu: 0,
        vip: false,
      } satisfies ShipperOffer;
      const now = at ?? new Date();
      const offerUntil = new Date(+now + cfg.parcel.offerSeconds * 1000);
      await applyLedger(
        tx,
        playerId,
        [{ currency: "GOLD", delta: -BigInt(fareXu + feeXu) }],
        "SHIPPER_PARCEL_CHARGE",
        { type: "shipper-parcel", id: offer.id },
        `shipper-parcel:charge:${offer.id}`,
      );
      if (stack.quantity === item.quantity)
        await tx.inventoryItem.delete({ where: { id: stack.id } });
      else
        await tx.inventoryItem.update({
          where: { id: stack.id },
          data: { quantity: { decrement: item.quantity } },
        });
      const parcel = await tx.shipperParcel.create({
        data: {
          id: offer.id,
          senderId: playerId,
          recipientId: recipient.id,
          requestKey: key,
          offer,
          item,
          feeXu,
          offerUntil,
          botTravelMs,
          botDueAt: new Date(+offerUntil + botTravelMs),
        },
      });
      return parcelView(parcel, recipient.displayName, now);
    });
  }

  async cancel(playerId: string, id: string, at?: Date) {
    const { data: inv } = await this.config.get("inventory");
    return this.db.$transaction(async (tx) => {
      await lockPlayer(tx, playerId);
      const parcel = await lockShipperParcel(tx, id);
      if (parcel?.senderId !== playerId)
        throw new NotFoundException("Không tìm thấy đơn gửi quà.");
      if (parcel.cancelledAt) return { id };
      const now = at ?? new Date();
      if (parcel.orderId || parcel.deliveredAt || parcel.offerUntil <= now)
        throw new ConflictException("Crab đã nhận đơn. Bạn không thể hủy nữa.");
      const { rewardXu } = ShipperOfferSchema.parse(parcel.offer);
      await applyLedger(
        tx,
        playerId,
        [{ currency: "GOLD", delta: BigInt(rewardXu) }],
        "SHIPPER_PARCEL_REFUND",
        { type: "shipper-parcel", id },
        `shipper-parcel:refund:${id}`,
      );
      const item = parcel.item as unknown as ItemDefInput & {
        quantity: number;
      };
      if (
        (await inventoryRoom(tx, playerId, item.code, inv)) >= item.quantity
      ) {
        await addInventoryItem(tx, playerId, item, item.quantity, inv);
        await tx.shipperParcel.update({
          where: { id },
          data: { cancelledAt: now },
        });
      } else {
        await mailShipperParcel(tx, parcel, "refund", now);
      }
      return { id };
    });
  }

  private async prepare(
    tx: Tx,
    playerId: string,
    level: number,
    request: ShipperParcelRequest,
    cfg: ShipperConfig,
    botSpeedMps: number,
  ) {
    if (level < cfg.parcel.unlockLevel)
      throw new BadRequestException(
        `Gửi quà mở ở cấp ${cfg.parcel.unlockLevel}.`,
      );
    const { recipientId, itemCode } = request;
    const [playerAId, playerBId] = [playerId, recipientId].sort();
    const [friendship, recipient, stack, live] = await Promise.all([
      tx.friendship.findUnique({
        where: {
          playerAId_playerBId: { playerAId: playerAId!, playerBId: playerBId! },
        },
      }),
      tx.player.findUnique({
        where: { id: recipientId },
        select: {
          id: true,
          displayName: true,
          home: { select: { id: true } },
        },
      }),
      tx.inventoryItem.findFirst({
        where: {
          ...itemFilter,
          playerId,
          itemDefinition: { ...giftableItem, code: itemCode },
        },
        include: { itemDefinition: true },
      }),
      getCityVisit(this.redis, playerId),
    ]);
    if (
      playerId === recipientId ||
      friendship?.state !== "ACCEPTED" ||
      !recipient?.home
    )
      throw new BadRequestException("Hãy chọn một người bạn đã có nhà vườn.");
    if (!stack)
      throw new BadRequestException(
        "Món này không còn trong túi hoặc không thể gửi tặng.",
      );
    if (
      typeof live?.x !== "number" ||
      typeof live.y !== "number" ||
      !Number.isFinite(live.x) ||
      !Number.isFinite(live.y)
    )
      throw new BadRequestException("Hãy ra ngoài phố để đặt đơn gửi quà.");
    const pickup = { x: live.x, y: live.y };
    const route = shipperParcelRoute(pickup, cfg, botSpeedMps);
    if (!route)
      throw new BadRequestException(
        "Crab chưa tìm được đường tới cổng vườn. Hãy thử ở một vị trí khác.",
      );
    return { ...route, pickup, recipient, stack };
  }
}
