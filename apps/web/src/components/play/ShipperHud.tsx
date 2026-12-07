"use client";

import {
  ApiRoutes,
  SHIPPER_ACTION,
  SHIPPER_GOODS_SOURCE,
  SHIPPER_STATUS,
  ShipperDeliverySchema,
  ShipperIncidentReceiptSchema,
  type ShipperAction,
  type ShipperActive,
  type ShipperBoard,
  type ShipperOffer,
  type ShipperOfferEvent,
  type ShipperHandoffInput,
} from "@avoria/contracts";
import type { GameBridge } from "@avoria/game-client/bridge";
import { POIS, SHIPPER_MISSION, SHIPPER_TIRED_MESSAGE } from "@avoria/game-config";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePanelAction } from "../../hooks/use-panel-action";
import { GiCardboardBox } from "../icons";
import type { FarmItem } from "../PlotPanel";
import { ShipperHandoffPanel } from "./ShipperHandoffPanel";
import { ShipperIncidentBubble } from "./ShipperIncidentBubble";
import styles from "./ShipperHud.module.css";

export function shipperStageLabel(active: ShipperActive) {
  switch (active.status) {
    case SHIPPER_STATUS.AT_PICKUP:
      return "Đã dừng tại điểm lấy";
    case SHIPPER_STATUS.AT_DROPOFF:
      return "Đã dừng tại điểm giao";
    case SHIPPER_STATUS.RETURNING:
      return "Đang trả hàng về điểm lấy";
    default:
      return active.pickedUp ? "Đang giao" : "Đang tới điểm lấy";
  }
}

export function shipperOrderLabel({ item, goodsSource, mission }: ShipperOffer) {
  if (mission === SHIPPER_MISSION.M5) return "Chở Ông Năm đi câu";
  if (!item) return "Chở khách";
  const amount = `${item.quantity} × ${item.name}`;
  return goodsSource === SHIPPER_GOODS_SOURCE.GARDEN
    ? `Đơn từ vườn · Cần ${amount} từ túi bạn`
    : "Quán đưa hàng khi bạn tới điểm lấy";
}

export function shipperGoodsShortage(
  { item, goodsSource }: ShipperOffer,
  bag: readonly FarmItem[],
) {
  if (!item || goodsSource !== SHIPPER_GOODS_SOURCE.GARDEN) return null;
  const count = bag.reduce(
    (sum, stack) => (stack.code === item.code ? sum + stack.quantity : sum),
    0,
  );
  return count < item.quantity
    ? `Chưa đủ ${item.quantity} ${item.name} trong túi`
    : null;
}

interface ShipperOfferCardProps {
  offer: ShipperOfferEvent | null;
  tired?: boolean;
  bag: readonly FarmItem[];
  clockOffset: number;
  onRefresh: () => Promise<void>;
  onOfferAnswered: (orderId: string) => void;
}

