"use client";

// Lab thử nghiệm phong cách Phố Có Hẹn: phố cổ gọn có 2 con ngõ + bờ Hồ Gươm 4 lớp,
// kết hợp trực tiếp cây thật (StreetTrees), đồ phố thật (buildStreetProp) & Tháp Rùa GLB của dự án.
import React, { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import { Canvas, extend, useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import {
  clamp,
  dot,
  float,
  floor,
  length,
  max,
  mix,
  mx_noise_float,
  normalWorld,
  oneMinus,
  pass,
  positionWorld,
  pow,
  saturation,
  screenUV,
  smoothstep,
  texture,
  time,
  uniform,
  vec3,
  vertexColor,
  cameraPosition,
  normalize,
} from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import {
  buildStreetProp,
  createFoliageMaterial,
  FOLIAGE_ATLAS_URL,
  HANOI_MODELS,
  PROPS_ATLAS_URL,
  StreetTrees,
  type StreetPropId,
} from "@avoria/game-client";
import { buildCompactLayout, buildPhoCoHenBuildings } from "./lab-buildings";
import { buildPhoCoHenEnvironment, type PropPlacement } from "./lab-environment";
import { createAsphaltTexture, createLimewashTexture, createShopInteriorTexture, createSidewalkTexture, createSignAtlas } from "./lab-textures";

extend(THREE as never);

interface ViewPreset {
  id: string;
  label: string;
  pos: [number, number, number];
  yaw: number;
  pitch: number;
}

const VIEWS: readonly ViewPreset[] = [
  { id: "street", label: "Phố cổ (1,7 m)", pos: [0.2, 1.7, 8], yaw: 0, pitch: -0.02 },
  { id: "alleyMouth", label: "Đầu Ngõ 42", pos: [-1.8, 1.7, -21.0], yaw: Math.PI * 0.42, pitch: -0.03 },
  { id: "inAlley", label: "Trong Ngõ 42", pos: [-14.0, 1.7, -22.6], yaw: Math.PI * 0.5, pitch: -0.02 },
  { id: "closeup", label: "Cận mặt tiền (3 m)", pos: [-2.8, 1.7, -8.5], yaw: Math.PI * 0.45, pitch: 0.04 },
  { id: "lake", label: "Bờ Hồ & Tháp Rùa", pos: [-9.5, 1.7, 25.4], yaw: -Math.PI * 0.86, pitch: -0.02 },
  { id: "aerial", label: "Từ trên xuống", pos: [0, 56, 22], yaw: 0, pitch: -0.98 },
];

interface PerfStats {
  backend: string;
  fps: number;
  draws: number;
  tris: number;
}

function lightForHour(hour: number) {
  const a = ((hour - 6) / 12) * Math.PI;
  const el = Math.sin(a);
  const up = Math.max(el, 0.05);
  const night = Math.min(1, Math.max(0, -el / 0.25));
  const dusk = Math.max(0, 1 - Math.min(1, Math.max(0, (up - 0.06) / 0.36))) * (1 - night);
  const skyDay = new THREE.Color("#b8d4ea").lerp(new THREE.Color("#e8b684"), dusk * 0.75);
  const bg = skyDay.clone().lerp(new THREE.Color("#101828"), night);
  const sunCol = new THREE.Color("#ffbf78").lerp(new THREE.Color("#fff1dc"), Math.min(up * 1.5, 1));
  const moon = night > 0.5;
  return {
    night,
    dusk,
    bg: `#${bg.getHexString()}`,
    sunPos: (moon ? [-Math.cos(a) * 40, Math.max(-el, 0.35) * 40, -15] : [Math.cos(a) * 45, up * 45, 18]) as [number, number, number],
    sunColor: moon ? "#8ea8d8" : `#${sunCol.getHexString()}`,
    sunIntensity: moon ? 0.65 : (0.55 + up * 1.3) * (1 - night),
    hemiSky: moon ? "#5d74a3" : dusk > 0.3 ? "#e6c39c" : "#a3bddc",
    hemiGround: moon ? "#2b3240" : "#8c7a62",
    hemiIntensity: moon ? 0.55 : 0.45 + up * 0.35,
    ambientIntensity: moon ? 0.28 : 0.32,
  };
}

/** Tải model GLB Polyfork dùng trực tiếp theo kích thước mét thật (Seafront Litter Bin, Promenade Bench). */
function PolyforkLabProp({ url, position, rotationY = 0 }: { url: string; position: [number, number, number]; rotationY?: number }) {
  const { scene } = useGLTF(url, false, false);
  const model = useMemo(() => scene.clone(true), [scene]);
  return (
    <group position={position} rotation-y={rotationY}>
      <primitive object={model} dispose={null} />
    </group>
  );
}

/** Tải model Tháp Rùa GLB thật của dự án (cùng kích thước chuẩn [5.7, 6.5, 6.7] như HanoiDetails). */
function ThapRuaModel({ position }: { position: [number, number, number] }) {
  const { scene } = useGLTF(HANOI_MODELS.thap_rua, false, false);
  const { model, scale, offset } = useMemo(() => {
    const clone = scene.clone(true);
    const bounds = new THREE.Box3().setFromObject(clone);
    const dims = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    return {
      model: clone,
      scale: [5.7 / Math.max(dims.x, 1e-4), 6.5 / Math.max(dims.y, 1e-4), 6.7 / Math.max(dims.z, 1e-4)] as [number, number, number],
      offset: [-center.x, -bounds.min.y, -center.z] as [number, number, number],
    };
  }, [scene]);

  return (
    <group position={position}>
      <group scale={scale}>
        <group position={offset}>
          <primitive object={model} dispose={null} />
        </group>
      </group>
    </group>
  );
}

/** Vẽ instanced đồ phố thật của dự án (ghe-da, ganh-hang, xe-dap-hoa, xe-banh-mi) để giữ draw call thấp. */
function InstancedStreetProp({ id, items }: { id: StreetPropId; items: readonly PropPlacement[] }) {
  const built = useMemo(() => buildStreetProp(id), [id]);
  const solidRef = useRef<THREE.InstancedMesh>(null);
  const glassRef = useRef<THREE.InstancedMesh>(null);
  const cardsRef = useRef<THREE.InstancedMesh>(null);
  const cardsMat = useMemo(() => createFoliageMaterial(PROPS_ATLAS_URL), []);
  const solidMat = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }), []);
  const glassMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#d8eef4", roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.42 }),
    [],
  );

  useEffect(() => () => {
    solidMat.dispose();
    glassMat.dispose();
  }, [solidMat, glassMat]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    for (const ref of [solidRef, glassRef, cardsRef]) {
      const m = ref.current;
      if (!m) continue;
      items.forEach((it, i) => {
        dummy.position.set(...it.position);
        dummy.rotation.set(0, it.rotationY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }, [items]);

  if (!items.length) return null;
  const hasCards = built.cards.getAttribute("position").count > 0;
  return (
    <group>
      <instancedMesh ref={solidRef} args={[built.solid, solidMat, items.length]} dispose={null} castShadow receiveShadow />
      {built.glass && <instancedMesh ref={glassRef} args={[built.glass, glassMat, items.length]} dispose={null} />}
      {hasCards && <instancedMesh ref={cardsRef} args={[built.cards, cardsMat, items.length]} dispose={null} />}
    </group>
  );
}

function WalkCamera({ preset }: { preset: ViewPreset }) {
  const { camera, gl } = useThree();
  const state = useRef({ yaw: preset.yaw, pitch: preset.pitch, keys: new Set<string>(), dragging: false, lx: 0, ly: 0 });

  useEffect(() => {
    camera.position.set(...preset.pos);
    state.current.yaw = preset.yaw;
    state.current.pitch = preset.pitch;
  }, [camera, preset]);

  useEffect(() => {
    const dom = gl.domElement;
    const onDown = (e: PointerEvent) => {
      state.current.dragging = true;
      state.current.lx = e.clientX;
      state.current.ly = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!state.current.dragging) return;
      state.current.yaw -= (e.clientX - state.current.lx) * 0.0045;
      state.current.pitch = Math.max(-1.48, Math.min(0.65, state.current.pitch - (e.clientY - state.current.ly) * 0.004));
      state.current.lx = e.clientX;
      state.current.ly = e.clientY;
    };
    const onWheel = (e: WheelEvent) => {
      camera.position.y = Math.max(1.7, Math.min(120, camera.position.y + e.deltaY * 0.04));
    };
    const onUp = () => (state.current.dragging = false);
    const onKeyDown = (e: KeyboardEvent) => state.current.keys.add(e.code);
    const onKeyUp = (e: KeyboardEvent) => state.current.keys.delete(e.code);
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [gl, camera]);

  useFrame((_, dt) => {
    const s = state.current;
    const isAerial = camera.position.y > 4;
    const speed = (s.keys.has("ShiftLeft") ? 18 : isAerial ? 14 : 4.5) * Math.min(dt, 0.05);
    const fwdX = -Math.sin(s.yaw);
    const fwdZ = -Math.cos(s.yaw);
    const rgtX = Math.cos(s.yaw);
    const rgtZ = -Math.sin(s.yaw);
    let dx = 0;
    let dz = 0;
    if (s.keys.has("KeyW") || s.keys.has("ArrowUp")) { dx += fwdX; dz += fwdZ; }
    if (s.keys.has("KeyS") || s.keys.has("ArrowDown")) { dx -= fwdX; dz -= fwdZ; }
    if (s.keys.has("KeyD") || s.keys.has("ArrowRight")) { dx += rgtX; dz += rgtZ; }
    if (s.keys.has("KeyA") || s.keys.has("ArrowLeft")) { dx -= rgtX; dz -= rgtZ; }
    if (s.keys.has("KeyE")) camera.position.y = Math.min(120, camera.position.y + speed);
    if (s.keys.has("KeyQ")) camera.position.y = Math.max(1.7, camera.position.y - speed);
    const len = Math.hypot(dx, dz);
    if (len > 0) {
      camera.position.x = Math.max(-70, Math.min(70, camera.position.x + (dx / len) * speed));
      camera.position.z = Math.max(-75, Math.min(100, camera.position.z + (dz / len) * speed));
    }
    camera.rotation.order = "YXZ";
    camera.rotation.y = s.yaw;
    camera.rotation.x = s.pitch;
  });
  return null;
}

function LabPost({ night, bloomOn, paletteLevels }: { night: number; bloomOn: boolean; paletteLevels: number }) {
  const { gl, scene, camera } = useThree();
  const uNight = useMemo(() => uniform(0), []);
  const uLevels = useMemo(() => uniform(0), []);
  uNight.value = night;
  uLevels.value = paletteLevels;

  const pipeline = useMemo(() => {
    const p = new THREE.RenderPipeline(gl as unknown as THREE.WebGPURenderer);
    const scenePass = pass(scene, camera);
    const base = scenePass.getTextureNode("output");
    const withBloom = bloomOn ? base.add(bloom(base, 0.3, 0.65, 1.0)) : base;
    let c = saturation(withBloom, 1.1).mul(vec3(1.02, 1.0, 0.96));
    const lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    const green = clamp(c.y.sub(max(c.x, c.z)).div(lum.add(0.02)).mul(2.0), 0, 1);
    c = mix(c, mix(vec3(lum), c, 0.58), green.mul(mix(float(0.28), float(0.5), uNight)));
    const vig = float(1).sub(smoothstep(0.35, 0.92, length(screenUV.sub(0.5))).mul(mix(float(0.12), float(0.3), uNight)));
    let out = c.mul(vig);
    // Palette reduction (0 = tắt, >0 = nén dải màu về N bậc tạo chất stylized đồng nhất, 0 thêm pass)
    const quant = floor(out.mul(max(uLevels, 1)).add(0.5)).div(max(uLevels, 1));
    out = mix(out, quant, clamp(uLevels, 0, 1));
    p.outputNode = out;
    return p;
  }, [gl, scene, camera, bloomOn, uNight, uLevels]);

  useEffect(() => () => pipeline.dispose(), [pipeline]);
  useFrame(() => pipeline.render(), 1);
  return null;
}

function PerfReporter({ onStats }: { onStats: (s: PerfStats) => void }) {
  const gl = useThree((s) => s.gl) as unknown as THREE.WebGPURenderer;
  const frames = useRef(0);
  useFrame(() => void frames.current++);
  useEffect(() => {
    const backend = (gl.backend as { isWebGPUBackend?: boolean })?.isWebGPUBackend ? "WebGPU" : "WebGL2";
    const id = setInterval(() => {
      onStats({ backend, fps: frames.current, draws: gl.info.render.drawCalls, tris: gl.info.render.triangles });
      frames.current = 0;
    }, 1000);
    return () => clearInterval(id);
  }, [gl, onStats]);
  return null;
}

function PhoCoHenScene({
  hour,
  bloomOn,
  paletteLevels,
  onStats,
  preset,
}: {
  hour: number;
  bloomOn: boolean;
  paletteLevels: number;
  onStats: (s: PerfStats) => void;
  preset: ViewPreset;
}) {
  const L = lightForHour(hour);
  const uNight = useMemo(() => uniform(0), []);
  const uDusk = useMemo(() => uniform(0), []);
  uNight.value = L.night;
  uDusk.value = L.dusk;

  const built = useMemo(() => {
    const plots = buildCompactLayout();
    const buildings = buildPhoCoHenBuildings(plots);
    const env = buildPhoCoHenEnvironment(buildings.openings);
    const limeTex = createLimewashTexture();
    const asphaltTex = createAsphaltTexture();
    const sidewalkTex = createSidewalkTexture();
    const signTex = createSignAtlas();
    const interiorTex = createShopInteriorTexture();
    const propsById = new Map<StreetPropId, PropPlacement[]>();
    for (const p of env.propPlacements) {
      let arr = propsById.get(p.id);
      if (!arr) propsById.set(p.id, (arr = []));
      arr.push(p);
    }
    return { buildings, env, limeTex, asphaltTex, sidewalkTex, signTex, interiorTex, propsById: [...propsById.entries()] };
  }, []);

  const flowerCardsMat = useMemo(() => createFoliageMaterial(PROPS_ATLAS_URL), []);
  const foliageCardsMat = useMemo(() => createFoliageMaterial(FOLIAGE_ATLAS_URL), []);

  const mats = useMemo(() => {
    const spillFactor = () => {
      const band = oneMinus(smoothstep(0.5, 4.6, positionWorld.y));
      const pools = smoothstep(-0.35, 0.55, mx_noise_float(positionWorld.mul(0.23))).mul(0.85).add(0.15);
      const strength = max(uNight.mul(0.45), uDusk.mul(0.22));
      return band.mul(pools).mul(strength);
    };

    const wallMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
    const baseWall = texture(built.limeTex).rgb.mul(vertexColor());
    wallMat.colorNode = baseWall;
    wallMat.emissiveNode = baseWall.mul(vec3(1.0, 0.6, 0.2)).mul(spillFactor());

    const detailMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0.05 });
    detailMat.colorNode = vertexColor();
    detailMat.emissiveNode = vertexColor().mul(vec3(1.0, 0.6, 0.2)).mul(spillFactor().mul(0.7));

    const sidewalkMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
    const swCol = texture(built.sidewalkTex).rgb;
    sidewalkMat.colorNode = swCol;
    sidewalkMat.emissiveNode = swCol.mul(vec3(1.0, 0.6, 0.2)).mul(spillFactor().mul(0.55));

    const asphaltMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
    asphaltMat.colorNode = texture(built.asphaltTex).rgb;

    const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, metalness: 0.35 });
    const litMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.4 });
    litMat.colorNode = vertexColor();
    litMat.emissiveNode = vertexColor().mul(mix(float(0.15), float(1.85), max(uNight, uDusk.mul(0.6))));

    const signMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.7 });
    const sg = texture(built.signTex).rgb;
    signMat.colorNode = sg;
    signMat.emissiveNode = sg.mul(mix(float(0.02), float(0.55), uNight));

    const interiorMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.85 });
    const intCol = texture(built.interiorTex).rgb;
    interiorMat.colorNode = intCol;
    interiorMat.emissiveNode = intCol.mul(mix(float(0.22), float(0.85), max(uNight, uDusk.mul(0.6))));

    const emissivePropMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.3 });
    emissivePropMat.colorNode = vertexColor();
    emissivePropMat.emissiveNode = vertexColor().mul(mix(float(0.05), float(2.8), max(uNight, uDusk.mul(0.7))));

    const waterMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.08, metalness: 0.06, transparent: true, opacity: 0.94 });
    const w1 = mx_noise_float(positionWorld.xz.mul(0.55).add(vec3(time.mul(0.3), time.mul(0.2), 0).xy));
    const w2 = mx_noise_float(positionWorld.xz.mul(1.4).sub(vec3(time.mul(0.45), time.mul(0.25), 0).xy));
    const ripple = w1.mul(0.6).add(w2.mul(0.4));
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const fresnel = pow(oneMinus(max(dot(normalWorld, viewDir), 0)), 3.2);
    const jade = vec3(0.16, 0.39, 0.35).mul(float(0.88).add(ripple.mul(0.24)));
    const skyRef = mix(vec3(0.58, 0.72, 0.84), vec3(0.08, 0.12, 0.2), uNight);
    waterMat.colorNode = mix(jade, skyRef, fresnel.mul(0.55));

    const glintsMat = new THREE.MeshStandardNodeMaterial({ transparent: true, opacity: 0.82, depthWrite: false, roughness: 1 });
    glintsMat.colorNode = vertexColor();
    glintsMat.emissiveNode = vertexColor().mul(float(3.2).mul(uNight));

    return { wallMat, detailMat, sidewalkMat, asphaltMat, glassMat, litMat, signMat, interiorMat, emissivePropMat, waterMat, glintsMat };
  }, [built, uNight, uDusk]);

  useEffect(() => {
    return () => {
      Object.values(built.buildings).forEach((v) => v instanceof THREE.BufferGeometry && v.dispose());
      Object.values(built.env).forEach((v) => v instanceof THREE.BufferGeometry && v.dispose());
      built.limeTex.dispose();
      built.asphaltTex.dispose();
      built.sidewalkTex.dispose();
      built.signTex.dispose();
      built.interiorTex.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [built, mats]);

  return (
    <>
      <color attach="background" args={[L.bg]} />
      <fog attach="fog" args={[L.bg, 110, 260]} />
      <ambientLight color="#f0e4cf" intensity={L.ambientIntensity} />
      <hemisphereLight args={[L.hemiSky, L.hemiGround, L.hemiIntensity]} />
      <directionalLight
        position={L.sunPos}
        color={L.sunColor}
        intensity={L.sunIntensity}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-55}
        shadow-camera-right={55}
        shadow-camera-top={55}
        shadow-camera-bottom={-55}
        shadow-bias={-0.0005}
      />
      {/* Nhà phố cổ & hiện đại + 7 lớp wear + biển hiệu */}
      <mesh geometry={built.buildings.walls} material={mats.wallMat} castShadow receiveShadow />
      <mesh geometry={built.buildings.details} material={mats.detailMat} castShadow receiveShadow />
      <mesh geometry={built.buildings.glass} material={mats.glassMat} />
      <mesh geometry={built.buildings.lit} material={mats.litMat} />
      <mesh geometry={built.buildings.signs} material={mats.signMat} />
      <mesh geometry={built.buildings.interiors} material={mats.interiorMat} />
      {/* Đường, vỉa hè, ngõ, bồn hoa, đèn & Hồ Gươm 4 lớp */}
      <mesh geometry={built.env.asphalt} material={mats.asphaltMat} receiveShadow />
      <mesh geometry={built.env.sidewalk} material={mats.sidewalkMat} receiveShadow />
      <mesh geometry={built.env.solidProps} material={mats.detailMat} castShadow receiveShadow />
      <mesh geometry={built.env.emissiveProps} material={mats.emissivePropMat} />
      <mesh geometry={built.env.flowerCards} material={flowerCardsMat} />
      <mesh geometry={built.env.foliageCards} material={foliageCardsMat} />
      <mesh geometry={built.env.lakeWater} material={mats.waterMat} />
      {L.night > 0.05 && <mesh geometry={built.env.lakeGlints} material={mats.glintsMat} />}

      {/* Tài sản 3D thật của dự án: cây (StreetTrees), đồ phố (buildStreetProp) & Tháp Rùa GLB */}
      <Suspense fallback={null}>
        {built.env.treeGroups.map(({ kind, instances }) => (
          <StreetTrees key={kind} kind={kind} instances={instances} />
        ))}
        {built.propsById.map(([id, items]) => (
          <InstancedStreetProp key={id} id={id} items={items} />
        ))}
        {/* Thùng rác Seafront Litter Bin dọc bờ Hồ Gươm & vỉa hè phố cổ */}
        {(
          [
            [-36, 0, 26.2, 0],
            [-22, 0, 26.2, 0],
            [-8, 0, 26.2, 0],
            [6, 0, 26.2, 0],
            [20, 0, 26.2, 0],
            [34, 0, 26.2, 0],
            [-4.2, 0, 4.5, Math.PI / 2],
            [4.2, 0, -14.5, -Math.PI / 2],
          ] as const
        ).map(([x, y, z, rot], i) => (
          <PolyforkLabProp key={`bin-${i}`} url={HANOI_MODELS.polyfork_litter_bin} position={[x, y, z]} rotationY={rot} />
        ))}
        {/* Ghế băng đôi Back-to-Back Promenade Bench ven bờ Hồ Gươm */}
        {(
          [
            [-14.5, 0, 25.4, 0],
            [13.5, 0, 25.4, 0],
          ] as const
        ).map(([x, y, z, rot], i) => (
          <PolyforkLabProp key={`pbench-${i}`} url={HANOI_MODELS.polyfork_promenade_bench} position={[x, y, z]} rotationY={rot} />
        ))}
        <ThapRuaModel position={built.env.thapRuaPos} />
      </Suspense>
      {/* Luôn mount sẵn pointLight (chỉ đổi intensity) để không gây recompile shader khi kéo thanh giờ */}
      <pointLight
        position={[built.env.thapRuaPos[0], 3.2, built.env.thapRuaPos[2] - 2.6]}
        color="#ffc872"
        intensity={14 * L.night}
        distance={18}
        decay={1.6}
      />

      <WalkCamera preset={preset} />
      <LabPost night={L.night} bloomOn={bloomOn} paletteLevels={paletteLevels} />
      <PerfReporter onStats={onStats} />
    </>
  );
}

