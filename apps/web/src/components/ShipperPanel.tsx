"use client";

import {
  ApiRoutes,
  SHIPPER_ACTION,
  SHIPPER_STATUS,
  ShipperDeliverySchema,
  ShipperIncidentReceiptSchema,
  type ShipperAction,
  type ShipperBoard,
  type ShipperDelivery,
  type ShipperOffer,
  type ShipperOfferEvent,
} from "@avoria/contracts";
import {
  AUDIO_CONFIG,
  LICENSE_CENTER_POI,
  POIS,
  SHIPPER_CLASS,
  SHIPPER_CLASS_LICENSE,
  SHIPPER_GEAR_DIALOGUE,
  SHIPPER_GEAR_POI,
  SHIPPER_KIND,
  SHIPPER_MISSION,
  SHIPPER_MISSION_CONTENT,
  SHIPPER_MISSION_STREAK,
  SHIPPER_ORANGE_BOX,
  SHIPPER_PRACTICE_STEP,
  SHIPPER_REGISTER_POI,
  SHIPPER_REGISTER_DIALOGUE,
  SHIPPER_TUTORIAL_STEPS,
  SHIPPER_TIRED_MESSAGE,
  SHIPPER_VEHICLE_TIER,
} from "@avoria/game-config";
import { useEffect, useState } from "react";
import { usePanelAction } from "../hooks/use-panel-action";
import { playSound } from "@avoria/game-client/audio";
import { GiCar, GiCardboardBox, GiCrown, Icon } from "./icons";
import type { FarmItem } from "./PlotPanel";
import { AlertDialog, GamePanel, Segmented, Switch } from "./ui";
import { ShipperOfferCard, shipperGoodsShortage, shipperOrderLabel, shipperStageLabel } from "./play/ShipperHud";
import { ShipperRegistration } from "./play/ShipperRegistration";
import { ShipperHandoffPanel } from "./play/ShipperHandoffPanel";
import { ShipperIncidentBubble } from "./play/ShipperIncidentBubble";
import { ShipperDemand, ShipperShiftSummary } from "./play/ShipperEconomy";
import { ShipperCareer, ShipperLeaderboard } from "./play/ShipperCareer";

interface ShipperPanelProps {
  board: ShipperBoard | null;
  clockOffset: number;
  offer: ShipperOfferEvent | null;
  bag: readonly FarmItem[];
  onOfferAnswered: (orderId: string) => void;
  loadError: string;
  inCity: boolean;
  level: number;
  embedded?: boolean;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onChanged: () => void;
  onNavigate: (code: string) => void;
  onToast: (text: string) => void;
}

const TITLE = {
  [SHIPPER_KIND.AGRI]: "Giao nông sản",
  [SHIPPER_KIND.FOOD]: "Giao đồ ăn",
  [SHIPPER_KIND.PASSENGER]: "Chở khách",
};
const { ACCEPT, PICKUP, DELIVER, CANCEL, ARRIVE } = SHIPPER_ACTION;
const poiName = (code: string) =>
  POIS.find((poi) => poi.code === code)?.name ?? code;
const formatXu = (xu: number) => xu.toLocaleString("vi-VN");
const remaining = (until: string | null | undefined, now: number) =>
  until ? Math.max(0, Math.ceil((Date.parse(until) - now) / 1000)) : 0;
const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const CLASS_NAME = {
  [SHIPPER_CLASS.BIKE]: "Hạng Đạp",
  [SHIPPER_CLASS.MOTO]: "Hạng Máy",
  [SHIPPER_CLASS.CAR]: "Hạng Ô tô",
};
const CLASS_ORDER = Object.values(SHIPPER_CLASS);
const CRAB_TABS = ["Đơn và ca", "Hồ sơ", "BXH"] as const;

