import { extend } from "@react-three/fiber";
import { useDispose } from "../hooks/use-dispose";
import { memo, useMemo } from "react";
import * as THREE from "three/webgpu";
import { attribute, cameraPosition, color, float, floor, fract, materialColor, max, mix, mx_noise_float, oneMinus, positionWorld, sin, smoothstep, step, texture, uniform, uv, varying, vec2, vec3, vertexColor } from "three/tsl";
import type { HanoiMap } from "@avoria/game-config";
import { CURB_PAINT, createDistrictSurfaceTextures } from "./district-surfaces";
import { HANOI_SHOP_SIGNS } from "./hanoi-houses";
import { surfaceTextures } from "./hanoi-surfaces";
import { useCitySurfacePixels } from "../hooks/use-city-surface-pixels";
import { CHUNK, ChunkedMesh } from "./ChunkedMesh";
import { WaitingPlots } from "./WaitingPlots";
import { hanoiLakeGlintsMaterial, hanoiWaterMaterial } from "./lake";
import { useHanoiGeometry } from "../hooks/use-hanoi-geometry";
import type { Chunk } from "./geometry-cells";
import { HanoiAmbient } from "./HanoiAmbient";

export { buildHanoiMeshes, cityStreets } from "./build-hanoi-meshes";

function curbMaterial() {
  const material = new THREE.MeshStandardNodeMaterial({ name: CURB_PAINT.finish, roughness: 0.95 });
  const phase = fract(uv().x.div(2 * CURB_PAINT.stripe));
  const paint = mix(color("#b42e29"), color("#eee9da"), step(0.5, phase));
  material.colorNode = mix(color("#a7a69b"), paint, step(0.5, uv().y));
  return material;
}

