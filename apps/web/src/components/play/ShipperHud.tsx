"use client";

import {
  ApiRoutes,
  SHIPPER_ACTION,
  SHIPPER_CAR_KIND,
  SHIPPER_GOODS_SOURCE,
  SHIPPER_HANDOFF,
  SHIPPER_STATUS,
  ShipperDeliverySchema,
  ShipperIncidentReceiptSchema,
  ShipperRefusalReceiptSchema,
  SHIPPER_REFUSAL_MESSAGE,
  type ShipperAction,
  type ShipperActive,
  type ShipperBoard,
  type ShipperDelivery,
  type ShipperOffer,
  type ShipperOfferEvent,
  type ShipperHandoffInput,
} from "@avoria/contracts";
import type { GameBridge, GameEvent } from "@avoria/game-client/bridge";
import { formatDistance, POIS, SHIPPER_KIND, SHIPPER_MISSION, SHIPPER_PRACTICE_STEP, SHIPPER_TIRED_MESSAGE } from "@avoria/game-config";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePanelAction } from "../../hooks/use-panel-action";
import { formatShipperClock, shipperClockNow, shipperSecondsLeft } from "../../hooks/use-shipper";
import { GiCardboardBox } from "../icons";
import type { FarmItem } from "../PlotPanel";
import { ShipperHandoffPanel } from "./ShipperHandoffPanel";
import { ShipperIncidentBubble } from "./ShipperIncidentBubble";
import { ShipperDeliveryCard } from "./ShipperEconomy";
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

