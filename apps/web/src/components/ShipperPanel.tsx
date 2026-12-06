"use client";

import {
  ApiRoutes,
  SHIPPER_ACTION,
  SHIPPER_STATUS,
  ShipperDeliverySchema,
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
  SHIPPER_CLASS_LICENSE,
  SHIPPER_GEAR_POI,
  SHIPPER_KIND,
  SHIPPER_REGISTER_POI,
  SHIPPER_VEHICLE_TIER,
} from "@avoria/game-config";
import { useEffect, useState } from "react";
import { usePanelAction } from "../hooks/use-panel-action";
import { playSound } from "@avoria/game-client/audio";
import { GiCar, GiCardboardBox, GiCrown, Icon } from "./icons";
import type { FarmItem } from "./PlotPanel";
import { AlertDialog, GamePanel, Switch } from "./ui";
import { ShipperOfferCard, shipperGoodsShortage, shipperOrderLabel, shipperStageLabel } from "./play/ShipperHud";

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
  const { busy, error, act } = usePanelAction(
    onRefresh,
    onChanged,
    (result) => {
      const receipt = ShipperDeliverySchema.safeParse(result);
      if (receipt.success) {
        const { rewardXu, xpGained, firstTrip } = receipt.data;
        playSound("ship_done");
        if (receipt.data.stars !== undefined) setDelivery(receipt.data);
        else onToast(
          `${firstTrip ? "Hoàn thành Chuyến đầu" : "Đã giao đơn"} · +${formatXu(rewardXu)} Xu · +${xpGained} XP`,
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
  const to = active && (active.pickedUp && !returning ? active.dropoffPoi : active.pickupPoi);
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
  const CLASS_NAME = { BIKE: "Hạng Đạp", MOTO: "Hạng Máy", CAR: "Hạng Ô tô" };
  const CLASS_ORDER = ["BIKE", "MOTO", "CAR"];
  const advancedLevel = board?.advancedUnlockLevel ?? board?.unlockLevel;
  const classLevelLocked = board && board.requiredClass !== "BIKE" &&
    advancedLevel !== undefined && level < advancedLevel;
  // ponytail: bước hồ sơ tối thiểu trong panel; màn hồ sơ đóng dấu + thoại NPC làm ở S2-04
  const profileStep =
    board && board.unlocked && !active
      ? !board.registered
        ? "register"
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
            Hôm nay <b>{board.completedToday} đơn</b> · Cước đang nhận{" "}
            <b>{Math.round(board.farePct * 100)}%</b> · Làm mới lúc 00:00 giờ
            Việt Nam
          </div>
        )
      }
    >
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
      {board?.registered && (
        <div className="gpn-section" aria-label="Đánh giá hồ sơ Shipper">
          <p>
            Sao trung bình <b>{board.averageRating === null ? "Chưa có đánh giá" : `${formatXu(board.averageRating)}/5`}</b>
          </p>
        </div>
      )}
      {!board && !loadError && (
        <div className="gpn-empty">Đang tải bảng đơn Shipper…</div>
      )}
      {board && !board.unlocked && !active && (
        <div className="gpn-empty">
          {level < board.unlockLevel
            ? `Shipper mở ở cấp ${board.unlockLevel} và cần sở hữu ít nhất một xe.`
            : `Hãy ghé ${poiName(SHIPPER_GEAR_POI)} nhận xe đạp miễn phí hoặc chọn mua xe khác.`}
        </div>
      )}
      {board && profileStep && (
        <div className="gpn-section" aria-label="Hồ sơ nghề Shipper">
          {profileStep === "register" && (
            <p>
              Chưa đăng ký nghề. Đến <b>{poiName(SHIPPER_REGISTER_POI)}</b> nộp hồ
              sơ, phí giấy phép <b>{formatXu(board.registrationFeeXu)} Xu</b>.
            </p>
          )}
          {profileStep === "gear" && (
            <p>
              Đã có Thẻ Shipper Tập sự. Ghé <b>{poiName(SHIPPER_GEAR_POI)}</b>{" "}
              nhận áo, mũ và thùng hàng.
            </p>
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
            {profileStep === "register" && (
              <>
                <button
                  className="gpn-btn sm"
                  type="button"
                  disabled={busy}
                  onClick={() => void profileOp("register")}
                >
                  Nộp hồ sơ
                </button>
                <button
                  className="gpn-btn sm alt"
                  type="button"
                  onClick={() => onNavigate(SHIPPER_REGISTER_POI)}
                >
                  Dẫn đường
                </button>
              </>
            )}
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
            {profileStep === "class" && board.requiredClass !== "BIKE" && (() => {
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
            {!board.firstTripCompleted && (
              <p>
                Chuyến đầu · Thưởng thêm {formatXu(board.firstTripReward.xu)} Xu,{" "}
                {board.firstTripReward.xp} XP và{" "}
                {board.firstTripReward.reputation} uy tín.
              </p>
            )}
            <div className="gpn-row-wrap">
              <span>Đang nhận đơn</span>
              <Switch checked={receiving} label="Đang nhận đơn" onChange={setReceiving} />
            </div>
            {board.shift && (
              <p>
                {board.shift.endedAt ? "Báo cáo kết ca" : "Ca đang chạy"} · {board.shift.completedOrders} đơn ·{" "}
                {formatXu(board.shift.fareXu)} Xu cước · {formatXu(board.shift.tipXu)} Xu boa
              </p>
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
            {!active && board.offers.length > 0 && (
              <p>
                Đồng hồ chạy ngay khi nhận đơn. Hãy đến gần điểm đón trước khi
                nhận.
              </p>
            )}
          </div>
          {receiving && inCity && !active && offer && (
            <ShipperOfferCard key={offer.offer.id} offer={offer} bag={bag} clockOffset={clockOffset}
              onRefresh={onRefresh} onOfferAnswered={onOfferAnswered} />
          )}
          {active && to ? (
            <article
              className={active.vip ? "gpn-ocard vip" : "gpn-ocard"}
              aria-label="Đơn Shipper đang thực hiện"
            >
              <OrderInfo farePct={board.farePct} offer={active} />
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
                  <button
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
                  </button>
                </div>
              </div>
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
                return (
                  <article
                    className={offer.vip ? "gpn-ocard vip" : "gpn-ocard"}
                    key={offer.id}
                  >
                    <OrderInfo farePct={board.farePct} offer={offer} />
                    <div className="gpn-ofoot">
                      <small>
                        {shortage ?? (needsMotor
                          ? "Cần chọn xe máy hoặc ô tô"
                          : `Thời hạn ${clock(offer.durationSeconds)}`)}
                      </small>
                      <button
                        className="gpn-btn sm"
                        type="button"
                        disabled={
                          busy ||
                          cooldown > 0 ||
                          needsMotor ||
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
    </GamePanel>
    {!embedded && confirmation}
    </>
  );
}

// Số Xu dự kiến đúng như server trả: phần giá hàng giữ nguyên, phần cước nhân tỉ lệ cước giảm dần trong ngày
const fareXu = (xu: number, offer: ShipperOffer, pct: number) =>
  offer.goodsXu + Math.round((xu - offer.goodsXu) * pct);

function OrderInfo({ offer, farePct }: { offer: ShipperOffer; farePct: number }) {
  return (
    <>
      <div className="gpn-ohead">
        <strong>
          {offer.kind === SHIPPER_KIND.PASSENGER ? (
            <GiCar aria-hidden />
          ) : (
            <GiCardboardBox aria-hidden />
          )}{" "}
          {TITLE[offer.kind]}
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
        <div>
          {formatXu(fareXu(offer.rewardXu, offer, farePct))} Xu · {offer.xp} XP · {offer.reputation} uy
          tín
        </div>
      </div>
    </>
  );
}
