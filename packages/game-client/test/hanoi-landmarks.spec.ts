import { readFileSync } from "node:fs";
import { HANOI_MODELS } from "@avoria/assets-manifest";
import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { HANOI_MAP, HANOI_WALK, hanoiSurfaceAt, toHanoiWorld } from "@avoria/game-config";
import { buildBuuDien, buildMuaRoi, buildNhaTho, buildThapHoaPhong, buildTrangTienPlaza, buildTuongDaiLyThaiTo, LANDMARK_BUILDERS, TRANG_TIEN_PLAZA } from "../src/hanoi/landmarks";
import { EXTRA_LANDMARKS } from "../src/hanoi/landmarks-extended";
import { planHanoiSigns } from "../src/hanoi/HanoiSigns";
import { makeShowroomFrontage } from "../src/hanoi/ShowroomFacade";
import { planHanoiAlleySigns } from "../src/hanoi/alley-signs";
import { OSM_PARK_TREES } from "../src/hanoi/osm-park-trees";
import { cityWalkable } from "../src/player-walk";

const cases: [string, () => THREE.BufferGeometry, number, number][] = [
  ["buu_dien", () => buildBuuDien(), 20, 32],
  ["buu_dien nhỏ", () => buildBuuDien(30, 12), 15, 32],
  ["mua_roi", () => buildMuaRoi(), 14, 22],
  ["nha_tho_lon", () => buildNhaTho(), 24, 32],
  ["trang_tien_plaza", () => buildTrangTienPlaza(), 25, 36],
  ["thap_hoa_phong", buildThapHoaPhong, 9, 14],
  ["ly_thai_to", buildTuongDaiLyThaiTo, 8, 13],
  ...EXTRA_LANDMARKS.map((l) => [l.id, l.build, 0.03, 25] as [string, () => THREE.BufferGeometry, number, number]),
];

