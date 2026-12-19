// Khung cảnh dùng chung cho game và bản thử (ADR-046): ánh sáng theo giờ, mức đồ họa, trời, sân vườn, nhà tạm, hậu kỳ TSL.
// shortcut: nhà/cây khế là khối tạm, thay bằng .glb khi có asset (task 18).
import { WEATHER, type SeasonCode, type WeatherCode } from "@avoria/game-config";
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

export type Light = {
  sun: [number, number, number];
  color: string;
  intensity: number;
  hemi: number;
  hemiSky: string;
  night: number;
  fog: string;
};

const SEASON_TINT: Record<SeasonCode, string> = {
  SPRING: "#fff0dc", SUMMER: "#ffda91", AUTUMN: "#efb97b", WINTER: "#c0d8f6",
};
const WEATHER_LOOK: Record<WeatherCode, { cloud: number; density: number; light: number; haze: string }> = {
  SUNNY: { cloud: 0.24, density: 0.3, light: 1, haze: "#d8ecf7" },
  CLOUDY: { cloud: 0.67, density: 0.59, light: 0.72, haze: "#bdcbd6" },
  RAINY: { cloud: 0.85, density: 0.82, light: 0.52, haze: "#8fa9c1" },
  HEATWAVE: { cloud: 0.08, density: 0.23, light: 1.08, haze: "#f5d8b2" },
};

const NIGHT_FOG = new THREE.Color("#141c2c");
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Ánh sáng theo giờ thật VN, đủ 24h: mặt trời mọc 6h hướng đông (+x), lặn 18h; sát chân trời nắng cam, sương ấm.
 * Mặt trời xuống dưới chân trời thì chuyển dần sang đêm: đèn chính thành ánh trăng xanh lạnh từ phía đối diện, trời và
 * sương xanh than (trước đây kẹp độ cao mặt trời nên 20h vẫn sáng như hoàng hôn, dải phố xa trắng toát).
 */
export function lightAt(hour: number, season?: SeasonCode, weather?: WeatherCode): Light {
  const a = ((hour - 6) / 12) * Math.PI;
  const el = Math.sin(a); // độ cao mặt trời: < 0 là dưới chân trời
  const up = Math.max(el, 0.05);
  // 0 = ngày, 1 = đêm hẳn; chạng vạng khi mặt trời ở 0 đến -0,25
  const night = Math.min(1, Math.max(0, -el / 0.25));
  const warm = new THREE.Color("#ffb070").lerp(new THREE.Color("#fff6e8"), Math.min(up * 1.6, 1));
  const fogNight = THREE.MathUtils.smoothstep(night, 0, 1);
  const fog = new THREE.Color("#f0c9a8").lerp(new THREE.Color("#d8ecf7"), Math.min(up * 1.8, 1)).lerp(NIGHT_FOG, fogNight);
  // Màu nguồn sáng trời phải sáng hơn màu nền trời đêm; dùng màu nền tối làm light color sẽ nhân tối lần nữa.
  const sky = new THREE.Color("#bcd4f0").lerp(new THREE.Color("#a6b9dc"), night);
  if (season) {
    const tone = new THREE.Color(SEASON_TINT[season]);
    warm.lerp(tone, 0.36 * (1 - night));
    sky.lerp(tone, 0.24 * (1 - night));
    fog.lerp(tone, 0.16 * (1 - fogNight));
  }
  const profile = weather ? WEATHER_LOOK[weather] : undefined;
  if (profile) {
    const haze = new THREE.Color(profile.haze);
    fog.lerp(haze, 0.44 * (1 - fogNight));
    sky.lerp(haze, 0.32 * (1 - night));
  }
  // Quay nửa vòng quanh trục đứng để hướng bóng không lật khi đi qua chạng vạng.
  const sun = new THREE.Vector3(Math.cos(a) * 30, up * 30, 10);
  sun.y = THREE.MathUtils.lerp(sun.y, Math.max(-el, 0.3) * 30, night);
  sun.applyAxisAngle(UP, Math.PI * night);
  warm.lerp(new THREE.Color("#9fb4e0"), night);
  return {
    sun: sun.toArray(),
    color: `#${warm.getHexString()}`,
    intensity: THREE.MathUtils.lerp(0.6 + up * 2.4, 0.85, night) * (profile?.light ?? 1),
    hemi: (0.35 + up * 0.75) * (1 - night) + 0.8 * night,
    hemiSky: `#${sky.getHexString()}`,
    night,
    fog: `#${fog.getHexString()}`,
  };
}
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
