import type { HanoiMap, HanoiPoint } from "./hanoi-map";
import { planHanoiPerimeter } from "./hanoi-perimeter";
import accessSnapshot from "./hanoi-access.generated.json";

interface HanoiAccess {
  courts: { outline: HanoiPoint[]; holes: HanoiPoint[][] }[];
  alleyHeights: Partial<Record<number, number>>;
  lanes: HanoiPoint[][];
  courtLanes: { line: HanoiPoint[]; width: number; name?: string }[];
  loSuLanes: HanoiPoint[][];
  networkHouses: HanoiMap["buildings"];
  extensions: Partial<Record<number, HanoiPoint[]>>;
  trangThiBranch: HanoiPoint[];
  trangThiCourt: HanoiPoint[];
  trangThiCourtSpur: HanoiPoint[];
  moved: Partial<Record<number, HanoiPoint[]>>;
  courtHouses: HanoiMap["buildings"];
  mouthLinks: Partial<Record<number, HanoiPoint>>;
  residentialLanes: HanoiPoint[][];
  rearFronts: Partial<Record<number, { front: number; approach: HanoiPoint[] }>>;
  fronts: Partial<Record<number, { front: number; approach: HanoiPoint[] }>>;
  gardens: Omit<HanoiMap["greenery"][number], "id">[];
  mouths: number[];
}

const CAM_TU_QUAN_BUILDING_ID = 383;
const KEM_TRANG_TIEN_NEIGHBOR_ID = 496;
export const DINH_TRAN_BA_BUILDING_ID = 331;
export const DEN_NGOC_SON_BUILDING_ID = 524;
export const DEN_BA_KIEU_BUILDING_ID = 1047;
export const HANOI_LANDMARK_POSE = {
  dinhTranBa: { x: 148.3, y: -249.4, rotY: 0, base: 0.055 },
  kemTrangTien: { x: 386.21, y: 373.12, rotY: 2.846 },
  denBaKieu: { x: 291.5, y: -330.1, rotY: -1.45 },
} as const;
const NGOC_SON_PATH_JUNCTION = { x: 157.8, y: -282.87 };
const LAKE_LANDMARK_GLB_BUILDING_IDS = new Set([
  3, // Tháp Rùa
  DINH_TRAN_BA_BUILDING_ID,
  DEN_NGOC_SON_BUILDING_ID,
]);
// Remainders of the two surveyed building rings after cutting the placed GLB bounds.
const LANDMARK_NEIGHBOR_OUTLINES: Partial<Record<number, readonly (readonly [number, number])[]>> = {
  [KEM_TRANG_TIEN_NEIGHBOR_ID]: [[399.9, 372.32], [393.555, 370.387], [390.646, 379.938], [378.727, 376.308],
    [381.635, 366.757], [374.26, 364.51], [369.8, 378.45], [395.99, 386.25]],
  1048: [[298.27, -338.08], [298.2, -334], [298.103, -334.002], [297.748, -336.928],
    [284.195, -335.283], [284.321, -334.243], [283.34, -334.26], [283.41, -338.33]],
};
const CAM_TU_QUAN_REAR_LANE_ID = -27045;
// shortcut: reclassify the memorial's house approach until the access snapshot can be regenerated.
// The old shop approach ended on the part of lot 496 now occupied by the landmark.
const {
  [CAM_TU_QUAN_BUILDING_ID]: memorialApproach,
  [KEM_TRANG_TIEN_NEIGHBOR_ID]: _replacedShopApproach,
  ...rearFronts
} = accessSnapshot.rearFronts;
const memorialLaneId = memorialApproach ? CAM_TU_QUAN_REAR_LANE_ID : undefined;
const residentialLanes = accessSnapshot.residentialLanes
  .map((line, index) => ({ id: -27000 - index, line }));
export const hanoiAccess: HanoiAccess = {
  ...accessSnapshot,
  rearFronts,
  residentialLanes: residentialLanes
    .filter(({ id }) => id !== memorialLaneId)
    .map(({ line }) => line),
};