export function ShipperOfferCard({
  offer,
  tired,
  bag,
  clockOffset,
  onRefresh,
  onOfferAnswered,
}: ShipperOfferCardProps) {
  const [now, setNow] = useState(Date.now);
  const { act, busy, error } = usePanelAction(onRefresh, () => undefined);
  useEffect(() => {
    if (!offer) return;
    void onRefresh().catch(() => undefined);
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [offer, onRefresh]);

  async function respond(action: ShipperAction, orderId: string) {
    if (await act(ApiRoutes.SHIPPER.BASE + "/" + action, { orderId }))
      onOfferAnswered(orderId);
  }

  const seconds = offer
    ? Math.ceil(
        (Date.parse(offer.expiresAt) -
          Math.max(now, Date.parse(offer.serverNow) - clockOffset) -
          clockOffset) /
          1000,
      )
    : 0;
  if (!offer || seconds <= 0) return null;
  const shortage = shipperGoodsShortage(offer.offer, bag);

  return (
    <article className="gpn-ocard" aria-label="Lời mời giao hàng">
      <strong>Lời mời giao hàng · {seconds} giây</strong>
      {offer.offer.customer?.greeting && <p><b>{offer.offer.customer.name} · Khách quen</b><br />{offer.offer.customer.greeting}</p>}
      <div>{shipperOrderLabel(offer.offer)}</div>
      <div className="gpn-oitems">
        {POIS.find((p) => p.code === offer.offer.pickupPoi)?.name} →{" "}
        {POIS.find((p) => p.code === offer.offer.dropoffPoi)?.name}
      </div>
      <div className="gpn-factions">
        <button
          className="gpn-btn sm alt"
          disabled={busy}
          type="button"
          onClick={() => void respond(SHIPPER_ACTION.SKIP, offer.offer.id)}
        >
          Bỏ qua
        </button>
        <button
          className="gpn-btn sm"
          disabled={busy || tired || !!shortage}
          type="button"
          onClick={() => void respond(SHIPPER_ACTION.ACCEPT, offer.offer.id)}
        >
          Nhận
        </button>
      </div>
      {(tired || shortage) && <p className="gpn-obar">{tired ? SHIPPER_TIRED_MESSAGE : shortage}</p>}
      {error && (
        <p className="gpn-err" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}

interface ShipperHudProps extends ShipperOfferCardProps {
  board: ShipperBoard | null;
  bridge: GameBridge;
  onChanged: () => void;
  onToast: (message: string) => void;
  onOpen: () => void;
}

export function ShipperHud({ board, onOpen, bridge, onChanged, onToast, ...card }: ShipperHudProps) {
  const [minimap, setMinimap] = useState<HTMLDivElement | null>(null);
  const receiving = !!board?.shift && !board.shift.endedAt;
  const active = board?.active;
  const { act, busy, error } = usePanelAction(card.onRefresh, onChanged, (result) => {
    const receipt = ShipperDeliverySchema.safeParse(result);
    if (receipt.success) onToast(`Đã giao đơn · +${receipt.data.rewardXu.toLocaleString("vi-VN")} Xu · ${receipt.data.stars ?? 0} sao`);
    const incidentReceipt = ShipperIncidentReceiptSchema.safeParse(result);
    if (incidentReceipt.success) {
      const { compensationXu, retainedMeal } = incidentReceipt.data;
      onToast(`Khách vắng · +${compensationXu.toLocaleString("vi-VN")} Xu${retainedMeal ? ` · Giữ ${retainedMeal}` : ""}`);
    }
  });
  const needsIncident = !!active?.incident?.actions.length;
  const going = active?.status === SHIPPER_STATUS.ACTIVE || active?.status === SHIPPER_STATUS.CARRYING;

  useEffect(() => {
    setMinimap(document.querySelector<HTMLDivElement>(".cm-hud"));
  }, []);

  function submit(input: ShipperHandoffInput) {
    if (active) void act(`${ApiRoutes.SHIPPER.BASE}/${SHIPPER_ACTION.HANDOFF}`, { orderId: active.id, handoff: input });
  }
  if (!receiving && !active) return null;

  const hud = (
    <aside className={styles.hud} aria-label="Trạng thái Shipper" data-shipper-hud>
      <button className={styles.status} type="button" onClick={onOpen}>
        <GiCardboardBox aria-hidden />
        <span>
          {active ? (
            <>
              {shipperStageLabel(active)}
              <br />
              {shipperOrderLabel(active)}
            </>
          ) : (
            "Đang nhận đơn"
          )}
        </span>
      </button>
      {receiving && !active && (
        <ShipperOfferCard {...card} tired={board?.tired} key={card.offer?.offer.id} />
      )}
      {active && !needsIncident && (going || (active.status === SHIPPER_STATUS.RETURNING && active.incident)) && (
        <button className={styles.status} type="button" disabled={busy}
          onClick={() => void act(`${ApiRoutes.SHIPPER.BASE}/${SHIPPER_ACTION.ARRIVE}`, { orderId: active.id })}>
          {active.incident?.waypoint ? "Xác nhận đã dừng ở điểm ghé" :
            active.status === SHIPPER_STATUS.RETURNING ? "Xác nhận hoàn hàng" : "Xác nhận đã dừng"}
        </button>
      )}
      {active?.handoff ? <ShipperHandoffPanel key={active.id} handoff={active.handoff} clockOffset={card.clockOffset}
        busy={busy} bridge={bridge} error={error} onStep={submit} />
        : error && <p className="gpn-err" role="alert">{error}</p>}
      {active?.incident && needsIncident && <ShipperIncidentBubble incident={active.incident} clockOffset={card.clockOffset}
        busy={busy} bridge={bridge}
        onAction={(incident) => void act(`${ApiRoutes.SHIPPER.BASE}/${SHIPPER_ACTION.INCIDENT}`, { orderId: active.id, incident })} />}
      {active?.incident && !needsIncident && <p className={styles.status}>{active.incident.line}</p>}
    </aside>
  );
  return minimap ? createPortal(hud, minimap) : hud;
}
