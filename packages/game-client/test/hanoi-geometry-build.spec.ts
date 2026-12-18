import { it, expect } from "vitest";
import { orderCityParts } from "../src/hooks/use-hanoi-geometry";
import {
  BoxGeometry,
  BufferGeometry,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Vector3,
} from "three/webgpu";
import {
  GAME_HALL_BUILDING,
  HANOI_MAP,
  HANOI_OFFSET,
  SPAWN_POINT,
  HANOI_SURFACE,
  SERVICE_BUILDINGS,
  TEA_SHOP_POI,
  frontFrame,
  serviceBuildingFrame,
  serviceLots,
} from "@avoria/game-config";
import { buildHanoiMeshes } from "../src/hanoi/HanoiGeometry";
import { buildKitHouseGeometry } from "../src/hanoi/HanoiPropsLayer";
import { buildCityDetailPlan } from "../src/hanoi/city-detail-plan";
import { facadeIsExposed, hasSimpleFacade, houseHash, indexFacadeNeighbors, planHouseStyles, proceduralBuildings } from "../src/hanoi/hanoi-houses";
import { frontageGeometry } from "../src/hanoi/frontage";
import { createRoadMeshCut } from "../src/hanoi/road-cut";
import { extendBuildingBase } from "../src/hanoi/geo-utils";
import { buildI2tGeometry } from "../src/hanoi/i2t-parts";
import { buildNhaOngGeometry } from "../src/hanoi/nha-ong";
import { NHA_PHAP_VANG_PARTS } from "../src/hanoi/nha-phap-vang.generated";
import { buildRoof } from "../src/hanoi/roofs";

it("attaches shared surfaces and nearby cells first without changing cached order", () => {
  const far = { layer: "windows", cell: [0, 0] as [number, number] };
  const near = { layer: "windows", cell: [-200, 40] as [number, number] };
  const road = { layer: "roadsBy" };
  const parts = [far, near, road];
  const player = { x: HANOI_OFFSET.x - 200, z: HANOI_OFFSET.y + 40 };
  expect(orderCityParts(parts, player)).toEqual([road, near, far]);
  const gate = { layer: "windows", cell: [SPAWN_POINT.x - HANOI_OFFSET.x, SPAWN_POINT.y - HANOI_OFFSET.y] as [number, number] };
  expect(orderCityParts([near, gate], { x: SPAWN_POINT.x, z: SPAWN_POINT.y })[0]).toBe(gate);
  expect(parts).toEqual([far, near, road]);
});

it("cắt đúng XYZ khi vị trí xen kẽ dữ liệu khác", () => {
  const data = new InterleavedBuffer(new Float32Array([
    99, -1, 0, 0, 99, 1, 0, 0, 99, -1, 1, 0,
  ]), 4);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new InterleavedBufferAttribute(data, 3, 1));
  createRoadMeshCut([[
    { x: 0, y: -1 }, { x: 2, y: -1 }, { x: 2, y: 1 }, { x: 0, y: 1 },
  ]])(geometry);
  const position = geometry.getAttribute("position");
  expect(position.getX(0)).toBe(-1);
  expect(geometry.index?.count).toBe(6);
  for (const id of geometry.index!.array) expect(position.getX(id)).toBeLessThanOrEqual(0);
});

it("thu cả ban công sát đường và giữ nguyên mặt tiền quay vào sân", () => {
  const cut = createRoadMeshCut([[
    { x: -5, y: 0.6 }, { x: 5, y: 0.6 }, { x: 5, y: 4 }, { x: -5, y: 4 },
  ]]);
  const a = { x: -2, y: 0 }, b = { x: 2, y: 0 };
  expect(cut.facadeScale(a, b, 0, 1)).toBeCloseTo(0.5, 1);
  expect(cut.facadeScale(a, b, 0, -1)).toBe(1);
});

