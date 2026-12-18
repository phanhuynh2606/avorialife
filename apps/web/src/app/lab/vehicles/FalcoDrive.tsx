import { Track, SkidMarks } from "./DriveTrack";
import { useState, useEffect, useMemo, useRef, Suspense } from "react";
import {
  VehicleMesh,
  vehicleDriverWheel,
  vehicleWindshield,
} from "@avoria/game-client/vehicles";
import { useFrame } from "@react-three/fiber";
import * as T from "three/webgpu";
import { LocalDriver } from "@avoria/game-client/driver-arms";
import { FACTORY_PAINT, VEHICLES } from "@avoria/game-config";
import { playSfx } from "@avoria/game-client/audio";
import { createDrivePadReader, driveKey, drivingPreferences, driveInput } from "@avoria/game-client/drive-input";
import css from "./VehicleLab.module.css";

const cars = Object.entries(VEHICLES).filter(
  ([, vehicle]) => vehicle.kind === "car",
);
const keys = [
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Space",
  "KeyQ",
  "KeyE",
  "KeyB",
];
export function useDriveControls(initial: string) {
  // WebGL2 caches a VAO per geometry. Reuse each visited car until exiting the track.
  const [visited, setVisited] = useState(() => [
    cars.find(([id]) => id === initial)?.[0] ?? "supercar_ev",
  ]);
  const code = visited[0]!;
  const setCode = (next: string) =>
    setVisited((list) => [next, ...list.filter((id) => id !== next)]);
  const held = useMemo(() => new Set<string>(), []);
  const [inside, setInside] = useState(true);
  const [reset, setReset] = useState(0);
  const speed = useRef<HTMLOutputElement>(null);
  const change = () => setInside((v) => !v);
  const restart = () => {
    held.clear();
    setReset((v) => v + 1);
  };
  useEffect(() => {
    const clear = () => held.clear();
    function down(e: KeyboardEvent) {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target instanceof HTMLSelectElement
      )
        return;
      const code = driveKey(e.code);
      if (!e.repeat && (code === "KeyC" || code === "KeyV"))
        setInside((v) => !v);
      if (!e.repeat && e.code === "KeyR") {
        clear();
        setReset((v) => v + 1);
      }
      if (!keys.includes(code)) return;
      if (
        e.code === "Space" &&
        e.target instanceof HTMLButtonElement &&
        e.target.matches(":focus-visible")
      )
        return;
      e.preventDefault();
      held.add(code);
    }
    const up = (e: KeyboardEvent) => held.delete(driveKey(e.code));
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, [held]);
  return {
    code,
    setCode,
    visited,
    held,
    inside,
    speed,
    reset,
    change,
    restart,
  };
}
type Controls = ReturnType<typeof useDriveControls>;
export function DrivePanel({
  controls: c,
  exit,
}: {
  controls: Controls;
  exit: () => void;
}) {
  const keyLabel = (code: string) => drivingPreferences().keys[code]?.replace("Key", "");
  const pad = (code: string, label: string) => (
    <button
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        c.held.add(code);
      }}
      onLostPointerCapture={() => c.held.delete(code)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") c.held.add(code);
      }}
      onKeyUp={() => c.held.delete(code)}
      onBlur={() => c.held.delete(code)}
    >
      {label}
    </button>
  );
  return (
    <>
      <div className={css.bar}>
        <output aria-live="off" ref={c.speed}>
          Đang tải…
        </output>
        <select
          aria-label="Đổi xe"
          value={c.code}
          onChange={(event) => {
            c.setCode(event.currentTarget.value);
            event.currentTarget.blur();
          }}
        >
          {cars.map(([id, car]) => (
            <option key={id} value={id}>
              {car.name}
            </option>
          ))}
        </select>
        <button onClick={c.change}>
          {c.inside ? "Bám sau" : "Ghế lái"} · {keyLabel("KeyV")}/C
        </button>
        <button onClick={c.restart}>Đặt lại · R</button>
        <button onClick={exit}>Thoát</button>
      </div>
      <div className={css.pad}>
        <div>
          {pad("KeyA", "Trái")}
          {pad("KeyD", "Phải")}
        </div>
        <span>{["KeyW","KeyA","KeyS","KeyD"].map(keyLabel).join(" ")} · {keyLabel("KeyQ")} / {keyLabel("KeyE")} nhìn ngang · {keyLabel("KeyB")} nhìn sau · {keyLabel("Space")} phanh tay</span>
        <div>
          {pad("Space", "Drift")}
          {pad("KeyS", "Phanh / lùi")}
          {pad("KeyW", "Ga")}
        </div>
      </div>
    </>
  );
}

