"use client";

import { useBackgroundAudio } from "../../../hooks/use-background-audio";
import dynamic from "next/dynamic";
import type { Quality } from "@avoria/game-client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { PhotoMode } from "../../../components/play/PhotoMode";
import { COLOR_PRESETS, createGameBridge, type ColorPreset } from "@avoria/game-client/bridge";
import { floorArrival,
  DRIVING_GROUND,
  HANOI_GATES,
  HANG_HANH,
  INTERIORS,
  HANOI_PORTALS,
  HANOI_SHOPS,
  POIS,
  VEHICLES,
  gateSpawn,
  toHanoiWorld,
  fromHanoiWorld,
  findCityNavigationRoute,
  formatDistance,
  routeLength,
  WORLD_CONFIG,
  type PoiDef,
  type Point,
  type VehicleCode, CHARACTERS_CONFIG, starterOutfit } from "@avoria/game-config";
import { CityMap2D } from "../../../components/CityPoiNav";
import styles from "./city-lab.module.css";

const GameCanvas = dynamic(
  () => import("@avoria/game-client").then((module) => module.GameCanvas),
  { ssr: false },
);
// ?o=nam|nu&items=a,b: người chơi mặc đồ rời, bỏ trống là nhân vật cũ
const labQuery = typeof window === "undefined" ? null : new URLSearchParams(window.location.search);
const labBody = labQuery?.get("o") === "nu" ? "nu" : labQuery?.get("o") === "nam" ? "nam" : undefined;
const outfitLook = labBody && {
  preset: CHARACTERS_CONFIG.defaultPreset,
  colors: CHARACTERS_CONFIG.presets[CHARACTERS_CONFIG.defaultPreset]!.defaultColors,
  outfit: { ...starterOutfit(labBody), ...(labQuery!.get("items") && { items: labQuery!.get("items")!.split(",") }) },
};
const entrances = HANOI_GATES.map((g) => ({
  id: g.id,
  name: g.name,
  spawn: toHanoiWorld(gateSpawn(g)),
  pois: [
    {
      ...POIS.find((p) => p.code === "cong_xom_vuon")!,
      at: HANOI_PORTALS.find((p) => p.id === g.id)!.at,
    },
    ...HANOI_SHOPS.filter((p) => p.gate === g.id).map((p) => ({
      ...POIS.find((v) => v.code === p.code)!,
      at: p.at,
    })),
  ],
}));
const common = [
  {
    name: "Dịch vụ",
    pois: POIS.filter(
      (p) =>
        !HANOI_SHOPS.some((s) => s.code === p.code) &&
        p.code !== "cong_xom_vuon",
    ),
  },
];
const pins = [
  ...entrances.flatMap((p) =>
    p.pois.map((v) => ({ ...v, code: `${p.id}:${v.code}` })),
  ),
  ...common.flatMap((g) => g.pois),
];
const FIRST_ROOM = Object.keys(INTERIORS)[0]!;
const overview = {
  x: WORLD_CONFIG.origin.x + WORLD_CONFIG.width / 2,
  y: WORLD_CONFIG.origin.y + WORLD_CONFIG.height / 2,
};

const LAB_RAIN = {
  season: "SUMMER",
  weather: {
    code: "RAINY",
    startsAt: "2026-01-01T00:00:00Z",
    endsAt: "2027-01-01T00:00:00Z",
  },
} as const;

const LAB_RAINBOW = {
  season: "SUMMER",
  weather: { code: "SUNNY", startsAt: "2026-12-04T08:00:00Z", endsAt: "2026-12-04T11:00:00Z" },
  serverNow: "2026-12-04T08:00:00Z",
  rainbowEndsAt: "2026-12-04T08:10:00Z",
} as const;

