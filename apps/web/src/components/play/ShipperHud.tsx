"use client";

import {
  ApiRoutes,
  SHIPPER_ACTION,
  SHIPPER_STATUS,
  type ShipperAction,
  type ShipperActive,
  type ShipperBoard,
  type ShipperOffer,
  type ShipperOfferEvent,
} from "@avoria/contracts";
import { POIS } from "@avoria/game-config";
import { useEffect, useState } from "react";
import { usePanelAction } from "../../hooks/use-panel-action";
import { GiCardboardBox } from "../icons";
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

interface ShipperOfferCardProps {
  offer: ShipperOfferEvent | null;
  clockOffset: number;
  onRefresh: () => Promise<void>;
  onOfferAnswered: (orderId: string) => void;
}

interface ShipperGoodsProps {
  item: ShipperOffer["item"];
}

export function ShipperGoods({ item }: ShipperGoodsProps) {
  if (!item) return null;
  return (
    <div>
      Tự chuẩn bị từ túi đồ: <b>{item.quantity} × {item.name}</b>. Hàng được trừ khi giao thành công.
    </div>
  );
}

export function ShipperOfferCard({
  offer,
  clockOffset,
  onRefresh,
  onOfferAnswered,
}: ShipperOfferCardProps) {
  const [now, setNow] = useState(Date.now);
  const { act, busy, error } = usePanelAction(onRefresh, () => undefined);
  useEffect(() => {
    if (!offer) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [offer]);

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

  return (
    <article className="gpn-ocard" aria-label="Lời mời giao hàng">
      <strong>Lời mời giao hàng · {seconds} giây</strong>
      <div className="gpn-oitems">
        {POIS.find((p) => p.code === offer.offer.pickupPoi)?.name} →{" "}
        {POIS.find((p) => p.code === offer.offer.dropoffPoi)?.name}
        <ShipperGoods item={offer.offer.item} />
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
          disabled={busy}
          type="button"
          onClick={() => void respond(SHIPPER_ACTION.ACCEPT, offer.offer.id)}
        >
          Nhận
        </button>
      </div>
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
  onOpen: () => void;
}

export function ShipperHud({ board, onOpen, ...card }: ShipperHudProps) {
  const receiving = !!board?.shift && !board.shift.endedAt;
  const active = board?.active;
  if (!receiving && !active) return null;

  return (
    <aside className={styles.hud} aria-label="Trạng thái Shipper">
      <button className={styles.status} type="button" onClick={onOpen}>
        <GiCardboardBox aria-hidden />
        <span>{active ? shipperStageLabel(active) : "Đang nhận đơn"}</span>
      </button>
      {receiving && !active && (
        <ShipperOfferCard {...card} key={card.offer?.offer.id} />
      )}
    </aside>
  );
}
