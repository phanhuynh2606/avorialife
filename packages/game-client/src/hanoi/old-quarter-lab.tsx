// Phố cổ trên bản đồ thật dựng bằng bộ của lab Hàng Hành: mỗi nhà OSM mặt phố thành một lô (tâm cạnh mặt tiền,
// hướng ra phố, bề rộng, chiều sâu) đưa qua buildHangHanhBuildings; mặt đường/vỉa hè texture lab; đồ vỉa hè trước tiệm.
import { useEffect, useMemo } from "react";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { float, mix, texture, uniform, vertexColor } from "three/tsl";
import { HANOI_MAP, HANOI_SURFACE, isPedestrianPath, type HanoiPoint, type PlotDef } from "@avoria/game-config";
import { createFoliageMaterial, FOLIAGE_ATLAS_URL, foliageBuilder } from "./nha-ong";
import type { StreetPropId } from "./street-props";
import { buildHangHanhBuildings } from "./hang-hanh/buildings";
import { addShopfrontProps, paint, type PropPlacement } from "./hang-hanh/environment";
import { InstancedStreetProp } from "./hang-hanh/HangHanhScene";
import { createAsphaltTexture, createLimewashTexture, createShopInteriorTexture, createSidewalkTexture, createSignAtlas } from "./hang-hanh/textures";
import { cityStreets } from "./HanoiGeometry";
import { frontFrame, inOldQuarterArea, isLabLot } from "./hanoi-houses";

/** Sâu lô lab: OSM có lô rất nông/rất sâu, kẹp lại để nhà không thành tấm bìa hay khối dài đâm sang phố sau. */
const DEPTH = { min: 3, max: 14 } as const;
/** Nửa lòng ngõ chừa trống quanh lối đi bộ OSM: ngõ đi được rộng 2,6 m như ngõ thật (lab: 2,6–2,8 m). */
const ALLEY_HALF = 1.3;
/** Mặt tiền cách đường đi bộ (path) gần hơn mốc này là nhà trong ngõ: thấp, ít tiệm, kiểu nhà ở như ngõ của lab. */
const ALLEY_REACH = 5;
/** Ô lặp texture (m) như lab: nhựa 4 m, gạch vỉa hè 2 m. */
const TILE = { asphalt: 4, sidewalk: 2 } as const;

const segDist = (p: HanoiPoint, a: HanoiPoint, b: HanoiPoint) => {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};

export function oldQuarterPlots(): PlotDef[] {
  const roads = HANOI_MAP.roads.filter((r) => inOldQuarterArea(r.line) || r.line.some((p) => p.y < -300));
  return HANOI_MAP.buildings.filter(isLabLot).map((h) => {
    const f = frontFrame(h);
    const mid = { x: (f.a.x + f.b.x) / 2, y: (f.a.y + f.b.y) / 2 };
    const depth = Math.max(...h.outline.map((p) => -((p.x - mid.x) * f.nx + (p.y - mid.y) * f.ny)));
    // đường gần mặt tiền nhất là lối đi bộ → nhà trong ngõ
    let best = Infinity,
      alley = false;
    for (const r of roads)
      for (let i = 1; i < r.line.length; i++) {
        const d = segDist(mid, r.line[i - 1]!, r.line[i]!);
        if (d < best) [best, alley] = [d, isPedestrianPath(r.kind)];
      }
    // không kéo nhà dài quá lô OSM (trước kia ép tối thiểu 6 m → lấn ngõ thành khe 1 m), rồi lùi mặt sau khỏi lòng ngõ
    let d = Math.min(DEPTH.max, Math.max(DEPTH.min, depth));
    const paths = roads.filter((r) => isPedestrianPath(r.kind));
    const rear = (dd: number) =>
      [-0.5, 0, 0.5].map((k) => ({ x: mid.x + f.ux * f.len * k - f.nx * dd, y: mid.y + f.uy * f.len * k - f.ny * dd }));
    const blocked = (dd: number) =>
      rear(dd).some((q) => paths.some((r) => r.line.some((_, i) => i > 0 && segDist(q, r.line[i - 1]!, r.line[i]!) < ALLEY_HALF)));
    while (d > DEPTH.min && blocked(d)) d -= 0.5;
    // tiền tố id theo phố: bộ dựng nối nhịp tầng/màu giữa các lô cùng tiền tố như một dãy phố
    const street = (h.street ?? "x").replace(/[^\p{L}]/gu, "");
    return {
      id: `${street}_${h.id}`,
      x: mid.x,
      z: mid.y,
      yaw: Math.atan2(f.nx, f.ny),
      w: f.len,
      d,
      alley: alley && best < ALLEY_REACH,
    };
  });
}

