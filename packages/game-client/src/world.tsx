// Khung cảnh dùng chung cho game và bản thử (ADR-046): ánh sáng theo giờ, mức đồ họa, trời, sân vườn, nhà tạm, hậu kỳ TSL.
// shortcut: nhà/cây khế là khối tạm, thay bằng .glb khi có asset (task 18).
import { WEATHER, type WeatherCode } from "@avoria/game-config";
import { UP, WEATHER_LOOK } from "./daylight";
import type { ColorPreset } from "./bridge";
import { useColorGrade } from "./hooks/use-color-grade";
import { useDispose } from "./hooks/use-dispose";
import { registerScenePass, waitForSceneCompiles } from "./hooks/use-precompiled";
import { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three/webgpu";
import {
  float,
  mix,
  pass,
  renderOutput,
  rtt,
  screenUV,
  vec4,
} from "three/tsl";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { fxaa } from "three/addons/tsl/display/FXAANode.js";
import { SkyMesh } from "three/addons/objects/SkyMesh.js";
import { useFrame, useThree } from "@react-three/fiber";

export { lightAt, type Light } from "./daylight";
export const vnHour = () =>
  (new Date().getUTCHours() + 7 + new Date().getUTCMinutes() / 60) % 24;

// Mức đồ họa: phân tầng đồng bộ DPR, bóng, AO, mật độ lưới đất, búi cỏ và đèn đêm
export type Quality = "Thấp" | "Trung" | "Cao";
export const QUALITY: Record<
  Quality,
  {
    dpr: number;
    mpx: number;
    minScale: number;
    shadowRefresh: 0 | 1 | 2;
    shadow: number;
    ao: boolean;
    grade: boolean;
    groundSegs: number;
    grassTufts: number;
    farmSpotLights: number;
    farmPortLights: boolean;
    landmarkRange: number;
    landmarkShadow: number;
    cityFog: readonly [number, number];
  }
> = {
  Thấp: { mpx: 0.7, dpr: 1, minScale: 0.55, shadow: 0, shadowRefresh: 0, ao: false, grade: false, groundSegs: 96, grassTufts: 800, farmSpotLights: 0, farmPortLights: false, landmarkRange: 120, landmarkShadow: 0, cityFog: [95, 175] },
  Trung: { mpx: 1.1, dpr: 1.25, minScale: 0.65, shadow: 1024, shadowRefresh: 2, ao: false, grade: true, groundSegs: 120, grassTufts: 2200, farmSpotLights: 2, farmPortLights: true, landmarkRange: 160, landmarkShadow: 55, cityFog: [150, 415] },
  // shadow 1024 trên khung ±20 m đạt ~3,9 cm/texel; cùng shadow size với Trung để đổi preset không biên dịch lại toàn bộ shader bóng
  Cao: { mpx: 1.6, dpr: 1.5, minScale: 0.75, shadow: 1024, shadowRefresh: 1, ao: true, grade: true, groundSegs: 140, grassTufts: 2800, farmSpotLights: 4, farmPortLights: true, landmarkRange: 260, landmarkShadow: 80, cityFog: [174, 470] },
};

const MOBILE_CITY_FAR = { Thấp: 175, Trung: 195 } as const;
const MOBILE_MEDIUM_QUALITY = {
  ...QUALITY.Trung,
  dpr: 1.1,
  shadow: 512,
  grade: false,
  landmarkRange: 135,
  landmarkShadow: 35,
  cityFog: [110, MOBILE_CITY_FAR.Trung],
} satisfies (typeof QUALITY)["Trung"];

export function renderQuality(quality: Quality, mobile: boolean) {
  return mobile && quality === "Trung" ? MOBILE_MEDIUM_QUALITY : QUALITY[quality];
}

export function cityCameraFar(quality: Quality, mobile: boolean) {
  return mobile && quality !== "Cao" ? MOBILE_CITY_FAR[quality] : GAME_CAMERA_FAR;
}

export const GAME_CAMERA_FAR = 750;

export function StarfruitTree({ position, scale = 1 }: { position?: [number, number, number]; scale?: number }) {
  const leaves: [number, number, number, number][] = [
    [0, 2.4, 0, 1.3],
    [0.8, 2.1, 0.3, 0.9],
    [-0.7, 2.2, -0.2, 1],
    [0.1, 3.1, 0.2, 0.9],
  ];
  const fruits: [number, number, number][] = [
    [0.9, 1.6, 0.8],
    [-0.6, 1.7, 0.9],
    [0.3, 1.5, -1],
  ];
  return (
    <group position={position ?? [-8, 0, 3]} scale={scale}>
      <mesh position={[0, 1, 0]} castShadow>
        <cylinderGeometry args={[0.15, 0.22, 2, 8]} />
        <meshStandardMaterial color="#7a5636" roughness={1} />
      </mesh>
      {leaves.map(([x, y, z, r], i) => (
        <mesh key={i} position={[x, y, z]} castShadow>
          <icosahedronGeometry args={[r, 1]} />
          <meshStandardMaterial color="#6fa34a" roughness={0.9} flatShading />
        </mesh>
      ))}
      {fruits.map(([x, y, z], i) => (
        <mesh key={i} position={[x, y, z]}>
          <sphereGeometry args={[0.12, 6, 5]} />
          <meshStandardMaterial color="#e8c63a" />
        </mesh>
      ))}
    </group>
  );
}

export function Sky({ sun, night = 0, weather }: {
  sun: [number, number, number]; night?: number; weather?: WeatherCode;
}) {
  const sky = useMemo(() => {
    const s = new SkyMesh();
    s.material.transparent = true;
    s.material.depthWrite = false;
    s.renderOrder = -1;
    s.scale.setScalar(900);
    s.turbidity.value = 4;
    s.rayleigh.value = 1.2;
    return s;
  }, []);
  useDispose(sky, (mesh) => { mesh.geometry.dispose(); mesh.material.dispose(); });
  useEffect(() => {
    // Giữ mặt trời ở đúng phương khi đèn chuyển sang trăng, rồi hòa trời vào nền sương.
    sky.sunPosition.value.fromArray(sun).applyAxisAngle(UP, -Math.PI * night);
    if (night > 0) sky.sunPosition.value.y = 1.5 - 9 * night;
    sky.sunPosition.value.normalize();
    sky.material.opacity = 1 - night;
    const profile = weather ? WEATHER_LOOK[weather] : undefined;
    sky.cloudCoverage.value = profile?.cloud ?? 0.4;
    sky.cloudDensity.value = profile?.density ?? 0.4;
    sky.turbidity.value = weather === WEATHER.HEATWAVE ? 6 : 4;
  }, [sky, sun, night, weather]);
  return <primitive object={sky} visible={night < 1} />;
}

/** Hậu kỳ bằng TSL: AO (mức Cao), tăng nhẹ bão hòa và viền tối (mức Trung trở lên). */
export function Post({ aoOn, grade, colorPreset = "default", canRender }: { colorPreset?: ColorPreset; aoOn: boolean; grade: boolean; canRender?: () => boolean }) {
  const { gl, scene, camera } = useThree();
  const applyGrade = useColorGrade(colorPreset);
  const { pipeline, scenePass, owned } = useMemo(() => {
    const p = new THREE.RenderPipeline(gl as unknown as THREE.WebGPURenderer);
    // Tắt MSAA trên scenePass khi bật AO để đọc depth 1 lượt vẽ rồi khử răng cưa bằng FXAA, tránh vẽ đôi toàn cảnh và khựng biên dịch shader MRT
    const scenePass = pass(scene, camera, aoOn ? { samples: 0 } : undefined);
    const owned: { dispose(): void }[] = [scenePass];
    // Vẽ pass trước fullscreen quad để cùng call depth với compileAsync (Three r186).
    scenePass.updateBeforeType = THREE.NodeUpdateType.NONE;
    // PassNode.setup chỉ chạy trong lần vẽ đầu, sau bước biên dịch trước.
    scenePass.renderTarget.samples = aoOn ? 0 : p.renderer.samples;
    scenePass.renderTarget.texture.type = p.renderer.getOutputBufferType();
    const color = scenePass.getTextureNode("output");
    const rgb = grade ? applyGrade(color.rgb) : color.rgb;
    if (aoOn) {
      // Bỏ normalNode để GTAONode tự dựng pháp tuyến từ depth mà không cần pass normalView MRT
      const aoPass = ao(scenePass.getTextureNode("depth"), null as never, camera);
      owned.push(aoPass);
      aoPass.resolutionScale = 0.5;
      aoPass.samples.value = 6;
      const occ = mix(float(1), aoPass.getTextureNode().sample(screenUV).r, float(0.45));
      p.outputColorTransform = false;
      // FXAA needs an intermediate texture; own it explicitly instead of leaving convertToTexture's RTT untracked.
      const antialiasInput = rtt(renderOutput(vec4(rgb.mul(occ), color.a)));
      owned.push(antialiasInput);
      p.outputNode = fxaa(antialiasInput);
    } else {
      p.outputNode = vec4(rgb, color.a);
    }
    return { pipeline: p, scenePass, owned };
  }, [gl, scene, camera, aoOn, grade, applyGrade]);
  useLayoutEffect(() => registerScenePass(pipeline.renderer, scenePass.renderTarget), [pipeline, scenePass]);
  useDispose(pipeline, (p) => {
    void waitForSceneCompiles(p.renderer).then(() => {
      p.dispose();
      owned.forEach((node) => node.dispose());
    });
  });
  const frame = useMemo(() => {
    const frame = new THREE.NodeFrame();
    frame.renderer = pipeline.renderer;
    return frame;
  }, [pipeline]);
  useFrame(() => {
    if (canRender && !canRender()) return;
    const renderer = pipeline.renderer;
    const toneMapping = renderer.toneMapping;
    const outputColorSpace = renderer.outputColorSpace;
    try {
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.outputColorSpace = THREE.ColorManagement.workingColorSpace;
      scenePass.updateBefore(frame);
    } finally {
      renderer.toneMapping = toneMapping;
      renderer.outputColorSpace = outputColorSpace;
    }
    pipeline.render();
  }, 1); // ưu tiên 1: tự vẽ thay Canvas
  return null;
}