// Four 64px-wide tiles. Grout, plaster grain and edge occlusion share one channel.
function tubePlasterAtlas() {
  const data = new Uint8Array(256 * 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 256; x++) {
      const tile = x >> 6;
      const u = x % 64;
      const gap = Math.min(u, 63 - u);
      const edge = 1 - 0.72 * Math.exp(-gap / 2.4);
      const grout = tile !== 0 && (y % (8 + tile * 2) === 0 || u % (8 + tile * 3) === 0);
      const grain = ((Math.imul(x + y * 256, 0x9e3779b1) >>> 25) / 127 - 0.5) * 0.04;
      data[y * 256 + x] = Math.round(255 * edge * ((grout ? 0.83 : 0.98) + grain));
    }
  }
  const atlas = new THREE.DataTexture(data, 256, 128, THREE.RedFormat);
  atlas.generateMipmaps = true;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.magFilter = THREE.LinearFilter;
  atlas.needsUpdate = true;
  return atlas;
}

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
  const windowOnly = oneMinus(entrance);
  const blind = step(0.22, hash).mul(step(hash.mul(0.31).add(0.29), fv)).mul(windowOnly);
  const lit = step(hash, 0.42).mul(glass).mul(oneMinus(blind.mul(0.45)));
  const atlas = tubePlasterAtlas();
  const floors = flatFloors.negate().max(1);
  const front = step(flatFloors, -1).mul(near);
  const height = max(f.x, 3.3);
  const y = positionWorld.y;
  const plaster = texture(atlas, vec2(flatFront.y, y.div(height).clamp())).r;
  const groundHeight = height.div(floors).mul(1.12).min(3.3);
  const level = y.sub(groundHeight).mul(floors.sub(1)).div(height.sub(groundHeight).max(0.1));
  const below = float(0.18).sub(level);
  const balcony = step(1, flatFront.z).mul(step(2, floors))
    .mul(oneMinus(step(1.5, flatFront.z.sub(1).add(floor(below.negate()).max(0)).mod(3))))
    .mul(step(-0.1, level)).mul(step(level, floors.sub(1.82)));
  const shade = oneMinus(smoothstep(0, 0.28, fract(below))).mul(balcony).mul(0.64);
  const wall = texture(maps.map).rgb.mul(vertexColor()).mul(mix(float(1), plaster.mul(oneMinus(shade)), front));
  // Ẩm/rêu nhẹ chân tường (0..0.95 m) + mảng cũ theo vị trí thế giới để dãy phố hết bị trắng phẳng
  const damp = oneMinus(smoothstep(0.15, 1.16, positionWorld.y)).mul(0.58);
  let color = mix(wall, wall.mul(vec3(0.72, 0.76, 0.62)), damp);
  // Runoff starts below the sill corners and fades before the next storey.
  const corner = fu.sub(0.5).abs().sub(opening).abs();
  const streak = oneMinus(smoothstep(0, 0.035, corner)).mul(smoothstep(hash.mul(0.1), 0.17, fv))
    .mul(step(fv, 0.17)).mul(ok).mul(near).mul(windowOnly);
  // Mạch gạch lộ ở các mảng vôi bong trên tường hông. Tái dùng vân tường đã có mipmap.
  const course = positionWorld.y.mul(8);
  const mortar = step(0.91, fract(course)).max(step(0.95, fract(f.x.mul(3.7).add(floor(course).mul(0.5)))));
  const wear = texture(maps.map, vec2(f.x.mul(0.26), positionWorld.y.mul(0.17))).r;
  const exposed = step(1, L).mul(oneMinus(simple)).mul(near);
  const patch = oneMinus(smoothstep(0.765, 0.815, wear)).mul(exposed)
    .mul(oneMinus(smoothstep(12, 28, positionWorld.distance(cameraPosition))));
  color = mix(color, mix(vec3(0.42, 0.17, 0.084), vec3(0.55, 0.48, 0.36), mortar), patch.mul(0.68));
  color = color.mul(oneMinus(streak.mul(0.4)));
  color = mix(color, color.mul(1.16), sill);
  color = mix(color, vec3(0.9, 0.88, 0.82), frame.sub(glass).max(0));
  color = mix(color, mix(vec3(0.2, 0.26, 0.3), vec3(0.95, 0.82, 0.58), lit.mul(glow)), glass);
  const fabric = vec3(0.55, 0.48, 0.36).mul(sin(fu.mul(80)).mul(0.07).add(1));
  color = mix(color, fabric, glass.mul(blind).mul(0.56));
  const reveal = rect(float(0.48).sub(opening), float(0.52).add(opening), sillHeight.sub(0.025), 0.705)
    .mul(simple).mul(near).mul(ok).sub(glass).max(0);
  color = mix(color, wall.mul(1.35), reveal);
  const joinery = step(fu.sub(0.5).abs(), 0.014).max(step(fv.sub(0.55).abs(), 0.014));
  // Cửa chớp trên tường hồi và nhà ngõ dùng cùng nhịp với ô kính, mờ trước khi nan bị răng cưa.
  const detail = near.mul(ok).mul(oneMinus(smoothstep(22, 52, positionWorld.distance(cameraPosition))));
  const dx = fu.sub(0.5).abs().sub(opening);
  // Cửa chính có thể cắt qua hai nhịp, không để sót nửa cánh chớp ở hai bên.
  const shutters = step(0.23, hash).mul(oneMinus(ground.mul(simple))).mul(detail)
    .mul(step(0.035, dx)).mul(step(dx, 0.205)).mul(step(0.21, fv)).mul(step(fv, 0.71));
  const wood = mix(vec3(0.038, 0.12, 0.085), vec3(0.22, 0.095, 0.042), step(0.78, hash));
  const slats = fract(fv.mul(27)).mul(0.52).add(0.62);
  const panel = step(0.055, dx).mul(step(dx, 0.185)).mul(step(0.24, fv)).mul(step(fv, 0.68));
  color = mix(color, wood.mul(mix(float(0.65), slats, panel)), shutters);
  color = mix(color, wood.mul(0.72), glass.mul(joinery.max(entrance.mul(step(fv, 0.3)))));
  const doorPanel = step(fu.sub(0.5).abs(), opening.sub(0.035)).mul(step(0.065, fv)).mul(step(fv, 0.26));
  color = mix(color, wood.mul(1.35), doorPanel.mul(oneMinus(joinery)).mul(entrance).mul(detail));
  // Gờ ngang hắt bóng xuống lớp vôi, chỉ áp dụng trên cạnh chưa có façade 3D.
  const ledge = step(0.74, fv).mul(step(fv, 0.79)).mul(ok).mul(near);
  color = mix(color, mix(wall.mul(0.45), vec3(0.83, 0.72, 0.52), step(0.765, fv)), ledge);
  m.colorNode = color;
  m.roughnessNode = mix(float(0.94), float(0.28), glass);
  // Shop-spill vàng ấm tầng trệt ban đêm (0.4..4.6 m, loang theo noise, +0 PointLight)
  const spillBand = oneMinus(smoothstep(0.4, 4.6, positionWorld.y));
  const spillPools = smoothstep(-0.3, 0.55, mx_noise_float(positionWorld.mul(0.18))).mul(0.8).add(0.2);
  const shopSpill = color.mul(vec3(1.0, 0.62, 0.22)).mul(spillBand).mul(spillPools).mul(glow).mul(0.42);
  m.emissiveNode = vec3(1, 0.78, 0.45).mul(lit).mul(glow).mul(0.95).add(shopSpill);
  return { material: m, glow, atlas };
}