export default function PhoCoHenLab() {
  const [hour, setHour] = useState(14.5);
  const [bloomOn, setBloomOn] = useState(true);
  const [paletteLevels, setPaletteLevels] = useState(0);
  const [forceWebGL, setForceWebGL] = useState(false);
  const [preset, setPreset] = useState<ViewPreset>(VIEWS[0]!);
  const [stats, setStats] = useState<PerfStats>({ backend: "...", fps: 0, draws: 0, tris: 0 });
  const [hudOpen, setHudOpen] = useState(true);

  return (
    <main style={{ position: "fixed", inset: 0, background: "#101828", overflow: "hidden" }}>
      <Canvas
        key={forceWebGL ? "gl" : "gpu"}
        shadows="percentage"
        dpr={[1, 1.5]}
        camera={{ fov: 48, near: 0.25, far: 400 }}
        gl={async (props) => {
          const r = new THREE.WebGPURenderer({ ...(props as object), antialias: true, forceWebGL, powerPreference: "high-performance" });
          await r.init();
          return r as never;
        }}
      >
        <PhoCoHenScene hour={hour} bloomOn={bloomOn} paletteLevels={paletteLevels} onStats={setStats} preset={preset} />
      </Canvas>

      <div style={{ position: "fixed", top: 12, left: 12, zIndex: 10, fontFamily: "system-ui, sans-serif", color: "#f6efe2" }}>
        <div style={{ background: "rgba(18,22,30,0.82)", backdropFilter: "blur(8px)", padding: "10px 14px", borderRadius: 10, border: "1px solid rgba(255,220,160,0.22)", minWidth: 270 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <strong style={{ fontSize: 14 }}>Lab Phố Có Hẹn · Compact</strong>
            <button onClick={() => setHudOpen((v) => !v)} style={btnStyle}>{hudOpen ? "Ẩn" : "Mở"}</button>
          </div>
          <div style={{ fontSize: 12, marginTop: 4, color: "#ffd88a" }}>
            {stats.backend} · <b>{stats.fps} FPS</b> · <b>{stats.draws} draws</b> · <b>{stats.tris.toLocaleString()} tris</b>
          </div>

          {hudOpen && (
            <>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                {VIEWS.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => setPreset({ ...v })}
                    style={{ ...btnStyle, background: preset.id === v.id ? "#c87b2e" : "rgba(255,255,255,0.1)" }}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                <button onClick={() => setHour(14.5)} style={btnStyle}>Ngày 14:30</button>
                <button onClick={() => setHour(17.5)} style={btnStyle}>Hoàng hôn</button>
                <button onClick={() => setHour(20.5)} style={btnStyle}>Đêm 20:30</button>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, marginTop: 8 }}>
                Giờ: {Math.floor(hour)}:00
                <input type="range" min={6} max={23} step={0.5} value={hour} onChange={(e) => setHour(Number(e.target.value))} style={{ flex: 1 }} />
              </label>
              <div style={{ display: "flex", gap: 12, fontSize: 12, marginTop: 6 }}>
                <label><input type="checkbox" checked={bloomOn} onChange={(e) => setBloomOn(e.target.checked)} /> Bloom HDR</label>
                <label><input type="checkbox" checked={forceWebGL} onChange={(e) => setForceWebGL(e.target.checked)} /> WebGL2</label>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, marginTop: 6 }}>
                <span>Palette:</span>
                {([["Tắt", 0], ["Nhẹ (24)", 24], ["Stylized (12)", 12]] as const).map(([label, lv]) => (
                  <button
                    key={label}
                    onClick={() => setPaletteLevels(lv)}
                    style={{ ...btnStyle, background: paletteLevels === lv ? "#c87b2e" : "rgba(255,255,255,0.1)" }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div style={{ fontSize: 11, opacity: 0.72, marginTop: 6 }}>WASD di chuyển · Q/E hoặc cuộn chuột lên/xuống · Kéo chuột xoay</div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

const btnStyle: React.CSSProperties = {
  background: "rgba(255,255,255,0.12)",
  color: "#fff",
  border: "1px solid rgba(255,255,255,0.18)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 12,
  cursor: "pointer",
};
