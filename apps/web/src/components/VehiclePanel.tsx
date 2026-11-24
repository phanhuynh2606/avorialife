"use client";

// Cửa Hàng Xe (nhận/mua/chọn xe), cây xăng/trạm sạc (nạp đầy) và đồng hồ xăng/pin trên HUD.
import { useState } from "react";
import {
  FUEL_CONFIG,
  FUEL_STATIONS,
  VEHICLES,
  fastChargeCost,
  refuelCost,
  type VehicleCode,
  type VehicleDef,
} from "@avoria/game-config";
import type { PlayerVehicleView } from "@avoria/contracts";
import { api, ApiError } from "../lib/api";
import { useChargeLeft } from "../hooks/use-charge-left";

export interface VehicleState {
  active: VehicleCode | null;
  vehicles: PlayerVehicleView[];
}

const ENERGY_LABEL = { none: "Đạp chân", electric: "Điện", petrol: "Xăng" } as const;
const TIER_LABEL: Record<VehicleDef["tier"], string> = { basic: "Cơ bản", mid: "Trung bình", luxury: "Sang trọng", premium: "Cao cấp", legend: "Huyền thoại" };
const vnd = (n: number) => n.toLocaleString("vi-VN");
const km = (m: number) => (m / 1000).toFixed(1).replace(".", ",");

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
  onChanged,
  onToast,
  shop = "tiem_xe_dap",
}: {
  /** Mã POI bán xe; xe hiện theo VEHICLES[kind].soldAt. */
  shop?: string;
  level: number;
  state: VehicleState;
  onChanged: (next: VehicleState) => void;
  onToast: (m: string) => void;
}) {
  const [busy, run] = useBusy(onToast);
  return (
    <div className="gpn-qlist">
      <p>Đạt cấp là mở mua, có thể sở hữu nhiều xe và chọn xe muốn đi. Phím <b>B</b> để lên/xuống xe ngoài phố.</p>
      <div className="vh-grid">
      {Object.entries(VEHICLES)
        .filter(([, v]) => v.soldAt === shop)
        .map(([kind, v]) => {
        const owned = state.vehicles.some((x) => x.kind === kind);
        const active = state.active === kind;
        const locked = !owned && level < v.unlockLevel;
        const buy = (currency: "GOLD" | "GEMS") =>
          run(async () => {
            const res = await api<VehicleState>("v1/city/vehicles/buy", {
              method: "POST",
              headers: { "Idempotency-Key": crypto.randomUUID() },
              body: JSON.stringify({ kind, currency }),
            });
            onChanged(res);
            onToast(v.priceXu ? `✓ Đã mua ${v.name}!` : `✓ Đã nhận ${v.name}! Bấm B để đạp xe`);
          }, "Chưa mua được xe");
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
            <span className={`vh-tier vh-${v.tier}`}>{TIER_LABEL[v.tier]}</span>
            <div className="vh-pic">
              <img src={`/images/vehicles/${kind}.webp`} alt={v.name} loading="lazy" />
              {locked && <span className="vh-lock">🔒 Cần cấp {v.unlockLevel}</span>}
              {owned && <span className="vh-own">{active ? "★ Đang đi" : "✓ Đã có"}</span>}
            </div>
            <b className="vh-name">{v.name}</b>
            <div className="vh-stats">
              <span>⚡ {Math.round(v.speed * 3.6)} km/h</span>
              <span>{v.energy === "electric" ? "🔋" : v.energy === "petrol" ? "⛽" : "🦵"} {v.rangeM ? `${km(v.rangeM)} km` : ENERGY_LABEL[v.energy]}</span>
            </div>
            {owned ? (
              <button type="button" className="vh-btn vh-btn-go" disabled={busy || active} onClick={choose}>
                {active ? "Đang đi" : "Đi xe này"}
              </button>
            ) : (
              <div className="vh-buy">
                <button type="button" className="vh-btn vh-btn-xu" disabled={busy || locked} onClick={() => buy("GOLD")}>
                  {v.priceXu ? <>🪙 {vnd(v.priceXu)}</> : "Nhận miễn phí"}
                </button>
                {v.priceXu > 0 && v.priceGems != null && (
                  <button type="button" className="vh-btn vh-btn-gem" disabled={busy || locked} onClick={() => buy("GEMS")}>
                    💎 {vnd(v.priceGems)}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      </div>
    </div>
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
          const res = await api<{ cost: number }>("v1/city/vehicles/fast-charge", {
            method: "POST",
            headers: { "Idempotency-Key": crypto.randomUUID() },
          });
          onDone();
          onToast(`⚡ Sạc nhanh xong (-${res.cost} Xu)`);
        }, "Chưa sạc nhanh được")
      }
    >
      ⚡ Sạc nhanh ngay — {fastChargeCost(secondsLeft)} Xu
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
  const def = active ? (VEHICLES[active.kind] ?? null) : null;
  const cost = active ? refuelCost(active.kind, active.fuelM) : 0;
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
            {def.name}: còn {km(active!.fuelM)}/{km(def.rangeM)} km
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || cost <= 0 || charging > 0}
            onClick={() =>
              run(async () => {
                const res = await api<{ kind: VehicleCode; fuelM: number; cost: number; chargeUntil: string | null }>(
                  "v1/city/vehicles/refuel",
                  {
                    method: "POST",
                    headers: { "Idempotency-Key": crypto.randomUUID() },
                    body: JSON.stringify({ stationCode: code }),
                  },
                );
                onRefueled(res.kind, res.fuelM, res.chargeUntil);
                onToast(
                  res.chargeUntil
                    ? `⚡ Đang sạc (-${res.cost} Xu), chờ sạc xong mới đi được xe`
                    : `✓ Đã đổ đầy xăng (-${res.cost} Xu)`,
                );
              }, "Chưa nạp được")
            }
          >
            {charging > 0
              ? `⚡ Đang sạc… còn ${clock(charging)}`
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

/** Đồng hồ xăng/pin xe đang chọn + đổi nhanh giữa các xe đã có. */
export function VehicleGauge({
  state,
  onSelect,
  onCharged,
  onToast,
  speed = 0,
  pushing = false,
}: {
  /** đang dắt xe qua phố đi bộ cuối tuần */
  pushing?: boolean;
  /** m/s thật của xe đang lái, hiện thành km/h */
  speed?: number;
  state: VehicleState;
  onSelect: (kind: VehicleCode | null) => void;
  /** Sạc nhanh xong: bỏ chargeUntil của xe này. */
  onCharged: (kind: VehicleCode) => void;
  onToast: (m: string) => void;
}) {
  const active = state.vehicles.find((v) => v.kind === state.active);
  const charging = useChargeLeft(active?.chargeUntil);
  if (!state.vehicles.length) return null;
  const def = active ? (VEHICLES[active.kind] ?? null) : null;
  const ratio = def && def.rangeM ? active!.fuelM / def.rangeM : 1;
  const low = ratio < FUEL_CONFIG.lowRatio;
  return (
    <div
      style={{
        position: "fixed",
        left: 12,
        bottom: 96,
        zIndex: 20,
        padding: "6px 10px",
        borderRadius: 10,
        background: "rgba(250,243,226,0.94)",
        border: "2px solid #8a5f3b",
        color: "#3d2a1a",
        fontSize: 13,
        minWidth: 150,
      }}
    >
      <select
        aria-label="Chọn xe"
        value={state.active ?? ""}
        onChange={(e) => onSelect((e.target.value || null) as VehicleCode | null)}
        style={{ width: "100%", background: "transparent", border: 0, fontWeight: 700, color: "inherit" }}
      >
        <option value="">Đi bộ</option>
        {state.vehicles.map((v) => (
          <option key={v.kind} value={v.kind}>
            {VEHICLES[v.kind]?.name ?? v.kind}
          </option>
        ))}
      </select>
      {def && (
        <div style={{ display: "flex", alignItems: "baseline", gap: 4, marginTop: 2 }}>
          <b style={{ fontSize: 26, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{Math.round(speed * 3.6)}</b>
          <small>km/h · tối đa {Math.round(def.speed * 3.6)}</small>
        </div>
      )}
      {pushing && (
        <div style={{ marginTop: 4, padding: "2px 6px", borderRadius: 6, background: "#c8342b", color: "#fff", fontSize: 12 }}>
          🚶 Phố đi bộ cuối tuần — dắt xe
        </div>
      )}
      {def && (
        <small style={{ opacity: 0.75 }}>
          <b>B</b> lên/xuống xe · <b>V</b> đổi góc nhìn
        </small>
      )}
      {def && def.energy !== "none" && (
        <div title={`${km(active!.fuelM)} km`} style={{ marginTop: 4 }}>
          <div style={{ height: 6, borderRadius: 3, background: "#d9cdb3", overflow: "hidden" }}>
            <div
              style={{
                width: `${Math.max(0, Math.min(1, ratio)) * 100}%`,
                height: "100%",
                background: low ? "#c8342b" : def.energy === "petrol" ? "#e0a030" : "#2e9c63",
              }}
            />
          </div>
          <small style={{ color: low ? "#c8342b" : undefined }}>
            {charging > 0
              ? `⚡ Đang sạc… ${clock(charging)}`
              : `${def.energy === "petrol" ? "Xăng" : "Pin"} ${km(active!.fuelM)} km${low ? " · sắp cạn!" : ""}`}
          </small>
          <FastChargeButton secondsLeft={charging} onToast={onToast} onDone={() => onCharged(active!.kind)} />
        </div>
      )}
    </div>
  );
}