it("kéo chân tường xuống đất nhưng giữ nguyên bậc, mặt sàn và mái", () => {
  const { ground, sidewalk, footway, greenery } = HANOI_SURFACE;
  const material = new MeshBasicMaterial({ side: DoubleSide });
  for (const overview of [false, true]) {
    const house = buildNhaOngGeometry("pho-co", overview).solid;
    const kit = buildKitHouseGeometry(NHA_PHAP_VANG_PARTS, overview);
    for (const geometry of [house.clone(), kit]) {
      const original = geometry.getAttribute("position").array.slice();
      extendBuildingBase(geometry, sidewalk);
      const positions = geometry.getAttribute("position");
      let moved = 0;
      for (let i = 0; i < positions.count; i++) {
        const y = original[3 * i + 1]!;
        if (positions.getY(i) === y) continue;
        expect(y).toBeCloseTo(0, 5);
        expect(positions.getY(i) + sidewalk).toBeCloseTo(ground, 5);
        moved++;
      }
      expect(moved).toBeGreaterThan(0);
      const mesh = new Mesh(geometry, material);
      mesh.position.y = sidewalk;
      mesh.updateMatrixWorld();
      const ray = new Raycaster(
        new Vector3(0, (ground + sidewalk) / 2, -15),
        new Vector3(0, 0, 1),
      );
      const hits = ray.intersectObject(mesh);
      expect(hits[0]?.point.z).toBeLessThan(-8);
      if (geometry === kit) {
        expect(hits.filter(({ point }) => point.z === -9)).toHaveLength(1);
      }
      geometry.dispose();
    }
  }
  for (const floor of [footway, greenery]) {
    const slab = new BoxGeometry(3, 0.12, 4, 1, 4).translate(0, 0.06, 0);
    slab.computeBoundingBox();
    slab.computeBoundingSphere();
    extendBuildingBase(slab, floor, 0.05);
    const positions = slab.getAttribute("position");
    const heights = Array.from(
      { length: positions.count },
      (_, i) => positions.getY(i) + floor,
    );
    expect(heights).toContainEqual(expect.closeTo(ground + 0.03, 5));
    expect(heights).toContainEqual(expect.closeTo(floor + 0.06, 5));
    expect(slab.boundingBox!.min.y + floor).toBeCloseTo(ground);
    expect(slab.boundingBox!.max.y).toBeCloseTo(0.12);
    expect(slab.boundingSphere!.containsPoint(slab.boundingBox!.min)).toBe(
      true,
    );
    slab.dispose();
  }
  material.dispose();
});

it("cắt nền, cỏ, sân, tường và mái theo lòng đường khi dựng mesh", () => {
  const outline = [{ x: -8, y: -4 }, { x: 0, y: -4 }, { x: 0, y: 4 }, { x: -8, y: 4 }, { x: -8, y: -4 }];
  const meshes = buildHanoiMeshes({
    bounds: { west: -25, east: 25, north: -25, south: 25 },
    buildings: [{ id: 90000, outline, height: 6 }],
    greenery: [{ id: 1, outline, kind: "park" }, { id: 2, outline, kind: "flowerbed" }],
    pavedCourts: [{ outline, holes: [] }],
    roads: [{ id: 1, kind: "primary", line: [{ x: 0, y: -20 }, { x: 0, y: 20 }] }],
    water: [],
  });
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const down = new Vector3(0, -1, 0);
  const across = new Vector3(0, 0, 1);
  expect(new Raycaster(new Vector3(-5.9, 25, 0), down)
    .intersectObject(new Mesh(meshes.roadsBy[0]!.geometry, material))).toHaveLength(1);
  for (const geometry of [meshes.ground, meshes.grass, meshes.flowers, meshes.pavedCourts, meshes.buildings]) {
    const mesh = new Mesh(geometry!, material);
    expect(new Raycaster(new Vector3(-5.9, 25, 0), down).intersectObject(mesh)).toHaveLength(0);
    expect(new Raycaster(new Vector3(-6.1, 25, 0), down).intersectObject(mesh).length).toBeGreaterThan(0);
  }
  const house = new Mesh(meshes.buildings, material);
  expect(new Raycaster(new Vector3(-5.9, 2, -8), across).intersectObject(house)).toHaveLength(0);
  expect(new Raycaster(new Vector3(-6.1, 2, -8), across).intersectObject(house).length).toBeGreaterThan(0);
  for (const entry of Object.values(meshes)) {
    if (Array.isArray(entry)) entry.forEach(({ geometry }) => geometry.dispose());
    else entry?.dispose();
  }
  material.dispose();
});

