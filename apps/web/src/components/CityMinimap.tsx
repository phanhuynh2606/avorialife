"use client";

import { minimapHandle } from "./hud-drag";
import { useEffect, useRef, useState } from "react";
import { formatDistance, type PoiDef, type Point } from "@avoria/game-config";
import { useSetting } from "../lib/settings";
import { useCompactHud } from "../hooks/use-compact-hud";
import { CityMap2D } from "./CityMap2D";
import { fitWidthZoom, type MapMode } from "./city-map-view";
import styles from "./city-map-hud.module.css";

const MINI_ASPECT = 226 / 132;
const MINI_COLLAPSED_KEY = "avoria.city.minimap.collapsed";
const MINI_COMPACT_QUERY = "(width < 900px), (height < 700px)";
// Ghim/mũi tên tính theo cỡ bản đồ lớn; khung nhỏ chỉ ~230px nên phóng lên cho khỏi còn 1px
const MINI_PIN_SCALE = 3;

interface CityMinimapProps {
  subtitle: string;
  pos: Point & { heading: number };
  rotation: number;
  target: PoiDef | null;
  route: readonly Point[];
  routeDist: number;
  level: number;
  marks: Record<string, string>;
  /** Lộ trình nhiều chặng: vẽ số ghim và nét đứt các chặng sau. */
  stops?: readonly PoiDef[];
  nextLegs?: readonly (readonly Point[])[];
  onOpenMap: () => void;
  onPickPoi: (poi: PoiDef) => void;
}

export function CityMinimap({
  subtitle,
  pos,
  rotation,
  target,
  route,
  routeDist,
  level,
  marks,
  stops,
  nextLegs,
  onOpenMap,
  onPickPoi,
}: CityMinimapProps) {
  const [miniPreference, setMiniPreference] = useState<boolean | null>(null);
  const [miniCompact, setMiniCompact] = useState(true);
  const [miniMode, setMiniMode] = useState<MapMode>("near");
  const [jobsOnly, setJobsOnly] = useState(false);
  const [aspect, setAspect] = useState(MINI_ASPECT);
  const frame = useRef<HTMLDivElement>(null);
  const mapRotate = useSetting("mapRotate");
  const compactHud = useCompactHud();
  const miniCollapsed = !compactHud && (miniPreference ?? miniCompact);
  const miniRotation = mapRotate && miniMode === "near" ? rotation : undefined;

  const toggleMinimap = () => {
    const collapsed = !miniCollapsed;
    setMiniPreference(collapsed);
    try {
      localStorage.setItem(MINI_COLLAPSED_KEY, String(collapsed));
    } catch {
      // Giữ lựa chọn trong phiên hiện tại.
    }
  };

  useEffect(() => {
    const compact = window.matchMedia(MINI_COMPACT_QUERY);
    const sync = () => setMiniCompact(compact.matches);
    sync();
    compact.addEventListener("change", sync);
    try {
      const saved = localStorage.getItem(MINI_COLLAPSED_KEY);
      if (saved === "true" || saved === "false")
        setMiniPreference(saved === "true");
    } catch {
      // Vẫn dùng được minimap khi trình duyệt chặn lưu tùy chọn.
    }
    return () => compact.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      if (width && height) setAspect(width / height);
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [miniCollapsed]);

  return (
    <div className="cm-mini-card">
      <div className={`cm-mini-head ${styles.dragHandle}`} ref={minimapHandle}>
        <span className="cm-mini-dot" aria-hidden />
        <div className="cm-mini-title">
          <b>{jobsOnly ? "Chỉ việc làm" : "Bản đồ nhỏ"}</b>
          <small>{subtitle}</small>
        </div>
        <button
          type="button"
          className="cm-mini-ic"
          onClick={onOpenMap}
          title="Mở bản đồ lớn (M)"
          aria-label="Mở bản đồ lớn"
        >
          ⤢
        </button>
        <button
          type="button"
          className="cm-mini-ic cm-mini-collapse"
          onClick={toggleMinimap}
          aria-expanded={!miniCollapsed}
          title={miniCollapsed ? "Mở bản đồ nhỏ" : "Thu gọn bản đồ nhỏ"}
          aria-label={miniCollapsed ? "Mở bản đồ nhỏ" : "Thu gọn bản đồ nhỏ"}
        >
          {miniCollapsed ? "⌄" : "⌃"}
        </button>
      </div>

      {!miniCollapsed && (
        <>
          <div className="cm-mini" ref={frame} onClick={onOpenMap}>
            <CityMap2D
              center={pos}
              marks={marks}
              filter={jobsOnly ? "jobs" : "all"}
              zoom={miniMode === "near" ? 5.5 : fitWidthZoom(aspect)}
              aspect={aspect}
              pos={pos}
              target={target}
              route={route}
              stops={stops}
              nextLegs={nextLegs}
              level={level}
              showLabels={false}
              pinScale={MINI_PIN_SCALE}
              streetScale={miniMode === "near" ? 3.4 : 0}
              rotation={miniRotation}
              edgeDistance={target ? formatDistance(routeDist) : undefined}
              onPickPoi={onPickPoi}
            />
          </div>
          {compactHud && <button type="button" className="cm-mini-mobile-open" aria-label="Mở bản đồ lớn" onClick={onOpenMap} />}
          <div className={`cm-mini-foot ${styles.miniFooter}`}>
            <button type="button" className="gpn-btn sm alt" aria-label="Chỉ hiện việc làm" aria-pressed={jobsOnly} onClick={() => setJobsOnly(!jobsOnly)}>{jobsOnly ? "✓ Việc làm" : "Việc làm"}</button>
            <button
              type="button"
              className={`cm-mini-mode ${styles.miniMode}`}
              onClick={() => setMiniMode((m) => (m === "near" ? "all" : "near"))}
              title="Đổi chế độ Quanh tôi / Toàn khu"
            >
              {miniMode === "near" ? "Quanh tôi" : "Toàn khu"}
            </button>
            <Compass
              key={miniRotation === undefined ? "north-up" : "heading-up"}
              rotation={miniRotation}
            />
          </div>
        </>
      )}
    </div>
  );
}

/** La bàn nhỏ: kim chỉ Bắc xoay theo bản đồ. */
export function Compass({ rotation }: { rotation?: number }) {
  return (
    <span className="cm-compass" title="Hướng Bắc">
      <i
        className={rotation === undefined ? undefined : styles.rotating}
        style={
          rotation === undefined
            ? undefined
            : { transform: `rotate(${rotation}deg)` }
        }
      >
        ↑
      </i>{" "}
      Bắc
    </span>
  );
}