const WINDOW = { bay: 3.2, floor: 3.3, fadeFrom: 70, fadeTo: 110 } as const;

const RoadMaterial = extend(THREE.MeshStandardNodeMaterial);

type Scalar = THREE.Node<"float">;

function asphaltRoughness(rain: Scalar, wear: Scalar, puddle: Scalar) {
  const dry = mix(float(0.88), float(0.95), wear);
  const damp = mix(float(0.30), float(0.38), wear);
  const water = mix(float(0.04), float(0.10), wear);
  return mix(dry, mix(damp, water, puddle), rain);
}

function asphaltColor(rain: Scalar, wear: Scalar, puddle: Scalar, night: Scalar) {
  // Mảng vá lớn giữ nguyên cả khi mặt đường ướt.
  const patch = smoothstep(0.42, 0.46, mx_noise_float(positionWorld.xz.mul(0.035).add(17.3)));
  const shade = mix(float(0.86), float(1.08), wear).mul(mix(float(1), float(0.78), patch));
  const tint = mix(vec3(1), color(0xd6e0e7), rain);
  const water = puddle.mul(rain);
  const base = materialColor.rgb.mul(shade).mul(tint).mul(oneMinus(water.mul(0.30)));
  // Đường nằm ngang, không có envMap ngoài phố. Lấy sắc trời từ sương của lượt vẽ hiện tại.
  const sky = uniform(new THREE.Color(0)).onRenderUpdate(({ scene }) => scene?.fog?.color);
  const cosView = cameraPosition.sub(positionWorld).normalize().y.clamp();
  const fresnel = oneMinus(cosView).pow(5).mul(0.40).add(0.05);
  const reflection = water.mul(fresnel);
  // Nâng tông tối của trời đêm và tránh nhân ánh sáng môi trường lần thứ hai.
  return {
    colorNode: mix(base, sky.mul(oneMinus(night)), reflection),
    emissiveNode: sky.rgb.pow(0.65).mul(reflection).mul(night),
  };
}

export function asphaltNodes() {
  const rain = uniform(0);
  const night = uniform(0);
  // UV chiếu theo X/Z thế giới, không có trục dọc làn để đặt vệt lốp.
  const wear = mx_noise_float(positionWorld.xz.mul(0.05)).mul(0.5).add(0.5).clamp();
  const poolNoise = mx_noise_float(positionWorld.xz.mul(0.08));
  const puddle = smoothstep(0.06, 0.28, poolNoise.add(wear.sub(0.5).mul(0.4)));
  return {
    rain,
    night,
    ...asphaltColor(rain, wear, puddle, night),
    roughnessNode: asphaltRoughness(rain, wear, puddle),
  };
}

/** Biển hiệu cửa hàng phố cổ treo trên tuyến phố mẫu: mọi mẫu `HANOI_SHOP_SIGNS` gộp vào 1 atlas, dùng chung 1 material. */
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
  const material = useMemo(() => new THREE.MeshBasicMaterial({ map: atlas, name: "city-signs" }), [atlas]);
  useDispose(material, m => m.dispose());
  return (
    <ChunkedMesh name="signs" chunks={chunks} maxDistance={CHUNK.detailDistance} material={material} />
  );
}

export const HanoiGeometry = memo(function HanoiGeometry({
  map,
  rain = false,
  lighting = false,
  night = 0,
  labDetail,
  ambientTier,
  onReady,
  onPartProgress,
}: {
  map: HanoiMap;
  rain?: boolean;
  lighting?: boolean;
  onReady?: () => void;
  onPartProgress?: (ratio: number) => void;
  labDetail?: "overview" | "street";
  ambientTier?: import("../world").Quality;
  /** 0 = ngày, 1 = đêm hẳn: cửa sổ có người, đèn tuýp tiệm bật dần */
  night?: number;
}) {
  const glow = Math.min(1, Math.max(0, (night - 0.15) / 0.5));
  const surfacesReady = useCitySurfacePixels();
  const meshes = useHanoiGeometry(map, labDetail, ambientTier !== undefined, surfacesReady ? onReady : undefined, onPartProgress);
  if (!surfacesReady) return null;
  return <HanoiGround rain={rain} meshes={meshes} glow={glow} night={night} lighting={lighting} map={map} ambientTier={ambientTier} />;
});

