import { useDispose } from "../hooks/use-dispose";
import { memo, useEffect, useMemo, useState } from "react";
import * as THREE from "three/webgpu";
import { attribute, cameraPosition, float, floor, fract, max, mix, mx_noise_float, oneMinus, positionWorld, sin, smoothstep, step, texture, uniform, varying, vec3, vertexColor } from "three/tsl";
import type { HanoiMap } from "@avoria/game-config";
import { createDistrictSurfaceTextures } from "./district-surfaces";
import { HANOI_SHOP_SIGNS } from "./hanoi-houses";
import { cacheSurfacePixels, missingSurfacePixels, surfaceTextures } from "./hanoi-surfaces";
import type { HanoiSurfaceResponse } from "../scene-geometry.worker";
import { CHUNK, ChunkedMesh } from "./ChunkedMesh";
import { WaitingPlots } from "./WaitingPlots";
import { hanoiLakeGlintsMaterial, hanoiWaterMaterial } from "./lake";
import { useHanoiGeometry } from "../hooks/use-hanoi-geometry";
import type { Chunk } from "./geometry-cells";
import { HanoiAmbient } from "./HanoiAmbient";

export { buildHanoiMeshes, cityStreets } from "./build-hanoi-meshes";

/** Tường nhà + cửa sổ vẽ bằng shader trên mọi mặt tường trơn (0 tam giác thêm); ô sáng về đêm theo `glow`. */
function buildingMaterial(maps: ReturnType<typeof surfaceTextures>) {
  const m = new THREE.MeshStandardNodeMaterial({ ...maps, roughness: 0.95 });
  const glow = uniform(0);
  const f = attribute<"vec3">("facade", "vec3");
  const flatFront = attribute<"vec3">("flatFront", "vec3");
  const flatFloors = floor(flatFront.x.add(0.5));
  const simple = step(1, flatFloors);
  // Chiều dài và chiều cao cố định trên cả cạnh tường. Nội suy khiến giá trị ở
  // mốc nửa mét bị floor làm tròn theo hai hướng, đổi trạng thái đèn từng pixel.
  const dimensions = varying(f.yz).setInterpolation("flat");
  const L = dimensions.x,
    top = dimensions.y;
  const n = max(floor(L.div(WINDOW.bay)), 1);
  const bayWidth = max(L, 0.01).div(n);
  const cu = f.x.div(bayWidth);
  const storey = mix(float(WINDOW.floor), top.div(max(flatFloors, 1)), simple).max(0.01);
  const yRow = positionWorld.y.sub(mix(float(0.3), float(0), simple)).div(storey);
  const row = floor(yRow),
    fv = fract(yRow);
  // hàng cửa phải nằm trọn dưới đỉnh tường (nhà 1 tầng vẫn có cửa sổ trệt)
  const ok = step(0, row)
    .mul(mix(step(row.add(1).mul(WINDOW.floor).add(0.3), top.sub(0.4)), step(row.add(1), flatFloors), simple))
    .mul(step(mix(float(2.5), float(2.4), simple), L));
  // ô cửa xa > 70 m mờ dần về tường trơn: khung/bậu chỉ vài pixel sẽ răng cưa và nháy khi camera chạy
  const near = oneMinus(smoothstep(WINDOW.fadeFrom, mix(float(WINDOW.fadeTo), float(CHUNK.alleyDetailDistance), simple), positionWorld.distance(cameraPosition)));
  const ground = oneMinus(step(0.5, row));
  const windowWidth = flatFront.y.mul(0.045).add(0.15);
  const doorWidth = flatFront.z.mul(0.045).add(0.18);
  // Một cửa đi ở nhịp giữa mặt tiền, các nhịp bên và tầng trên là cửa sổ.
  const fromDoor = f.x.sub(L.mul(0.5)).div(WINDOW.bay);
  const entrance = ground.mul(simple).mul(oneMinus(step(0.5, fromDoor.abs())));
  const fu = mix(fract(cu), fromDoor.add(0.5), entrance);
  const rect = (x0: number | typeof fu, x1: number | typeof fu, y0: number | typeof fu, y1: number) =>
    step(x0, fu).mul(step(fu, x1)).mul(step(y0, fv)).mul(step(fv, y1));
  const opening = mix(float(0.2), mix(windowWidth, doorWidth, entrance), simple);
  const sillHeight = float(0.24).sub(entrance.mul(0.22));
  const glass = rect(float(0.5).sub(opening), float(0.5).add(opening), sillHeight, 0.68).mul(ok).mul(near);
  const frame = rect(0.27, 0.73, 0.2, 0.72).mul(ok).mul(near).mul(oneMinus(simple));
  const sill = rect(0.25, 0.75, 0.17, 0.2).mul(ok).mul(near).mul(oneMinus(simple));
  // Cửa đi có thể nằm giữa hai nhịp; lấy một seed cho toàn bộ ô cửa.
  const bay = mix(floor(cu), floor(n.mul(0.5)), entrance);
  const seed = bay.mul(12.9898).add(row.mul(78.233)).add(floor(L.add(0.5)).mul(3.17)).add(floor(top.add(0.5)).mul(1.7));
  const hash = fract(sin(seed.mod(628.3)).mul(43758.5453));
  const lit = step(hash, 0.42).mul(glass);
  const wall = texture(maps.map).rgb.mul(vertexColor());
  // Ẩm/rêu nhẹ chân tường (0..0.95 m) + mảng cũ theo vị trí thế giới để dãy phố hết bị trắng phẳng
  const damp = oneMinus(smoothstep(0.15, 0.95, positionWorld.y)).mul(0.18);
  let color = mix(wall, wall.mul(vec3(0.72, 0.76, 0.62)), damp);
  color = mix(color, color.mul(1.16), sill);
  color = mix(color, vec3(0.9, 0.88, 0.82), frame.sub(glass).max(0));
  color = mix(color, mix(vec3(0.2, 0.26, 0.3), vec3(0.95, 0.82, 0.58), lit.mul(glow)), glass);
  const reveal = rect(float(0.48).sub(opening), float(0.52).add(opening), sillHeight.sub(0.025), 0.705)
    .mul(simple).mul(near).mul(ok).sub(glass).max(0);
  color = mix(color, wall.mul(1.35), reveal);
  const joinery = step(fu.sub(0.5).abs(), 0.014).max(step(fv.sub(0.55).abs(), 0.014));
  color = mix(color, vec3(0.26, 0.22, 0.17), glass.mul(joinery).mul(simple));
  m.colorNode = color;
  m.roughnessNode = mix(float(0.94), float(0.28), glass);
  // Shop-spill vàng ấm tầng trệt ban đêm (0.4..4.6 m, loang theo noise, +0 PointLight)
  const spillBand = oneMinus(smoothstep(0.4, 4.6, positionWorld.y));
  const spillPools = smoothstep(-0.3, 0.55, mx_noise_float(positionWorld.mul(0.18))).mul(0.8).add(0.2);
  const shopSpill = color.mul(vec3(1.0, 0.62, 0.22)).mul(spillBand).mul(spillPools).mul(glow).mul(0.42);
  m.emissiveNode = vec3(1, 0.78, 0.45).mul(lit).mul(glow).mul(0.95).add(shopSpill);
  return { material: m, glow };
}

