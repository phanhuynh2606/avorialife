import { Html, useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import type { CareerIntent, Dining, JobStateEvent } from "@avoria/contracts";
import { STALL_INGREDIENTS, STALL_RECIPES, WARD_RESIDENTS } from "@avoria/game-config";
import { Customer, Prop, WorkStage, type Mood } from "./WorkStage";
import { Ingredient } from "./Ingredient";

type Vec = [number, number, number];
type Table = Dining[number];
type Action = Extract<CareerIntent, { index: number }>["action"];
type Stall = NonNullable<NonNullable<JobStateEvent["session"]>["stall"]>;
interface Restaurant {
  tables: Dining;
  now: number;
  chef: boolean;
  partner: boolean;
  active: number;
  wrong?: number;
  select(index: number): void;
  act(action: Action, index: number): void;
}
interface Snack {
  stall: Stall;
  act(ingredient: string): void;
}
type Props = (Restaurant | Snack) & { onFailed(): void };
const cream = "#fff0ce";
const wood = "#ae6235";
const dark = "#64342b";
const teal = "#216764";
const resident = (index: number) => WARD_RESIDENTS[index % WARD_RESIDENTS.length]!.npc;

function Box({ at, size, color }: { at: Vec; size: Vec; color: string }) {
  return (
    <mesh position={at}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}
function Disc({ at, radius, height, color }: { at: Vec; radius: number; height: number; color: string }) {
  return (
    <mesh position={at}>
      <cylinderGeometry args={[radius, radius * 0.88, height, 32]} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

function Kitchen() {
  return (
    <>
      <Box at={[0, -0.07, 0]} size={[13, 0.12, 10]} color="#db9c64" />
      <Box at={[0, 1.55, -2]} size={[13, 3.2, 0.12]} color="#f4ce8d" />
      <Box at={[0, 0.52, -1.9]} size={[13, 1.04, 0.11]} color={teal} />
      <Box at={[0, 1.06, -1.83]} size={[13, 0.09, 0.14]} color={dark} />
      {[-2, -1, 0, 1, 2].map((i) => (
        <Box key={i} at={[i * 0.96, -0.005, 0.4]} size={[0.018, 0.01, 6]} color="#bd7d49" />
      ))}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 1.6, 0, -1.8]}>
          <Box at={[0, 1.87, 0]} size={[1.7, 1.27, 0.1]} color={dark} />
          <Box at={[0, 1.87, 0.07]} size={[1.56, 1.13, 0.05]} color="#b5e2d8" />
          <Box at={[0, 1.87, 0.12]} size={[0.05, 1.13, 0.05]} color={wood} />
          <Box at={[0, 1.93, 0.12]} size={[1.56, 0.05, 0.05]} color={wood} />
          <Disc at={[side * 0.12, 2.26, 0.7]} radius={0.18} height={0.29} color="#db4a2c" />
          <Disc at={[side * 0.12, 2.08, 0.7]} radius={0.08} height={0.07} color="#ffca45" />
          <Disc at={[side * 0.12, 1.94, 0.7]} radius={0.018} height={0.22} color="#be3923" />
          <Disc at={[side * 0.12, 2.26, 0.7]} radius={0.184} height={0.04} color="#ffbd58" />
        </group>
      ))}
    </>
  );
}

function Chopsticks({ x, y, z }: { x: number; y: number; z: number }) {
  return (
    <group position={[x, y, z]}>
      <Disc at={[0, 0.14, 0]} radius={0.1} height={0.28} color={teal} />
      <Disc at={[0, 0.25, 0]} radius={0.102} height={0.028} color={cream} />
      {[-1, 0, 1].map((i) => (
        <group key={i} rotation-z={i * 0.14}>
          <Box at={[0, 0.33, 0]} size={[0.024, 0.47, 0.024]} color={i === 0 ? dark : wood} />
        </group>
      ))}
    </group>
  );
}

function Picture({ icon, size }: { icon: string; size: number }) {
  const map = useTexture("/icons/food/" + icon + ".webp");
  map.colorSpace = THREE.SRGBColorSpace;
  return (
    <mesh position={[0, size * 0.32, 0]} rotation-x={-0.71}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial map={map} transparent depthWrite={false} />
    </mesh>
  );
}
function Plate({ icon, size = 0.46 }: { icon?: string; size?: number }) {
  return (
    <>
      <Disc at={[0, 0, 0]} radius={size * 0.59} height={0.055} color={cream} />
      <Disc at={[0, 0.03, 0]} radius={size * 0.48} height={0.012} color="#e3b886" />
      {icon && (
        <Suspense fallback={null}>
          <Picture icon={icon} size={size} />
        </Suspense>
      )}
    </>
  );
}