it("không dựng khối nhà thô đè lên Tượng đài Cảm Tử Quân", () => {
  const monumentFootprint = HANOI_MAP.buildings.find(({ id }) => id === 383);
  expect(monumentFootprint).toBeDefined();
  expect(proceduralBuildings(HANOI_MAP.buildings)).not.toContain(monumentFootprint);
});

// Dựng toàn bộ hình học bản đồ thật: bắt lỗi dữ liệu (nhà lấp 3 góc có mặt tiền…) mà chỉ hiện khi mở trang
it("dựng được toàn bộ hình học bản đồ Hà Nội", () => {
  const m = buildHanoiMeshes(HANOI_MAP);
  expect(m.buildings.getAttribute("position").count).toBeGreaterThan(0);
  expect(m.medianCurbs).not.toBeNull();
  m.medianCurbs!.computeBoundingBox();
  expect(m.medianCurbs!.boundingBox!.min.y).toBeCloseTo(HANOI_SURFACE.road);
  expect(m.medianCurbs!.boundingBox!.max.y - HANOI_SURFACE.road).toBeGreaterThanOrEqual(0.27);
  expect(m.medianCurbs!.boundingBox!.max.y - HANOI_SURFACE.sidewalk).toBeGreaterThanOrEqual(0.09);
  const material = new MeshBasicMaterial();
  const ground = [m.ground, m.grass, m.flowers, m.pavedCourts].flatMap((geometry) =>
    geometry ? [new Mesh(geometry, material)] : []);
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
  const surfaces = [
    ...ground,
    new Mesh(m.footpaths, material),
    ...m.sidewalksBy.map(({ geometry }) => new Mesh(geometry, material)),
  ];
  const checkBase = (x: number, y: number, z: number) => {
    ray.ray.origin.set(x, 1, z);
    const hit = ray.intersectObjects(surfaces)[0];
    expect.soft(hit?.point.y, `Chân đế tại (${x}, ${z})`).toBeCloseTo(y, 4);
  };
  const teaShop = SERVICE_BUILDINGS.find(({ code }) => code === TEA_SHOP_POI)!;
  for (const building of [teaShop, GAME_HALL_BUILDING]) {
    const { outline } = serviceBuildingFrame(building);
    for (const { x, y } of outline.slice(0, -1))
      checkBase(x, HANOI_SURFACE[building.base], y);
  }
  const [teaX, teaZ] = serviceLots[TEA_SHOP_POI];
  const pots = buildCityDetailPlan()
    .treeGroups.find(({ kind }) => kind === "bougainvillea")!
    .instances.filter(
      ({ position: [x, , z] }) => Math.hypot(x - teaX, z - teaZ) < 3,
    );
  expect(pots).toHaveLength(2);
  for (const { position } of pots) checkBase(...position);
  const covered: number[][] = [];
  for (const { geometry } of m.roadsBy) {
    const positions = geometry.getAttribute("position");
    for (let i = 0; i < positions.count; i += 3) {
      const ax = positions.getX(i), az = positions.getZ(i);
      const bx = positions.getX(i + 1) - ax, bz = positions.getZ(i + 1) - az;
      const cx = positions.getX(i + 2) - ax, cz = positions.getZ(i + 2) - az;
      // Tam giác suy biến không có phần mặt đường để kiểm tra.
      if (Math.abs(bx * cz - bz * cx) < 0.001) continue;
      ray.ray.origin.set(ax + (bx + cx) / 3, 1, az + (bz + cz) / 3);
      if (ray.intersectObjects(ground).length) covered.push([ray.ray.origin.x, ray.ray.origin.z]);
    }
  }
  material.dispose();
  expect(covered).toEqual([]);
  if (process.env.HANOI_MESH_STATS) {
    const triangles = (geometry: NonNullable<typeof m.buildings>) =>
      (geometry.index?.count ?? geometry.getAttribute("position").count) / 3;
    console.table(Object.fromEntries(Object.entries(m).map(([layer, geometry]) => [
      layer,
      Array.isArray(geometry)
        ? geometry.reduce((total, part) => total + triangles(part.geometry), 0)
        : geometry ? triangles(geometry) : 0,
    ])));
  }
}, 120000);