const WINDOW = { bay: 3.2, floor: 3.3, fadeFrom: 70, fadeTo: 110 } as const;

/** Nhựa đường + mảng vá lớn ~20 m (đậm/nhạt theo nhiễu thế giới) để mặt đường không lộ ô texture 4 m lặp lại. */
function asphaltMaterial(maps: ReturnType<typeof surfaceTextures>) {
  const m = new THREE.MeshStandardNodeMaterial({ ...maps, roughness: 0.96, side: THREE.DoubleSide });
  const P = positionWorld.xz;
  const wear = mx_noise_float(P.mul(0.05)).mul(0.5).add(0.5);
  // mảng vá: vùng nhiễu tần thấp vượt ngưỡng thì sẫm hơn, mép sắc như nhựa mới trám
  const patch = smoothstep(0.42, 0.46, mx_noise_float(P.mul(0.035).add(17.3)));
  const shade = mix(float(0.86), float(1.08), wear).mul(mix(float(1), float(0.78), patch));
  m.colorNode = texture(maps.map).rgb.mul(shade);
  return m;
}

/** Biển hiệu cửa hàng phố cổ treo trên tuyến phố mẫu, dùng chung 10 texture cache. */
function StreetSignboards({ chunks }: { chunks: readonly Chunk[] }) {
  const atlas = useMemo(() => {
    const n = HANOI_SHOP_SIGNS.length;
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 112 * n;
    const g = c.getContext("2d")!;
    HANOI_SHOP_SIGNS.forEach(({ text, bg, fg }, i) => {
      const y = i * 112;
      g.fillStyle = bg;
      g.fillRect(0, y, 512, 112);
      g.strokeStyle = fg;
      g.lineWidth = 4;
      g.strokeRect(6, y + 6, 500, 100);
      g.fillStyle = fg;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = "bold 40px 'Be Vietnam Pro', Arial, sans-serif";
      g.fillText(text, 256, y + 58, 476);
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, []);
  useDispose(atlas, (t) => t.dispose());
  return (
    <ChunkedMesh name="signs" chunks={chunks} maxDistance={CHUNK.detailDistance}>
      <meshBasicMaterial map={atlas} />
    </ChunkedMesh>
  );
}

export const HanoiGeometry = memo(function HanoiGeometry({
  map,
  lighting = false,
  night = 0,
  labDetail,
  ambientTier,
  onReady,
  onPartProgress,
}: {
  map: HanoiMap;
  lighting?: boolean;
  onReady?: () => void;
  onPartProgress?: (ratio: number) => void;
  labDetail?: "overview" | "street";
  ambientTier?: "Trung" | "Cao";
  /** 0 = ngày, 1 = đêm hẳn: cửa sổ có người, đèn tuýp tiệm bật dần */
  night?: number;
}) {
  const glow = Math.min(1, Math.max(0, (night - 0.15) / 0.5));
  const surfacesReady = useSurfacePixels();
  const meshes = useHanoiGeometry(map, labDetail, ambientTier !== undefined, surfacesReady ? onReady : undefined, onPartProgress);
  if (!surfacesReady) return null;
  return <HanoiGround meshes={meshes} glow={glow} night={night} lighting={lighting} map={map} ambientTier={ambientTier} />;
});

function useSurfacePixels() {
  const [ready, setReady] = useState(() => !missingSurfacePixels().length);
  useEffect(() => {
    if (ready) return;
    const textures = missingSurfacePixels();
    if (!textures.length) {
      setReady(true);
      return;
    }
    let worker: Worker | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      worker?.terminate();
      clearTimeout(timeout);
      setReady(true);
    };
    try {
      worker = new Worker(new URL("../scene-geometry.worker.js", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }: MessageEvent<HanoiSurfaceResponse>) => {
        if (!data?.pixels) return;
        cacheSurfacePixels(data.texture, data.pixels);
        if (!missingSurfacePixels().length) finish();
      };
      worker.onerror = finish;
      worker.onmessageerror = finish;
      worker.postMessage({ kind: "surfaces", textures });
      timeout = setTimeout(finish, 10_000);
    } catch {
      finish();
    }
    return () => {
      worker?.terminate();
      clearTimeout(timeout);
    };
  }, [ready]);
  return ready;
}

function HanoiGround({ meshes, glow, night, lighting, map, ambientTier }: {
  meshes: ReturnType<typeof useHanoiGeometry>;
  glow: number;
  night: number;
  lighting: boolean;
  map: HanoiMap;
  ambientTier?: "Trung" | "Cao";
}) {
  const surfaces = useMemo(
    () => ({
      paving: surfaceTextures("paving"),
      asphalt: surfaceTextures("asphalt"),
      ground: surfaceTextures("ground"),
      court: surfaceTextures("court"),
      plaster: surfaceTextures("plaster"),
      grass: surfaceTextures("grass"),
    }),
    [],
  );
  const roadMaterial = useMemo(() => asphaltMaterial(surfaces.asphalt), [surfaces]);
  const districtTex = useMemo(createDistrictSurfaceTextures, []);
  useDispose(districtTex, (t) => Object.values(t).forEach((x) => x.dispose()));
  const wallMaterial = useMemo(() => buildingMaterial(surfaces.plaster), [surfaces]);
  const waterMat = useMemo(() => hanoiWaterMaterial(), []);
  const glintsMat = useMemo(() => hanoiLakeGlintsMaterial(), []);
  wallMaterial.glow.value = glow;
  waterMat.night.value = night;
  glintsMat.night.value = night;
  useDispose(wallMaterial, (w) => w.material.dispose());
  useDispose(waterMat, (w) => w.material.dispose());
  useDispose(glintsMat, (w) => w.material.dispose());
  useDispose(roadMaterial, (roadMaterial) => roadMaterial.dispose());
  useDispose(surfaces, () =>
      Object.values(surfaces).forEach((maps) =>
        Object.values(maps).forEach((texture) => texture.dispose()),
      ));
  return (
    <>
      {lighting && (
        <>
          <color attach="background" args={["#c5dae5"]} />
          <hemisphereLight args={["#edf4ff", "#928777", 2]} />
          <directionalLight position={[-100, 190, 40]} intensity={1.85} />
        </>
      )}
      {meshes.geometry.ground && (
        <mesh geometry={meshes.geometry.ground} receiveShadow>
          <meshStandardMaterial {...surfaces.ground} roughness={1} />
        </mesh>
      )}
      {meshes.geometry.grass && (
        <mesh geometry={meshes.geometry.grass} receiveShadow>
          <meshStandardMaterial {...surfaces.grass} roughness={1} />
        </mesh>
      )}
      {meshes.geometry.flowers && (
        <mesh geometry={meshes.geometry.flowers}>
          <meshStandardMaterial color="#ae745c" />
        </mesh>
      )}
      {meshes.geometry.courts && (
        <mesh geometry={meshes.geometry.courts} receiveShadow>
          <meshStandardMaterial {...surfaces.court} roughness={1} />
        </mesh>
      )}
      {meshes.geometry.pavedCourts && (
        <mesh geometry={meshes.geometry.pavedCourts} receiveShadow>
          <meshStandardMaterial color="#baab95" roughness={1} />
        </mesh>
      )}
      {meshes.geometry.footpaths && (
        <mesh geometry={meshes.geometry.footpaths} receiveShadow>
          <meshStandardMaterial {...surfaces.paving} roughness={1} />
        </mesh>
      )}
      {meshes.geometry.alleys && (
        <mesh name="Hanoi alleys" geometry={meshes.geometry.alleys} receiveShadow>
          <meshStandardMaterial {...surfaces.paving} roughness={1} vertexColors />
        </mesh>
      )}
      {meshes.cells.curbs ? (
        <ChunkedMesh name="curbs" chunks={meshes.cells.curbs} receiveShadow>
          <meshStandardMaterial color="#a7a69b" roughness={0.95} />
        </ChunkedMesh>
      ) : meshes.geometry.curbs && (
        <mesh name="curbs" geometry={meshes.geometry.curbs} receiveShadow>
          <meshStandardMaterial color="#a7a69b" roughness={0.95} />
        </mesh>
      )}
      {meshes.cells.medianCurbs ? (
        <ChunkedMesh name="median curbs" chunks={meshes.cells.medianCurbs} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.95} />
        </ChunkedMesh>
      ) : meshes.geometry.medianCurbs && (
        <mesh name="median curbs" geometry={meshes.geometry.medianCurbs} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.95} />
        </mesh>
      )}
      {meshes.cells.medianHedges ? (
        <ChunkedMesh name="median hedges" chunks={meshes.cells.medianHedges} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.94} />
        </ChunkedMesh>
      ) : meshes.geometry.medianHedges && (
        <mesh name="median hedges" geometry={meshes.geometry.medianHedges} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.94} />
        </mesh>
      )}
      {meshes.surfaces.sidewalksBy.map(({ finish, geometry }) => (
        <mesh key={finish} geometry={geometry} receiveShadow>
          <meshStandardMaterial map={districtTex[finish as keyof typeof districtTex]} roughness={0.95} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {meshes.surfaces.roadsBy.map(({ finish, geometry }) => (
        <mesh key={finish} geometry={geometry} receiveShadow>
          <meshStandardMaterial map={districtTex[finish as keyof typeof districtTex]} roughness={0.92} />
        </mesh>
      ))}
      {meshes.geometry.markings && (
        <mesh geometry={meshes.geometry.markings} receiveShadow>
          <meshStandardMaterial
            color="#eeeae0"
            roughness={0.7}
            emissive="#ffffff"
            emissiveIntensity={0.08}
            side={THREE.DoubleSide}
            polygonOffset
            polygonOffsetFactor={-2}
          />
        </mesh>
      )}
      {meshes.geometry.yellowLines && (
        <mesh geometry={meshes.geometry.yellowLines} receiveShadow>
          <meshStandardMaterial
            color="#f2c230"
            roughness={0.7}
            emissive="#ffcc33"
            emissiveIntensity={0.08}
            side={THREE.DoubleSide}
            polygonOffset
            polygonOffsetFactor={-2}
          />
        </mesh>
      )}
      {meshes.geometry.embankment && (
        <mesh geometry={meshes.geometry.embankment} receiveShadow>
          <meshStandardMaterial
            {...surfaces.paving}
            color="#b6b2a5"
            roughness={0.95}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
      {meshes.geometry.promenade && (
        <mesh geometry={meshes.geometry.promenade} receiveShadow>
          <meshStandardMaterial
            {...surfaces.paving}
            roughness={0.95}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
      {meshes.geometry.water && <mesh geometry={meshes.geometry.water} material={waterMat.material} />}
      {meshes.geometry.lakeMoss && (
        <mesh geometry={meshes.geometry.lakeMoss} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.94} />
        </mesh>
      )}
      {meshes.geometry.lakeGlints && (
        <mesh
          geometry={meshes.geometry.lakeGlints}
          material={glintsMat.material}
          visible={night > 0.05}
        />
      )}
      {meshes.geometry.islands && (
        <mesh geometry={meshes.geometry.islands}>
          <meshStandardMaterial color="#728755" />
        </mesh>
      )}
      {/* nhà/mặt tiền/kính cắt theo ô 80 m: chỉ ô trong khung nhìn được vẽ, chi tiết ở xa ẩn, bóng chỉ ô gần */}
      <WaitingPlots plots={map.plots ?? []} />
      {ambientTier && meshes.ambient && <HanoiAmbient paths={meshes.ambient} tier={ambientTier} />}
      <group userData={{ cameraFootprints: meshes.cameraFootprints }} />
      <ChunkedMesh name="buildings" chunks={meshes.cells.buildings} castShadow receiveShadow material={wallMaterial.material} />
      <ChunkedMesh name="contact" chunks={meshes.cells.contact} maxDistance={CHUNK.detailDistance}>
        <meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-3} />
      </ChunkedMesh>
      <ChunkedMesh name="windows" chunks={meshes.cells.windows} maxDistance={CHUNK.detailDistance}>
        <meshStandardMaterial vertexColors roughness={0.38} metalness={0.08} />
      </ChunkedMesh>
      <ChunkedMesh name="windows" chunks={meshes.cells.litWindows} maxDistance={CHUNK.detailDistance}>
        <meshStandardMaterial
          vertexColors
          roughness={0.4}
          emissive="#ffd59a"
          emissiveIntensity={glow * 1.5}
        />
      </ChunkedMesh>
      <ChunkedMesh name="frontages" chunks={meshes.cells.frontages} receiveShadow maxDistance={CHUNK.detailDistance}>
        <meshStandardMaterial vertexColors roughness={0.85} />
      </ChunkedMesh>
      {meshes.cells.signs?.length ? <StreetSignboards chunks={meshes.cells.signs} /> : null}
    </>
  );
}
