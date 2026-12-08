import { SHIPPER_DRIVING_FAULT, type ShipperBoard, type ShipperDelivery, type ShipperDrivingFaults, type ShipperShift } from "@avoria/contracts";
import { formatDistance } from "@avoria/game-config";
import { GiCardboardBox } from "../icons";
import { GamePanel } from "../ui";
import crab from "./Crab.module.css";

const amount = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("vi-VN", {
  style: "percent",
  maximumFractionDigits: 1,
});
const dateTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const FAULT_LABEL = {
  [SHIPPER_DRIVING_FAULT.CRASH]: "Va chạm",
  [SHIPPER_DRIVING_FAULT.SIDEWALK]: "Leo vỉa hè",
  [SHIPPER_DRIVING_FAULT.BRAKE]: "Phanh gấp",
  [SHIPPER_DRIVING_FAULT.ROUGH]: "Lái giật cục",
  [SHIPPER_DRIVING_FAULT.SPEEDING]: "Chạy quá nhanh",
};

function faultRows(faults: ShipperDrivingFaults): [string, string][] {
  const rows: [string, string][] = [];
  for (const fault of Object.values(SHIPPER_DRIVING_FAULT)) {
    const count = faults[fault];
    if (count) rows.push([FAULT_LABEL[fault], `${amount.format(count)} lần`]);
  }
  return rows.length ? rows : [["Lỗi lái xe", "Không ghi nhận"]];
}

export function ShipperDeliveryCard({ delivery, embedded, onClose }: {
  delivery: ShipperDelivery;
  embedded?: boolean;
  onClose: () => void;
}) {
  const xu = (value: number) => value.toLocaleString("vi-VN");
  const faults = delivery.drivingFaults;
  return (
    <GamePanel embedded={embedded} title={delivery.firstTrip ? "Hoàn thành chuyến đầu" : "Đã giao đơn"}
      icon={<GiCardboardBox />} onClose={onClose} size="sm"
      footer={<button type="button" className="gpn-btn" onClick={onClose}>{embedded ? "Về bảng đơn" : "Xong"}</button>}>
      <div className="gpn-section">
        <h3>{delivery.stars}/5 sao</h3>
        <p>“{delivery.review}”</p>
        {faults && <ul className="gpn-list-clean" aria-label="Lỗi lái xe">
          {faultRows(faults).map(([label, count]) => <li key={label}>{label} · <b>{count}</b></li>)}
        </ul>}
        <p>Tiền boa <b>{xu(delivery.tipXu ?? 0)} Xu</b></p>
        {!!delivery.bonusXu && <p>Thưởng <b>{xu(delivery.bonusXu)} Xu</b></p>}
        {!!delivery.platformFeeXu && <p>Phí Crab <b>{xu(delivery.platformFeeXu)} Xu</b></p>}
        <p>Tổng nhận <b>{xu(delivery.rewardXu)} Xu</b> · +{delivery.xpGained} XP</p>
      </div>
    </GamePanel>
  );
}

const time = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const windowLabel = ({
  startMinute,
  endMinute,
}: {
  startMinute: number;
  endMinute: number;
}) => `${time(startMinute)}–${time(endMinute)}`;

export function ShipperDemand({
  demand,
  now,
}: {
  demand: NonNullable<ShipperBoard["demand"]>;
  now: number;
}) {
  const minutes = Math.max(0, Math.ceil((demand.nextChangeAt - now) / 60_000));
  const active = [
    demand.peak && "cao điểm",
    demand.rain && "mưa",
    demand.night && "ban đêm",
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <details className={`gpn-section ${crab.demand}`}>
      <summary>
        <span>Lịch cước Crab</span>
        <b className={demand.multiplier > 1 ? crab.up : undefined}>
          ×{amount.format(demand.multiplier)}
          {active && ` · ${active}`}
        </b>
      </summary>
      <p>
        {minutes
          ? `Đổi khung sau ${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`
          : "Đang cập nhật khung cước"}
      </p>
      {demand.peakMinutes.length > 0 && (
        <p>Cao điểm · {demand.peakMinutes.map(windowLabel).join(" · ")}</p>
      )}
      <p>Ban đêm · {windowLabel(demand.nightMinutes)}</p>
      {demand.rainStartsAt !== null && demand.rainEndsAt !== null && (
        <p>
          {demand.rain ? "Dự báo mưa đến" : "Dự báo mưa"} ·{" "}
          {demand.rain
            ? dateTime.format(demand.rainEndsAt)
            : `${dateTime.format(demand.rainStartsAt)} – ${dateTime.format(demand.rainEndsAt)}`}
        </p>
      )}
      <p>
        Giờ Việt Nam · Phí dịch vụ {percent.format(demand.platformFeePct)} trên
        cước giao
      </p>
    </details>
  );
}

