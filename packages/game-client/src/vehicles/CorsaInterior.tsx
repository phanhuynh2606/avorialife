import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { diffuseColor, uniform, vec3 } from "three/tsl";
import * as THREE from "three/webgpu";
import type { VehicleCode } from "@avoria/game-config";
import { useDispose } from "../hooks/use-dispose";
import { waitForSceneCompiles } from "../hooks/use-precompiled";
import type { DriverWheel } from "./DriverArms";
import type { CabinStyle } from "./DriverCabin";

interface CabinInteriorProps {
  night: number;
  model: THREE.Group;
  hood?: THREE.Object3D;
  speed: RefObject<number>;
  steer?: RefObject<number>;
  wheel: DriverWheel;
  cabin: CabinStyle;
  paint?: string;
  kind: VehicleCode;
}

const CABIN_FILL = 0.16;
const BUTTON_LIGHT = 0.36;
const EDGE_LIGHT = 0.38;
const NIGHT_DIAL = new THREE.Color("#ffb971");
const NIGHT_RADIO = new THREE.Color("#a4d6e9");
const NIGHT_VENT = new THREE.Color("#555555");
const REFLECTED_LIGHT = vec3(0.005, 0.009, 0.016);

export function CabinInterior({
  night,
  model,
  hood,
  steer,
  speed,
  wheel,
  cabin,
  paint = "#526372",
  kind,
}: CabinInteriorProps) {
  const gl = useThree((state) => state.gl);
  const { rim, interior } = useMemo(() => {
    const rim = model.getObjectByName("steering_wheel")!;
    return {
      rim: rim.clone(),
      interior: model.children
        .filter(
          (node) => node !== rim && !(hood && node.name.startsWith("exterior")),
        )
        .map((node) => node.clone()),
    };
  }, [model, hood]);
  const radius =
    cabin.family === "falco"
      ? 0.168
      : cabin.family === "strale"
        ? 0.178
        : cabin.family === "classic"
          ? 0.194
          : 0.171;
  const light = useMemo(() => uniform(0), []);
  useLayoutEffect(() => {
    light.value = night;
  }, [light, night]);
  useLayoutEffect(() => {
    const restore: (() => void)[] = [];
    const materials: THREE.Material[] = [];
    for (const region of [...interior, rim]) {
      const name = region.name;
      if (name === "exterior") continue;
      // Vô-lăng Classic có hai mesh con, vành nhựa và nan kim loại.
      region.traverse((mesh) => {
        if (
          !(mesh instanceof THREE.Mesh) ||
          !(mesh.material instanceof THREE.MeshStandardMaterial)
        )
          return;
        const original = mesh.material;
        const material = new THREE.MeshStandardNodeMaterial();
        THREE.MeshStandardMaterial.prototype.copy.call(material, original);
        if (name === "paint" || name === "exterior_paint") {
          material.color.set(paint);
          material.roughness = 0.68;
        } else {
          if (name === "leather" || name === "trim" || name === "stitch") {
            material.color.set(cabin[name]);
            material.roughness = 0.68;
          }
          if (name === "leather" && (kind === "supercar" || kind === "jeep"))
            material.roughness = 0.96;
          if (name === "trim")
            material.roughness =
              kind === "classic"
                ? 0.21
                : kind === "sedan_ev"
                  ? 0.16
                  : kind === "jeep"
                    ? 0.95
                    : 0.42;
          // Nút dùng chung mesh với taplô, giữ tương phản theo vertex color.
          const intensity =
            name === "stitch" || name === "ivory"
              ? EDGE_LIGHT
              : name === "interior" || name === "steering_wheel"
                ? BUTTON_LIGHT
                : CABIN_FILL;
          material.emissiveNode = diffuseColor.rgb
            .mul(intensity)
            .add(REFLECTED_LIGHT)
            .mul(light);
        }
        mesh.material = material;
        materials.push(material);
        restore.push(() => {
          mesh.material = original;
        });
      });
    }
    return () => {
      for (const reset of restore) reset();
      // r186 tạo RenderObject lần lượt qua nhiều frame, kể cả sau khi cabin đã gỡ.
      void waitForSceneCompiles(gl).then(() => {
        for (const material of materials) material.dispose();
      });
    };
  }, [interior, rim, light, cabin, kind, paint, gl]);
  useFrame(() => {
    rim.rotation.z = (steer?.current ?? 0) * 0.82;
  });
  return (
    <group position={wheel.center} rotation-y={Math.PI}>
      <group scale={cabin.scale}>
        {interior.map((node) => (
          <primitive key={node.uuid} object={node} />
        ))}
        {cabin.family === "classic" ? (
          <ClassicDial speed={speed} night={night} />
        ) : (
          (cabin.family === "corsa" || night > 0) && (
            <CenterPanel
              family={cabin.family}
              night={night}
              vent={kind === "jeep"}
            />
          )
        )}
      </group>
      <group rotation-x={-wheel.tilt} scale={wheel.radius / radius}>
        <primitive object={rim} />
      </group>
    </group>
  );
}

