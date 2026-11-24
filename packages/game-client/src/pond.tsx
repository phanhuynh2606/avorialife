// Mặt nước ao (skill threejs-water-optics, bản rút gọn cho ao nhỏ nhìn từ trên bờ):
// - màu thân nước theo độ sâu thật (mặt nước − đáy lòng ao, pondFloor) thay vì 1 màu: ven bờ thấy bùn, giữa xanh rêu sẫm;
// - 3 dải sóng gió giải tích, pháp tuyến lấy đạo hàm của chính các sóng đó (chỉ đổi pháp tuyến, không dời đỉnh); dải nào
//   nhỏ hơn điểm ảnh thì tắt dần theo fwidth để ở xa không nhấp nháy;
// - phản chiếu trộn theo Fresnel (Schlick, nâng nền cho nét tranh vẽ): mức Trung/Cao là gương thật (reflector, nửa độ phân
//   giải, méo theo sóng); mức Thấp chỉ ánh màu trời. Không làm khúc xạ màn hình: đáy là màu theo độ sâu, không lấy ảnh cảnh.
import { useDispose } from "./hooks/use-dispose";
import { LIVESTOCK_CONFIG } from "@avoria/game-config";
import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import {
  attribute,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  fwidth,
  mix,
  normalize,
  positionWorld,
  pow,
  reflector,
  smoothstep,
  time,
  transformNormalToView,
  uniform,
  vec2,
  vec3,
} from "three/tsl";
import { FARM, POND_LEVEL, pondFloor } from "./farm";
import type { GameBridge } from "./bridge";
import { POND_FISH_LAYER, PondFishSchool } from "./PondFishSchool";

const SPAN = 13; // lưới phủ trọn ao (bán kính ~5,9 m), ô 0,25 m đủ mịn cho độ sâu ven bờ
// [kx, kz (rad/m), biên độ (m), tốc độ góc (rad/s)]: 3 hướng gió lệch nhau để không ra sọc đều
const WAVES: [number, number, number, number][] = [
  [1.7, 0.9, 0.022, 1.3],
  [-1.1, 2.3, 0.014, 1.9],
  [3.7, -2.9, 0.006, 2.7],
];
// màu tuyến tính (≈ sRGB #6f6449 / #2c4539)
const SHALLOW = vec3(0.16, 0.13, 0.07), // bùn vàng nhìn qua lớp nước mỏng
  DEEP = vec3(0.025, 0.06, 0.045); // xanh rêu sẫm khi nước dày

function geometry() {
  const g = new THREE.PlaneGeometry(SPAN, SPAN, 52, 52).rotateX(-Math.PI / 2);
  const p = g.getAttribute("position");
  const d = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) d[i] = Math.max(0, POND_LEVEL - pondFloor(p.getX(i) + FARM.pond[0], p.getZ(i) + FARM.pond[2]));
  g.setAttribute("depth", new THREE.BufferAttribute(d, 1));
  return g;
}

interface PondWaterProps {
  reflect: boolean;
  night: number;
  bridge?: GameBridge;
  previewFish?: number;
}