function shiftRows(shift: ShipperShift): [string, string][] {
  const xu = (value: number) => `${amount.format(value)} Xu`;
  const rows: [string, string][] = [
    ["Đã giao", String(shift.completedOrders)],
    ["Cước giao", xu(shift.fareXu)],
    ["Tiền boa", xu(shift.tipXu)],
  ];
  if (shift.netXu !== undefined)
    rows.push(
      ["Thưởng", xu(shift.bonusXu ?? 0)],
      ["Bồi hoàn", xu(shift.compensationXu ?? 0)],
      ["Phí Crab", xu(shift.platformFeeXu ?? 0)],
      ["Xăng hoặc điện ước tính", xu(shift.fuelXu ?? 0)],
      ["Lãi ròng ước tính", xu(shift.netXu)],
      [
        "Sao trung bình",
        shift.averageStars == null
          ? "Chưa có"
          : `${amount.format(shift.averageStars)}/5`,
      ],
      [
        "Quãng đường theo tuyến giao",
        formatDistance(shift.distanceM ?? 0),
      ],
    );
  if (shift.drivingFaults) rows.push(...faultRows(shift.drivingFaults));
  return rows;
}

export function ShipperShiftSummary({
  shift,
  history,
  onToast,
}: {
  shift: ShipperShift | null;
  history: ShipperShift[];
  onToast: (text: string) => void;
}) {
  return (
    <>
      {shift && (
        <ShiftReport
          shift={shift}
          label={shift.endedAt ? "Báo cáo kết ca" : "Ca đang chạy"}
          onToast={onToast}
        />
      )}
      {history.length > 0 && (
        <details className="gpn-section">
          <summary>Lịch sử ca gần đây</summary>
          {history.map((past) => (
            <ShiftReport
              key={past.id}
              shift={past}
              label={dateTime.format(Date.parse(past.startedAt))}
              onToast={onToast}
            />
          ))}
        </details>
      )}
    </>
  );
}

function ShiftReport({
  shift,
  label,
  onToast,
}: {
  shift: ShipperShift;
  label: string;
  onToast: (text: string) => void;
}) {
  const rows = shiftRows(shift);
  return (
    <details className="gpn-section">
      <summary>
        {label} · {shift.completedOrders} đơn
        {shift.netXu !== undefined &&
          ` · ${amount.format(shift.netXu)} Xu ròng`}
      </summary>
      <ul className="gpn-list-clean">
        {rows.map(([key, value]) => (
          <li key={key}>
            {key} · <b>{value}</b>
          </li>
        ))}
      </ul>
      {(shift.recordedDeliveries ?? 0) < shift.completedOrders && (
        <p>Một số chuyến cũ chỉ có số đơn, cước và boa.</p>
      )}
      {shift.endedAt && (
        <button
          type="button"
          className="gpn-btn sm alt"
          onClick={() => {
            if (!downloadReport(shift, rows))
              onToast("Chưa tạo được ảnh ca Crab.");
          }}
        >
          Tải ảnh báo cáo
        </button>
      )}
    </details>
  );
}

function downloadReport(shift: ShipperShift, rows: [string, string][]) {
  const canvas = document.createElement("canvas");
  canvas.width = 480;
  canvas.height = 100 + rows.length * 30;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.fillStyle = "#342116";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#ffedcf";
  ctx.font = "bold 25px sans-serif";
  ctx.fillText("Crab · Báo cáo kết ca", 24, 37);
  ctx.font = "16px sans-serif";
  ctx.fillText(dateTime.format(Date.parse(shift.startedAt)), 24, 63);
  rows.forEach(([key, value], index) => {
    const y = 94 + index * 30;
    ctx.textAlign = "left";
    ctx.fillText(key, 24, y);
    ctx.textAlign = "right";
    ctx.fillText(value, 456, y);
  });
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = `crab-${shift.startedAt.slice(0, 10)}.png`;
  link.click();
  return true;
}
