"use client";

import { useEffect, useState } from "react";
import { POIS, SPAWN_POINT, ZONES, distance, type ZoneId } from "@avoria/game-config";
import type { GameBridge } from "@avoria/game-client/bridge";

/** Danh mục POI + mũi tên chỉ đường ngoài phố; tự nghe bridge "cityMove" để không làm PlayPage render lại. */
export function CityPoiNav({
  bridge,
  initialPos = SPAWN_POINT,
  onReturnFarm,
}: {
  bridge: GameBridge;
  initialPos?: { x: number; y: number };
  onReturnFarm: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [targetCode, setTargetCode] = useState<string | null>(null);
  const [pos, setPos] = useState({ x: initialPos.x, y: initialPos.y, heading: 0 });

  useEffect(() => {
    setPos((p) => ({ ...p, x: initialPos.x, y: initialPos.y }));
  }, [initialPos.x, initialPos.y]);

  useEffect(
    () =>
      bridge.onEvent((ev) => {
        if (ev.type === "cityMove") setPos({ x: ev.x, y: ev.y, heading: ev.heading });
      }),
    [bridge],
  );

  const target = targetCode ? POIS.find((p) => p.code === targetCode) ?? null : null;
  const targetDist = target ? Math.round(distance(pos, target.at)) : 0;
  // heading = azimuthAngle của camera (0 nhìn về -y); đổi sang góc xoay mũi tên trên màn hình (0° = lên trên)
  const arrowDeg = target
    ? ((Math.atan2(target.at.x - pos.x, -(target.at.y - pos.y)) + pos.heading) * 180) / Math.PI
    : 0;

  return (
    <>
      <div style={{ position: "fixed", top: 72, right: 14, zIndex: 30, display: "flex", gap: 8 }}>
        <button type="button" className="gpn-btn" onClick={() => setOpen((o) => !o)}>
          {open ? "Đóng bản đồ" : "🗺️ Chỉ đường phố"}
        </button>
        <button type="button" className="gpn-btn" onClick={onReturnFarm}>
          🏡 Về vườn
        </button>
      </div>

      {target && (
        <div
          className="guest-bar"
          style={{ top: 116, bottom: "auto", right: 14, left: "auto", transform: "none", width: "auto", padding: "8px 12px" }}
          role="status"
        >
          <span
            aria-hidden
            style={{
              display: "inline-block",
              fontSize: 20,
              transform: `rotate(${arrowDeg}deg)`,
              transition: "transform 80ms linear",
            }}
          >
            ⬆️
          </span>
          <div className="guest-txt">
            <b>{target.name}</b>
            <small>Còn {targetDist} m</small>
          </div>
          <button type="button" className="gpn-btn" onClick={() => setTargetCode(null)}>
            ✕
          </button>
        </div>
      )}

      {open && (
        <div
          className="gp-panel"
          style={{
            position: "fixed",
            top: 116,
            right: 14,
            zIndex: 35,
            width: 300,
            maxHeight: "62vh",
            overflowY: "auto",
            padding: 12,
          }}
        >
          {(Object.keys(ZONES) as ZoneId[]).map((zid) => (
            <div key={zid} style={{ marginBottom: 10 }}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6, opacity: 0.85 }}>
                {ZONES[zid].name}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {POIS.filter((p) => p.zoneId === zid).map((p) => {
                  const d = Math.round(distance(pos, p.at));
                  const active = targetCode === p.code;
                  return (
                    <button
                      key={p.code}
                      type="button"
                      className="gpn-btn"
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        width: "100%",
                        textAlign: "left",
                        outline: active ? "2px solid #ffd34a" : undefined,
                      }}
                      onClick={() => {
                        setTargetCode(p.code);
                        setOpen(false);
                      }}
                    >
                      <span>
                        {p.name}
                        {p.minLevel > 1 ? ` (Lv ${p.minLevel})` : ""}
                      </span>
                      <small style={{ opacity: 0.8 }}>{d} m</small>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
