"use client";

import { useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useState } from "react";
import * as THREE from "three/webgpu";
import {
  googleSatelliteUrl,
  hanoiToGeo,
  loadSatelliteCanvas,
  map4dUrl,
  osmUrl,
  streetViewUrl,
  type MapBounds,
} from "./hanoi-reference";
import type { Point } from "./hanoi-walk";
import styles from "./hanoi.module.css";

interface SatelliteOverlayProps {
  bounds: MapBounds;
  visible: boolean;
  opacity: number;
  aboveRoofs: boolean;
  pickMode: boolean;
  pinned?: Point;
  onPick: (point: Point) => void;
  onStatusChange?: (status: "idle" | "loading" | "ready" | "error") => void;
}

/** Phủ ảnh vệ tinh Esri khớp đúng toạ độ mét của HANOI_MAP + mặt phẳng bắt điểm click soi toạ độ. */
export function SatelliteOverlay({
  bounds,
  visible,
  opacity,
  aboveRoofs,
  pickMode,
  pinned,
  onPick,
  onStatusChange,
}: SatelliteOverlayProps) {
  const invalidate = useThree((s) => s.invalidate);
  const [texture, setTexture] = useState<THREE.CanvasTexture | null>(null);

  useEffect(() => {
    if (!visible || texture) return;
    const controller = new AbortController();
    onStatusChange?.("loading");
    loadSatelliteCanvas(bounds, 18, controller.signal)
      .then((canvas) => {
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        setTexture(tex);
        onStatusChange?.("ready");
        invalidate();
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        onStatusChange?.("error");
      });
    return () => controller.abort();
  }, [bounds, invalidate, onStatusChange, texture, visible]);

  useEffect(() => () => texture?.dispose(), [texture]);
  useEffect(() => {
    invalidate();
  }, [aboveRoofs, invalidate, opacity, pinned, visible]);

  const width = bounds.east - bounds.west;
  const depth = bounds.south - bounds.north;
  const cx = (bounds.west + bounds.east) / 2;
  const cz = (bounds.north + bounds.south) / 2;
  const y = aboveRoofs ? 28 : 0.28;

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (!pickMode || event.delta > 4) return;
    event.stopPropagation();
    onPick({
      x: Math.round(event.point.x * 100) / 100,
      y: Math.round(event.point.z * 100) / 100,
    });
  };

  return (
    <>
      {visible && texture && (
        <mesh
          position={[cx, y, cz]}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={aboveRoofs ? 5 : 1}
        >
          <planeGeometry args={[width, depth]} />
          <meshBasicMaterial
            map={texture}
            transparent
            opacity={opacity}
            depthWrite={false}
          />
        </mesh>
      )}
      {pickMode && (
        <mesh
          position={[cx, 0.3, cz]}
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={handleClick}
        >
          <planeGeometry args={[width, depth]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      {pinned && (
        <group position={[pinned.x, 0.35, pinned.y]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[1.1, 1.8, 24]} />
            <meshBasicMaterial color="#ff5a4f" side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 12, 0]}>
            <cylinderGeometry args={[0.25, 0.25, 24, 8]} />
            <meshBasicMaterial color="#ff5a4f" />
          </mesh>
          <mesh position={[0, 24.5, 0]}>
            <sphereGeometry args={[1.1, 12, 10]} />
            <meshBasicMaterial color="#ffd24c" />
          </mesh>
        </group>
      )}
    </>
  );
}

interface ReferenceControlsProps {
  satellite: boolean;
  onToggleSatellite: () => void;
  satelliteStatus: "idle" | "loading" | "ready" | "error";
  opacity: number;
  onOpacityChange: (value: number) => void;
  aboveRoofs: boolean;
  onToggleAboveRoofs: () => void;
  pickMode: boolean;
  onTogglePickMode: () => void;
  activePoint?: Point;
  pointLabel: string;
  onClearPin?: () => void;
}

/** Khối nút đối chiếu ảnh vệ tinh + mở thẳng Street View / Map4D tại điểm đang chọn. */
export function ReferenceControls({
  satellite,
  onToggleSatellite,
  satelliteStatus,
  opacity,
  onOpacityChange,
  aboveRoofs,
  onToggleAboveRoofs,
  pickMode,
  onTogglePickMode,
  activePoint,
  pointLabel,
  onClearPin,
}: ReferenceControlsProps) {
  const [copied, setCopied] = useState(false);
  const geo = activePoint ? hanoiToGeo(activePoint.x, activePoint.y) : null;

  const copyCoord = () => {
    if (!activePoint) return;
    const text = `{ x: ${activePoint.x}, y: ${activePoint.y} }`;
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  };

  return (
    <div className={styles.refBox}>
      <div className={styles.actions}>
        <button
          type="button"
          aria-pressed={satellite}
          onClick={onToggleSatellite}
        >
          {satelliteStatus === "loading" ? "Đang tải vệ tinh…" : "Ảnh vệ tinh"}
        </button>
        <button
          type="button"
          aria-pressed={pickMode}
          onClick={onTogglePickMode}
        >
          Chấm tọa độ
        </button>
        {satellite && (
          <button
            type="button"
            aria-pressed={aboveRoofs}
            onClick={onToggleAboveRoofs}
          >
            {aboveRoofs ? "Phủ trên mái" : "Phủ mặt đất"}
          </button>
        )}
      </div>
      {satellite && (
        <label className={styles.sliderRow}>
          <span>Độ mờ {Math.round(opacity * 100)}%</span>
          <input
            type="range"
            min={0.15}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => onOpacityChange(Number(e.target.value))}
          />
        </label>
      )}
      {satelliteStatus === "error" && (
        <p className={styles.refNote}>Không tải được ảnh vệ tinh (kiểm tra mạng).</p>
      )}
      {pickMode && !activePoint && (
        <p className={styles.refNote}>Click lên map 3D để lấy tọa độ & mở Street View.</p>
      )}
      {activePoint && geo && (
        <div className={styles.coordCard}>
          <div className={styles.coordHeader}>
            <strong>{pointLabel}</strong>
            <span>
              <button type="button" className={styles.miniBtn} onClick={copyCoord}>
                {copied ? "Đã copy" : "Copy x,y"}
              </button>
              {onClearPin && (
                <button type="button" className={styles.miniBtn} onClick={onClearPin}>
                  ✕
                </button>
              )}
            </span>
          </div>
          <div className={styles.coordText}>
            Game: ({activePoint.x.toFixed(1)}, {activePoint.y.toFixed(1)})
            <br />
            GPS: {geo.lat.toFixed(6)}, {geo.lon.toFixed(6)}
          </div>
          <div className={styles.refLinks}>
            <a href={streetViewUrl(geo.lat, geo.lon)} target="_blank" rel="noreferrer">
              Street View
            </a>
            {" · "}
            <a href={map4dUrl(geo.lat, geo.lon)} target="_blank" rel="noreferrer">
              Map4D 3D
            </a>
            {" · "}
            <a href={googleSatelliteUrl(geo.lat, geo.lon)} target="_blank" rel="noreferrer">
              Vệ tinh
            </a>
            {" · "}
            <a href={osmUrl(geo.lat, geo.lon)} target="_blank" rel="noreferrer">
              OSM
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
