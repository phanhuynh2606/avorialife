import { Html, useGLTF, useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import type { CareerIntent, Dining, JobStateEvent } from "@avoria/contracts";
import { STALL_INGREDIENTS, STALL_RECIPES, WARD_RESIDENTS } from "@avoria/game-config";
import { Customer, ModelPart, Prop, WorkStage, type Mood } from "./WorkStage";
import { FOOD_MODEL, Ingredient } from "./Ingredient";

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
type Props = (Restaurant | Snack) & { low: boolean; onFailed(): void };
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
function Meal({ table }: { table: Table }) {
  const { nodes } = useGLTF(FOOD_MODEL);
  if (!nodes[table.icon]) return <Picture icon={table.icon} size={0.46} />;
  return (
    <>
      <ModelPart src={FOOD_MODEL} name={table.icon} />
      {!table.noOnions && <ModelPart src={FOOD_MODEL} name="onions" />}
    </>
  );
}

function Plate({ table, size = 0.46 }: { table?: Table; size?: number }) {
  return (
    <group scale={size / 0.46}>
      <ModelPart src={FOOD_MODEL} name={table?.icon === "dish_canh_ca_chua" ? "bowl" : "plate"} />
      {table && <Suspense fallback={null}><Meal table={table} /></Suspense>}
    </group>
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
      <ModelPart src={FOOD_MODEL} name="service" />
      <ModelPart src={FOOD_MODEL} name="tableShade" />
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
                <ModelPart src={FOOD_MODEL} name="table" />
                <Disc at={[0, 0.015, 0]} radius={0.52} height={0.02} color={i ? "#58978c" : "#c5533c"} />
                <Chopsticks x={i ? 0.41 : -0.41} y={0.04} z={-0.13} />
                <group position={[i ? -0.4 : 0.4, 0.025, 0.08]}><ModelPart src={FOOD_MODEL} name="cup" /></group>
                <Ticket t={t} name={name} />
                {dirty && <Plate table={t} />}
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
                <Plate table={tray || ready ? t : undefined} />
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
      <ModelPart src={FOOD_MODEL} name="kitchen" />
      {[-2.017, 2.017].map((x) => <group key={x} position={[x, 1.315, 0.029]}><Heat /></group>)}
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
            <ModelPart src={FOOD_MODEL} name="burner" />
            <Disc at={[0, -0.11, 0]} radius={0.51} height={0.08} color={cook && seconds ? "#f34a23" : dark} />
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
              <ModelPart src={FOOD_MODEL} name="pan" />
              {(prep || cook) && (
                <group position={[0, t.icon === "dish_canh_ca_chua" ? -0.146 : 0.014, 0]}>
                  <Suspense fallback={null}>
                    <group scale={1.65}><Meal table={t} /></group>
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

function Handoff({ order }: { order: Stall }) {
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
      <Plate />
      {STALL_RECIPES.find((r) => r.code === order.orderCode)?.steps.map((code, i) => (
        <group key={code} position-y={0.052 * i}><Ingredient code={code} /></group>
      ))}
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
      <ModelPart src={FOOD_MODEL} name="snacks" />
      <ModelPart src={FOOD_MODEL} name="snackShade" />
      <Box at={[0, 0.85, -0.5]} size={[1.65, 0.03, 0.74]} color={dark} />
      <Chopsticks x={1.12} y={0.85} z={-0.51} />
      <Customer
        key={"guest-" + (served ?? stall).orderStartedAt}
        code={resident((served ?? stall).orderStartedAt)}
        position={[0, 0.1, -1.19]}
        mood={served ? "happy" : undefined}
      />
      {served && <Handoff key={"dish-" + served.orderStartedAt} order={served} />}
      <group position={[0, 0.89, -0.5]}>
        <Plate size={0.58} />
        {recipe.steps.slice(0, stall.step).map((code, i) => (
          <group key={i} position={[(i - 1) * 0.1, 0.06 * i, 0.04 * i]}>
            <Suspense fallback={null}>
              <Ingredient code={code} />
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
          <Plate />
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
      <ModelPart src={FOOD_MODEL} name="room" />
      {!props.low && <ModelPart src={FOOD_MODEL} name="extras" />}
      {"stall" in props ? <Snacks {...props} /> : props.chef ? <Stove {...props} /> : <Service {...props} />}
    </WorkStage>
  );
}