function Heat({ fire = false }: { fire?: boolean }) {
  const group = useRef<THREE.Group>(null);
  const time = useRef(0);
  useFrame((_, dt) => {
    time.current += dt;
    group.current?.children.forEach((mesh, i) => {
      const t = (time.current * 1.2 + i / 3) % 1;
      mesh.position.set(
        (i - 1) * (fire ? 0.36 : 0.095) + 0.025 * Math.sin(t * 6 + i),
        fire ? 0.07 : 0.2 + t * 0.38,
        fire ? (i === 1 ? 0.44 : 0.28) : 0,
      );
      mesh.scale
        .set(0.046, fire ? 0.08 + 0.06 * Math.sin(t * Math.PI) : 0.09, 0.046)
        .multiplyScalar(fire ? 1 : Math.sin(t * Math.PI));
    });
  });
  return (
    <group ref={group}>
      {[0, 1, 2].map((i) => (
        <mesh key={i}>
          {fire ? <coneGeometry args={[1, 2, 7]} /> : <sphereGeometry args={[1, 8, 5]} />}
          <meshBasicMaterial
            color={fire ? (i === 1 ? "#ffde54" : "#ff6721") : "#fffaf0"}
            transparent
            opacity={fire ? 1 : 0.62}
          />
        </mesh>
      ))}
    </group>
  );
}

function Ticket({ t, name }: { t: Table; name: string }) {
  return (
    <Html
      center
      position={[0, 0.44, 0]}
      zIndexRange={[12, 0]}
      style={{ pointerEvents: "none", width: "max-content" }}
    >
      <span className="food-ticket" data-plain={t.noOnions}>
        {name} · {t.dish}
        <br />
        <strong>
          {t.changed && "Đổi · "}
          {t.noOnions ? "Không hành" : "Có hành"}
        </strong>
      </span>
    </Html>
  );
}

function Seat({ table: t, index: i, wrong }: { table: Table; index: number; wrong: boolean }) {
  const [guest, setGuest] = useState(i);
  const last = useRef(t.state);
  useEffect(() => {
    if (last.current === "dirty" && t.state === "guest") setGuest((n) => n + 2);
    last.current = t.state;
  }, [t.state]);
  const mood: Mood | undefined = t.state === "dirty" ? "happy" : wrong ? "sad" : undefined;
  const body = useRef<THREE.Group>(null);
  const elapsed = useRef(0);
  useFrame((_, dt) => {
    elapsed.current = wrong ? elapsed.current + dt : 0;
    if (body.current)
      body.current.rotation.y = 0.24 * Math.sin(elapsed.current * 19) * Math.max(0, 1 - elapsed.current);
  });
  return (
    <group ref={body} position={[0, 0, -0.7]}>
      <Customer key={guest} code={resident(guest)} position={[0, 0, 0]} enterFrom={i ? 1.6 : -1.6} mood={mood} />
    </group>
  );
}