describe("hanoi landmarks", () => {
  it("keeps the showroom entry clear between its two glazed bays", () => {
    const { stone, glass } = makeShowroomFrontage();
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const facade = [new THREE.Mesh(stone, material), new THREE.Mesh(glass, material)];
    const ray = new THREE.Raycaster(undefined, new THREE.Vector3(0, 0, -1), 0, 4);
    try {
      for (const x of [-1.5, 0, 1.5]) {
        ray.ray.origin.set(x, 1.8, 2.6);
        expect(ray.intersectObjects(facade)).toHaveLength(0);
      }
      for (const x of [-6.7, 6.7]) {
        ray.ray.origin.set(x, 1.8, 2.6);
        expect(ray.intersectObjects(facade)[0]?.object).toBe(facade[1]);
      }
    } finally {
      stone.dispose();
      glass.dispose();
      material.dispose();
    }
  });

  it("fits the full avatar through the Dac Nguyet Lau arch and blocks the wall", () => {
    const arch = toHanoiWorld({ x: 160.3, y: -282.65 });
    const wall = toHanoiWorld({ x: 160.46, y: -284.44 });
    expect(cityWalkable(arch.x, arch.y)).toBe(true);
    expect(cityWalkable(wall.x, wall.y)).toBe(false);
  });

  it("lets the full avatar walk beside the Ngoc Son plinth", () => {
    const grass = toHanoiWorld({ x: 134.6, y: -272 });
    const plinth = toHanoiWorld({ x: 136, y: -272 });
    expect(cityWalkable(grass.x, grass.y)).toBe(true);
    expect(cityWalkable(plinth.x, plinth.y)).toBe(false);
  });

  const checkGeometry = ([, build, minH, maxH]: (typeof cases)[number]) => {
    const g = build();
    expect(g.index).toBeNull();
    const pos = g.getAttribute("position");
    const nor = g.getAttribute("normal");
    const col = g.getAttribute("color");
    expect(pos.count).toBeGreaterThan(0);
    expect(nor.count).toBe(pos.count);
    expect(col.count).toBe(pos.count);
    for (const a of [pos, nor, col]) for (const v of a.array as Float32Array) expect(Number.isFinite(v)).toBe(true);
    for (const v of col.array as Float32Array) expect(v >= 0 && v <= 1).toBe(true);
    g.computeBoundingBox();
    const b = g.boundingBox!;
    expect(b.max.x - b.min.x).toBeGreaterThan(0.5);
    expect(b.max.z - b.min.z).toBeGreaterThan(0.5);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.01);
    expect(b.max.y).toBeGreaterThan(minH);
    expect(b.max.y).toBeLessThan(maxH);
    g.dispose();
  };

  for (const testCase of cases) {
    const [id] = testCase;
    // shortcut: dựng trang_tien_plaza ~5 s, cần tách mesh nếu vượt 15 s
    const timeout = id === "trang_tien_plaza" ? 15000 : undefined;
    it(`${id}: hình hợp lệ, có màu, chiều cao hợp lý`, () => checkGeometry(testCase), timeout);
  }

  it("giữ hợp đồng export cũ", () => {
    expect(Object.keys(LANDMARK_BUILDERS).sort()).toEqual(["buu_dien", "mua_roi", "nha_tho_lon", "trang_tien_plaza"]);
    expect(TRANG_TIEN_PLAZA.board).toMatchObject({ y: 6.65, w: 7.2, h: 0.8 });
  });

  it("aligns Báo Hà Nội Mới with the nearby Lê Thái Tổ street", () => {
    const landmark = EXTRA_LANDMARKS.find(({ id }) => id === "bao_ha_noi_moi")!;
    const roadDirection = new THREE.Vector2(60.44 - 45.39, 233.53 - 168.87).normalize();
    const frontageNormal = new THREE.Vector2(Math.sin(landmark.rotY), Math.cos(landmark.rotY));
    expect(Math.abs(frontageNormal.dot(roadDirection))).toBeLessThan(0.03);
  });

  it("EXTRA_LANDMARKS đủ 14 mục, id duy nhất", () => {
    expect(EXTRA_LANDMARKS).toHaveLength(14);
    expect(new Set(EXTRA_LANDMARKS.map((l) => l.id)).size).toBe(14);
  });

  it("omits landmark plaques removed from the preview map", () => {
    const signs = planHanoiSigns({ ...HANOI_MAP, landmarks: [] });
    expect(signs.some((s) => s.plaque && s.text === "BƯU ĐIỆN HÀ NỘI")).toBe(false);
  });

  it("không có bảng tên công trình/công viên nào cắm cột xuống lòng đường", () => {
    const plaques = planHanoiSigns().filter((s) => s.plaque);
    expect(plaques.length).toBeGreaterThan(10);
    for (const p of plaques) {
      const cx = Math.cos(p.yaw),
        sz = Math.sin(p.yaw);
      for (const o of [-1.45, 0, 1.45]) {
        expect(hanoiSurfaceAt({ x: p.x + o * cx, y: p.z - o * sz }), `${p.text} offset=${o}`).not.toBe("road");
      }
    }
  });

  it("keeps surveyed tree locations clear of roads and landmark footprints", () => {
    const points = OSM_PARK_TREES.flatMap(({ points }) => points.map(([x, y]) => ({ x, y })));
    expect(points.filter((point) => hanoiSurfaceAt(point) === "road" || !HANOI_WALK.walkable(point))).toEqual([]);
  });

  it("đặt biển ở miệng ngõ mở ra phố và bỏ qua đường không có tên", () => {
    const alley = { id: 2, kind: "ngo", name: "Ngõ 24 Hàng Bạc", line: [{ x: 0, y: 0 }, { x: 0, y: -40 }] };
    const signs = planHanoiAlleySigns([
      { id: 1, kind: "secondary", name: "Phố Hàng Bạc", line: [{ x: -30, y: 0 }, { x: 30, y: 0 }] },
      alley,
      { ...alley, id: 3, name: undefined, line: [{ x: 20, y: 0 }, { x: 20, y: -40 }] },
    ]);
    expect(signs).toHaveLength(1);
    expect(signs[0]).toMatchObject({ text: alley.name, x: 1.66, z: -8.4 });
    expect(signs[0]!.yaw).toBeCloseTo(0);
  });

  it("uses the supplied sign positions for both ends of an alley", () => {
    const roads = [
      { id: 1, kind: "ngo", name: "Ngõ", line: [{ x: 0, y: 0 }, { x: 0, y: -30 }] },
      { id: 2, kind: "ngach", line: [{ x: -5, y: 0.5 }, { x: 5, y: 0.5 }] },
      { id: 3, kind: "ngach", line: [{ x: -5, y: -30 }, { x: 5, y: -30 }] },
    ];
    const signs = planHanoiAlleySigns(roads, { 1: [{ x: 2, y: -2 }, { x: -2, y: -28 }] });
    expect(signs.map(({ x, z }) => [x, z])).toEqual([[-2, -28], [2, -2]]);
  });

  it("không cắm biển phố hay biển ngõ xuống lòng đường và không dư biển Ngõ Nguyễn Hữu Huân", () => {
    const signs = planHanoiSigns();
    const streetAndAlley = signs.filter((s) => !s.shop && !s.plaque && s.text);
    expect(streetAndAlley.length).toBeGreaterThan(50);
    for (const s of streetAndAlley) {
      expect(hanoiSurfaceAt({ x: s.x, y: s.z }), s.text).not.toBe("road");
      if (!s.alley) {
        const postOffset = -s.w / 2 - 0.05;
        expect(
          hanoiSurfaceAt({ x: s.x + postOffset * Math.cos(s.yaw), y: s.z - postOffset * Math.sin(s.yaw) }),
          `${s.text} post`,
        ).not.toBe("road");
      }
    }
    expect(streetAndAlley.filter((s) => s.text === "Ngõ Nguyễn Hữu Huân")).toHaveLength(1);
  });
});

it("keeps distant city models within the landmark budget", () => {
  for (const url of Object.values(HANOI_MODELS)) {
    if (!url.startsWith("/models/city/")) continue;
    const file = readFileSync(new URL(`../../../apps/web/public${url}`, import.meta.url));
    const doc = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12))) as {
      scenes: { name?: string; nodes: number[] }[];
      nodes: { mesh: number }[];
      meshes: { primitives: { indices: number; material: number }[] }[];
      accessors: { count: number }[];
      textures?: unknown[];
    };
    const far = doc.scenes[1]?.name === "Far" ? doc.scenes[1] : undefined;
    const meshes = far ? far.nodes.map((i) => doc.meshes[doc.nodes[i]!.mesh]!) : doc.meshes;
    const primitives = meshes.flatMap((mesh) => mesh.primitives);
    const indices = primitives.reduce((sum, p) => sum + doc.accessors[p.indices]!.count, 0);
    expect(indices / 3, url).toBeLessThanOrEqual(20_000);
    expect(new Set(primitives.map((p) => p.material)).size, url).toBeLessThanOrEqual(3);
    expect(doc.textures?.length ?? 0, url).toBeLessThanOrEqual(4);
  }
});