// Thang 0–120 km/h, quét 240° theo chiều kim đồng hồ.
function ClassicDial({
  speed,
  night,
}: Pick<CabinInteriorProps, "speed" | "night">) {
  const needle = useRef<THREE.Group>(null);
  const map = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffeac0";
    ctx.fillRect(0, 0, 512, 512);
    ctx.translate(256, 256);
    ctx.fillStyle = "#311d13";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 52px Georgia";
    for (let kmh = 0; kmh <= 120; kmh += 5) {
      const angle = THREE.MathUtils.degToRad(kmh * 2 - 120);
      ctx.save();
      ctx.rotate(angle);
      ctx.fillRect(-4, -245, 8, kmh % 20 ? 16 : 34);
      ctx.restore();
      if (kmh % 20 === 0)
        ctx.fillText(
          String(kmh),
          166 * Math.sin(angle),
          -166 * Math.cos(angle),
        );
    }
    ctx.font = "bold 42px Georgia";
    ctx.fillText("km/h", 0, 150);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
  useDispose(map, (texture) => texture.dispose());
  useFrame(() => {
    if (needle.current)
      needle.current.rotation.z = THREE.MathUtils.degToRad(
        120 - Math.min(120, Math.abs(speed.current) * 3.6) * 2,
      );
  });
  return (
    <group position={[0.46, 0, -0.189]}>
      <mesh>
        <circleGeometry args={[0.072, 48]} />
        <meshBasicMaterial
          color={new THREE.Color().lerp(NIGHT_DIAL, night)}
          map={map}
          toneMapped={false}
        />
      </mesh>
      <group ref={needle}>
        <mesh position={[0, 0.024, 0.001]}>
          <planeGeometry args={[0.004, 0.076]} />
          <meshBasicMaterial color="#b01a0a" />
        </mesh>
        <mesh position={[0, 0, 0.002]}>
          <circleGeometry args={[0.007, 16]} />
          <meshBasicMaterial color="#271913" />
        </mesh>
      </group>
    </group>
  );
}

// Mặt kính RADIO theo stack trong cockpit.py. GLB không mang shader màn hình Strada.
interface CenterPanelProps {
  family: Exclude<CabinStyle["family"], "classic">;
  night: number;
  vent: boolean;
}

function CenterPanel({ vent, family, night }: CenterPanelProps) {
  const falco = family === "falco";
  const strale = family === "strale";
  const map = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 192;
    const ctx = canvas.getContext("2d")!;
    if (vent) {
      ctx.fillStyle = "#15191a";
      ctx.fillRect(0, 0, 384, 192);
      for (let y = 12; y < 192; y += 24) {
        ctx.fillStyle = "#555958";
        ctx.fillRect(0, y, 384, 10);
        ctx.fillStyle = "#8a8e89";
        ctx.fillRect(0, y, 384, 2);
      }
      ctx.fillStyle = "#363936";
      ctx.fillRect(184, 0, 16, 192);
    } else {
      ctx.fillStyle = "#102638";
      ctx.fillRect(0, 0, 384, 192);
      ctx.fillStyle = "#86ebe4";
      ctx.font = "bold 19px sans-serif";
      ctx.fillText("XÓM VƯỜN   /   FM", 24, 36);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 50px monospace";
      ctx.fillText("98.6", 24, 103);
      for (let i = 0; i < 33; i++) {
        ctx.fillStyle = i === 15 ? "#ff9159" : "#75bfc9";
        ctx.fillRect(24 + i * 10, 165, 4, i === 15 ? -40 : i % 4 ? -9 : -20);
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, [vent]);
  useDispose(map, (texture) => texture.dispose());
  return (
    <mesh
      position={
        falco
          ? [0.526, -0.071, -0.212]
          : strale
            ? [0.426, -0.047, -0.148]
            : [0.47, -0.063, -0.194]
      }
      rotation={
        falco
          ? [-0.138, -0.204, 0, "YXZ"]
          : strale
            ? [-0.245, -0.188, 0, "YXZ"]
            : [-0.275, -0.246, 0, "YXZ"]
      }
    >
      <planeGeometry
        args={falco ? [0.214, 0.106] : strale ? [0.17, 0.068] : [0.242, 0.12]}
      />
      <meshBasicMaterial
        color={new THREE.Color().lerp(vent ? NIGHT_VENT : NIGHT_RADIO, night)}
        transparent={family !== "corsa"}
        opacity={family === "corsa" ? 1 : night}
        map={map}
        toneMapped={false}
      />
    </mesh>
  );
}
