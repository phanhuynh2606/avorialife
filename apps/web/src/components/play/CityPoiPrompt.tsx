"use client";

import { useEffect, useState } from "react";
import {
  FUEL_STATIONS,
  INTERIORS,
  PARK_POI_CODE,
  POI_SERVICE,
  POIS,
  SPAWN_POINT,
  cityPoiShortcut,
  inParkArea,
  isAtExactPoi,
  nearestCityPoi,
  type PoiDef,
  type PoiService,
  type Point,
} from "@avoria/game-config";
import type { GameBridge } from "@avoria/game-client/bridge";
import { jobAt } from "../JobPanel";
import { GiCardboardBox } from "../icons";

const SERVICE_LABELS: Partial<Record<PoiService, string>> = {
  [POI_SERVICE.VET]: "Khám & nhận nuôi",
  [POI_SERVICE.VEHICLE_SHOP]: "Xem cửa hàng xe",
  [POI_SERVICE.FISHING]: "Câu cá",
  [POI_SERVICE.TAILOR]: "May đồ",
  [POI_SERVICE.SALON]: "Gội đầu",
  [POI_SERVICE.MARKET]: "Chợ Trời",
  [POI_SERVICE.SEED_SHOP]: "Mua hạt giống",
  [POI_SERVICE.BUY_PRODUCE]: "Bán nông sản",
  [POI_SERVICE.MINIGAME]: "Sảnh trò chơi",
  [POI_SERVICE.REST_TEA]: "Nghỉ trà đá",
  [POI_SERVICE.REST_BENCH]: "Nghỉ ghế đá",
  [POI_SERVICE.MEALS]: "Ăn uống",
  [POI_SERVICE.LICENSE_EXAM]: "Thi bằng lái",
  [POI_SERVICE.WARD_OFFICE]: "Xem bảng phường",
};

function poiActionLabel(poi: PoiDef): string {
  const fuel = FUEL_STATIONS[poi.code];
  if (fuel === "petrol") return "Đổ xăng";
  if (fuel === "electric") return "Sạc điện";
  if (INTERIORS[poi.code]) return "Vào bên trong";
  for (const service of poi.services ?? []) {
    const label = SERVICE_LABELS[service];
    if (label) return label;
  }
  if (jobAt(poi.code)) return "Làm thêm";
  return "Tương tác";
}

interface CityPoiPromptProps {
  bridge: GameBridge;
  initialPos?: Point;
  hasVehicle: boolean;
  hidden?: boolean;
  shipperTarget?: string | null;
  onOpenShipper: () => void;
}

/** Dải gợi ý [E] / chạm mở nhanh khi đứng trong vùng tương tác POI hoặc điểm Shipper ngoài phố. */
export function CityPoiPrompt({
  bridge,
  initialPos = SPAWN_POINT,
  hasVehicle,
  hidden = false,
  shipperTarget,
  onOpenShipper,
}: CityPoiPromptProps) {
  const [pos, setPos] = useState<Point>(initialPos);
  const [mounted, setMounted] = useState(false);
  const [showParkNotice, setShowParkNotice] = useState(false);
  const inPark = inParkArea(pos);

  // The first POI lookup builds the collision index if the scene hasn't warmed it yet.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    setPos(initialPos);
  }, [initialPos.x, initialPos.y]);

  useEffect(
    () =>
      bridge.onEvent((ev) => {
        if (ev.type === "cityMove") {
          setPos({ x: ev.x, y: ev.y });
        }
      }),
    [bridge],
  );

  // Chỉ hiển thị khi bước qua ranh, không chạy lại theo từng bản tin di chuyển.
  useEffect(() => {
    setShowParkNotice(inPark);
    if (!inPark) return;
    const timer = setTimeout(() => setShowParkNotice(false), 3500);
    return () => clearTimeout(timer);
  }, [inPark]);

  if (!mounted || hidden) return null;
  const nearest = nearestCityPoi(pos);
  const shortcut = cityPoiShortcut(nearest, inPark);
  const shipperPoi =
    shipperTarget && isAtExactPoi(pos, shipperTarget)
      ? (POIS.find((p) => p.code === shipperTarget) ?? null)
      : null;

  if (!nearest && !shipperPoi && !inPark) return null;

  return (
    <div
      className={`poi-prompt-wrap${hasVehicle ? " with-vehicle" : ""}`}
      role="region"
      aria-label="Gợi ý tương tác địa điểm"
    >
      {inPark && (
        <div className="poi-prompt-park">
          {showParkNotice && (
            <span className="poi-prompt-park-notice" role="status">Đang ở công viên — chơi được trò chơi</span>
          )}
          <button
            type="button"
            className="poi-prompt"
            onClick={() => bridge.emit({ type: "openCityPoi", code: PARK_POI_CODE, minigame: true })}
          >
            {shortcut?.minigame && <kbd>E</kbd>}
            <span>Mở sảnh trò chơi</span>
          </button>
        </div>
      )}
      {shipperPoi && (
        <button
          type="button"
          className="poi-prompt shipper"
          onClick={onOpenShipper}
        >
          <span>
            <GiCardboardBox aria-hidden /> Mở đơn Shipper ·{" "}
            <b>{shipperPoi.name}</b>
          </span>
        </button>
      )}
      {nearest && (
        <button
          type="button"
          className="poi-prompt"
          onClick={() => bridge.emit({ type: "openCityPoi", code: nearest.code })}
        >
          {shortcut && !shortcut.minigame && <kbd>E</kbd>}
          <span>
            {poiActionLabel(nearest)} · <b>{nearest.name}</b>
          </span>
        </button>
      )}
    </div>
  );
}
