import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three/webgpu";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { attachKtx2 } from "../../gltf-ktx2";
import { HANOI_MODELS } from "@avoria/assets-manifest";
import { HANG_HANH_SHORE } from "@avoria/game-config";
import { useHangHanhData } from "../../hooks/use-hang-hanh-data";
import { useDisposeMeshes } from "../../hooks/use-dispose-meshes";
import type { ColorPreset } from "../../bridge";
import { useColorGrade } from "../../hooks/use-color-grade";
import { useDispose } from "../../hooks/use-dispose";
import { disposeModelObjects } from "../../dispose-model-objects";
import { registerScenePass, waitForSceneCompiles } from "../../hooks/use-precompiled";
import { restoreHangHanhData, type HangHanhData } from "./scene-data";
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
import { StreetTrees } from "../../trees";
import { createFoliageMaterial, FOLIAGE_ATLAS_URL } from "../nha-ong";
import { buildStreetProp, PROPS_ATLAS_URL, type StreetPropId } from "../street-props";
import { HANG_HANH_BINS, type PropPlacement } from "./environment";
import { createAsphaltTexture, createLimewashTexture, createShopInteriorTexture, createSidewalkTexture, createSignAtlas } from "./textures";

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

export function HangHanhSun({ hour, offset, shadowSize }: { hour: number; offset?: { x: number; y: number }; shadowSize: number }) {
  const L = lightForHour(hour);
  const target = useMemo(() => new THREE.Object3D(), []);
  return (
    <group position={[offset?.x ?? 0, 0, offset?.y ?? 0]}>
      <directionalLight position={L.sunPos} target={target} color={L.sunColor} intensity={L.sunIntensity}
        castShadow={shadowSize > 0} shadow-mapSize={[shadowSize || 1024, shadowSize || 1024]}
        shadow-camera-left={-55} shadow-camera-right={55} shadow-camera-top={55} shadow-camera-bottom={-55} shadow-bias={-0.0005} />
      <primitive object={target} />
    </group>
  );
}

/** Tải thùng rác Polyfork theo kích thước mét thật. */
function PolyforkLabProp({ url, position, rotationY = 0 }: { url: string; position: [number, number, number]; rotationY?: number }) {
  const { scene } = useGLTF(url, false, true, attachKtx2);
  const model = useMemo(() => scene.clone(true), [scene]);
  useDispose(model, disposeModelObjects);
  return (
    <group position={position} rotation-y={rotationY}>
      <primitive object={model} dispose={null} />
    </group>
  );
}

/** Tải model Tháp Rùa GLB thật của dự án (cùng kích thước chuẩn [5.7, 6.5, 6.7] như HanoiDetails). */
function ThapRuaModel({ position }: { position: [number, number, number] }) {
  const { scene } = useGLTF(HANOI_MODELS.thap_rua, false, false, attachKtx2);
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
  useDispose(model, disposeModelObjects);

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
export function InstancedStreetProp({ id, items }: { id: StreetPropId; items: readonly PropPlacement[] }) {
  const built = useMemo(() => buildStreetProp(id), [id]);
  const solidRef = useRef<THREE.InstancedMesh>(null);
  const glassRef = useRef<THREE.InstancedMesh>(null);
  const cardsRef = useRef<THREE.InstancedMesh>(null);
  useDisposeMeshes(() => [solidRef.current, glassRef.current, cardsRef.current]);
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

export function HangHanhPost({ hour, bloomOn, paletteLevels = 0, colorPreset = "default", canRender }: { colorPreset?: ColorPreset; hour: number; bloomOn: boolean; paletteLevels?: number; canRender?: () => boolean }) {
  const { night } = lightForHour(hour);
  const { gl, scene, camera } = useThree();
  const applyGrade = useColorGrade(colorPreset, true);
  const uNight = useMemo(() => uniform(0), []);
  const uLevels = useMemo(() => uniform(0), []);
  uNight.value = night;
  uLevels.value = paletteLevels;

  const { pipeline, scenePass, owned } = useMemo(() => {
    const p = new THREE.RenderPipeline(gl as unknown as THREE.WebGPURenderer);
    const scenePass = pass(scene, camera);
    const owned: { dispose(): void }[] = [scenePass];
    scenePass.updateBeforeType = THREE.NodeUpdateType.NONE;
    scenePass.renderTarget.samples = p.renderer.samples;
    scenePass.renderTarget.texture.type = p.renderer.getOutputBufferType();
    const base = scenePass.getTextureNode("output");
    const bloomPass = bloomOn ? bloom(base, 0.3, 0.65, 1.0) : null;
    if (bloomPass) owned.push(bloomPass);
    const withBloom = bloomPass ? base.add(bloomPass) : base;
    let c = saturation(withBloom, 1.1).mul(vec3(1.02, 1.0, 0.96));
    const lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    const green = clamp(c.y.sub(max(c.x, c.z)).div(lum.add(0.02)).mul(2.0), 0, 1);
    c = mix(c, mix(vec3(lum), c, 0.58), green.mul(mix(float(0.28), float(0.5), uNight)));
    const vig = float(1).sub(smoothstep(0.35, 0.92, length(screenUV.sub(0.5))).mul(mix(float(0.12), float(0.3), uNight)));
    let out = c.mul(vig);
    // Palette reduction (0 = tắt, >0 = nén dải màu về N bậc tạo chất stylized đồng nhất, 0 thêm pass)
    const quant = floor(out.mul(max(uLevels, 1)).add(0.5)).div(max(uLevels, 1));
    out = mix(out, quant, clamp(uLevels, 0, 1));
    p.outputNode = applyGrade(out);
    return { pipeline: p, scenePass, owned };
  }, [gl, scene, camera, bloomOn, uNight, uLevels, applyGrade]);

  useDispose(pipeline, (p) => {
    void waitForSceneCompiles(p.renderer).then(() => {
      p.dispose();
      owned.forEach((node) => node.dispose());
    });
  });
  useLayoutEffect(() => registerScenePass(pipeline.renderer, scenePass.renderTarget), [pipeline, scenePass]);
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
  }, 1);
  return null;
}

