"use client";

// Bảng Lán Xe tại Nông trại: xem toàn bộ xe đã sở hữu, chọn xe đậu dưới lán và lái ra phố (không sạc miễn phí ở vườn).
import { useState } from "react";
import type { PlayerVehicleView } from "@avoria/contracts";
import { plateSeries, FUEL_CONFIG, formatDistance, upgradedVehicle, VEHICLES, type VehicleCode, vehicleCategoryLabel } from "@avoria/game-config";
import { api, ApiError } from "../lib/api";
import { useChargeLeft } from "../hooks/use-charge-left";
import { PlateDetails } from "./PlateDetails";
import { GamePanel } from "./ui";
import { GiCar, VehIcon } from "./icons";
import type { VehicleState } from "./VehiclePanel";
import { VehiclePreview } from "./VehiclePreview";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function GarageCard({
  vehicle,
  onChanged,
  active,
  busy,
  onSelect,
}: {
  onChanged: (next: VehicleState) => void;
  vehicle: PlayerVehicleView;
  active: boolean;
  busy: boolean;
  onSelect: () => void;
}) {
  const { kind, fuelM, chargeUntil } = vehicle;
  const base = VEHICLES[kind];
  const charging = useChargeLeft(chargeUntil);
  if (!base) return null;
  const def = upgradedVehicle(base, vehicle.upgrades);
  const ratio = def.rangeM ? fuelM / def.rangeM : 1;
  const low = def.energy !== "none" && ratio < FUEL_CONFIG.lowRatio;
  return (
    <div className={`vh-card vh-c-${def.tier}${active ? " is-active" : ""}`}>
      <span className={`vh-tier vh-${def.tier}`}>{vehicleCategoryLabel(kind, def)}</span>
      <div className="vh-pic">
        <img src={`/images/vehicles/${kind}.webp`} alt={def.name} loading="lazy" />
        <span className="vh-own">{active ? "★ Đang đậu ở lán" : "✓ Trong kho"}</span>
        <VehiclePreview kind={kind} name={def.name} owned={vehicle} onChanged={onChanged} />
      </div>
      <b className="vh-name">{def.name}</b>
      <div className="vh-stats">
        <span><VehIcon.speed /> {Math.round(def.speed * 3.6)} km/h</span>
        <span>
          {def.energy === "none"
            ? <><VehIcon.pedal /> Đạp chân</>
            : charging > 0
              ? <><VehIcon.charge /> Sạc {clock(charging)}</>
              : <>{def.energy === "electric" ? <VehIcon.battery /> : <VehIcon.fuel />} Còn {formatDistance(fuelM)} / {def.energy === "electric" ? "Đầy pin" : "Đầy bình"} {formatDistance(def.rangeM)}</>}
        </span>
      </div>
      {vehicle.plate ? <PlateDetails vehicle={vehicle} /> : plateSeries(def).length > 0 && (
        <small>Đến nơi bán xe để bấm biển miễn phí.</small>
      )}
      {low && charging <= 0 && <small style={{ color: "#c8342b", fontWeight: 700 }}>Sắp cạn — nạp tại phố</small>}
      <button type="button" className="vh-btn vh-btn-go" disabled={busy || active} onClick={onSelect}>
        {active ? "Đang đậu ở lán" : "Đem ra đậu"}
      </button>
    </div>
  );
}

export function GaragePanel({
  state,
  inCity = false,
  embedded = false,
  selectionBlock,
  onChanged,
  onDriveToCity,
  onClose,
  onToast,
}: {
  state: VehicleState;
  inCity?: boolean;
  embedded?: boolean;
  selectionBlock: string | null;
  onChanged: (next: VehicleState) => void;
  onDriveToCity: () => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const active = state.vehicles.find((v) => v.kind === state.active);
  const charging = useChargeLeft(active?.chargeUntil);

  const select = async (kind: VehicleCode | null) => {
    setBusy(true);
    try {
      const next = await api<VehicleState>("v1/city/vehicles/active", {
        method: "POST",
        body: JSON.stringify({ kind }),
      });
      onChanged(next);
      onToast(kind ? `✓ Đã đưa ${VEHICLES[kind]?.name ?? kind} ra lán` : "✓ Đã cất xe vào kho");
    } catch (e) {
      onToast(e instanceof ApiError ? e.message : "Chưa đổi được xe");
    } finally {
      setBusy(false);
    }
  };

  return (
    <GamePanel title="Lán Xe Nông Trại" icon={<GiCar />} onClose={onClose} embedded={embedded}>
      <div className="gpn-qlist">
        <p style={{ margin: 0 }}>
          Chọn 1 chiếc đậu dưới lán để chuẩn bị ra phố. Đổ xăng & sạc điện thực hiện tại Cây xăng / Trạm sạc ngoài phố.
        </p>
        {selectionBlock && <p className="gpn-hint">{selectionBlock}</p>}
        {state.vehicles.length === 0 ? (
          <p className="gpn-empty">
            Bạn chưa có xe. Từ <b>cấp {VEHICLES.bicycle!.unlockLevel}</b>, ghé cửa hàng xe ngoài phố để nhận {VEHICLES.bicycle!.name} miễn phí.
          </p>
        ) : (
          <>
            <div className="gpn-row-wrap">
              {!inCity && active && charging <= 0 && (
                <button
                  type="button"
                  className="gpn-btn"
                  disabled={busy}
                  onClick={() => {
                    onClose();
                    onDriveToCity();
                  }}
                >
                  Lái {VEHICLES[active.kind]?.name ?? "xe"} ra phố
                </button>
              )}
              {active && (
                <button type="button" className="gpn-btn alt" disabled={busy || !!selectionBlock} onClick={() => void select(null)}>
                  Cất xe (đi bộ)
                </button>
              )}
            </div>
            <div className="vh-grid">
              {state.vehicles.map((v) => (
                <GarageCard
                  key={v.kind}
                  vehicle={v} onChanged={onChanged}
                  active={state.active === v.kind}
                  busy={busy || !!selectionBlock}
                  onSelect={() => void select(v.kind)}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </GamePanel>
  );
}
