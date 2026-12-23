"use client";

// Cửa Hàng Xe (nhận/mua/chọn xe), cây xăng/trạm sạc (nạp đầy) và đồng hồ + bảng gọi xe nhanh trên HUD.
import { useSetting } from "../lib/settings";
import { useEffect, useRef, useState } from "react";
import {
  CAR_SHOP_GROUPS,
  PLATE_CAPACITY,
  plateSeries,
  vehicleCategoryLabel,
  FUEL_CONFIG,
  formatDistance,
  FUEL_STATIONS,
  upgradedVehicle,
  VEHICLES,
  fastChargeCost,
  refuelCost,
  type VehicleCode,
  type VehicleDef,
} from "@avoria/game-config";
import type { PlayerVehicleView } from "@avoria/contracts";
import type { GameBridge } from "@avoria/game-client/bridge";
import { api, idempotentApi, ApiError } from "../lib/api";
import { playSound } from "@avoria/game-client/audio";
import { useChargeLeft } from "../hooks/use-charge-left";
import { GiWalk, VehIcon } from "./icons";
import { VehiclePreview } from "./VehiclePreview";
import { Sheet } from "./ui";
import { PlateDetails } from "./PlateDetails";
import { VehicleRadio } from "./play/VehicleRadio";

export interface VehicleState {
  active: VehicleCode | null;
  vehicles: PlayerVehicleView[];
}

const ENERGY_LABEL = { none: "Đạp chân", electric: "Điện", petrol: "Xăng" } as const;
const vnd = (n: number) => n.toLocaleString("vi-VN");

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function useBusy(onToast: (m: string) => void) {
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>, fail: string) => {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      onToast(e instanceof ApiError ? e.message : fail);
    } finally {
      setBusy(false);
    }
  };
  return [busy, run] as const;
}