export function PondWater({ reflect, night, bridge, previewFish = 0 }: PondWaterProps) {
  const geo = useMemo(geometry, []);
  const camera = useThree((state) => state.camera);
  const [pond, setPond] = useState({ count: 0, interactive: false });
  const hovering = useRef(false);
  const clearHover = () => {
    if (!hovering.current) return;
    hovering.current = false;
    document.body.style.cursor = "";
  };

  useEffect(() => bridge?.onCommand((command) => {
    if (command.type !== "setBarns") return;
    const fish = command.barns.find((barn) => barn.type === "FISH");
    const count = command.visit ? 0 : fish?.animals.length ?? 0;
    const interactive = !command.visit && (fish !== undefined || command.level >= LIVESTOCK_CONFIG.FISH.unlockLevel);
    setPond((before) => before.count === count && before.interactive === interactive ? before : { count, interactive });
  }), [bridge]);
  useEffect(() => clearHover, [pond.interactive]);

  const sky = useMemo(() => uniform(new THREE.Color()), []);
  // màu trời ánh lên mặt nước khi không có gương: xanh nhạt ban ngày, gần đen lúc tối
  sky.value.set("#a9c9dc").lerp(new THREE.Color("#0b1220"), night);
  const { mat, mirror } = useMemo(() => {
    const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.06, metalness: 0 });
    const P = positionWorld.xz;
    let gx: THREE.Node<"float"> = float(0),
      gz: THREE.Node<"float"> = float(0);
    for (const [kx, kz, a, w] of WAVES) {
      const phase = dot(P, vec2(kx, kz)).sub(time.mul(w));
      const fade = clamp(float(1).sub(fwidth(phase).mul(0.6)), 0, 1); // dải nhỏ hơn ~1 điểm ảnh thì tắt
      const s = cos(phase).mul(a * Math.hypot(kx, kz)).mul(fade);
      gx = gx.add(s.mul(kx / Math.hypot(kx, kz)));
      gz = gz.add(s.mul(kz / Math.hypot(kx, kz)));
    }
    const N = normalize(vec3(gx.negate(), 1, gz.negate()));
    const V = normalize(cameraPosition.sub(positionWorld));
    const F = float(0.02).add(float(0.98).mul(pow(float(1).sub(clamp(dot(N, V), 0, 1)), 5)));
    const R = mix(float(0.12), float(1), F); // nền 12%: nhìn chếch ~30° vẫn thấy bóng như tranh vẽ ao làng
    const depth = attribute("depth", "float");
    const body = mix(SHALLOW, DEEP, float(1).sub(exp(depth.mul(-2.8))));
    let mirror: ReturnType<typeof reflector> | null = null;
    let refl: THREE.Node<"vec3"> = sky as unknown as THREE.Node<"vec3">;
    if (reflect) {
      mirror = reflector({ resolutionScale: 0.5 });
      mirror.uvNode = mirror.uvNode!.add(vec2(gx, gz).mul(0.35)); // bóng vỡ theo gợn sóng
      refl = mirror.rgb;
    }
    m.colorNode = body.mul(float(1).sub(R));
    m.normalNode = transformNormalToView(N);
    m.emissiveNode = refl.mul(R);
    // mép nước mờ dần trên dốc bờ thay vì cắt cứng
    m.opacityNode = smoothstep(0, 0.1, depth).mul(mix(float(0.82), float(1), R));
    return { mat: m, mirror };
  }, [reflect, sky]);
  // đổi mức đồ họa tạo gương mới: giải phóng render target + vật liệu cũ
  useDispose(mat, () => {
      mirror?.dispose();
      mat.dispose();
    });
  useDispose(geo, (geo) => geo.dispose());
  const [x, , z] = FARM.pond;
  const count = bridge ? pond.count : previewFish;
  const hasFish = count > 0;
  useLayoutEffect(() => {
    if (!hasFish) return;
    const enabled = camera.layers.isEnabled(POND_FISH_LAYER);
    camera.layers.enable(POND_FISH_LAYER);
    // Cá nằm dưới nước, camera phản chiếu chỉ cần vẽ phần trên mặt ao.
    mirror?.reflector.getVirtualCamera(camera).layers.disable(POND_FISH_LAYER);
    return () => { if (!enabled) camera.layers.disable(POND_FISH_LAYER); };
  }, [camera, hasFish, mirror]);
  const interact = bridge && pond.interactive;
  return (
    <group position={[x, POND_LEVEL, z]}>
      {mirror && <primitive object={mirror.target} rotation-x={-Math.PI / 2} />}
      <mesh
        geometry={geo}
        material={mat}
        renderOrder={1}
        onPointerMove={interact ? (event) => {
          if (pondFloor(event.point.x, event.point.z) >= POND_LEVEL) return clearHover();
          hovering.current = true;
          document.body.style.cursor = "pointer";
        } : undefined}
        onPointerOut={interact ? clearHover : undefined}
        onClick={interact ? (event) => {
          if (pondFloor(event.point.x, event.point.z) >= POND_LEVEL) return;
          event.stopPropagation();
          clearHover();
          bridge.emit({ type: "openBarn", barn: "FISH" });
        } : undefined}
      />
      {hasFish && <PondFishSchool count={count} night={night} />}
    </group>
  );
}
