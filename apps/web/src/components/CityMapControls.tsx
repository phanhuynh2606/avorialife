import { Compass } from "./CityMinimap";
import type { MapMode } from "./city-map-view";

export function CityMapControls({
  fullMode,
  switchMode,
  changeZoom,
  zoomRatio,
}: {
  fullMode: MapMode;
  switchMode: (mode: MapMode) => void;
  changeZoom: (factor: number) => void;
  zoomRatio: number;
}) {
  return (
    <div className="cm-ctrl-pill">
      <span className="cm-ctrl-north">
        <Compass />
      </span>
      <button
        type="button"
        className={fullMode === "all" ? "on" : ""}
        onClick={() => switchMode("all")}
        title="Xem toàn khu"
      >
        Toàn khu
      </button>
      <button
        type="button"
        className={fullMode === "near" ? "on" : ""}
        onClick={() => switchMode("near")}
        title="Về vị trí của tôi"
      >
        ⌖ Quanh tôi
      </button>
      <span className="cm-ctrl-sep" />
      <button
        type="button"
        onClick={() => changeZoom(1.35)}
        aria-label="Phóng to"
        title="Phóng to"
      >
        +
      </button>
      <button
        type="button"
        onClick={() => changeZoom(1 / 1.35)}
        aria-label="Thu nhỏ"
        title="Thu nhỏ"
      >
        −
      </button>
      <span className="cm-ctrl-scale num">{zoomRatio.toFixed(1)}×</span>
    </div>
  );
}
