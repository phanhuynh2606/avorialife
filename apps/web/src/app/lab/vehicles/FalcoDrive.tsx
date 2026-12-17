import { Track, SkidMarks } from "./DriveTrack";
import { useState, useEffect, useMemo, useRef, type RefObject } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as T from "three/webgpu";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { PLAYER_HEIGHT, VEHICLES, presetModelUrl } from "@avoria/game-config";
import { driveInput } from "@avoria/game-client/drive-input";
import css from "./VehicleLab.module.css";

const path = "/models/vehicles/lab/imported/";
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
export function useDriveControls() {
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
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!e.repeat && e.code === "KeyC") setInside((v) => !v);
      if (!e.repeat && e.code === "KeyR") {
        clear();
        setReset((v) => v + 1);
      }
      if (!keys.includes(e.code)) return;
      if (
        e.code === "Space" &&
        e.target instanceof HTMLButtonElement &&
        e.target.matches(":focus-visible")
      )
        return;
      e.preventDefault();
      held.add(e.code);
    }
    const up = (e: KeyboardEvent) => held.delete(e.code);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, [held]);
  return { held, inside, speed, reset, change, restart };
}
type Controls = ReturnType<typeof useDriveControls>;
export function DrivePanel({
  controls: c,
  exit,
}: {
  controls: Controls;
  exit: () => void;
}) {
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
        <button onClick={c.change}>
          {c.inside ? "Bám sau" : "Ghế lái"} · C
        </button>
        <button onClick={c.restart}>Đặt lại · R</button>
        <button onClick={exit}>Thoát</button>
      </div>
      <div className={css.pad}>
        <div>
          {pad("KeyA", "Trái")}
          {pad("KeyD", "Phải")}
        </div>
        <span>WASD · Q / E nhìn ngang · B nhìn sau · Space phanh tay</span>
        <div>
          {pad("Space", "Drift")}
          {pad("KeyS", "Phanh / lùi")}
          {pad("KeyW", "Ga")}
        </div>
      </div>
    </>
  );
}