/** Mặt phẳng từ các vòng đa giác bản đồ, UV theo mét để texture lab lặp đúng cỡ. */
function flatRings(rings: readonly HanoiPoint[][], y: number, tile: number) {
  const pos: number[] = [],
    uv: number[] = [];
  for (const ring of rings)
    for (let i = 1; i + 1 < ring.length; i++)
      for (const p of [ring[0]!, ring[i + 1]!, ring[i]!]) {
        pos.push(p.x, y, p.y);
        uv.push(p.x / tile, p.y / tile);
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function buildOldQuarter() {
  const buildings = buildHangHanhBuildings(oldQuarterPlots());
  const streets = cityStreets(HANOI_MAP);
  const asphalt = flatRings(streets.roads.filter(inOldQuarterArea), HANOI_SURFACE.road, TILE.asphalt);
  const sidewalk = flatRings(streets.sidewalks.filter(inOldQuarterArea), HANOI_SURFACE.sidewalk, TILE.sidewalk);
  const solid: THREE.BufferGeometry[] = [];
  const propPlacements: PropPlacement[] = [];
  const foliage = foliageBuilder(73);
  addShopfrontProps(buildings.openings, {
    addBox: (cx, cy, cz, w, h, d, hex, rotY = 0) =>
      solid.push(paint(new THREE.BoxGeometry(w, h, d).rotateY(rotY).translate(cx, cy, cz), hex)),
    addCyl: (cx, cy, cz, rt, rb, h, hex, seg = 8) =>
      solid.push(paint(new THREE.CylinderGeometry(rt, rb, h, seg).translate(cx, cy, cz), hex)),
    foliage,
    propPlacements,
  });
  const props = new Map<StreetPropId, PropPlacement[]>();
  for (const p of propPlacements) props.set(p.id, [...(props.get(p.id) ?? []), p]);
  const merged = solid.length ? mergeGeometries(solid) : null;
  solid.forEach((g) => g.dispose());
  return {
    buildings,
    asphalt,
    sidewalk,
    props: merged,
    foliage: foliage.geometry(),
    streetProps: [...props.entries()],
    lime: createLimewashTexture(),
    sign: createSignAtlas(),
    interior: createShopInteriorTexture(),
    asphaltTex: createAsphaltTexture(),
    sidewalkTex: createSidewalkTexture(),
  };
}

export function OldQuarterLab({ night }: { night: number }) {
  const uNight = useMemo(() => uniform(0), []);
  uNight.value = night;
  const built = useMemo(buildOldQuarter, []);
  const foliageMat = useMemo(() => createFoliageMaterial(FOLIAGE_ATLAS_URL), []);
  // vật liệu rút gọn từ HangHanhScene: tường nhân texture vữa, đèn/biển/lòng tiệm sáng dần theo đêm
  const mats = useMemo(() => {
    const glow = (lo: number, hi: number) => mix(float(lo), float(hi), uNight);
    const wall = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 });
    wall.colorNode = texture(built.lime).rgb.mul(vertexColor());
    const detail = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.05 });
    const glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, metalness: 0.35 });
    const lit = new THREE.MeshStandardNodeMaterial({ roughness: 0.4 });
    lit.colorNode = vertexColor();
    lit.emissiveNode = vertexColor().mul(glow(0.15, 1.85));
    const sign = new THREE.MeshStandardNodeMaterial({ roughness: 0.7 });
    sign.colorNode = texture(built.sign).rgb;
    sign.emissiveNode = texture(built.sign).rgb.mul(glow(0.02, 0.55));
    const interior = new THREE.MeshStandardNodeMaterial({ roughness: 0.85 });
    interior.colorNode = texture(built.interior).rgb;
    interior.emissiveNode = texture(built.interior).rgb.mul(glow(0.22, 0.85));
    const asphalt = new THREE.MeshStandardMaterial({ map: built.asphaltTex, roughness: 0.95 });
    const sidewalk = new THREE.MeshStandardMaterial({ map: built.sidewalkTex, roughness: 0.9, side: THREE.DoubleSide });
    return { wall, detail, glass, lit, sign, interior, asphalt, sidewalk };
  }, [built, uNight]);
  useEffect(
    () => () => {
      const all = [...Object.values(built), ...Object.values(built.buildings)];
      for (const v of all) if (v instanceof THREE.BufferGeometry || v instanceof THREE.Texture) v.dispose();
      for (const m of Object.values(mats)) m.dispose();
      foliageMat.dispose();
    },
    [built, mats, foliageMat],
  );
  const b = built.buildings;
  return (
    <>
      <mesh geometry={built.asphalt} material={mats.asphalt} receiveShadow />
      <mesh geometry={built.sidewalk} material={mats.sidewalk} receiveShadow />
      <group position-y={HANOI_SURFACE.sidewalk}>
        <mesh geometry={b.walls} material={mats.wall} castShadow receiveShadow />
        <mesh geometry={b.details} material={mats.detail} castShadow receiveShadow />
        <mesh geometry={b.glass} material={mats.glass} />
        <mesh geometry={b.lit} material={mats.lit} />
        <mesh geometry={b.signs} material={mats.sign} />
        <mesh geometry={b.interiors} material={mats.interior} />
        {built.props && <mesh geometry={built.props} material={mats.detail} castShadow receiveShadow />}
        <mesh geometry={built.foliage} material={foliageMat} />
        {built.streetProps.map(([id, items]) => (
          <InstancedStreetProp key={id} id={id} items={items} />
        ))}
      </group>
    </>
  );
}