export function shipperOrderLabel({ item, goodsSource, mission, carOrder, kind }: ShipperOffer) {
  if (mission === SHIPPER_MISSION.M5) return "Chở Ông Năm đi câu";
  if (carOrder) {
    const name = kind === SHIPPER_CAR_KIND.GROUP ? `Chở nhóm ${carOrder.passengers} khách`
      : `Hàng cồng kềnh · ${carOrder.cargo}`;
    return `${name} · ×${carOrder.multiplier.toLocaleString("vi-VN")}`;
  }
  if (!item) return "Chở khách";
  const amount = `${item.quantity} × ${item.name}`;
  if (goodsSource === SHIPPER_GOODS_SOURCE.PARCEL) return `Quà cần giao · ${amount}`;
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
  const [now, setNow] = useState(shipperClockNow);
  const { act, busy, error } = usePanelAction(onRefresh, () => undefined);
  useEffect(() => {
    if (!offer) return;
    void onRefresh().catch(() => undefined);
    const timer = setInterval(() => setNow(shipperClockNow()), 250);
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
  const pickup = POIS.find((p) => p.code === offer.offer.pickupPoi)?.name ?? "Điểm lấy";
  const dropoff = POIS.find((p) => p.code === offer.offer.dropoffPoi)?.name ?? "Điểm giao";
  const description = shipperOrderLabel(offer.offer);

  return (
    <article className={`gpn-ocard ${styles.offer}`} aria-label="Lời mời giao hàng">
      <strong>Lời mời · {seconds} giây</strong>
      <div className={styles.quote}>{offer.fareXu !== undefined && <>Cước dự kiến <b>{offer.fareXu.toLocaleString("vi-VN")} Xu</b> · </>}{formatDistance(offer.offer.distanceM)}</div>
      <div className={styles.route} title={`${pickup} → ${dropoff}`}>
        <span>{pickup}</span><span>→</span><span>{dropoff}</span>
      </div>
      <div className={styles.description} title={description}>{description}</div>
      {offer.offer.customer?.greeting && <p className={styles.greeting}><b>{offer.offer.customer.name} · Khách quen</b><br />{offer.offer.customer.greeting}</p>}
      {(tired || shortage) && <p className="gpn-obar">{tired ? SHIPPER_TIRED_MESSAGE : shortage}</p>}
      {error && <p className="gpn-err" role="alert">{error}</p>}
      <div className={`gpn-factions ${styles.actions}`}>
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
    </article>
  );
}

interface ShipperHudProps extends ShipperOfferCardProps {
  board: ShipperBoard | null;
  bridge: GameBridge;
  arrivalKey: string | null;
  onChanged: () => void;
  onToast: (message: string) => void;
  onOpen: () => void;
}

const M1_COACH = {
  [SHIPPER_HANDOFF.INSPECT]: "Kiểm từng bao rau trước khi nhận.",
  [SHIPPER_HANDOFF.REPLACE]: "Nhờ chủ quán đổi bao bị lỗi.",
  [SHIPPER_HANDOFF.STRAP]: "Chằng thùng vào xe trước khi đi giao.",
  [SHIPPER_HANDOFF.CALL]: "Gọi để khách ra gặp bạn.",
  [SHIPPER_HANDOFF.GIVE]: "Đưa hàng cho khách để hoàn tất chuyến đầu.",
};

const PRACTICE_INSTRUCTION: Record<number, string | undefined> = {
  [SHIPPER_PRACTICE_STEP.MOUNT]: "Lên xe trước tiệm Chú Bảy",
  [SHIPPER_PRACTICE_STEP.DRIVE]: "Lái theo vạch xanh tới cọc tiêu",
  [SHIPPER_PRACTICE_STEP.PARK]: "Dừng hẳn trong vòng xanh {seconds} giây",
  [SHIPPER_PRACTICE_STEP.APP]: "Mở Crab và bật Đang nhận đơn",
  [SHIPPER_PRACTICE_STEP.COMPLETE]: undefined,
};

export function ShipperHud({ board, onOpen, bridge, arrivalKey, onChanged, onToast, ...card }: ShipperHudProps) {
  const [minimap, setMinimap] = useState<HTMLDivElement | null>(null);
  const [legSlot, setLegSlot] = useState<HTMLElement | null>(null);
  const [delivery, setDelivery] = useState<ShipperDelivery | null>(null);
  const [progress, setProgress] = useState<Extract<GameEvent, { type: "shipperArrivalProgress" }> | null>(null);
  const [position, setPosition] = useState<Extract<GameEvent, { type: "cityMove" }> | null>(null);
  // cityMove chỉ phát khi xe nhúc nhích; giữ bản mới nhất để nhận đơn lúc đứng yên vẫn có vị trí cho mũi tên.
  const lastMove = useRef<Extract<GameEvent, { type: "cityMove" }> | null>(null);
  const receiving = !!board?.shift && !board.shift.endedAt;
  const active = board?.active;
  const practice = !active && !receiving && board?.gearIssued ? board.practice : undefined;
  const practiceInstruction = practice && PRACTICE_INSTRUCTION[practice.step]?.replace("{seconds}", String(practice.holdSeconds));
  const { act, busy, error } = usePanelAction(card.onRefresh, onChanged, (result) => {
    if (ShipperRefusalReceiptSchema.safeParse(result).success) onToast(SHIPPER_REFUSAL_MESSAGE);
    const receipt = ShipperDeliverySchema.safeParse(result);
    if (receipt.success) {
      const { rewardXu, stars, dailyXpMilestone } = receipt.data;
      if (stars !== undefined) setDelivery(receipt.data);
      else onToast(`✓ Đã giao đơn · +${rewardXu.toLocaleString("vi-VN")} Xu`);
      if (dailyXpMilestone) onToast(`✓ Đạt mốc ${dailyXpMilestone.orders} đơn hôm nay · +${dailyXpMilestone.xp} XP`);
    }
    const incidentReceipt = ShipperIncidentReceiptSchema.safeParse(result);
    if (incidentReceipt.success) {
      const { compensationXu, retainedMeal } = incidentReceipt.data;
      onToast(`Khách vắng · +${compensationXu.toLocaleString("vi-VN")} Xu${retainedMeal ? ` · Giữ ${retainedMeal}` : ""}`);
    }
  });
  const needsIncident = !!active?.incident?.actions.length;
  const arrival = active?.arrival;
  const atPickup = active?.status === SHIPPER_STATUS.AT_PICKUP;
  const atDropoff = active?.status === SHIPPER_STATUS.AT_DROPOFF;
  const passenger = active?.kind === SHIPPER_KIND.PASSENGER;
  const door = active?.handoff?.door;
  const doorPoint = door ? POIS.find((poi) => poi.code === active.dropoffPoi)?.at : undefined;
  const doorDistance = doorPoint && position ? Math.hypot(position.x - doorPoint.x, position.y - doorPoint.y) : undefined;
  const doorReady = doorDistance !== undefined && !position?.riding && doorDistance <= (active?.handoff?.doorRadius ?? 0);
  const sampledDistance = progress?.key === arrivalKey ? progress?.distance : undefined;
  const distance = sampledDistance ?? (arrival && position ? Math.hypot(position.x - arrival.x, position.y - arrival.y) : undefined);
  const atRing = arrival && distance !== undefined && distance <= arrival.radius;
  const step = active?.handoff?.actions[0];
  const readyAt = step === SHIPPER_HANDOFF.CAR_READY ? active?.handoff?.readyAt : undefined;
  const readyOrderId = readyAt ? active?.id : undefined;
  const carInstruction = active?.kind === SHIPPER_CAR_KIND.GROUP
    ? atPickup ? "Chờ nhóm khách lên xe" : "Trả nhóm khách"
    : atPickup ? "Chất hàng lên ô tô" : "Dỡ hàng khỏi ô tô";
  const coach = active?.mission === SHIPPER_MISSION.M1
    ? Object.entries(M1_COACH).find(([action]) => action === step)?.[1]
    : undefined;
  const instruction = needsIncident ? "Xử lý tình huống của chuyến" : arrival
    ? atRing ? (arrival.requiresVehicle && position && !position.riding
      ? "Lên xe để xác nhận điểm dừng"
      : `Dừng hẳn xe trong vòng xanh ${arrival.holdSeconds} giây`)
      : `Chạy tới vòng xanh ở ${POIS.find((poi) => poi.code === arrival.poi)?.name ?? arrival.poi}`
    : door && !doorReady ? "Xuống xe, mang hàng tới cửa"
      : active?.handoff?.carProgress ? carInstruction
      : coach ?? (atPickup ? (passenger ? "Đưa mũ cho khách" : "Nhận hàng từ quán")
        : atDropoff ? (passenger ? "Thu mũ của khách" : "Đưa hàng cho khách") : "Đang nhận đơn");

  useEffect(() => {
    setMinimap(document.querySelector<HTMLDivElement>(".cm-hud"));
    setLegSlot(document.getElementById("shipper-leg"));
  }, []);
  useEffect(() => bridge.onEvent((event) => {
    if (event.type === "shipperArrivalProgress") setProgress(event);
    if (event.type !== "cityMove") return;
    lastMove.current = event;
    if (active?.id) setPosition(event);
  }), [bridge, active?.id]);
  useEffect(() => {
    if (active?.id && lastMove.current) setPosition(lastMove.current);
  }, [active?.id]);

  function submit(input: ShipperHandoffInput) {
    if (active) void act(`${ApiRoutes.SHIPPER.BASE}/${SHIPPER_ACTION.HANDOFF}`, { orderId: active.id, handoff: input });
  }
  const confirmCarHandoff = useEffectEvent((orderId: string) => {
    if (active?.id === orderId && step === SHIPPER_HANDOFF.CAR_READY && !needsIncident && !busy && position?.riding)
      submit({ step: SHIPPER_HANDOFF.CAR_READY });
  });
  useEffect(() => {
    if (!readyAt || !readyOrderId) return;
    let retry: ReturnType<typeof setInterval> | undefined;
    const timer = setTimeout(() => {
      confirmCarHandoff(readyOrderId);
      retry = setInterval(() => confirmCarHandoff(readyOrderId), 1500);
    }, Math.max(0, readyAt - card.clockOffset - shipperClockNow()) + 500);
    return () => { clearTimeout(timer); clearInterval(retry); };
  }, [card.clockOffset, readyAt, readyOrderId]);
  const legTarget = arrival ?? doorPoint;
  // Cùng quy ước với mũi tên CityPoiNav: 0° là thẳng phía trước mặt người chơi.
  const legArrow = legTarget && position
    ? (Math.atan2(legTarget.x - position.x, -(legTarget.y - position.y)) + position.heading) * 180 / Math.PI
    : undefined;
  const leg = active && <ShipperLeg active={active} distance={arrival ? distance : door ? doorDistance : 0}
    arrow={legArrow} clockOffset={card.clockOffset} onOpen={onOpen} />;
  const hud = (receiving || active || practiceInstruction) && (
    <aside className={`${styles.hud} ${active ? styles.active : ""}`} aria-label="Trạng thái Shipper" data-shipper-hud>
      {!legSlot && leg}
      <button className={styles.status} type="button" onClick={onOpen}>
        <GiCardboardBox aria-hidden />
        <span>{practiceInstruction ?? instruction}</span>
      </button>
      {receiving && !active && (
        <ShipperOfferCard {...card} tired={board?.tired} key={card.offer?.offer.id} />
      )}
      {active && !active.handoffEnabled && !needsIncident && (atPickup || atDropoff) && (
        <button className={styles.status} type="button" disabled={busy}
          onClick={() => void act(`${ApiRoutes.SHIPPER.BASE}/${atDropoff ? SHIPPER_ACTION.DELIVER : SHIPPER_ACTION.PICKUP}`, { orderId: active.id })}>
          {atDropoff ? "Hoàn thành giao" : "Nhận hàng"}
        </button>
      )}
      {active?.incident && needsIncident ? (
        <ShipperIncidentBubble incident={active.incident} clockOffset={card.clockOffset}
          busy={busy} error={error} bridge={bridge}
          onAction={(incident) => void act(`${ApiRoutes.SHIPPER.BASE}/${SHIPPER_ACTION.INCIDENT}`, { orderId: active.id, incident })} />
      ) : active?.handoff ? (
        <ShipperHandoffPanel key={active.id} handoff={active.handoff} clockOffset={card.clockOffset}
          busy={busy || (!!door && !doorReady)} bridge={bridge} error={error} onStep={submit} />
      ) : error && <p className="gpn-err" role="alert">{error}</p>}
      {active?.incident && !needsIncident && <p className={styles.status}>{active.incident.line}</p>}
    </aside>
  );
  return <>
    {legSlot && leg && createPortal(leg, legSlot)}
    {hud && (minimap ? createPortal(hud, minimap) : hud)}
    {delivery && createPortal(<ShipperDeliveryCard delivery={delivery} onClose={() => setDelivery(null)} />, document.body)}
  </>;
}

function ShipperLeg({ active, distance, arrow, clockOffset, onOpen }: {
  active: ShipperActive;
  distance: number | undefined;
  arrow: number | undefined;
  clockOffset: number;
  onOpen: () => void;
}) {
  const [now, setNow] = useState(shipperClockNow);
  useEffect(() => {
    const timer = setInterval(() => setNow(shipperClockNow()), 250);
    return () => clearInterval(timer);
  }, []);
  const seconds = shipperSecondsLeft(active.deadlineAt, now + clockOffset);
  const stage = active.status === SHIPPER_STATUS.RETURNING ? "Trả hàng"
    : active.kind === SHIPPER_CAR_KIND.GROUP ? active.pickedUp ? "Trả nhóm khách" : "Đón nhóm khách"
      : active.pickedUp ? "Giao hàng" : "Lấy hàng";
  return (
    <button className={`${styles.status} ${styles.leg}`} type="button" onClick={onOpen} data-shipper-leg>
      <strong>
        {arrow !== undefined && <i className={styles.arrow} style={{ transform: `rotate(${arrow}deg)` }} aria-hidden />}
        {stage}
        <small className={styles.more}>Chi tiết ›</small>
      </strong>
      <span>{distance === undefined ? "Đang đo" : `Còn ${formatDistance(distance)}`}</span>
      <span className="num">{seconds ? `Hạn ${formatShipperClock(seconds)}` : "Đã hết hạn"}</span>
    </button>
  );
}