function Driver({ wheel }: { wheel: T.Object3D }) {
  const { scene } = useGLTF(presetModelUrl("male_01"));
  const { animations } = useGLTF(
    "/models/characters/vehicle-transitions.glb?v=low-seats",
  );
  const driver = useMemo(() => {
    const avatar = clone(scene);
    avatar.scale.setScalar(1);
    avatar.scale.setScalar(
      PLAYER_HEIGHT /
        new T.Box3().setFromObject(avatar).getSize(new T.Vector3()).y,
    );
    const clip = T.AnimationClip.findByName(animations, "car_enter_supercar");
    if (!clip) throw Error("Thiếu tư thế lái Supercar");
    const mixer = new T.AnimationMixer(avatar);
    const action = mixer.clipAction(clip);
    action.clampWhenFinished = true;
    action.setLoop(T.LoopOnce, 1).play();
    mixer.update(clip.duration);
    avatar.rotation.y = Math.PI;
    const bone = (name: string) => avatar.getObjectByName("mixamorig" + name)!;
    const pos = (b: T.Object3D) => b.getWorldPosition(new T.Vector3());
    avatar.position.add(
      new T.Vector3(-0.345, 0.43, 0.21).sub(pos(bone("Hips"))),
    );
    bone("Head").scale.setScalar(0.001);
    const arms = ["Left", "Right"].map((side) => {
      const upper = bone(side + "Arm"),
        lower = bone(side + "ForeArm"),
        hand = bone(side + "Hand");
      // First-person shoulder anchors keep the short preset arms in reach at full lock.
      upper.position.copy(
        upper.parent!.worldToLocal(
          new T.Vector3(side === "Left" ? -0.501 : -0.189, 0.81, 0.022),
        ),
      );
      // Derive the curl axis from this avatar’s palm, independent of the bone roll.
      const forward = pos(bone(side + "HandMiddle1"))
        .sub(pos(hand))
        .normalize();
      const across = pos(bone(side + "HandIndex1"))
        .sub(pos(bone(side + "HandPinky1")))
        .normalize();
      const palm = new T.Vector3()
        .crossVectors(across, forward)
        .normalize()
        .multiplyScalar(side === "Left" ? -1 : 1);
      const sign = side === "Left" ? -1 : 1;
      // Align the knuckle row with the rim tangent and curl around its 24 mm section.
      const tangent = new T.Vector3()
        .crossVectors(forward, palm)
        .multiplyScalar(sign)
        .normalize();
      const orientation = new T.Quaternion()
        .setFromRotationMatrix(
          new T.Matrix4().makeBasis(
            forward.clone().multiplyScalar(sign),
            tangent,
            palm.clone().negate(),
          ),
        )
        .invert();
      const gripRotation = hand
        .getWorldQuaternion(new T.Quaternion())
        .premultiply(orientation);
      const wrist = pos(hand)
        .sub(pos(bone(side + "HandMiddle1")))
        .applyQuaternion(orientation);
      const tilt = new T.Quaternion().setFromAxisAngle(
        new T.Vector3(0, 0, 1),
        sign * 0.32,
      );
      // Pivot around the rim contact to keep the wrist outside the spokes.
      const wrap = new T.Quaternion().setFromAxisAngle(
        new T.Vector3(0, 1, 0),
        sign * 0.92,
      );
      gripRotation.premultiply(tilt).premultiply(wrap);
      wrist.applyQuaternion(tilt);
      wrist.x += sign * 0.015;
      wrist.z += 0.048;
      wrist.y += 0.015;
      wrist.applyQuaternion(wrap);
      const thumb = bone(side + "HandThumb2");
      thumb.rotateOnAxis(
        across
          .clone()
          .applyQuaternion(
            thumb.getWorldQuaternion(new T.Quaternion()).invert(),
          ),
        sign * 0.34,
      );
      const axis = tangent.multiplyScalar(sign);
      for (const digit of ["Index", "Middle", "Ring", "Pinky"]) {
        for (const [i, curl] of [0.8, 1.13, 0.72].entries()) {
          const joint = bone(side + "Hand" + digit + (i + 1));
          joint.rotateOnAxis(
            axis
              .clone()
              .applyQuaternion(
                joint.getWorldQuaternion(new T.Quaternion()).invert(),
              ),
            curl,
          );
        }
      }
      return {
        upper,
        lower,
        hand,
        side: sign,
        wrist,
        gripRotation,
        rest: [upper.quaternion.clone(), lower.quaternion.clone()],
        a: pos(upper).distanceTo(pos(lower)),
        b: pos(lower).distanceTo(pos(hand)),
      };
    });
    return { avatar, arms };
  }, [scene, animations]);
  const scratch = useMemo(
    () => ({
      start: new T.Vector3(),
      elbow: new T.Vector3(),
      target: new T.Vector3(),
      dir: new T.Vector3(),
      pole: new T.Vector3(),
      q: new T.Quaternion(),
      u: new T.Vector3(),
      v: new T.Vector3(),
      origin: new T.Vector3(),
      parent: new T.Quaternion(),
    }),
    [],
  );
  useFrame(() => {
    const { start, elbow, target, dir, pole, q, u, v, origin, parent } =
      scratch;
    function aim(joint: T.Object3D, end: T.Object3D, point: T.Vector3) {
      joint.getWorldPosition(origin);
      end.getWorldPosition(u);
      v.copy(point);
      joint.parent!.getWorldQuaternion(parent).invert();
      q.setFromUnitVectors(
        u.sub(origin).normalize().applyQuaternion(parent),
        v.sub(origin).normalize().applyQuaternion(parent),
      );
      joint.quaternion.premultiply(q);
    }
    if (!driver.avatar.parent?.visible) return;
    for (const {
      upper,
      lower,
      hand,
      side,
      rest,
      a,
      b,
      wrist,
      gripRotation,
    } of driver.arms) {
      upper.quaternion.copy(rest[0]!);
      lower.quaternion.copy(rest[1]!);

      upper.getWorldPosition(start);
      target.copy(wrist);
      target.x += side * 0.168;
      wheel.localToWorld(target);
      dir.subVectors(target, start);
      const d = T.MathUtils.clamp(
        dir.length(),
        Math.abs(a - b) + 0.001,
        a + b - 0.001,
      );
      dir.normalize();
      const reach = (a * a - b * b + d * d) / (2 * d);
      pole
        .set(side * 0.5, -1, 0.3)
        .transformDirection(driver.avatar.parent!.matrixWorld);
      pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      elbow
        .copy(start)
        .addScaledVector(dir, reach)
        .addScaledVector(pole, Math.sqrt(Math.max(0, a * a - reach * reach)));
      aim(upper, lower, elbow);
      aim(lower, hand, target);
      lower.getWorldQuaternion(parent).invert();
      hand.quaternion
        .copy(parent)
        .multiply(wheel.getWorldQuaternion(q))
        .multiply(gripRotation);
    }
  });
  useEffect(
    () => () =>
      driver.avatar.traverse((o) => {
        if (o instanceof T.SkinnedMesh) o.skeleton.dispose();
      }),
    [driver],
  );
  return <primitive object={driver.avatar} />;
}

