"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { AVORIA_CITY_PREVIEW } from "@avoria/game-client";
import { createGameBridge } from "@avoria/game-client/bridge";
import {
  findCityRoute,
  routeLength,
  WORLD_CONFIG,
  type PoiDef,
  type Point,
} from "@avoria/game-config";
import { CityMap2D } from "../../../components/CityPoiNav";
import styles from "./city-lab.module.css";

const GameCanvas = dynamic(
  () => import("@avoria/game-client").then((module) => module.GameCanvas),
  { ssr: false },
);
const { entrances, common } = AVORIA_CITY_PREVIEW;
const pins = [
  ...entrances.flatMap((entry) => entry.pois),
  ...common.flatMap((group) => group.pois),
];
const courts = entrances.flatMap((entry) =>
  "court" in entry ? [entry.court] : [],
);
const overview = { x: WORLD_CONFIG.width / 2, y: WORLD_CONFIG.height / 2 };

export default function CityLab() {
  const bridge = useMemo(createGameBridge, []);
  const [place, setPlace] = useState<"farm" | "city">("city");
  const [gate, setGate] = useState(0);
  const cluster = entrances[gate]!;
  const [position, setPosition] = useState<Point & { heading: number }>({
    ...cluster.spawn,
    heading: 0,
  });
  const [mapMode, setMapMode] = useState<"overview" | "near">("overview");
  const [target, setTarget] = useState<PoiDef | null>(null);
  const [route, setRoute] = useState<Point[]>([]);
  const lastPosition = useRef(position);

  useEffect(
    () =>
      bridge.onEvent((event) => {
        if (event.type === "cityMove") {
          lastPosition.current = event;
          setPosition(event);
        }
        if (event.type === "enterCity") {
          lastPosition.current = { ...cluster.spawn, heading: 0 };
          setPosition(lastPosition.current);
          setPlace("city");
        }
        if (event.type === "returnFarm") {
          setTarget(null);
          setRoute([]);
          bridge.send({ type: "setNavRoute", points: [] });
          setPlace("farm");
        }
      }),
    [bridge, cluster],
  );

  function showRoute(poi: PoiDef | null) {
    const points = poi ? findCityRoute(lastPosition.current, poi.at) : [];
    setTarget(poi);
    setRoute(points);
    bridge.send({ type: "setNavRoute", points });
  }

  return (
    <main className={styles.scene}>
      <GameCanvas
        key={gate}
        bridge={bridge}
        place={place}
        citySpawn={cluster.spawn}
        cityLayoutPreview
      />
      <div className={styles.controls}>
        <h1>{AVORIA_CITY_PREVIEW.name} · Bản đồ thử</h1>
        <p>Dùng WASD hoặc bấm mặt đường để đi.</p>
        <div className={styles.buttons}>
          {entrances.map((item, index) => (
            <button
              key={item.name}
              type="button"
              aria-pressed={index === gate && place === "city"}
              onClick={() => {
                lastPosition.current = { ...item.spawn, heading: 0 };
                setPosition(lastPosition.current);
                showRoute(null);
                if (index === gate && place === "city") {
                  bridge.send({ type: "citySync", ...item.spawn });
                }
                setGate(index);
                setPlace("city");
              }}
            >
              {item.name}
            </button>
          ))}
        </div>
        {place === "city" && (
          <div className={styles.buttons}>
            {cluster.pois.map((poi) => (
              <button
                key={poi.code}
                type="button"
                onClick={() => showRoute(poi)}
              >
                {poi.code.endsWith(":gate") ? "Đường về vườn" : poi.name}
              </button>
            ))}
          </div>
        )}
      </div>
      {place === "city" && (
        <details className={styles.map} open>
          <summary>Bản đồ và chỉ đường</summary>
          <div className={styles.buttons}>
            <button
              type="button"
              aria-pressed={mapMode === "overview"}
              onClick={() => setMapMode("overview")}
            >
              Toàn thành phố
            </button>
            <button
              type="button"
              aria-pressed={mapMode === "near"}
              onClick={() => setMapMode("near")}
            >
              Quanh tôi
            </button>
          </div>
          <div className={styles.mapImage}>
            <CityMap2D
              center={mapMode === "overview" ? overview : position}
              zoom={mapMode === "overview" ? 1 : 4}
              aspect={2.4}
              route={route}
              pos={position}
              target={target}
              pois={pins}
              extraCourts={courts}
              level={1}
              interactive
              onPickPoi={showRoute}
            />
          </div>
          <label className={styles.destination}>
            Điểm đến
            <select
              value={target?.code ?? ""}
              onChange={(e) =>
                showRoute(pins.find((p) => p.code === e.target.value) ?? null)
              }
            >
              <option value="">Chọn điểm đến</option>
              {entrances.map((entry) => (
                <optgroup key={entry.id} label={entry.name}>
                  {entry.pois.map((poi) => (
                    <option key={poi.code} value={poi.code}>
                      {poi.name}
                    </option>
                  ))}
                </optgroup>
              ))}
              {common.map((group) => (
                <optgroup key={group.name} label={group.name}>
                  {group.pois.map((poi) => (
                    <option key={poi.code} value={poi.code}>
                      {poi.name}
                      {poi.minLevel > 1 ? ` · Cấp ${poi.minLevel}` : ""}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          {target && (
            <p>
              {Math.round(routeLength(route))} m theo lộ trình ·{" "}
              {target.minLevel > 1
                ? `Dịch vụ cấp ${target.minLevel}`
                : "Điểm cấp 1"}
            </p>
          )}
        </details>
      )}
    </main>
  );
}