function HanoiGround({ rain, meshes, glow, night, lighting, map, ambientTier }: {
  rain: boolean;
  meshes: ReturnType<typeof useHanoiGeometry>;
  glow: number;
  night: number;
  lighting: boolean;
  map: HanoiMap;
  ambientTier?: import("../world").Quality;
}) {
  const surfaces = useMemo(
    () => ({
      paving: surfaceTextures("paving"),
      ground: surfaceTextures("ground"),
      court: surfaceTextures("court"),
      plaster: surfaceTextures("plaster"),
      grass: surfaceTextures("grass"),
    }),
    [],
  );
  const road = useMemo(asphaltNodes, []);
  road.rain.value = Number(rain);
  road.night.value = night;
  const districtTex = useMemo(createDistrictSurfaceTextures, []);
  useDispose(districtTex, (t) => Object.values(t).forEach((x) => x.dispose()));
  const wallMaterial = useMemo(() => buildingMaterial(surfaces.plaster), [surfaces]);
  const waterMat = useMemo(() => hanoiWaterMaterial(), []);
  const glintsMat = useMemo(() => hanoiLakeGlintsMaterial(), []);
  wallMaterial.glow.value = glow;
  waterMat.night.value = night;
  glintsMat.night.value = night;
  useDispose(wallMaterial, (w) => { w.material.dispose(); w.atlas.dispose(); });
  useDispose(waterMat, (w) => w.material.dispose());
  useDispose(glintsMat, (w) => w.material.dispose());
  const details = useMemo(() => ({
    contact: new THREE.MeshBasicMaterial({ name: "city-contact", vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 }),
    windows: new THREE.MeshStandardMaterial({ name: "city-windows", vertexColors: true, roughness: 0.38, metalness: 0.08 }),
    litWindows: new THREE.MeshStandardMaterial({ name: "city-lit-windows", vertexColors: true, roughness: 0.4, emissive: "#ffd59a" }),
    frontages: new THREE.MeshStandardMaterial({ name: "city-frontages", vertexColors: true, roughness: 0.85 }),
    curbs: curbMaterial(),
    medianCurbs: new THREE.MeshStandardMaterial({ name: "city-median-curbs", vertexColors: true, roughness: 0.95 }),
    hedges: new THREE.MeshStandardMaterial({ name: "city-hedges", vertexColors: true, roughness: 0.94 }),
  }), []);
  details.litWindows.emissiveIntensity = glow * 1.5;
  useDispose(details, materials => Object.values(materials).forEach(material => material.dispose()));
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
        <ChunkedMesh name="curbs" chunks={meshes.cells.curbs} receiveShadow material={details.curbs} />
      ) : meshes.geometry.curbs && (
        <mesh name="curbs" geometry={meshes.geometry.curbs} receiveShadow material={details.curbs} />
      )}
      {meshes.cells.medianCurbs ? (
        <ChunkedMesh name="median curbs" chunks={meshes.cells.medianCurbs} receiveShadow material={details.medianCurbs} />
      ) : meshes.geometry.medianCurbs && (
        <mesh name="median curbs" geometry={meshes.geometry.medianCurbs} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.95} />
        </mesh>
      )}
      {meshes.cells.medianHedges ? (
        <ChunkedMesh name="median hedges" chunks={meshes.cells.medianHedges} receiveShadow material={details.hedges} />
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
          <RoadMaterial
            map={districtTex[finish as keyof typeof districtTex]}
            colorNode={road.colorNode}
            emissiveNode={road.emissiveNode}
            roughnessNode={road.roughnessNode}
            metalness={0}
          />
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
      <ChunkedMesh name="contact" chunks={meshes.cells.contact} maxDistance={CHUNK.detailDistance} material={details.contact} />
      <ChunkedMesh name="windows" chunks={meshes.cells.windows} maxDistance={CHUNK.detailDistance} material={details.windows} />
      <ChunkedMesh name="windows" chunks={meshes.cells.litWindows} maxDistance={CHUNK.detailDistance} material={details.litWindows} />
      <ChunkedMesh name="frontages" chunks={meshes.cells.frontages} receiveShadow maxDistance={CHUNK.detailDistance} material={details.frontages} />
      {meshes.cells.signs?.length ? <StreetSignboards chunks={meshes.cells.signs} /> : null}
    </>
  );
}