type HangHanhSceneProps = {
  hour: number;
  offset?: { x: number; y: number };
  shadowSize?: number;
  onReady?: () => void;
  externalSun?: boolean;
};

export function HangHanhScene(props: HangHanhSceneProps) {
  const data = useHangHanhData();
  return data ? <PreparedHangHanhScene {...props} data={data} /> : null;
}

function Ready({ onReady }: { onReady?: () => void }) {
  useEffect(() => { onReady?.(); }, [onReady]);
  return null;
}

function PreparedHangHanhScene({
  hour,
  offset,
  shadowSize = 1024,
  data,
  onReady,
  externalSun = false,
}: HangHanhSceneProps & { data: HangHanhData }) {
  const L = lightForHour(hour);
  const uNight = useMemo(() => uniform(0), []);
  const uDusk = useMemo(() => uniform(0), []);
  uNight.value = L.night;
  uDusk.value = L.dusk;

  const built = useMemo(() => {
    const { buildings, env } = restoreHangHanhData(data);
    const limeTex = createLimewashTexture(data.pixels.lime);
    const asphaltTex = createAsphaltTexture(data.pixels.asphalt);
    const sidewalkTex = createSidewalkTexture(data.pixels.sidewalk);
    const signTex = createSignAtlas();
    const interiorTex = createShopInteriorTexture();
    const propsById = new Map<StreetPropId, PropPlacement[]>();
    for (const p of env.propPlacements) {
      let arr = propsById.get(p.id);
      if (!arr) propsById.set(p.id, (arr = []));
      arr.push(p);
    }
    return { buildings, env, limeTex, asphaltTex, sidewalkTex, signTex, interiorTex, propsById: [...propsById.entries()] };
  }, [data]);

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
      {/* Giá trị theo giờ đi qua prop: args đổi thì R3F dựng lại sương/đèn → mọi material dựng lại shader (giật mỗi phút) */}
      <fog attach="fog" args={["#ffffff", 110, 260]} color={L.bg} />
      <ambientLight color="#f0e4cf" intensity={L.ambientIntensity} />
      <hemisphereLight args={["#ffffff", "#000000", 1]} color={L.hemiSky} groundColor={L.hemiGround} intensity={L.hemiIntensity} />
      <group position={[offset?.x ?? 0, 0, offset?.y ?? 0]}>
        {!externalSun && <HangHanhSun hour={hour} shadowSize={shadowSize} />}
        {offset && (
          <mesh position={[0, -0.158, (HANG_HANH_SHORE - offset.y) / 2]} rotation-x={-Math.PI / 2} receiveShadow>
            <planeGeometry args={[offset.x * 2, offset.y + HANG_HANH_SHORE]} />
            <meshStandardMaterial color="#969183" roughness={1} />
          </mesh>
        )}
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
          {HANG_HANH_BINS.map(([x, y, z, rot], i) => (
            <PolyforkLabProp key={`bin-${i}`} url={HANOI_MODELS.polyfork_litter_bin} position={[x, y, z]} rotationY={rot} />
          ))}
          <ThapRuaModel position={built.env.thapRuaPos} />
          <Ready onReady={onReady} />
        </Suspense>
        {/* Luôn mount sẵn pointLight (chỉ đổi intensity) để không gây recompile shader khi kéo thanh giờ */}
        <pointLight
          position={[built.env.thapRuaPos[0], 3.2, built.env.thapRuaPos[2] - 2.6]}
          color="#ffc872"
          intensity={14 * L.night}
          distance={18}
          decay={1.6}
        />

      </group>
    </>
  );
}