export function ShipperPanel({
  board,
  clockOffset,
  offer,
  bag,
  onOfferAnswered,
  loadError,
  inCity,
  level,
  embedded = false,
  onClose,
  onRefresh,
  onChanged,
  onNavigate,
  onToast,
}: ShipperPanelProps) {
  const [now, setNow] = useState(Date.now);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [delivery, setDelivery] = useState<ShipperDelivery | null>(null);
  const [tab, setTab] = useState<(typeof CRAB_TABS)[number]>(CRAB_TABS[0]);
  const { busy, error, act } = usePanelAction(
    onRefresh,
    onChanged,
    (result) => {
      const compensation = ShipperIncidentReceiptSchema.safeParse(result);
      if (compensation.success) {
        const { compensationXu, bonusXu, retainedMeal } = compensation.data;
        onToast(`Khách vắng · +${formatXu(compensationXu + (bonusXu ?? 0))} Xu${retainedMeal ? ` · Giữ ${retainedMeal}` : ""}`);
      }
      const receipt = ShipperDeliverySchema.safeParse(result);
      if (receipt.success) {
        const { rewardXu, xpGained, firstTrip } = receipt.data;
        playSound("ship_done");
        if (receipt.data.stars !== undefined) setDelivery(receipt.data);
        else onToast(
          `${firstTrip ? "Hoàn thành chuyến đầu tiên" : "Đã giao đơn"} · +${formatXu(rewardXu)} Xu · +${xpGained} XP`,
        );
      }
    },
  );
  const active = board?.active;
  const serverNow = now + clockOffset;
  const timeLeft = remaining(active?.deadlineAt, serverNow);
  const promisedTimeLeft = remaining(active?.promisedAt, serverNow);
  useEffect(() => { if (active) playSound("ship_new_order"); }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (timeLeft === AUDIO_CONFIG.shipperWarnSeconds) playSound("ship_timeout"); }, [timeLeft]);
  const cooldown = remaining(board?.cooldownUntil, serverNow);
  const returning = active?.status === SHIPPER_STATUS.RETURNING;
  const arrived = active?.status === SHIPPER_STATUS.AT_PICKUP || active?.status === SHIPPER_STATUS.AT_DROPOFF;
  const to = active && (active.pickedUp && !returning ? active.incident?.waypoint ?? active.dropoffPoi : active.pickupPoi);
  const needsIncident = !!active?.incident?.actions.length;
  const receiving = !!board?.shift && !board.shift.endedAt;
  const setReceiving = (next: boolean) => {
    if (busy) return;
    if (!next && active) setConfirmEnd(true);
    else void act(ApiRoutes.SHIPPER.BASE + "/" + ApiRoutes.SHIPPER.SHIFT, { receiving: next });
  };

  function command(action: ShipperAction, id: string) {
    return act(`${ApiRoutes.SHIPPER.BASE}/${action}`, { orderId: id });
  }
  const profileOp = (op: string, body: object = {}) =>
    act(`${ApiRoutes.SHIPPER.BASE}/profile/${op}`, body);
  const advancedLevel = board?.advancedUnlockLevel ?? board?.unlockLevel;
  const classLevelLocked = board && board.requiredClass !== SHIPPER_CLASS.BIKE &&
    advancedLevel !== undefined && level < advancedLevel;
  const nextClass = board?.vehicleClass === SHIPPER_CLASS.BIKE ? SHIPPER_CLASS.MOTO
    : board?.vehicleClass === SHIPPER_CLASS.MOTO ? SHIPPER_CLASS.CAR : null;
  const practice = board?.gearIssued && !active ? board.practice : undefined;
  const onboarding = board?.onboarding;
  const mission = onboarding?.mission;
  const apprentice = mission !== undefined && mission < SHIPPER_MISSION.M5;
  const missionContent = mission === undefined ? undefined : SHIPPER_MISSION_CONTENT[mission - SHIPPER_MISSION.M1];
  const profileStep =
    board && !active
      ? !board.registered
        ? "register"
        : !board.unlocked
          ? null
          : !board.gearIssued
            ? "gear"
            : board.paused
              ? "resume"
              : classLevelLocked
                ? "classLevel"
                : CLASS_ORDER.indexOf(board.requiredClass) >
                    CLASS_ORDER.indexOf(board.vehicleClass)
                  ? "class"
                  : null
      : null;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (delivery) {
    const close = () => setDelivery(null);
    return (
      <GamePanel
        embedded={embedded}
        title={delivery.firstTrip ? "Hoàn thành chuyến đầu" : "Đã giao đơn"}
        icon={<GiCardboardBox />}
        onClose={close}
        size="sm"
        footer={<button type="button" className="gpn-btn" onClick={close}>Về bảng đơn</button>}
      >
        <div className="gpn-section" role="status">
          <h3>{delivery.stars}/5 sao</h3>
          <p>“{delivery.review}”</p>
          <p>Tiền boa <b>{formatXu(delivery.tipXu ?? 0)} Xu</b></p>
          {!!delivery.bonusXu && <p>Thưởng <b>{formatXu(delivery.bonusXu)} Xu</b></p>}
          {!!delivery.platformFeeXu && <p>Phí Crab <b>{formatXu(delivery.platformFeeXu)} Xu</b></p>}
          <p>Tổng nhận <b>{formatXu(delivery.rewardXu)} Xu</b> · +{delivery.xpGained} XP</p>
        </div>
      </GamePanel>
    );
  }

  const confirmation = confirmEnd && (
    <AlertDialog
      embedded={embedded}
      title="Kết ca Crab?"
      message="Bạn vẫn cần hoàn thành hoặc hủy đơn đang chạy."
      cancel="Tiếp tục ca"
      action="Kết ca"
      onCancel={() => setConfirmEnd(false)}
      onAction={() => {
        setConfirmEnd(false);
        void act(ApiRoutes.SHIPPER.BASE + "/" + ApiRoutes.SHIPPER.SHIFT, { receiving: false });
      }}
    />
  );
  if (embedded && confirmation) return confirmation;

  return (
    <>
    <GamePanel
      title="Crab"
      embedded={embedded}
      icon={<Icon.crab />}
      onClose={onClose}
      size="lg"
      footer={
        board &&
        (board.unlocked || active) && (
          <div className="gpn-obar">
            Hôm nay <b>{board.completedToday} đơn</b> · Cước đang nhận:{" "}
            <b>{Math.round(board.farePct * 100)}%</b> · Làm mới lúc 00:00 giờ
            Việt Nam
          </div>
        )
      }
    >
      <Segmented label="Ứng dụng Crab" value={tab} options={CRAB_TABS} onChange={setTab} />
      {((!active && error) || loadError) && (
        <div className="gpn-err" role="alert">
          {(!active && error) || loadError}{" "}
          {loadError && (
            <button
              className="gpn-btn sm alt"
              type="button"
              onClick={() => void onRefresh().catch(() => undefined)}
            >
              Tải lại
            </button>
          )}
        </div>
      )}
      {tab === "Hồ sơ" && <ShipperCareer board={board} />}
      {tab === "BXH" && <ShipperLeaderboard />}
      {tab === "Đơn và ca" && <>
      {board?.registered && (
        <div className="gpn-section" aria-label="Đánh giá hồ sơ Shipper">
          <span className="shipper-profile-stamp">Đã đăng ký</span>
          <p>Hạng hiện tại · <b>{CLASS_NAME[board.vehicleClass]}</b></p>
          {nextClass && (
            <p>
              Nâng lên {CLASS_NAME[nextClass]} từ cấp {advancedLevel}, cần bằng{" "}
              {SHIPPER_CLASS_LICENSE[nextClass]} và {formatXu(board.rankUpFeeXu[nextClass])} Xu.
            </p>
          )}
          {nextClass && !active && !apprentice && advancedLevel !== undefined && level >= advancedLevel && profileStep !== "class" && (
            <div className="gpn-factions">
              {board.licenses.includes(SHIPPER_CLASS_LICENSE[nextClass]) ? (
                <button className="gpn-btn sm" type="button" disabled={busy}
                  onClick={() => void profileOp("rank", { vehicleClass: nextClass })}>
                  Nâng lên {CLASS_NAME[nextClass]}
                </button>
              ) : (
                <button className="gpn-btn sm" type="button" onClick={() => onNavigate(LICENSE_CENTER_POI.code)}>
                  Dẫn đường đi thi bằng {SHIPPER_CLASS_LICENSE[nextClass]}
                </button>
              )}
              <button className="gpn-btn sm alt" type="button" onClick={() => onNavigate(SHIPPER_REGISTER_POI)}>
                Dẫn đường tới Văn phòng Phường
              </button>
            </div>
          )}
          <p>
            Sao trung bình <b>{board.averageRating === null ? "Chưa có đánh giá" : `${formatXu(board.averageRating)}/5`}</b>
          </p>
        </div>
      )}
      {!board && !loadError && (
        <div className="gpn-empty">Đang tải bảng đơn Shipper…</div>
      )}
      {board && !board.unlocked && !active && profileStep !== "register" && (
        <div className="gpn-empty">
          {level < board.unlockLevel
            ? `Shipper mở ở cấp ${board.unlockLevel} và cần sở hữu ít nhất một xe.`
            : `Hãy ghé ${poiName(SHIPPER_GEAR_POI)} nhận xe đạp miễn phí hoặc chọn mua xe khác.`}
        </div>
      )}
      {board && profileStep === "register" && (
        <div className="gpn-section" aria-label="Hồ sơ đăng ký nghề Shipper">
          <ShipperRegistration
            level={level}
            unlockLevel={board.unlockLevel}
            hasVehicle={board.hasVehicle}
            feeXu={board.registrationFeeXu}
            busy={busy}
            onRegister={() => void profileOp("register")}
            onNavigate={() => onNavigate(SHIPPER_REGISTER_POI)}
          />
        </div>
      )}
      {board && profileStep && profileStep !== "register" && (
        <div className="gpn-section" aria-label="Hồ sơ nghề Shipper">
          {profileStep === "gear" && (
            <>
              {[...SHIPPER_REGISTER_DIALOGUE.slice(4), ...SHIPPER_GEAR_DIALOGUE].map(({ speaker, text }) => (
                <p key={text}><b>{speaker}</b> · {text}</p>
              ))}
            </>
          )}
          {profileStep === "resume" && <p>Bạn đang tạm nghỉ nghề Shipper.</p>}
          {profileStep === "classLevel" && (
            <p>{CLASS_NAME[board.requiredClass]} mở ở cấp {advancedLevel}. Hãy chọn xe đạp để nhận đơn hạng Đạp.</p>
          )}
          {profileStep === "class" && (
            <p>
              Xe đang chọn cần hồ sơ <b>{CLASS_NAME[board.requiredClass]}</b>{" "}
              (bạn đang ở {CLASS_NAME[board.vehicleClass]}). Đổi sang xe đạp
              hoặc thi bằng lái rồi nâng hạng ở{" "}
              {poiName(SHIPPER_REGISTER_POI)}.
            </p>
          )}
          <div className="gpn-factions">
            {profileStep === "gear" && (
              <>
                <button
                  className="gpn-btn sm"
                  type="button"
                  disabled={busy}
                  onClick={() => void profileOp("gear")}
                >
                  Nhận đồ nghề
                </button>
                <button
                  className="gpn-btn sm alt"
                  type="button"
                  onClick={() => onNavigate(SHIPPER_GEAR_POI)}
                >
                  Dẫn đường
                </button>
              </>
            )}
            {profileStep === "class" && apprentice && (
              <p>Chọn lại xe đạp và hoàn thành M1–M4 trước khi nâng hạng.</p>
            )}
            {profileStep === "class" && !apprentice && board.requiredClass !== SHIPPER_CLASS.BIKE && (() => {
              const target = board.requiredClass;
              const license = SHIPPER_CLASS_LICENSE[target];
              const hasLicense = board.licenses.includes(license);
              return hasLicense ? (
                <>
                  <button className="gpn-btn sm" type="button" disabled={busy}
                    onClick={() => void profileOp("rank", { vehicleClass: target })}>
                    Nâng lên {CLASS_NAME[target]} · {formatXu(board.rankUpFeeXu[target])} Xu
                  </button>
                  <button className="gpn-btn sm alt" type="button" onClick={() => onNavigate(SHIPPER_REGISTER_POI)}>
                    Dẫn đường tới Văn phòng Phường
                  </button>
                </>
              ) : (
                <button
                  className="gpn-btn sm"
                  type="button"
                  onClick={() => onNavigate(LICENSE_CENTER_POI.code)}
                >
                  Dẫn đường tới Trung tâm sát hạch · Thi bằng {license}
                </button>
              );
            })()}
            {profileStep === "resume" && (
              <button
                className="gpn-btn sm"
                type="button"
                disabled={busy}
                onClick={() => void profileOp("resume")}
              >
                Quay lại chạy đơn
              </button>
            )}
          </div>
        </div>
      )}
      {board && (board.unlocked || active) && !profileStep && (
        <div className="gpn-qlist">
          <div className="gpn-section">
            <div className="gpn-obar">
              <span>
                Uy tín <b>{board.reputation}</b> ·{" "}
                {board.rank === "VIP"
                  ? "Đã mở đơn VIP"
                  : `Mở VIP khi đạt ${board.vipReputation} uy tín và ${formatXu(board.vipMinRating)} sao trung bình`}
              </span>
            </div>
            <progress
              aria-label="Uy tín cần để mở đơn Shipper VIP"
              value={Math.min(board.reputation, board.vipReputation)}
              max={board.vipReputation}
            />
            {mission === SHIPPER_MISSION.M1 && !board.firstTripCompleted && (
              <p>
                Thưởng chuyến rau đầu tiên · {formatXu(board.firstTripReward.xu)} Xu,{" "}
                {board.firstTripReward.xp} XP và{" "}
                {board.firstTripReward.reputation} uy tín.
              </p>
            )}
            <div className="gpn-row-wrap">
              <span>Đang nhận đơn</span>
              <Switch checked={receiving} label="Đang nhận đơn" onChange={setReceiving}
                disabled={!receiving && apprentice && (board.practice?.step ?? 0) < SHIPPER_PRACTICE_STEP.APP} />
            </div>
            {onboarding && missionContent && (
              <div className="gpn-section">
                <h3>M{mission} · {missionContent.name}</h3>
                <p>{missionContent.hint}</p>
                {apprentice && <p>Hoàn thành M1–M4 để mở đơn thường.</p>}
                {mission === SHIPPER_MISSION.M3 && (
                  <p>{onboarding.streak}/{SHIPPER_MISSION_STREAK.count} đơn liên tiếp đạt từ {SHIPPER_MISSION_STREAK.stars} sao.</p>
                )}
                {mission === SHIPPER_MISSION.M5 && !onboarding.canDrivePassengerMission && (
                  <p>Cần cấp {advancedLevel}, bằng A1, hồ sơ Hạng Máy và xe máy hoặc xe điện đang chọn.</p>
                )}
              </div>
            )}
            {onboarding?.cargoBoxSkin && <p>Đồ nghề đã mở · <b>{SHIPPER_ORANGE_BOX.name}</b></p>}
            {board.demand && <ShipperDemand demand={board.demand} now={serverNow} />}
            {practice && (
              <div className="gpn-section shipper-practice">
                <h3>Chạy thử với Chú Bảy</h3>
                <ol className="gpn-list-clean">
                  {SHIPPER_TUTORIAL_STEPS.map(({ code, title, hint }, index) => (
                    <li key={code} className="gpn-check-row">
                      <input type="checkbox" aria-label={title} checked={index < practice.step} disabled />
                      <span>
                        <b>{title}</b>
                        {index === practice.step && <><br />{hint.replace("{seconds}", formatXu(practice.holdSeconds))}</>}
                      </span>
                    </li>
                  ))}
                </ol>
                {practice.step === SHIPPER_PRACTICE_STEP.MOUNT && (
                  <button className="gpn-btn sm alt" type="button" onClick={() => onNavigate(SHIPPER_GEAR_POI)}>
                    Dẫn đường tới tiệm Chú Bảy
                  </button>
                )}
                {practice.step < SHIPPER_PRACTICE_STEP.APP && (
                  <button className="gpn-btn sm" type="button" disabled={busy || !inCity} onClick={() => void profileOp("practice")}>
                    {["Xác nhận đã lên xe", "Xác nhận tới cọc", "Xác nhận đã dừng"][practice.step]}
                  </button>
                )}
                {practice.step === SHIPPER_PRACTICE_STEP.APP && receiving && (
                  <button className="gpn-btn sm" type="button" disabled={busy || !inCity} onClick={() => setReceiving(true)}>
                    Xác nhận đang nhận đơn
                  </button>
                )}
              </div>
            )}
            {!active && (
              <button
                className="gpn-btn sm alt"
                type="button"
                disabled={busy}
                onClick={() => void profileOp("pause")}
              >
                Tạm nghỉ nghề
              </button>
            )}
            {cooldown > 0 && (
              <p>
                Nhận đơn tiếp sau <b className="num">{clock(cooldown)}</b>
              </p>
            )}
            {!active && board.tired && <p className="gpn-obar" role="status">{SHIPPER_TIRED_MESSAGE}</p>}
            {!active && !board.tired && board.offers.length > 0 && (
              <p>
                Đồng hồ chạy ngay khi nhận đơn. Hãy đến gần điểm đón trước khi
                nhận.
              </p>
            )}
          </div>
          {receiving && inCity && !active && offer && (
            <ShipperOfferCard key={offer.offer.id} offer={offer} bag={bag} clockOffset={clockOffset} tired={board.tired}
              onRefresh={onRefresh} onOfferAnswered={onOfferAnswered} />
          )}
          {active && to ? (
            <article
              className={active.vip ? "gpn-ocard vip" : "gpn-ocard"}
              aria-label="Đơn Shipper đang thực hiện"
            >
              <OrderInfo farePct={board.farePct} offer={active} fareQuoteXu={active.fareQuoteXu} multiplier={active.fareMultiplier} />
              <p className="gpn-obar">
                {shipperStageLabel(active)}{" "}
                ·{" "}
                <b className="num">
                  {timeLeft > 0 ? clock(timeLeft) : "Đã hết hạn"}
                </b>
              </p>
              {active.promisedAt && !returning && (
                <p className="gpn-obar">
                  {promisedTimeLeft ? `Còn ${clock(promisedTimeLeft)} đến giờ hẹn` : "Đã qua giờ hẹn"}
                </p>
              )}
              {error && <p className="gpn-err" role="alert">{error}</p>}
              <div className="gpn-ofoot">
                <button
                  className="gpn-btn sm alt"
                  type="button"
                  title="Sau khi hủy, cần đợi mới nhận được đơn tiếp theo"
                  disabled={busy || timeLeft === 0}
                  onClick={() => void command(CANCEL, active.id)}
                >
                  Hủy đơn
                </button>
                <div className="gpn-factions">
                  <button
                    className="gpn-btn sm alt"
                    type="button"
                    disabled={!inCity || timeLeft === 0}
                    onClick={() => onNavigate(to)}
                  >
                    Chỉ đường
                  </button>
                  {!active.handoff && !needsIncident && <button
                    className="gpn-btn sm"
                    type="button"
                    disabled={busy || !inCity || timeLeft === 0}
                    onClick={() =>
                      void command(
                        !arrived && !returning ? ARRIVE : active.pickedUp ? DELIVER : PICKUP,
                        active.id,
                      )
                    }
                  >
                    {returning ? "Xác nhận trả hàng" : !arrived ? "Xác nhận đã dừng" :
                      active.pickedUp ? "Hoàn thành giao" : active.item ? "Xác nhận điểm lấy" : "Xác nhận đón"}
                  </button>}
                </div>
              </div>
              {active.handoff && inCity && timeLeft > 0 && (
                <ShipperHandoffPanel key={active.id} handoff={active.handoff} clockOffset={clockOffset}
                  busy={busy} onStep={(handoff) => void act(`${ApiRoutes.SHIPPER.BASE}/${SHIPPER_ACTION.HANDOFF}`, { orderId: active.id, handoff })} />
              )}
              {active.incident && inCity && timeLeft > 0 && (
                <ShipperIncidentBubble incident={active.incident} clockOffset={clockOffset} busy={busy}
                  onAction={(incident) => void act(`${ApiRoutes.SHIPPER.BASE}/${SHIPPER_ACTION.INCIDENT}`, { orderId: active.id, incident })} />
              )}
              {!inCity && (
                <p className="gpn-obar">
                  Ra phố Hà Nội để đến điểm đón hoặc điểm giao.
                </p>
              )}
            </article>
          ) : (
            <div className="gpn-ogrid">
              {board.offers.map((offer) => {
                const shortage = shipperGoodsShortage(offer, bag);
                const needsMotor =
                  offer.minVehicleTier === SHIPPER_VEHICLE_TIER.MOTORBIKE &&
                  !board.canCarryPassenger;
                const needsShift = !!offer.mission && offer.mission < SHIPPER_MISSION.M5 && !receiving;
                return (
                  <article
                    className={offer.vip ? "gpn-ocard vip" : "gpn-ocard"}
                    key={offer.id}
                  >
                    <OrderInfo farePct={board.farePct} offer={offer} />
                    <div className="gpn-ofoot">
                      <small>
                        {shortage ?? (needsShift ? "Bật ca Crab để nhận đơn nhiệm vụ" : needsMotor
                          ? "Cần chọn xe máy hoặc ô tô"
                          : `Thời hạn ${clock(offer.durationSeconds)}`)}
                      </small>
                      <button
                        className="gpn-btn sm"
                        type="button"
                        disabled={
                          busy ||
                          board.tired ||
                          cooldown > 0 ||
                          needsMotor ||
                          needsShift ||
                          !!shortage
                        }
                        onClick={() => void command(ACCEPT, offer.id)}
                      >
                        Nhận đơn
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {!active && board.offers.length === 0 && (
            <p className="gpn-empty">Hiện chưa có đơn khả dụng.</p>
          )}
        </div>
      )}
      {board && (board.shift || !!board.shiftHistory?.length) && (
        <ShipperShiftSummary shift={board.shift} history={board.shiftHistory ?? []} onToast={onToast} />
      )}
      </>}
    </GamePanel>
    {!embedded && confirmation}
    </>
  );
}

function OrderInfo({ offer, farePct, multiplier, fareQuoteXu }: {
  offer: ShipperOffer; farePct: number; multiplier?: number; fareQuoteXu?: number;
}) {
  const gross = fareQuoteXu ?? offer.goodsXu + Math.round((offer.rewardXu - offer.goodsXu) * (offer.mission ? 1 : farePct));
  return (
    <>
      <div className="gpn-ohead">
        <strong>
          {offer.kind === SHIPPER_KIND.PASSENGER ? (
            <GiCar aria-hidden />
          ) : (
            <GiCardboardBox aria-hidden />
          )}{" "}
          {offer.mission ? `M${offer.mission} · ${SHIPPER_MISSION_CONTENT[offer.mission - SHIPPER_MISSION.M1]?.name}` : TITLE[offer.kind]}
        </strong>
        {offer.vip && (
          <span>
            <GiCrown aria-hidden /> VIP
          </span>
        )}
      </div>
      <div className="gpn-oitems">
        <div>
          Đón tại <b>{poiName(offer.pickupPoi)}</b>
        </div>
        <div>
          Giao tại <b>{poiName(offer.dropoffPoi)}</b> ·{" "}
          {Math.round(offer.distanceM)} m
        </div>
        {offer.item && <div>{shipperOrderLabel(offer)}</div>}
        {offer.customer?.greeting && <div><b>{offer.customer.name} · Khách quen</b><br />{offer.customer.greeting}</div>}
        <div>
          {formatXu(gross)} Xu trước phí · {offer.xp} XP · {offer.reputation} uy
          tín
        </div>
        {multiplier !== undefined && multiplier > 1 && <div>Hệ số lúc nhận ×{multiplier.toLocaleString("vi-VN")}</div>}
        {offer.missionBonus && (
          <div>Thưởng khi xong nhiệm vụ · {formatXu(offer.missionBonus.xu)} Xu
            {offer.missionBonus.xp > 0 && ` · ${offer.missionBonus.xp} XP`}</div>
        )}
      </div>
    </>
  );
}