function Service({ tables, now, partner, active, wrong, select, act }: Restaurant) {
  return (
    <>
      <Box at={[0, 0.32, 1.12]} size={[8, 0.64, 0.98]} color={teal} />
      <Box at={[0, 0.68, 1.12]} size={[8, 0.1, 1.02]} color={wood} />
      {tables.map((t, i) => {
        const x = i ? 0.76 : -0.76;
        const name = i ? "B" : "A";
        const dirty = t.state === "dirty";
        const deliver = active >= 0 && !dirty;
        const tray = t.state === "tray";
        const ready = (partner ? t.state === "ready" : t.state === "cooking") && now >= t.readyAt;
        const seconds = Math.max(0, Math.ceil((t.readyAt - now) / 1000));
        return (
          <group key={name} position={[x, 0, 0]}>
            <group position={[0, 0, -0.39]}>
              <Seat table={t} index={i} wrong={wrong === i} />
              <Prop
                position={[0, 0.78, 0]}
                labelAt={[0, 0.04, 0.42]}
                hotkey={String(i + 1)}
                label={
                  (dirty ? "Dọn " : deliver ? "Giao " : t.state === "guest" ? "Ghi món " : "Đợi món ") + name
                }
                disabled={!dirty && !deliver && t.state !== "guest"}
                tone={deliver && active === i ? "good" : undefined}
                onPress={() =>
                  dirty ? act("clear", i) : deliver ? act(i ? "deliverB" : "deliverA", active) : act("order", i)
                }
              >
                <Disc at={[0, -0.39, 0]} radius={0.16} height={0.75} color={dark} />
                <Disc at={[0, -0.04, 0]} radius={0.63} height={0.1} color={wood} />
                <Disc at={[0, 0.015, 0]} radius={0.52} height={0.02} color={i ? "#58978c" : "#c5533c"} />
                <Chopsticks x={i ? 0.41 : -0.41} y={0.04} z={-0.13} />
                <Disc at={[i ? -0.4 : 0.4, 0.115, 0.08]} radius={0.074} height={0.19} color={cream} />
                <Ticket t={t} name={name} />
                {dirty && <Plate icon={t.icon} />}
                {!dirty && <Disc at={[0, 0.043, 0]} radius={0.18} height={0.035} color={cream} />}
              </Prop>
            </group>
            <Box
              at={[0, 0.75, 1.02]}
              size={[1.18, 0.055, 0.65]}
              color={tray && active === i ? "#f7ba45" : dark}
            />
            {[-1, 1].map((side) => (
              <Box key={side} at={[side * 0.56, 0.81, 1.02]} size={[0.055, 0.09, 0.6]} color={dark} />
            ))}
            {(tray || ready || t.state === "cooking") && (
              <Prop
                position={[0, 0.82, 1.02]}
                labelAt={[0, -0.03, 0.38]}
                hotkey={String(i + 3)}
                disabled={!tray && !ready}
                tone={tray ? "bad" : undefined}
                label={
                  tray
                    ? (active === i ? "✓ " : "") + "Khay " + name
                    : ready
                      ? "Lấy món " + name
                      : seconds
                        ? "Nấu " + seconds + "s"
                        : "Chờ bếp"
                }
                onPress={() => (tray ? select(i) : act("collect", i))}
              >
                <Plate icon={tray || ready ? t.icon : undefined} />
                {ready && <Heat />}
              </Prop>
            )}
          </group>
        );
      })}
    </>
  );
}

function Stove({ tables, now, partner, act }: Restaurant) {
  return (
    <>
      <Box at={[0, 0.36, 0.28]} size={[8, 0.72, 2.92]} color={teal} />
      <Box at={[0, 0.76, 0.28]} size={[8, 0.12, 2.96]} color={wood} />
      <Box at={[0, 0.85, 1.12]} size={[0.82, 0.06, 0.56]} color="#e2b06c" />
      <group position={[-0.17, 0.88, 1.1]}>
        <Ingredient code="rau" />
      </group>
      <group position={[0.22, 0.9, 1.12]} rotation-y={0.35}>
        <Box at={[0, 0, 0.05]} size={[0.09, 0.015, 0.28]} color="#dfe6e4" />
        <Box at={[0, 0.005, -0.17]} size={[0.045, 0.035, 0.17]} color={dark} />
      </group>
      {([["cha", -1.62], ["nuoc_cham", 1.62]] as const).map(([code, x]) => (
        <group key={code} position={[x, 0.85, 0.95]}>
          <Plate size={0.5} />
          <Ingredient code={code} />
        </group>
      ))}
      {tables.map((t, i) => {
        const name = i ? "B" : "A";
        const prep = t.state === "preparing";
        const cook = t.state === "cooking";
        const accept = t.state === (partner ? "ordered" : "guest");
        const seconds = Math.max(0, Math.ceil((t.readyAt - now) / 1000));
        const choose = prep && !seconds;
        const label = accept
          ? "Sơ chế " + name
          : prep
            ? "Sơ chế " + seconds + "s"
            : cook
              ? seconds
                ? "Nấu " + seconds + "s"
                : "Ra món " + name
              : "Chờ phục vụ";
        return (
          <group key={name} position={[i ? 0.76 : -0.76, 1.1, -0.09]}>
            <Box at={[0, -0.21, 0]} size={[1.24, 0.15, 1.05]} color="#445050" />
            <Disc at={[0, -0.11, 0]} radius={0.51} height={0.08} color={cook && seconds ? "#f34a23" : dark} />
            {[-1, 1].map((side) => (
              <Disc
                key={side}
                at={[side * 0.47, -0.13, 0.45]}
                radius={0.072}
                height={0.08}
                color={side === 1 ? "#df5131" : cream}
              />
            ))}
            <group position={[0, 0.02, -0.42]}>
              <Ticket t={t} name={name} />
            </group>
            <Prop
              position={[0, 0, 0]}
              labelAt={[0, 0, 0.66]}
              hotkey={String(i + 1)}
              disabled={!accept && !choose && !(cook && !seconds)}
              label={choose ? "Có hành" : label}
              tone={choose ? "good" : undefined}
              onPress={() => act(accept ? "order" : choose ? "cookOnions" : "plate", i)}
            >
              <Disc at={[0, 0, 0]} radius={0.49} height={0.13} color="#242634" />
              <Box at={[0, 0.01, 0.61]} size={[0.11, 0.09, 0.44]} color={dark} />
              {(prep || cook) && (
                <group position={[0, 0.1, 0]}>
                  <Suspense fallback={null}>
                    <Picture icon={t.icon} size={0.55} />
                  </Suspense>
                </group>
              )}
              {cook && <Heat />}
              {cook && seconds > 0 && <Heat fire />}
            </Prop>
            {choose && (
              <Prop
                position={[0, -0.24, 1.24]}
                hotkey={String(i + 3)}
                label="Không hành"
                tone="bad"
                onPress={() => act("cookPlain", i)}
              >
                <Disc at={[0, 0, 0]} radius={0.22} height={0.08} color={cream} />
              </Prop>
            )}
          </group>
        );
      })}
    </>
  );
}