it("keeps the flower shop's street-level wall in both geometry tiers", () => {
  const house = HANOI_MAP.buildings.find(({ id }) => id === 1015)!;
  const map = { ...HANOI_MAP, buildings: [house] };
  const { a, b, nx, ny } = frontFrame(house);
  const ray = new Raycaster(
    new Vector3((a.x + b.x) / 2 + nx, 0.9, (a.y + b.y) / 2 + ny),
    new Vector3(-nx, 0, -ny),
    0,
    1.1,
  );
  const material = new MeshBasicMaterial({ side: DoubleSide });
  for (const compact of [false, true]) {
    const meshes = buildHanoiMeshes(map, compact);
    const surfaces = [meshes.buildings, meshes.frontages]
      .flatMap((geometry) => geometry ? [new Mesh(geometry, material)] : []);
    expect(ray.intersectObjects(surfaces).length).toBeGreaterThan(0);
    for (const entry of Object.values(meshes)) {
      if (Array.isArray(entry)) entry.forEach(({ geometry }) => geometry.dispose());
      else entry?.dispose();
    }
  }
  material.dispose();
});

it("đổi tầng, màu và cửa khi hai lô cùng dãy dễ bị lặp", () => {
  const houses = Array.from({ length: 8 }, (_, i) => ({
    id: i + 10000,
    outline: [
      { x: i * 7, y: -480 }, { x: i * 7 + 6, y: -480 },
      { x: i * 7 + 6, y: -473 }, { x: i * 7, y: -473 }, { x: i * 7, y: -480 },
    ],
    height: 6.2,
    style: 1,
    front: 0,
  }));
  const styles = planHouseStyles(houses);
  expect(planHouseStyles([...houses].reverse())).toEqual(styles);
  const row = houses.map((h) => styles.get(h.id)!);
  for (let i = 1; i < row.length; i++) {
    const current = row[i]!, previous = row[i - 1]!;
    expect(Math.round(current.height / 3.1)).not.toBe(Math.round(previous.height / 3.1));
    expect(current.wall).not.toBe(previous.wall);
    expect(current.door).not.toBe(previous.door);
    expect(current.lowRun).toBeLessThan(3);
    expect(current.facadeRun).toBeLessThan(4);
  }
  expect(houses.every((house) => house.height === 6.2)).toBe(true);
});

it("giữ mái và tường lộ, bỏ tường liền khối trong phạm vi 0,3 m", () => {
  const rectangle = (id: number, x: number, y: number, w: number, d: number) => ({
    id, outline: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + d }, { x, y: y + d }, { x, y }],
  });
  const house = rectangle(1, 0, 0, 6, 7);
  const neighbor = rectangle(2, 6.3, 0, 5, 7);
  expect(facadeIsExposed(house, 1, [neighbor], 0.3, true)).toBe(false);
  expect(facadeIsExposed(house, 1, [rectangle(2, 6.31, 0, 5, 7)], 0.3, true)).toBe(true);
  expect(facadeIsExposed(house, 1, [rectangle(2, 6.2, 1, 5, 5)], 0.3, true)).toBe(true);
  const hollow = { ...rectangle(2, 6, 0, 5, 7), holes: [rectangle(3, 6.00001, 3.1, 1, 0.2).outline] };
  expect(facadeIsExposed(house, 1, [hollow], 0.3, true)).toBe(true);
  const roof = buildRoof(house, 6.2, "stucco", "#ab673a", (edge) => edge === 1)!;
  const normals = roof.getAttribute("normal");
  expect(normals.count).toBe(30);
  expect(Array.from({ length: normals.count }, (_, i) => normals.getY(i)).every((y) => y >= 0)).toBe(true);
  roof.dispose();
});

it("tìm đủ các nhà sát cạnh ở hai bên ranh ô mà không lặp footprint", () => {
  const rectangle = (id: number, x: number, y: number, w: number, d: number) => ({
    id, outline: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + d }, { x, y: y + d }, { x, y }],
  });
  const house = rectangle(1, -6, -8, 5.9, 16);
  const adjacent = rectangle(2, 0, -8, 5, 16);
  const far = rectangle(3, 64, 64, 5, 5);
  const neighbors = indexFacadeNeighbors([house, adjacent, far])(house.outline[1]!, house.outline[2]!, 0.72);
  expect(neighbors).toEqual([house, adjacent]);
  expect(facadeIsExposed(house, 1, neighbors)).toBe(false);
});

