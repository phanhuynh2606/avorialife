import { BadRequestException } from "@nestjs/common";
import { SHIPPER_GOODS_SOURCE, ShipperOfferSchema, type ShipperOffer } from "@avoria/contracts";
import { refuseLateShipperOrder, removeShipperCargo, resetShipperMissionStreak, ShipperEndReason, ShipperOrderStatus, type Prisma, type ShipperOrder } from "@avoria/database";
import { SHIPPER_KIND } from "@avoria/game-config";
import { addInventoryItem, countInventoryItem } from "../../common/inventory";
import type { GameConfigService } from "../game-config/game-config.service";

type Tx = Prisma.TransactionClient;
type RunningOrder = Pick<ShipperOrder, "id" | "playerId" | "offer" | "pickedUpAt">;
const { EXPIRED, CANCELLED, FAILED, RETURNING } = ShipperOrderStatus;

export async function endShipperOrder(
  tx: Tx, order: RunningOrder, status: typeof EXPIRED | typeof CANCELLED | typeof FAILED,
  endReason?: ShipperEndReason,
) {
  if (order.pickedUpAt) await removeShipperCargo(tx, order);
  await tx.shipperOrder.update({ where: { id: order.id }, data: { status, endReason } });
  await resetShipperMissionStreak(tx, order.playerId, order.offer);
}

export async function expireShipperOrder(
  tx: Tx, order: RunningOrder & Pick<ShipperOrder, "status" | "endReason">, now: Date, key?: string,
) {
  if (order.pickedUpAt && order.status !== RETURNING)
    return refuseLateShipperOrder(tx, order, ShipperOfferSchema.parse(order.offer), now, key);
  const refused = order.endReason === ShipperEndReason.CUSTOMER_REFUSED;
  await endShipperOrder(tx, order, refused ? FAILED : EXPIRED,
    refused ? ShipperEndReason.CUSTOMER_REFUSED : ShipperEndReason.DEADLINE_PASSED);
  return undefined;
}

export async function assertGardenGoods(
  tx: Tx,
  playerId: string,
  offer: ShipperOffer,
  action = "nhận",
) {
  if (!offer.item || offer.goodsSource !== SHIPPER_GOODS_SOURCE.GARDEN) return;
  const { code, name, quantity } = offer.item;
  if ((await countInventoryItem(tx, playerId, code)) < quantity)
    throw new BadRequestException(
      `Túi đồ chưa có đủ ${quantity} × ${name}. Hãy chuẩn bị hàng rồi thử ${action} lại.`,
    );
}

export async function pickUpMerchantGoods(
  tx: Tx,
  config: GameConfigService,
  playerId: string,
  offer: ShipperOffer,
) {
  if (!offer.item || offer.goodsSource !== SHIPPER_GOODS_SOURCE.MERCHANT)
    return;
  const { code, name, quantity } = offer.item;
  const [
    { data: inventory },
    { data: crops },
    { data: livestock },
    { data: cooking },
  ] = await Promise.all([
    config.get("inventory"),
    config.get("crops"),
    config.get("livestock"),
    config.get("cooking"),
  ]);
  const crop = Object.values(crops).find((item) => item.productCode === code);
  const product = Object.values(livestock).find(
    (animal) => animal?.product?.code === code,
  )?.product;
  const recipe = Object.values(cooking.recipes).find(
    (item) => item.code === code,
  );
  const type =
    offer.kind === SHIPPER_KIND.FOOD ? "FOOD" : crop ? "CROP" : "MATERIAL";
  await addInventoryItem(
    tx,
    playerId,
    {
      code,
      name,
      type,
      sellPriceGold: crop?.sellXuPerUnit ?? product?.sellXu ?? recipe?.sellXu,
    },
    quantity,
    inventory,
    offer.id,
  );
}