function Handoff({ icon }: { icon: string }) {
  const plate = useRef<THREE.Group>(null);
  const elapsed = useRef(0);
  useFrame((_, dt) => {
    if (!plate.current) return;
    const t = (elapsed.current = Math.min(1, elapsed.current + dt * 1.6));
    plate.current.position.set(0, 1 + 0.22 * Math.sin(t * Math.PI), -0.45 - t * 0.7);
    plate.current.scale.setScalar(1 - t * t);
  });
  return (
    <group ref={plate}>
      <Plate icon={icon} />
    </group>
  );
}

function Snacks({ stall, act }: Snack) {
  const recipe = STALL_RECIPES.find((r) => r.code === stall.orderCode)!;
  const previous = useRef(stall);
  const [served, setServed] = useState<Stall>();
  useEffect(() => {
    const last = previous.current;
    if (last.orderStartedAt === stall.orderStartedAt) return;
    previous.current = stall;
    setServed(stall.completed > last.completed ? last : undefined);
    const timer = setTimeout(() => setServed(undefined), 650);
    return () => clearTimeout(timer);
  }, [stall.orderStartedAt]);
  return (
    <>
      <Box at={[0, 0.38, 0.43]} size={[8, 0.76, 2.67]} color={teal} />
      <Box at={[0, 0.8, 0.43]} size={[8, 0.09, 2.72]} color={wood} />
      <Box at={[0, 0.85, -0.5]} size={[1.65, 0.03, 0.74]} color={dark} />
      <Chopsticks x={1.12} y={0.85} z={-0.51} />
      <Customer
        key={"guest-" + (served ?? stall).orderStartedAt}
        code={resident((served ?? stall).orderStartedAt)}
        position={[0, 0.1, -1.19]}
        mood={served ? "happy" : undefined}
      />
      {served && <Handoff key={"dish-" + served.orderStartedAt} icon={"stall_" + served.orderCode} />}
      <group position={[0, 0.89, -0.5]}>
        <Plate size={0.58} />
        {recipe.steps.slice(0, stall.step).map((code, i) => (
          <group key={i} position={[(i - 1) * 0.1, 0.06 * i, 0.04 * i]}>
            <Suspense fallback={null}>
              <Picture icon={"stall_" + code} size={0.34} />
            </Suspense>
          </group>
        ))}
      </group>
      {STALL_INGREDIENTS.map((ing, i) => (
        <Prop
          key={ing.code}
          position={[((i % 3) - 1) * 0.98, 0.89, i < 3 ? 0.24 : 1.18]}
          labelAt={[0, 0, 0.35]}
          label={ing.name}
          hotkey={String(i + 1)}
          onPress={() => act(ing.code)}
        >
          <Disc at={[0, 0, 0]} radius={0.28} height={0.055} color={cream} />
          <Ingredient code={ing.code} />
        </Prop>
      ))}
    </>
  );
}

export default function FoodCounter(props: Props) {
  return (
    <WorkStage
      view={{ target: [0, 0.92, 0.14], from: [0, 0.91, 1], width: 3.42, distance: 5.2 }}
      background="#f6d89a"
      onFailed={props.onFailed}
    >
      <Kitchen />
      {"stall" in props ? <Snacks {...props} /> : props.chef ? <Stove {...props} /> : <Service {...props} />}
    </WorkStage>
  );
}
