"use client";

import { FACTORY_PAINT, PAINT_COLORS, PAINT_NAMES, VEHICLES, type VehicleCode } from "@avoria/game-config";
import dynamic from "next/dynamic";
import { useState } from "react";
import { SceneBoundary } from "./SceneBoundary";
import styles from "./tryout.module.css";

const VehicleScene = dynamic(() => import("../../VehicleScene"), { ssr: false });

/** Chọn xe, đổi màu và xoay 3D bằng đúng mẫu xe trong game. Chỉ tải 3D khi khách bấm. */
export function CarTry() {
  const [kind, setKind] = useState<VehicleCode>("supercar");
  const [paint, setPaint] = useState(0);
  const [live, setLive] = useState(false);
  const car = VEHICLES[kind]!;
  return (
    <div className={styles.car}>
      <div className={styles.carStage}>
        <img src={`/images/vehicles/${kind}.webp`} alt={car.name} width={512} height={384} loading="lazy" decoding="async" />
        {live ? (
          <SceneBoundary message="Máy này chưa mở được xe 3D.">
            <VehicleScene key={kind} kind={kind} customization={{ ...FACTORY_PAINT, paint }} />
          </SceneBoundary>
        ) : (
          <button type="button" className={styles.start} onClick={() => setLive(true)}>Xoay xe 3D</button>
        )}
      </div>
      <div className={styles.carInfo}>
        <h3>{car.name}</h3>
        <p>Mở ở cấp {car.unlockLevel}. Bấm một màu để sơn thử.</p>
        <div className={styles.paints} role="group" aria-label="Màu sơn">
          {PAINT_NAMES.map((name, index) => (
            <button
              key={name}
              type="button"
              title={name}
              aria-label={name}
              aria-pressed={index === paint}
              style={PAINT_COLORS[index] ? { background: PAINT_COLORS[index] } : undefined}
              onClick={() => { setPaint(index); setLive(true); }}
            />
          ))}
        </div>
        <p role="status">Màu {PAINT_NAMES[paint]}</p>
      </div>
      <ul className={styles.cars} aria-label="Các loại xe trong game">
        {Object.entries(VEHICLES).map(([code, vehicle]) => (
          <li key={code}>
            <button type="button" aria-pressed={code === kind} onClick={() => setKind(code as VehicleCode)}>
              <img src={`/images/vehicles/${code}.webp`} alt="" width={240} height={180} loading="lazy" decoding="async" />
              {vehicle.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