export const DINH_NAM_HUONG_BUILDING_ID = 232;
// +Z của cổng GLB hướng ra Hàng Trống. Dịch về phố để chừa khoảng hở với bệ Đài Vua Lê.
export const NAM_HUONG_POSE = { x: -16.55, y: -84.03, rotY: -1.14 } as const;
const templeCos = Math.cos(NAM_HUONG_POSE.rotY);
const templeSin = Math.sin(NAM_HUONG_POSE.rotY);
function dinhNamHuongPoint(x: number, z: number): HanoiPoint {
  return {
    x: NAM_HUONG_POSE.x + x * templeCos + z * templeSin,
    y: NAM_HUONG_POSE.y - x * templeSin + z * templeCos,
  };
}

// Theo tường sân và nền chính điện trong build-dinh-nam-huong.py. Cổng giữa để mở.
export const DINH_NAM_HUONG_OBSTACLES = ([
  [-6.98, -5.93, -6.42, 5.55],
  [6.42, -5.93, 6.98, 5.55],
  [-6.98, -6, 6.98, -5.54],
  [-6.98, 4.9, -1.27, 5.58],
  [1.27, 4.9, 6.98, 5.58],
  [-6.2, -5.85, 6.2, 0.47],
] as const).map(([left, back, right, front], index) => ({
  id: -11010 - index,
  outline: [
    dinhNamHuongPoint(left, back), dinhNamHuongPoint(right, back),
    dinhNamHuongPoint(right, front), dinhNamHuongPoint(left, front),
    dinhNamHuongPoint(left, back),
  ],
}));

export function namHuongEntranceRise(point: HanoiPoint) {
  const dx = point.x - NAM_HUONG_POSE.x;
  const dy = point.y - NAM_HUONG_POSE.y;
  const x = dx * templeCos - dy * templeSin;
  const z = dx * templeSin + dy * templeCos;
  if (Math.abs(x) <= 6.84 && z >= -5.44 && z <= 5.445) return 0.29;
  if (Math.abs(x) <= 1.31 && z > 5.445 && z <= 5.796) {
    return z <= 5.72 ? 0.29 : 0.145;
  }
  return undefined;
}

export const NAM_HUONG_VISITOR_ENTRY = {
  pathJoin: { x: -23.94, y: -80.73 },
  gate: dinhNamHuongPoint(0, 5.24),
  landing: dinhNamHuongPoint(0, 2.65),
} as const;

export const VUA_LE_VISIT = { x: -4.3, y: -81.6, name: "Đài Vua Lê", code: "dai-vua-le" } as const;
const VUA_LE_PASSAGE = [
  NAM_HUONG_VISITOR_ENTRY.pathJoin,
  dinhNamHuongPoint(8.2, 8),
  dinhNamHuongPoint(8.2, -1),
  VUA_LE_VISIT,
];

const LE_LAI_ALLEY_HOUSES: HanoiMap["buildings"] = [
  [[313.01, -9.15], [317.38, -6.33], [320.63, -11.37], [316.26, -14.19]],
  [[318.47, -5.62], [322.84, -2.8], [326.09, -7.84], [321.73, -10.66]],
  [[323.93, -2.09], [328.3, 0.73], [331.55, -4.31], [327.19, -7.13]],
  [[329.39, 1.43], [333.76, 4.25], [337.01, -0.79], [332.65, -3.61]],
  [[316.08, -1.92], [320.45, 0.9], [317.2, 5.94], [312.83, 3.12]],
  [[321.54, 1.6], [325.91, 4.42], [322.66, 9.46], [318.29, 6.64]],
  [[327, 5.13], [331.37, 7.95], [328.12, 12.99], [323.75, 10.17]],
  [[332.46, 8.66], [336.83, 11.48], [333.58, 16.52], [329.21, 13.7]],
].map((corners, index) => {
  const outline = corners.map(([x, y]) => ({ x: x!, y: y! }));
  return { id: -25000 - index, outline: [...outline, outline[0]!], height: [6.2, 8.5, 7.2, 9.1][index % 4], inner: true, front: 0 };
});