export function FalcoDrive({ controls: c }: { controls: Controls }) {
  const eye = vehicleWindshield(c.code)!;
  const wheel = vehicleDriverWheel(c.code);
  const view = useRef(c.inside);
  const root = useRef<T.Group>(null);
  const interior = useRef<T.Group>(null);
  const steer = useRef(0);
  const speed = useRef(0);
  const throttle = useRef(0);
  const details = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return {
      rain: params.get("rain") === "1",
      night: params.get("night") === "1" ? 1 : 0,
      customization: {
        ...FACTORY_PAINT,
        rimStyle: Number(params.get("rimStyle")),
      },
      upgrades: {
        engine: Number(params.get("engine")),
        brakes: Number(params.get("brakes")),
      },
    };
  }, []);
  const state = useRef({
    v: 0,
    turn: 0,
    yaw: 0,
    handbrake: 0,
    slip: 0,
    look: 0,
    reset: -1,
  });
  const readGamepad = useMemo(createDrivePadReader, []);
  const sliding = useRef(false);
  const offset = useMemo(() => new T.Vector3(), []);
  useFrame(({ camera }, dt) => {
    if (!root.current || !(camera instanceof T.PerspectiveCamera)) return;
    const m = state.current,
      group = root.current;
    if (m.reset !== c.reset) {
      group.position.set(51, 0, 0);
      Object.assign(m, {
        v: 0,
        turn: 0,
        yaw: 0,
        handbrake: 0,
        slip: 0,
        look: 0,
        reset: c.reset,
      });
    }
    const t = Math.min(dt, 0.05);
    const gamepad = readGamepad(true);
    if (gamepad?.view) c.change();
    if (gamepad?.horn) playSfx("horn");
    const stable = drivingPreferences().reduceMotion;
    const step = driveInput(
      c.held,
      m.v,
      m.turn,
      m.yaw,
      VEHICLES[c.code]!.speed,
      true,
      t,
      gamepad,
    );
    const brake = c.held.has("Space");
    const gripLoss = T.MathUtils.smoothstep(m.v, 4, 12);
    throttle.current = step.throttle;
    m.turn = step.steering;
    m.handbrake = T.MathUtils.damp(
      m.handbrake,
      Number(brake),
      brake ? 10 : 7,
      t,
    );
    const slide = m.handbrake * gripLoss * m.turn;
    // The body yaws ahead of the direction of travel until rear grip returns.
    m.v = T.MathUtils.lerp(
      step.velocity,
      T.MathUtils.damp(
        m.v,
        0,
        T.MathUtils.lerp(4, 0.48, Math.min(1, Math.abs(m.turn) * 3)),
        t,
      ),
      m.handbrake,
    );
    m.slip = T.MathUtils.damp(m.slip, 0.72 * slide, brake ? 5 : 3.8, t);
    m.yaw = step.yaw + slide * 0.82 * t;
    const travel = m.yaw - m.slip;
    const dist = m.v * t;
    group.position.x -= Math.sin(travel) * dist;
    group.position.z -= Math.cos(travel) * dist;
    if (group.position.length() > 82) {
      group.position.setLength(82);
      m.v = 0;
      m.slip = 0;
    }
    group.rotation.y = m.yaw;
    steer.current = m.turn;
    speed.current = m.v;
    const behind = gamepad?.rear || c.held.has("KeyB");
    const seat = c.inside && !behind;
    view.current = seat;
    if (interior.current) interior.current.visible = seat;
    m.look = T.MathUtils.damp(
      m.look,
      Number(c.held.has("KeyQ")) - Number(c.held.has("KeyE")),
      stable ? 5 : 9,
      t,
    );
    offset
      .set(
        seat ? -eye[0] : 0,
        seat ? eye[1] : 2.55,
        seat ? -eye[2] : behind ? -6.9 : 6.9,
      )
      .applyAxisAngle(group.up, seat ? m.yaw : travel);
    camera.position.copy(group.position).add(offset);
    camera.rotation.set(
      seat ? -0.225 : -0.21,
      (seat ? m.yaw : travel) + (behind ? Math.PI : seat ? m.look * 1.1 : 0),
      0,
      "YXZ",
    );
    const fov = seat ? 76 : camera.aspect < 0.75 ? 70 : 54;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.near = 0.038;
      camera.updateProjectionMatrix();
    }
    sliding.current = Math.abs(m.slip) > 0.12 && m.v > 3;
    const label =
      (m.v < -0.1 ? "R · " : "") +
      Math.round(Math.abs(m.v) * 3.6) +
      " km/h" +
      (sliding.current ? " · Drift" : "");
    if (c.speed.current && c.speed.current.value !== label) {
      c.speed.current.value = label;
      c.speed.current
        .closest("div")
        ?.classList.toggle(css.moving!, Math.abs(m.v) > 0.1);
    }
  }, -1);
  return (
    <>
      <Track />
      <SkidMarks key={c.reset} car={root} active={sliding} />
      <group ref={root}>
        <group rotation-y={Math.PI}>
          {c.visited.map((id) => (
            <group key={id} visible={id === c.code}>
              <VehicleMesh
                {...details}
                throttleRef={throttle}
                kind={id}
                speedRef={id === c.code ? speed : undefined}
                steerRef={id === c.code ? steer : undefined}
                driverViewRef={id === c.code ? view : undefined}
              />
            </group>
          ))}
          <group ref={interior}>
            {wheel && (
              <Suspense fallback={null}>
                <LocalDriver wheel={wheel} preset="male_01" steer={steer} />
              </Suspense>
            )}
          </group>
        </group>
        <mesh
          rotation-x={-Math.PI / 2}
          scale={[1.29, 2.39, 1]}
          position-y={0.05}
        >
          <circleGeometry args={[1, 32]} />
          <meshBasicMaterial
            color="#151a29"
            transparent
            opacity={0.42}
            depthWrite={false}
          />
        </mesh>
      </group>
    </>
  );
}