export default function CityLab() {
  const bridge = useMemo(createGameBridge, []);
  const [rainbow, setRainbow] = useState(false);
  const [rain, setRain] = useState(false);
  const [forceWebGL, setForceWebGL] = useState(false);
  const [stats, setStats] = useState({
    backend: "",
    fps: 0,
    drawCalls: 0,
    triangles: 0,
    frameP95Ms: 0,
    stutterCount: 0,
    effectiveDpr: 0,
    dynamicScale: 1,
    quality: "Trung" as Quality,
  });
  const [preset, setPreset] = useState<ColorPreset>("default");
  const [quality, setQuality] = useState<Quality>("Trung");
  const [vehicle, setVehicle] = useState<VehicleCode | null>(null);
  const [place, setPlace] = useState<"farm" | "city" | "interior">("city");
  const [room, setRoom] = useState(FIRST_ROOM);
  const [gate, setGate] = useState(0);
  const [topDown, setTopDown] = useState(false);
  // ?at=x,y (toạ độ bản đồ Hà Nội) để xuất phát ngay tại một điểm khi chụp kiểm tra
  // đọc sau khi mount: đọc lúc render làm HTML server và client lệch nhau (lỗi hydration)
  const [at, setAt] = useState<string | null>(null);
  // ?room=khu_tro_choi&sit=<chỉ số bàn>: mình ngồi ghế 0, người giả ngồi các ghế còn lại để xem dáng ngồi
  const [sit, setSit] = useState<number | null>(null);
  // ?floor=N: xem tầng N của Cung Giải Trí; đi hết cầu thang thì đổi tầng tại chỗ (không có realtime)
  const [floor, setFloor] = useState(1);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setRainbow(q.has("rainbow"));
    setRain(q.get("rain") === "1");
    setAt(q.get("at"));
    // ?room=<mã> (vd. khu_tro_choi) hoặc ?room=1 (phòng đầu): xem thẳng phòng trong nhà, không cần đăng nhập/realtime
    if (q.has("room")) {
      setRoom(INTERIORS[q.get("room")!] ? q.get("room")! : FIRST_ROOM);
      setPlace("interior");
    }
    // ?gl=1: ép WebGL2 cho Chrome không màn hình (WebGPU swiftshader không vẽ kịp khi chụp)
    if (q.get("gl") === "1") setForceWebGL(true);
    if (q.has("sit")) setSit(Number(q.get("sit")));
    if (q.has("floor")) setFloor(Number(q.get("floor")) || 1);
  }, []);
  const base = entrances[gate]!;
  const cluster = useMemo(() => {
    const [x, y] = (at ?? "").split(",").map(Number);
    return at && Number.isFinite(x) && Number.isFinite(y) ? { ...base, spawn: toHanoiWorld({ x: x!, y: y! }) } : base;
  }, [at, base]);
  const [position, setPosition] = useState<Point & { heading: number }>({
    ...cluster.spawn,
    heading: 0,
  });
  useBackgroundAudio(bridge, place, rain, cluster.spawn);
  const [mapMode, setMapMode] = useState<"overview" | "near">("overview");
  const [target, setTarget] = useState<PoiDef | null>(null);
  const [route, setRoute] = useState<Point[]>([]);
  const lastPosition = useRef(position);
  const hangHanhReturn = useRef<typeof position | null>(null);
  useEffect(() => setPosition({ ...cluster.spawn, heading: 0 }), [cluster]);

  const enterRoom = useCallback((code: string) => {
    hangHanhReturn.current = lastPosition.current;
    setTarget(null);
    setRoute([]);
    bridge.send({ type: "setNavRoute", points: [] });
    setVehicle(null);
    setRoom(code);
    setFloor(1);
    setPlace("interior");
  }, [bridge]);
  const enterHangHanh = useCallback(() => enterRoom(HANG_HANH), [enterRoom]);

  const leaveInterior = useCallback(() => {
    const def = INTERIORS[room];
    if (def?.kind === DRIVING_GROUND.kind && def.yard) {
      setRoom(DRIVING_GROUND.code);
      return;
    }
    lastPosition.current = hangHanhReturn.current ?? { ...cluster.spawn, heading: 0 };
    setPosition(lastPosition.current);
    setPlace("city");
  }, [cluster, room]);

  useEffect(
    () =>
      bridge.onEvent((event) => {
        if (event.type === "ready") {
          setStats((s) => ({ ...s, backend: event.backend }));
          const hall = INTERIORS[room];
          const t = sit !== null && hall?.kind === "game_hall" ? hall.tables[sit] : undefined;
          if (t) {
            const ids = ["me", "lab1", "lab2", "lab3", "lab4", "lab5"];
            bridge.send({ type: "remotes", players: ids.slice(1).map((id) => ({ playerId: id, username: id, x: t.x, y: t.y + 3, riding: false })) });
            bridge.send({
              type: "hallTables",
              tables: [{ id: "lab", code: "LAB22", game: t.game, economy: "free_chips", stake: 0, seats: ids.length, filled: ids.length, status: "playing", rules: null, spot: { room: 1, slot: sit! }, players: ids }],
            });
          }
        }
        if (event.type === "fps")
          setStats((s) => ({
            ...s,
            fps: event.fps,
            drawCalls: event.drawCalls ?? 0,
            triangles: event.triangles ?? 0,
            frameP95Ms: event.frameP95Ms,
            stutterCount: event.stutterCount,
            effectiveDpr: event.effectiveDpr,
            dynamicScale: event.dynamicScale,
            quality: event.quality,
          }));
        // tắt góc nhìn từ trên xuống: đưa nhân vật tới chỗ camera đang nhìn (đổi ?at= dựng lại cảnh tại đó)
        if (event.type === "topDownLook") {
          const p = fromHanoiWorld({ x: event.x, y: event.z });
          setAt(`${Math.round(p.x)},${Math.round(p.y)}`);
        }
        if (event.type === "changeFloor") {
          const hall = INTERIORS[room];
          if (hall?.kind !== "game_hall") return;
          const next = floor + event.dir;
          if (next < 1 || next > hall.floors) return;
          const at = floorArrival(hall, floor, next);
          setFloor(next);
          bridge.send({ type: "citySync", x: at.x, y: at.y });
        }
        if (event.type === "cityMove") {
          lastPosition.current = event;
          setPosition(event);
        }
        if (event.type === "openCityPoi" && place === "city") {
          const entry = Object.entries(INTERIORS).find(([, def]) => def.poi === event.code);
          if (entry) enterRoom(entry[0]);
        }
        if (event.type === "leaveInterior" && place === "interior") {
          leaveInterior();
        }
        if (event.type === "enterCity") {
          hangHanhReturn.current = null;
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
    [bridge, cluster, room, sit, floor, place, enterRoom, leaveInterior],
  );

  useEffect(() => {
    bridge.send({ type: "setColorPreset", preset });
    bridge.send({ type: "setQuality", quality });
  }, [bridge, preset, quality, forceWebGL, gate, stats.backend]);

  function showRoute(poi: PoiDef | null, driving = vehicle !== null) {
    const points = poi ? findCityNavigationRoute(lastPosition.current, poi.at, driving, poi.code) : [];
    setTarget(poi);
    setRoute(points);
    bridge.send({ type: "setNavRoute", points });
  }

  useEffect(() => {
    if (!target) return;
    const points = findCityNavigationRoute(lastPosition.current, target.at, vehicle !== null, target.code);
    setRoute(points);
    bridge.send({ type: "setNavRoute", points });
  }, [bridge, target, vehicle]);

  // &crowd=20: đứng cạnh chừng ấy người để đo độ nặng, cùng kiểu nhân vật với người chơi
  useEffect(() => {
    const count = Number(labQuery?.get("crowd"));
    if (!count) return;
    const timer = setInterval(() => {
      const { x, y } = lastPosition.current;
      bridge.send({
        type: "remotes",
        players: Array.from({ length: count }, (_, i) => ({
          playerId: `crowd-${i}`, username: `Người ${i + 1}`,
          x: x + (i % 5) * 1.3 - 2.6, y: y - 3 - Math.floor(i / 5) * 1.4,
          look: outfitLook ? { ...outfitLook, outfit: starterOutfit(i % 2 ? "nu" : "nam") } : { preset: i % 2 ? "female_01" : "male_01", colors: CHARACTERS_CONFIG.presets.male_01!.defaultColors },
        })),
      });
    }, 4000);
    return () => clearInterval(timer);
  }, [bridge]);
  return (
    <main className={styles.scene}>
      <GameCanvas
        key={`${gate}:${at ?? ""}:${forceWebGL}`}
        forceWebGL={forceWebGL}
        weather={rain ? LAB_RAIN : rainbow ? LAB_RAINBOW : undefined}
        labHour={rainbow && !rain ? 15 : undefined}
        initialQuality={quality}
        topDown={topDown}
        bridge={bridge}
        place={place}
        vehicle={vehicle}
        autoRide
        interior={room}
        selfPlayerId="me"
        character={outfitLook}
        interiorRoom={floor}
        citySpawn={place === "interior" ? INTERIORS[room]!.spawn : hangHanhReturn.current ?? cluster.spawn}
      />
      <div className={styles.controls}>
        {place === "city" && !topDown && <div className="hd2-sys"><PhotoMode bridge={bridge} /></div>}
        <h1>{place === "interior" && room === HANG_HANH ? INTERIORS[room]!.name : "Hà Nội · Bản đồ thử"}</h1>
        <p>Dùng WASD hoặc bấm mặt đường để đi.</p>
        <p>
          <output>
            {stats.backend} · {stats.fps} FPS · {stats.drawCalls} draws ·{" "}
            {stats.triangles.toLocaleString()} triangles
            <br />
            {stats.quality} · P95 {stats.frameP95Ms.toFixed(1)} ms · {stats.stutterCount} stutter · DPR {stats.effectiveDpr.toFixed(3)} · Scale {stats.dynamicScale.toFixed(2)}
          </output>
        </p>
        <label>
          Đồ họa{" "}
          <select
            value={quality}
            onChange={(e) => {
              const value = e.target.value;
              if (value === "Thấp" || value === "Trung" || value === "Cao")
                setQuality(value);
            }}
          >
            <option>Thấp</option>
            <option>Trung</option>
            <option>Cao</option>
          </select>
        </label>
        <label>
          Bộ lọc ảnh{" "}
          <select value={preset} onChange={(e) => setPreset(COLOR_PRESETS.find((p) => p === e.target.value) ?? "default")}>
            <option value="default">Mặc định</option>
            <option value="sunny">Nắng Hà Nội</option>
            <option value="film">Phim xưa</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={forceWebGL}
            onChange={(e) => setForceWebGL(e.target.checked)}
          />{" "}
          WebGL2 fallback
        </label>
        <label>
          <input type="checkbox" checked={rain} onChange={(e) => setRain(e.target.checked)} /> Mưa
        </label>
        <label style={{ marginLeft: 10 }}>
          <input
            type="checkbox"
            checked={topDown}
            onChange={(e) => setTopDown(e.target.checked)}
          />{" "}
          Từ trên xuống (cuộn zoom 260m)
        </label>
        <div className={styles.buttons}>
          {entrances.map((item, index) => (
            <button
              key={item.name}
              type="button"
              aria-pressed={index === gate && place === "city"}
              onClick={() => {
                hangHanhReturn.current = null;
                setAt(null);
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
          {(
            [
              ["Tràng Tiền Plaza", "225,330"],
              ["Tháp Hòa Phong", "232,213"],
              ["Vườn hoa Lý Thái Tổ", "390,87"],
            ] as const
          ).map(([label, coord]) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                hangHanhReturn.current = null;
                const [x, y] = coord.split(",").map(Number);
                const world = toHanoiWorld({ x: x!, y: y! });
                setAt(coord);
                lastPosition.current = { ...world, heading: 0 };
                setPosition(lastPosition.current);
                bridge.send({ type: "citySync", ...world });
                setPlace("city");
              }}
            >
              {label}
            </button>
          ))}
          {place === "city" && (
            <button type="button" onClick={enterHangHanh}>
              Vào {INTERIORS[HANG_HANH]!.name}
            </button>
          )}
          {place === "interior" && (
            <button type="button" onClick={leaveInterior}>
              Về bản đồ Hà Nội
            </button>
          )}
        </div>
        {place === "city" && (
          <div className={styles.buttons}>
            <button
              type="button"
              aria-pressed={vehicle === null}
              onClick={() => setVehicle(null)}
            >
              Đi bộ
            </button>
            {Object.keys(VEHICLES).map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={vehicle === kind}
                onClick={() => setVehicle(kind)}
              >
                {VEHICLES[kind]!.name}
              </button>
            ))}
          </div>
        )}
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
              zoom={mapMode === "overview" ? 1 : 14}
              aspect={2.4}
              route={route}
              pos={position}
              target={target}
              pois={pins}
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
              {formatDistance(routeLength(route))} theo lộ trình ·{" "}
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