it("giữ nhà trong ngõ và lõi khối ở mặt tiền phẳng", () => {
  const house = {
    id: 90000, fill: true, front: 0, height: 6.2,
    outline: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 8 }, { x: 0, y: 8 }, { x: 0, y: 0 }],
  };
  const roads = [{ id: 90000, kind: "ngo", name: "Ngõ thử", line: [{ x: 0, y: -2 }, { x: 8, y: -2 }] }];
  const alley = { ...house, street: roads[0]!.name };
  const inner = { ...house, id: house.id + 1, inner: true };
  const facades = frontageGeometry({ ...HANOI_MAP, buildings: [alley, inner], roads });
  expect(hasSimpleFacade(alley, facades.alleyNames)).toBe(true);
  expect(hasSimpleFacade({ ...alley, street: "Phố thử" }, facades.alleyNames)).toBe(false);
  expect(facades.solid).toBeNull();
  expect(facades.faced.size).toBe(0);
  const ids = Array.from({ length: 30 }, (_, i) => house.id + i).filter((id) =>
    Math.floor(houseHash({ ...house, id }, 13) * 3) === 0);
  const row = [
    { ...house, id: ids[0]!, height: 9.3 },
    { ...house, id: ids[1]!, height: 9.3, outline: house.outline.map(({ x, y }) => ({ x: 5.2 + x * 1.2, y })) },
  ];
  const planned = planHouseStyles(row);
  const styles = row.map(({ id }) => planned.get(id)!);
  expect(styles.map(({ floors }) => floors)).toEqual([3, 3]);
  expect(styles.map(({ balcony }) => balcony)).toEqual([false, false]);
  expect(styles.map(({ windows }) => windows)).toEqual([0, 1]);
});

it("thay chi tiết mặt tiền và nhà mẫu bằng hình học nhẹ hơn trong lab", () => {
  const outline = [{ x: 300, y: 0 }, { x: 310, y: 0 }, { x: 310, y: 7 }, { x: 300, y: 7 }, { x: 300, y: 0 }];
  const house = { id: 90000, outline, height: 9.3, front: 0 };
  const big = {
    ...house,
    id: 90001,
    big: true,
    outline: outline.map(({ x, y }) => ({ x: x + 18, y })),
  };
  const map = { ...HANOI_MAP, buildings: [house, big], roads: [] };
  const full = frontageGeometry(map);
  const compact = frontageGeometry(map, true);
  expect([...compact.flatFronts]).toEqual([[house.id, 0]]);
  expect(compact.faced).toEqual(new Set([`${big.id}:0`]));
  expect(compact.solid!.getAttribute("position").count).toBeLessThan(full.solid!.getAttribute("position").count);
  const detailedKit = buildI2tGeometry(NHA_PHAP_VANG_PARTS)!;
  const overviewKit = buildI2tGeometry(NHA_PHAP_VANG_PARTS, undefined, true)!;
  expect(overviewKit.getAttribute("position").count).toBeLessThan(detailedKit.getAttribute("position").count / 2);
  detailedKit.dispose();
  overviewKit.dispose();
});

it("tách khối Phố cổ rộng thành nhiều lô nhà ống thay vì kéo giãn một cửa", () => {
  const single = {
    id: 91000,
    front: 0,
    style: 0,
    height: 6.4,
    outline: [
      { x: 0, y: -420 }, { x: 5, y: -420 },
      { x: 5, y: -412 }, { x: 0, y: -412 }, { x: 0, y: -420 },
    ],
  };
  const wide = {
    ...single,
    id: 91001,
    big: true,
    outline: [
      { x: 20, y: -420 }, { x: 40, y: -420 },
      { x: 40, y: -412 }, { x: 20, y: -412 }, { x: 20, y: -420 },
    ],
  };
  const oneLot = frontageGeometry({ ...HANOI_MAP, buildings: [single], roads: [] });
  const fourLots = frontageGeometry({ ...HANOI_MAP, buildings: [wide], roads: [] });
  expect(fourLots.solid!.getAttribute("position").count).toBeGreaterThan(
    oneLot.solid!.getAttribute("position").count * 3,
  );
  oneLot.solid?.dispose();
  fourLots.solid?.dispose();
});