function Speedometer({ speed }: { speed: RefObject<number> }) {
  const display = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 110;
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    return { map, ctx: canvas.getContext("2d")!, last: "" };
  }, []);
  useEffect(() => () => display.map.dispose(), [display]);
  useFrame(() => {
    const { ctx, map } = display;
    const label =
      (speed.current < -0.1 ? "R  " : "") +
      Math.round(Math.abs(speed.current) * 3.6);
    if (label === display.last) return;
    display.last = label;
    ctx.fillStyle = "#0b1929";
    ctx.fillRect(0, 0, 384, 110);
    ctx.fillStyle = "#ff9159";
    ctx.fillRect(8, 4, 368, 5);
    ctx.textAlign = "center";
    ctx.font = "bold 76px monospace";
    ctx.fillStyle = "white";
    ctx.fillText(label, 166, 87);
    ctx.font = "bold 26px sans-serif";
    ctx.fillStyle = "#9be5e2";
    ctx.fillText("km/h", 302, 78);
    map.needsUpdate = true;
  });
  return (
    <mesh position={[-0.345, 0.836, -0.424]} rotation-x={-0.24}>
      <planeGeometry args={[0.195, 0.056]} />
      <meshBasicMaterial map={display.map} toneMapped={false} />
    </mesh>
  );
}

function Cabin({
  angle,
  speed,
}: {
  angle: RefObject<number>;
  speed: RefObject<number>;
}) {
  const { scene } = useGLTF(path + "falco-cabin.glb");
  const model = useMemo(() => scene.clone(), [scene]);
  const wheel = useMemo(
    () => model.getObjectByName("steering_wheel")!,
    [model],
  );
  useFrame(() => {
    wheel.rotation.z = angle.current;
  });
  return (
    <>
      <primitive object={model} />
      <Speedometer speed={speed} />
      <Driver wheel={wheel} />
    </>
  );
}

export function FalcoDrive({ controls: c }: { controls: Controls }) {
  const { scene } = useGLTF(path + "falco.glb");
  const car = useMemo(() => scene.clone(), [scene]);
  const wheels = useMemo(
    () =>
      ["f_l", "f_r", "r_l", "r_r"].map((k) =>
        car.getObjectByName("wheel_" + k)!,
      ),
    [car],
  );
  const root = useRef<T.Group>(null);
  const interior = useRef<T.Group>(null);
  const angle = useRef(0);
  const speed = useRef(0);
  const state = useRef({
    v: 0,
    turn: 0,
    yaw: 0,
    spin: 0,
    rearSpin: 0,
    handbrake: 0,
    slip: 0,
    look: 0,
    reset: -1,
  });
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
        spin: 0,
        rearSpin: 0,
        handbrake: 0,
        slip: 0,
        look: 0,
        reset: c.reset,
      });
    }
    const t = Math.min(dt, 0.05);
    const step = driveInput(
      c.held,
      m.v,
      m.turn,
      m.yaw,
      VEHICLES.supercar!.speed,
      true,
      t,
    );
    const brake = c.held.has("Space");
    const gripLoss = T.MathUtils.smoothstep(m.v, 4, 12);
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
    angle.current = m.turn * 0.82;
    speed.current = m.v;
    m.spin -= dist;
    m.rearSpin -= dist * (1 - m.handbrake);
    wheels.forEach((wheel, i) =>
      wheel.rotation.set(
        (i < 2 ? m.spin : m.rearSpin) / wheel.position.y,
        i < 2 ? m.turn * 0.42 : 0,
        0,
        "YXZ",
      ),
    );
    const behind = c.held.has("KeyB");
    const seat = c.inside && !behind;
    car.visible = !seat;
    if (interior.current) interior.current.visible = seat;
    m.look = T.MathUtils.damp(
      m.look,
      Number(c.held.has("KeyQ")) - Number(c.held.has("KeyE")),
      9,
      t,
    );
    offset
      .set(
        seat ? -0.336 : 0,
        seat ? 1.105 : 2.55,
        seat ? 0.219 : behind ? -6.9 : 6.9,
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
        <primitive object={car} rotation-y={Math.PI} />
        <group ref={interior}>
          <Cabin angle={angle} speed={speed} />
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