export function VehicleShop({
  level,
  state,
  selectionBlock,
  onChanged,
  onRegistered,
  onToast,
  shop = "tiem_xe_dap",
  confirmPurchase,
  onPlatePurchase,
}: {
  onPlatePurchase: (order: VehicleOrder) => void;
  confirmPurchase: (item: string, total: number, gems: boolean, buy: () => void) => void;
  /** Mã POI bán xe; xe hiện theo VEHICLES[kind].soldAt. */
  shop?: string;
  level: number;
  state: VehicleState;
  selectionBlock: string | null;
  onChanged: (next: VehicleState) => void;
  onRegistered: (vehicle: PlayerVehicleView) => void;
  onToast: (m: string) => void;
}) {
  const [busy, run] = useBusy(onToast);
  const [drawing, setDrawing] = useState<string | null>(null);
  const vehicles = Object.entries(VEHICLES).filter(([, v]) => v.soldAt === shop);
  function renderCard([kind, v]: [VehicleCode, VehicleDef]) {
    const owned = state.vehicles.find((x) => x.kind === kind);
    const stats = upgradedVehicle(v, owned?.upgrades);
    const register = () => run(async () => {
      setDrawing(kind);
      try {
        const [next] = await Promise.all([
          api<VehicleState>("v1/city/vehicles/plate", { method: "POST", body: JSON.stringify({ kind }) }),
          waitForDraw(),
        ]);
        const vehicle = next.vehicles.find((x) => x.kind === kind);
        if (!vehicle?.plate) throw new Error("Thiếu biển số");
        onRegistered(vehicle);
        playSound("ui_reward");
        onToast("✓ Đã lắp biển " + vehicle.plate);
      } finally {
        setDrawing(null);
      }
    }, "Chưa bấm được biển số");
    const active = state.active === kind;
    const locked = !owned && level < v.unlockLevel;
    const buy = (currency: "GOLD" | "GEMS") => {
      const gems = currency === "GEMS";
      const price = gems ? v.priceGems : v.priceXu;
      if (price == null) return;
      if (plateSeries(v).length) {
        onPlatePurchase({ kind, currency, price });
        return;
      }
      confirmPurchase(v.name, price, gems, () => void run(async () => {
        const res = await purchaseVehicle(kind, currency);
        onChanged(res);
        onToast(v.priceXu ? `✓ Đã mua ${v.name}!` : `✓ Đã nhận ${v.name}! Bấm B để đạp xe`);
      }, "Chưa mua được xe"));
    };
    const choose = () =>
      run(async () => {
        onChanged(
          await api<VehicleState>("v1/city/vehicles/active", {
            method: "POST",
            body: JSON.stringify({ kind }),
          }),
        );
        onToast(`✓ Đã chọn ${v.name}`);
      }, "Chưa đổi được xe");
    return (
      <div key={kind} className={`vh-card vh-c-${v.tier}${locked ? " is-locked" : ""}${active ? " is-active" : ""}`}>
        <span className={`vh-tier vh-${v.tier}`}>{vehicleCategoryLabel(kind, v)}</span>
        <div className="vh-pic">
          <img src={`/images/vehicles/${kind}.webp`} alt={v.name} loading="lazy" />
          {locked && <span className="vh-lock"><VehIcon.lock /> Cần cấp {v.unlockLevel}</span>}
          {owned && <span className="vh-own">{active ? "★ Đang đi" : "✓ Đã có"}</span>}
          <VehiclePreview kind={kind} name={v.name} owned={owned} onChanged={onChanged} />
        </div>
        <b className="vh-name">{v.name}</b>
        <div className="vh-stats">
          <span><VehIcon.speed /> {Math.round(stats.speed * 3.6)} km/h</span>
          <span>{v.energy === "electric" ? <VehIcon.battery /> : v.energy === "petrol" ? <VehIcon.fuel /> : <VehIcon.pedal />} {stats.rangeM ? formatDistance(stats.rangeM) : ENERGY_LABEL[v.energy]}</span>
        </div>
        {owned && plateSeries(v).length > 0 && (
          owned.plate ? <PlateDetails vehicle={owned} /> :
          drawing === kind ? <RollingPlate /> :
          <button type="button" className="vh-btn vh-btn-xu" disabled={busy} onClick={register}>
            Bấm biển miễn phí · 1 lần
          </button>
        )}
        {owned ? (
          <button type="button" className="vh-btn vh-btn-go" disabled={busy || active || !!selectionBlock} onClick={choose}>
            {active ? "Đang đi" : <><VehIcon.key /> Đi xe này</>}
          </button>
        ) : (
          <div className="vh-buy">
            <button type="button" className="vh-btn vh-btn-xu" disabled={busy || locked} onClick={() => buy("GOLD")}>
              {v.priceXu ? <><VehIcon.coin /> {vnd(v.priceXu)}</> : "Nhận miễn phí"}
            </button>
            {v.priceXu > 0 && v.priceGems != null && (
              <button type="button" className="vh-btn vh-btn-gem" disabled={busy || locked} onClick={() => buy("GEMS")}>
                <VehIcon.gem /> {vnd(v.priceGems)}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="gpn-qlist">
      <p>Đạt cấp là mở mua, có thể sở hữu nhiều xe và chọn xe muốn đi. Phím <b>B</b> để lên/xuống xe ngoài phố.</p>
      {selectionBlock && <p className="gpn-hint">{selectionBlock}</p>}
      {vehicles.some(([, v]) => v.kind === "car") ? CAR_SHOP_GROUPS.map(({ label, codes }) => {
        const models = vehicles.filter(([code]) => codes.includes(code));
        return models.length > 0 && (
          <section className="gpn-section" key={label}>
            <h3>{label}</h3>
            <div className="vh-grid">{models.map(renderCard)}</div>
          </section>
        );
      }) : <div className="vh-grid">{vehicles.map(renderCard)}</div>}
    </div>
  );
}

/** Cạn xăng/pin giữa phố: gọi cứu hộ nạp đủ chạy về trạm; realtime báo lại mức nhiên liệu mới. */
function RescueButton({ onToast }: { onToast: (m: string) => void }) {
  const [busy, run] = useBusy(onToast);
  const { freePerDay, priceXu } = FUEL_CONFIG.rescue;
  return (
    <button
      type="button"
      className="btn btn-primary"
      disabled={busy}
      title={`Mỗi ngày miễn phí ${freePerDay} lần, sau đó ${priceXu} Xu/lần`}
      onClick={() =>
        run(async () => {
          const res = await idempotentApi<{ cost: number; freeLeft: number }>("v1/city/vehicles/rescue", {
            method: "POST", });
          onToast(res.cost ? `✓ Cứu hộ xong (-${res.cost} Xu)` : "✓ Cứu hộ miễn phí xong, chạy về trạm gần nhất nhé");
        }, "Chưa gọi được cứu hộ")
      }
    >
      <VehIcon.rescue /> Gọi cứu hộ
    </button>
  );
}

/** Đang sạc: trả Xu theo thời gian còn lại để sạc xong ngay. */
function FastChargeButton({
  secondsLeft,
  onDone,
  onToast,
}: {
  secondsLeft: number;
  onDone: () => void;
  onToast: (m: string) => void;
}) {
  const [busy, run] = useBusy(onToast);
  if (secondsLeft <= 0) return null;
  return (
    <button
      type="button"
      className="btn btn-primary"
      disabled={busy}
      onClick={() =>
        run(async () => {
          const res = await idempotentApi<{ cost: number }>("v1/city/vehicles/fast-charge", {
            method: "POST", });
          playSound("veh_charge");
          onDone();
          onToast(`✓ Sạc nhanh xong (-${res.cost} Xu)`);
        }, "Chưa sạc nhanh được")
      }
    >
      <VehIcon.charge /> Sạc nhanh ngay — {fastChargeCost(secondsLeft)} Xu
    </button>
  );
}

export function FuelStation({
  code,
  state,
  onRefueled,
  onToast,
}: {
  code: string;
  state: VehicleState;
  onRefueled: (kind: VehicleCode, fuelM: number, chargeUntil: string | null) => void;
  onToast: (m: string) => void;
}) {
  const [busy, run] = useBusy(onToast);
  const fuel = FUEL_STATIONS[code]!;
  const active = state.vehicles.find((v) => v.kind === state.active);
  const charging = useChargeLeft(active?.chargeUntil);
  const base = active && VEHICLES[active.kind];
  const def = base && upgradedVehicle(base, active?.upgrades);
  const cost = active && def ? refuelCost(active.kind, active.fuelM, { [active.kind]: def }) : 0;
  return (
    <div className="gpn-qlist">
      <p>
        {fuel === "petrol" ? "Đổ xăng cho xe máy." : "Sạc điện cho xe đạp điện và ô tô điện."} Giá{" "}
        {FUEL_CONFIG.metersPerXu[fuel]} m đường / 1 Xu.
      </p>
      {!def ? (
        <p>Bạn chưa chọn xe nào.</p>
      ) : def.energy !== fuel ? (
        <p>{def.name} không dùng {fuel === "petrol" ? "xăng" : "điện"}, hãy tới {fuel === "petrol" ? "trạm sạc" : "cây xăng"}.</p>
      ) : (
        <>
          <p>
            {def.name}: còn {formatDistance(active!.fuelM)} / {fuel === "electric" ? "Đầy pin" : "Đầy bình"} {formatDistance(def.rangeM)}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || cost <= 0 || charging > 0}
            onClick={() =>
              run(async () => {
                const res = await idempotentApi<{ kind: VehicleCode; fuelM: number; cost: number; chargeUntil: string | null }>(
                  "v1/city/vehicles/refuel",
                  {
                    method: "POST", body: JSON.stringify({ stationCode: code }),
                  },
                );
                playSound(res.chargeUntil ? "veh_charge" : "veh_fuel");
                onRefueled(res.kind, res.fuelM, res.chargeUntil);
                onToast(
                  res.chargeUntil
                    ? `✓ Đang sạc (-${res.cost} Xu), chờ sạc xong mới đi được xe`
                    : `✓ Đã đổ đầy xăng (-${res.cost} Xu)`,
                );
              }, "Chưa nạp được")
            }
          >
            {charging > 0
              ? <><VehIcon.charge /> Đang sạc… còn {clock(charging)}</>
              : cost <= 0
                ? "Đã đầy"
                : `${fuel === "petrol" ? "Đổ đầy" : "Sạc đầy"} — ${cost} Xu`}
          </button>
          <FastChargeButton
            secondsLeft={charging}
            onToast={onToast}
            onDone={() => onRefueled(active!.kind, active!.fuelM, null)}
          />
        </>
      )}
    </div>
  );
}

/** Đồng hồ tốc độ/nhiên liệu + nút điều khiển và bảng gọi xe nhanh ngoài phố. */
export function VehicleGauge({
  state,
  selectionBlock,
  onChanged,
  onCharged,
  onToast,
  bridge,
  onToggleRide,
  onChat,
  onCycleView,
  onNearestStation,
}: {
  bridge: GameBridge;
  state: VehicleState;
  selectionBlock: string | null;
  onChanged: (state: VehicleState) => void;
  /** Sạc nhanh xong: bỏ chargeUntil của xe này. */
  onCharged: (kind: VehicleCode) => void;
  onToast: (m: string) => void;
  onToggleRide?: () => void;
  onChat?: () => void;
  onCycleView?: () => void;
  onNearestStation?: (position: { x: number; y: number }, energy: "petrol" | "electric") => void;
}) {
  const [callerOpen, setCallerOpen] = useState(false);
  const autoCollapse = useSetting("autoCollapseDrivingHud");
  const [detailsOverride, setMobileDetails] = useState<boolean>();
  const mobileDetails = detailsOverride ?? !autoCollapse;
  useEffect(() => setMobileDetails(undefined), [autoCollapse]);
  const [selecting, run] = useBusy(onToast);
  const [{ kmh, riding }, setRide] = useState({ kmh: 0, riding: false });
  const position = useRef({ x: 0, y: 0 });
  const select = (kind: VehicleCode | null) =>
    run(async () => {
      onChanged(await api<VehicleState>("v1/city/vehicles/active", {
        method: "POST",
        body: JSON.stringify({ kind }),
      }));
      setCallerOpen(false);
      if (kind) onToast(`✓ Đã chọn ${VEHICLES[kind]?.name ?? kind}. Bấm B hoặc nút Lên xe.`);
    }, "Chưa đổi được xe");
  useEffect(() => bridge.onEvent((event) => {
    if (event.type !== "cityMove") return;
    position.current = { x: event.x, y: event.y };
    const riding = !!event.riding;
    if (!riding) setMobileDetails(undefined);
    const kmh = riding ? Math.round((event.speed ?? 0) * 3.6) : 0;
    setRide((prev) => prev.kmh === kmh && prev.riding === riding
      ? prev
      : { kmh, riding });
  }), [bridge]);
  const active = state.vehicles.find((v) => v.kind === state.active);
  const charging = useChargeLeft(active?.chargeUntil);
  useEffect(() => {
    if (!state.vehicles.length) return;
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.repeat || (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable))) return;
      if (e.code === "KeyG") {
        e.preventDefault();
        setCallerOpen((v) => !v);
      } else if (e.code === "Escape" && callerOpen) {
        setCallerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state.vehicles.length, callerOpen]);
  if (!state.vehicles.length) return null;
  const base = active && VEHICLES[active.kind];
  const def = base && upgradedVehicle(base, active?.upgrades);
  const ratio = def && def.rangeM ? active!.fuelM / def.rangeM : 1;
  const low = ratio < FUEL_CONFIG.lowRatio;
  const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  const speed = Math.abs(kmh);
  const max = def ? Math.round(def.speed * 3.6) : 0;
  const progress = max ? Math.min(1, speed / max) : 0;
  const energy = def?.rangeM && def.energy !== "none" && active && Number.isFinite(active.fuelM)
    ? `${def.energy === "petrol" ? "Xăng" : "Pin"} · ${formatDistance(active.fuelM)}` : "";
  return (
    <>
    {riding && def && (
      <button type="button" className="vhud-dial" aria-expanded={mobileDetails}
        aria-label={`Tốc độ ${speed} km/h, tối đa ${max} km/h. ${energy}. Chi tiết xe`}
        onClick={() => setMobileDetails(!mobileDetails)}>
        <svg viewBox="0 0 220 220">
        <defs><linearGradient id="vehicleArc"><stop stopColor="#53edcd"/><stop offset="1" stopColor="#8addff"/></linearGradient></defs>
        <circle cx="110" cy="110" r="96" fill="none" stroke="#ffffff30" strokeWidth="7" pathLength="360" strokeDasharray="244 360" transform="rotate(148 110 110)" strokeLinecap="round"/>
        <circle cx="110" cy="110" r="96" fill="none" stroke="url(#vehicleArc)" strokeWidth="7" pathLength="360" strokeDasharray={`${244 * progress} 360`} transform="rotate(148 110 110)" strokeLinecap="round"/>
        {Array.from({ length: 41 }, (_, i) => (
         <path key={i} transform={`rotate(${-122 + i * 6.1} 110 110)`} d={i % 5 ? "M110 21v4" : "M110 21v8"} stroke={i / 40 < progress ? "#b4fff9" : "#ffffff80"} strokeWidth={i % 5 ? 1 : 2} />
        ))}<path transform="rotate(122 110 110)" d="M110 9v15" stroke="#ffb374" strokeWidth="5" strokeLinecap="round"/>
        <text x="110" y="55" fontSize="16">Tốc độ</text>
        <text x="108" y="117" fontWeight={700} letterSpacing="-3" fontSize="76">{speed}</text>
        <text x="110" y="139" fontSize="18">km/h</text>
        <text x="110" y="164" fontSize="16" fill="#ffd1a4">Tối đa {max} km/h</text>
        <text x="110" y="186" fontSize="16">{energy}</text>
        {energy && <><rect x="83" y="193" width="54" height="4" rx="2" fill="#fff5"/><rect x="83" y="193" width={54 * pct / 100} height="4" rx="2" fill="#7cf8dc"/>
        </>}
        </svg>
      </button>
    )}
    <div className="vhud-wrap" data-vehicle-details={riding && mobileDetails ? "" : undefined}>
      <VehicleRadio riding={riding} onToast={onToast} />
      {callerOpen && (
        <div className="vhud-caller" role="dialog" aria-label="Gọi xe nhanh">
          <div className="vhud-caller-head">
            <span>Gọi xe nhanh · {state.vehicles.length} xe</span>
            <button type="button" className="vhud-close" onClick={() => setCallerOpen(false)} aria-label="Đóng">
              ✕
            </button>
          </div>
          {selectionBlock && <p className="vhud-selection-hint">{selectionBlock}</p>}
          <div className="vhud-grid">
            <button
              type="button"
              className={`vhud-item ${state.active === null ? "active" : ""}`}
              disabled={selecting || !!selectionBlock || state.active === null}
              onClick={() => void select(null)}
            >
              <span className="vhud-item-ic"><GiWalk /></span>
              <span className="vhud-item-meta">
                <b>Đi bộ</b>
                <small>Cất xe, chạy bộ</small>
              </span>
            </button>
            {state.vehicles.map((v) => {
              const model = VEHICLES[v.kind];
              const vDef = model && upgradedVehicle(model, v.upgrades);
              const isCurrent = state.active === v.kind;
              const isCharging = !!v.chargeUntil && new Date(v.chargeUntil).getTime() > Date.now();
              const vPct = vDef?.rangeM ? Math.max(0, Math.min(100, Math.round((v.fuelM / vDef.rangeM) * 100))) : 100;
              return (
                <button
                  key={v.kind}
                  type="button"
                  className={`vhud-item ${isCurrent ? "active" : ""}`}
                  disabled={selecting || !!selectionBlock || isCurrent}
                  onClick={() => void select(v.kind)}
                >
                  <img src={`/images/vehicles/${v.kind}.webp`} alt="" className="vhud-item-img" />
                  <span className="vhud-item-meta">
                    <b>{vDef?.name ?? v.kind}</b>
                    {v.plate && <small>{v.plate}</small>}
                    <small>
                      {vDef ? `${Math.round(vDef.speed * 3.6)} km/h` : ""}
                      {vDef && vDef.energy !== "none"
                        ? isCharging
                          ? " · Đang sạc"
                          : ` · ${vPct}% ${vDef.energy === "petrol" ? "xăng" : "pin"}`
                        : " · Đạp chân"}
                    </small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="vhud-dock">
        <div className="vhud-thumb">
          {active ? (
            <img src={`/images/vehicles/${active.kind}.webp`} alt={def?.name ?? active.kind} />
          ) : (
            <GiWalk />
          )}
        </div>

        <div className="vhud-info">
          <div className="vhud-top">
            <span className="vhud-name">{def ? def.name : "Đang đi bộ"}</span>
            {def && !riding && (
              <span className="vhud-speed">
                <b>{kmh}</b>
                <small>km/h · tối đa {max}</small>
              </span>
            )}
          </div>


          {def && def.energy !== "none" && (
            <div className="vhud-energy" title={formatDistance(active!.fuelM)}>
              <div className="vhud-bar">
                <div
                  className={`vhud-fill ${low ? "low" : def.energy}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className={`vhud-energy-txt ${low ? "low" : ""}`}>
                {charging > 0
                  ? `Sạc ${clock(charging)}`
                  : `${def.energy === "petrol" ? "Xăng" : "Pin"} ${formatDistance(active!.fuelM)}${low ? " · sắp cạn!" : ""}`}
              </span>
              {charging > 0 && (
                <FastChargeButton secondsLeft={charging} onToast={onToast} onDone={() => onCharged(active!.kind)} />
              )}
              {low && onNearestStation && (
                <button type="button" className="vhud-station" onClick={() => {
                  if (def.energy !== "none") onNearestStation(position.current, def.energy);
                }}>
                  {def.energy === "petrol" ? "Cây xăng gần nhất" : "Trạm sạc gần nhất"}
                </button>
              )}
              {charging <= 0 && active!.fuelM < FUEL_CONFIG.flushEveryM && <RescueButton onToast={onToast} />}
            </div>
          )}
        </div>

        <div className="vhud-acts">
          {def && onToggleRide && (
            <button
              type="button"
              className={`vhud-btn ${riding ? "is-riding" : ""}`}
              data-ride-toggle
              onClick={onToggleRide}
              title="Lên / xuống xe (phím B)"
            >
              <span>{riding ? "Xuống" : "Lên"}</span>
              <kbd>B</kbd>
            </button>
          )}
          {def && riding && onCycleView && (
            <button
              type="button"
              className="vhud-btn"
              onClick={onCycleView}
              title="Đổi góc nhìn (phím V)"
            >
              <span>Góc nhìn</span>
              <kbd>V</kbd>
            </button>
          )}
          <button
            type="button"
            className={`vhud-btn primary ${callerOpen ? "open" : ""}`}
            onClick={() => setCallerOpen((v) => !v)}
            title="Gọi hoặc đổi xe khác (phím G)"
          >
            <span>{def ? "Đổi xe" : "Gọi xe"}</span>
            <kbd>G</kbd>
          </button>
          {riding && onChat && (
            <button type="button" className="vhud-btn" onClick={onChat}>Chat</button>
          )}
        </div>
      </div>
    </div>
    </>
  );
}

export interface VehicleOrder {
  kind: VehicleCode;
  currency: "GOLD" | "GEMS";
  price: number;
}

function purchaseVehicle(kind: VehicleCode, currency: VehicleOrder["currency"]) {
  return idempotentApi<VehicleState>("v1/city/vehicles/buy", {
    method: "POST", body: JSON.stringify({ kind, currency }),
  });
}

function waitForDraw() {
  return new Promise<void>((resolve) =>
    setTimeout(resolve, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 3000),
  );
}

interface VehiclePurchaseSheetProps {
  order: VehicleOrder;
  onChanged: (next: VehicleState) => void;
  onClose: () => void;
}

export function VehiclePurchaseSheet({ order, onChanged, onClose }: VehiclePurchaseSheetProps) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PlayerVehicleView>();
  const [error, setError] = useState("");
  const { kind, currency, price } = order;
  const name = VEHICLES[kind]!.name;

  async function buy() {
    if (busy || result) return;
    setBusy(true);
    setError("");
    try {
      const [next] = await Promise.all([purchaseVehicle(kind, currency), waitForDraw()]);
      const vehicle = next.vehicles.find((v) => v.kind === kind);
      onChanged(next);
      if (!vehicle?.plate) {
        onClose();
        return;
      }
      setResult(vehicle);
      playSound("ui_reward");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Chưa nhận được kết quả. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title={result ? "Đã lắp biển số" : "Bấm biển xe mới"} onClose={onClose} closeDisabled={busy}>
      <div className="gpn-qlist">
        <div className="vh-pic vh-order-pic"><img src={`/images/vehicles/${kind}.webp`} alt="" /></div>
        <b>{name}</b>
        {result ? (
          <>
            <PlateDetails vehicle={result} expanded />
            <button type="button" className="gpn-btn" autoFocus onClick={onClose}>Xong</button>
          </>
        ) : busy ? <RollingPlate /> : (
          <>
            <p>Giá xe <b>{vnd(price)} {currency === "GEMS" ? "Kim cương" : "Xu"}</b>. Bấm biển để xác nhận mua xe. Mỗi xe chỉ bấm một lần, miễn phí.</p>
            {error && <p className="gpn-err" role="alert">{error}</p>}
            <div className="gpn-row-wrap">
              <button type="button" className="gpn-btn alt" onClick={onClose}>Hủy</button>
              <button type="button" className="gpn-btn" autoFocus onClick={buy}>Bấm biển &amp; mua xe</button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}

function RollingPlate() {
  const [digits, setDigits] = useState("00000");
  useEffect(() => {
    const timer = setInterval(() => setDigits(String(Math.floor(Math.random() * PLATE_CAPACITY)).padStart(5, "0")), 75);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="vh-registration" role="status">
      Đang bấm biển…
      <b aria-hidden="true">{digits.slice(0, 3)}.{digits.slice(3)}</b>
    </div>
  );
}