// Nhà hướng mặt tiền vào ngõ, chừa khoảng sân quanh đài và đình.
const LE_THAI_TO_ALLEY_HOUSES: HanoiMap["buildings"] = [
  [[20.44, -95.59], [16.46, -96.01], [15.93, -91.03], [19.91, -90.61]],
  [[15.46, -96.11], [11.49, -96.53], [10.96, -91.56], [14.94, -91.14]],
  [[10.44, -96.63], [6.48, -97.12], [5.86, -92.16], [9.82, -91.67]],
  [[-3.16, -104.14], [-6.95, -105.41], [-5.37, -110.15], [-1.58, -108.89]],
  [[-7.98, -105.81], [-11.82, -106.91], [-10.45, -111.72], [-6.6, -110.62]],
  [[-12.78, -107.19], [-16.63, -108.29], [-15.26, -113.09], [-11.41, -112]],
  [[-17.59, -108.56], [-21.44, -109.66], [-20.06, -114.47], [-16.22, -113.37]],
].map((corners, index) => {
  const outline = corners.map(([x, y]) => ({ x: x!, y: y! }));
  return { id: -25100 - index, outline: [...outline, outline[0]!], height: [6.2, 7.4, 8.5, 6.8][index % 4], inner: true, front: 0 };
});

export function planHanoiMap(map: HanoiMap): HanoiMap {
  const { bounds, road: ringRoad, extendRoad } = planHanoiPerimeter(map.bounds);
  // Replace the disconnected courtyard loop and stub with a through alley.
  const roads = map.roads.filter((road) => road.id !== 749).map((road) => {
    // Nối cầu qua vòm Đắc Nguyệt Lâu rồi mới rẽ theo đường vòng phía trong đảo.
    if (road.id === 455) {
      return { ...road, line: [road.line[0]!, NGOC_SON_PATH_JUNCTION] };
    }
    if (road.id === 456) {
      return { ...road, line: [
        NGOC_SON_PATH_JUNCTION,
        { x: 157.8, y: -277.3 },
        ...road.line.slice(1, -1),
        NGOC_SON_PATH_JUNCTION,
      ] };
    }
    // Route imported footpaths around the convenience stores used by the live city.
    if (road.id === 96) {
      return { ...road, line: [road.line[0]!, { x: 123, y: 240 }, ...road.line.slice(1)] };
    }
    if (road.id === 522) {
      return { ...road, line: [...road.line.slice(0, 2), { x: -113, y: 118 }, ...road.line.slice(2)] };
    }
    // Ngõ 76 Hai Bà Trưng chừa nửa bề rộng ngõ trước tường nhà 104 ở đầu cụt.
    if (road.id === 738) {
      const [street, tip] = road.line;
      if (street && tip) {
        const retreat = 1.5 / Math.hypot(tip.x - street.x, tip.y - street.y);
        return { ...road, line: [street, {
          x: tip.x + (street.x - tip.x) * retreat,
          y: tip.y + (street.y - tip.y) * retreat,
        }] };
      }
    }
    if (road.id === 770) {
      return { ...road, line: [...road.line,
        { x: 206, y: -494 },
        { x: 207.4, y: -509 },
        { x: 207.7, y: ringRoad.line[0]!.y },
      ] };
    }
    if (road.id === 748) {
      return { ...road, kind: "ngo", line: [
        { x: 40.1, y: -98.3 },
        { x: 23.66, y: -97.56 },
        { x: 10, y: -99 },
        { x: 2, y: -100 },
        { x: -10, y: -104 },
        { x: -24, y: -108 },
        { x: -40.4, y: -98.66 },
      ] };
    }
    // Các lối đi OSM cắt qua đế Tháp Hòa Phong và sàn cao Nhà Kèn.
    if (road.id === 47) {
      return { ...road, line: [road.line[0]!, { x: 234.9, y: 212.1 }] };
    }
    if (road.id === 85) {
      return { ...road, line: [
        ...road.line.slice(0, 2),
        { x: 234.9, y: 210.9 },
        { x: 234.9, y: 216.9 },
        road.line.at(-1)!,
      ] };
    }
    if (road.id === 349) {
      return { ...road, line: [
        ...road.line.slice(0, 4),
        { x: 381, y: 91.9 },
        { x: 380.3, y: 85.6 },
        { x: 382.1, y: 79.05 },
        { x: 388.05, y: 77.3 },
        ...road.line.slice(-2),
      ] };
    }
    const mouth = hanoiAccess.mouthLinks[road.id];
    if (mouth) return { ...road, line: [mouth, ...road.line] };
    const extension = hanoiAccess.extensions[road.id];
    if (extension) {
      return { ...road, line: [...road.line, ...extension] };
    }
    return extendRoad(road);
  });

  const mouths = new Set(hanoiAccess.mouths);
  const buildings = [
    ...map.buildings,
    ...hanoiAccess.courtHouses,
    ...hanoiAccess.networkHouses,
  ].flatMap((house) => {
    if (mouths.has(house.id)) return [];
    // The landmark GLBs replace the generic meshes; hanoi-layout can override collision.
    if (LAKE_LANDMARK_GLB_BUILDING_IDS.has(house.id)) return [{ ...house, glb: true }];
    const perimeter = LANDMARK_NEIGHBOR_OUTLINES[house.id];
    if (perimeter) {
      const outline = perimeter.map(([x, y]) => ({ x, y }));
      return [{ ...house, outline: [...outline, outline[0]!], front: 0 }];
    }
    if (!house.fill) {
      const entrance = hanoiAccess.rearFronts[house.id];
      return entrance ? [{ ...house, front: entrance.front }] : [house];
    }
    const access = hanoiAccess.fronts[house.id];
    return access
      ? [
          {
            ...house,
            outline: hanoiAccess.moved[house.id] ?? house.outline,
            height: hanoiAccess.alleyHeights[house.id] ?? house.height,
            inner: false,
            front: access.front,
          },
        ]
      : [];
  });

  return {
    ...map,
    bounds,
    pavedCourts: hanoiAccess.courts,
    alleySignPositions: {
      782: [{ x: 106.4, y: 339.2 }, { x: 113.13, y: 333.65 }],
    },
    roads: [
      ...roads,
      ringRoad,
      { id: -20007, kind: "footway", name: "Lối đi Đài Vua Lê", line: VUA_LE_PASSAGE },
      { id: -20008, kind: "footway", line: [NAM_HUONG_VISITOR_ENTRY.pathJoin, dinhNamHuongPoint(0, 5.8)] },
      {
        id: -20004,
        kind: "ngach",
        name: "Ngách 1 / Ngõ 7 Tràng Thi",
        line: hanoiAccess.trangThiBranch,
      },
      {
        id: -20005,
        kind: "ngo",
        name: "Ngõ xuyên sân Tràng Thi",
        line: hanoiAccess.trangThiCourt,
      },
      {
        id: -20006,
        kind: "ngach",
        name: "Nhánh sân Tràng Thi",
        line: hanoiAccess.trangThiCourtSpur,
      },
      {
        id: -26000,
        kind: "ngo",
        line: [
          { x: 339.78, y: -391.8 },
          { x: 331, y: -402.5 },
          { x: 329, y: -409 },
          { x: 334.5, y: -415 },
          { x: 334.8, y: -437.24 },
        ],
      },
      {
        id: -26001,
        kind: "ngo",
        line: [{ x: 329, y: -409 }, { x: 342, y: -408.8 }, { x: 368.2, y: -408.8 }],
      },
      ...residentialLanes.map(({ id, line }) => ({
        id,
        kind: id === memorialLaneId ? "footway" : "ngach",
        line,
      })),
      ...hanoiAccess.lanes.map((line, index) => ({
        id: -21000 - index,
        kind: "ngo",
        line,
      })),
      ...hanoiAccess.courtLanes.map(({ line, width, name }, index) => ({
        id: -23000 - index,
        kind: width === 2 ? "ngach" : "ngo",
        line,
        ...(name ? { name } : {}),
      })),
      ...hanoiAccess.loSuLanes.map((line, index) => ({
        id: -20500 - index,
        kind: "ngo",
        line,
      })),
    ],
    greenery: [
      ...map.greenery,
      ...hanoiAccess.gardens.map((garden, index) => ({
        ...garden,
        id: -22000 - index,
      })),
    ],
    buildings: [...buildings, ...LE_LAI_ALLEY_HOUSES, ...LE_THAI_TO_ALLEY_HOUSES],
  };
}
