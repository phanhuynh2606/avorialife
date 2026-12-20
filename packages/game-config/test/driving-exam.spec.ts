import { describe, expect, it } from "vitest";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  CITY_MAP_POIS,
  DRIVING_EXAM_SHOP_POI,
  DrivingExamSnapshotSchema,
  HANOI_MAP,
  HANOI_VEHICLE_FOOTPRINTS,
  HANOI_WALK,
  POI_SERVICE,
  POIS,
  SERVICE_BUILDINGS,
  ShipperSchema,
  LICENSE_CENTER_POI,
  TRUNG_TAM_SAT_HACH_LOT_ID,
  drivingGroundWalkable,
  DRIVING_B_RAMP,
  drivingRampHeight,
  DRIVING_GROUND,
  DRIVING_B_EXIT_ROAD,
  DRIVING_CHECK_IN,
  DRIVING_LOBBY_EXIT,
  DRIVING_STATIONS,
  DRIVING_FORMER_B,
  DRIVING_YARDS,
  interiorWalkable,
  findCityNavigationRoute,
  hasReachedCityNavigationTarget,
  hanoiSurfaceAt,
  isNearPoi,
  nearestCityPoi,
  isWalkable,
  fromHanoiWorld,
  poiDoorAreas,
  proceduralBuildings,
  serviceBuildingFrame,
  sweepHanoiVehicle,
  toHanoiWorld,
  type VehicleCode,
} from "../src";
import { facilityA1, facilityB } from "../src/driving-courses";

it("nâng tuyến mặc định khi đọc Shipper nhưng giữ nguyên lượt thi đã mở", () => {
  const courses = { A1: facilityA1, B: facilityB };
  for (const course of Object.values(courses))
    expect(DrivingExamSnapshotSchema.shape.course.parse(course)).toEqual(course);
  const { shipper } = DEFAULT_GAMEPLAY_CONFIG;
  const published = ShipperSchema.parse({
    ...shipper,
    drivingExam: { ...shipper.drivingExam, courses },
  });
  expect(published.drivingExam.courses).toEqual(shipper.drivingExam.courses);
});

it("caches the same exam as a full default shipper parse", () => {
  const shipper = DEFAULT_GAMEPLAY_CONFIG.shipper;
  const { drivingExam, ...defaults } = shipper;
  expect(shipper.drivingExam).toBe(drivingExam);
  expect(drivingExam).toEqual(ShipperSchema.parse(defaults).drivingExam);
});

describe("config trung tâm sát hạch", () => {
  it("giữ vùng tương tác của quảng trường ngoài phần đường xe chạy", () => {
    const plaza = POIS.find((poi) => poi.code === "quang_truong")!;
    const [door] = poiDoorAreas(plaza.code)!;
    expect(door).toMatchObject({ halfWidth: 4.5, halfDepth: 3.5 });
    expect(nearestCityPoi(plaza.at)?.code).toBe(plaza.code);
    expect(isNearPoi(plaza.at, plaza.code)).toBe(true);

    const road = { x: 60, y: -400 };
    expect(hanoiSurfaceAt(road)).toBe("road");
    expect(isNearPoi(toHanoiWorld(road), plaza.code)).toBe(false);
    expect(nearestCityPoi(toHanoiWorld(road))?.code).not.toBe(plaza.code);
  });

  it("mở cổng sát hạch ở vòm xe lô 3254 và giữ vạch xanh ngoài lòng đường", () => {
    const center = LICENSE_CENTER_POI;
    expect(center.code).toBe("trung_tam_sat_hach");
    expect(
      POIS.filter((poi) => poi.services?.includes(POI_SERVICE.LICENSE_EXAM)),
    ).toEqual([center]);
    expect(isNearPoi({ x: 265, y: 116 }, center.code)).toBe(false);
    expect(
      proceduralBuildings(HANOI_MAP.buildings).some(
        ({ id }) => id === TRUNG_TAM_SAT_HACH_LOT_ID,
      ),
    ).toBe(false);

    const building = SERVICE_BUILDINGS.find(
      (item) => item.code === center.code,
    )!;
    expect(building).toMatchObject({ lotId: 3254, w: 17.4, d: 8.9 });
    const { at, yaw } = serviceBuildingFrame(building);
    const [door] = poiDoorAreas(center.code)!;
    expect(door!.entrance).toEqual(toHanoiWorld(at(4, 0.64)));
    expect(isNearPoi(center.at, center.code)).toBe(true);
    expect(nearestCityPoi(center.at)?.code).toBe(center.code);
    for (const x of [-door!.halfWidth, door!.halfWidth]) {
      for (const y of [-door!.halfDepth, door!.halfDepth]) {
        const corner = {
          x: door!.at.x + x * Math.cos(yaw) + y * Math.sin(yaw),
          y: door!.at.y - x * Math.sin(yaw) + y * Math.cos(yaw),
        };
        expect(hanoiSurfaceAt(fromHanoiWorld(corner))).not.toBe("road");
        expect(isWalkable(corner)).toBe(true);
      }
    }
    const car = HANOI_VEHICLE_FOOTPRINTS.car!;
    expect(
      HANOI_WALK.sweepVehicle(
        { ...at(4, -2.5), yaw },
        { ...at(4, 4), yaw },
        car,
      ).hit,
    ).toBeNull();
    expect(isWalkable(toHanoiWorld(at(-4, 1.5)))).toBe(false);
  });

  it.each(["motorbike", "car"] as const)(
    "dẫn %s từ phố tới đúng cổng sát hạch",
    (vehicle) => {
      const center = LICENSE_CENTER_POI;
      const door = poiDoorAreas(center.code)![0]!;
      const approach = door.driveApproach!;
      const fromStreet = { x: approach.x + 3, y: approach.y - 3 };
      const route = findCityNavigationRoute(
        fromStreet,
        center.at,
        true,
        center.code,
      );
      const yaw = door.yaw + Math.PI;
      expect(CITY_MAP_POIS).toContain(center);
      expect(hanoiSurfaceAt(fromHanoiWorld(approach))).toBe("road");
      expect(route.slice(-2)).toEqual([approach, door.at]);
      expect(
        findCityNavigationRoute(approach, center.at, true, center.code),
      ).toEqual([approach, door.at]);
      expect(
        sweepHanoiVehicle({ ...approach, yaw }, { ...door.at, yaw }, vehicle)
          .hit,
      ).toBeNull();
      expect(
        hasReachedCityNavigationTarget(approach, center, true, route),
      ).toBe(false);
      expect(hasReachedCityNavigationTarget(door.at, center, true, route)).toBe(
        true,
      );
    },
  );

  it.each([
    ["A1", ["motorbike", "ebike"], "Cửa Hàng Xe Chú Bảy"],
    ["B", ["car"], "Showroom Ô Tô Anh Khoa"],
  ] as const)(
    "dẫn người thi hạng %s đến cửa hàng bán đúng xe",
    (license, vehicles, name) => {
      const poiCode = DRIVING_EXAM_SHOP_POI[license];
      expect(POIS.find((poi) => poi.code === poiCode)?.name).toBe(name);
      for (const code of vehicles)
        expect(DEFAULT_GAMEPLAY_CONFIG.vehicles[code]?.soldAt).toBe(poiCode);
    },
  );

  it("bản shipper đã publish trước S2-13 dùng mặc định PO đã chốt", () => {
    const { drivingExam: _drivingExam, ...previous } =
      DEFAULT_GAMEPLAY_CONFIG.shipper;
    const exam = ShipperSchema.parse(previous).drivingExam;
    expect(exam).toMatchObject({
      questionCount: 7,
      passScore: 6,
      questionCountB: 10,
      passScoreB: 8,
      feeXu: { A1: 100, B: 200 },
      retryCooldown: 60,
      practicalSeconds: 120,
    });
    expect(exam.questions).toBeUndefined();
  });

  it("đọc lại khóa courses đã publish với tọa độ phố", () => {
    const { shipper } = DEFAULT_GAMEPLAY_CONFIG;
    const course = shipper.drivingExam.courses.A1;
    const old = {
      checkpoints: [
        [22, 16],
        [20, 11],
        [15, 9],
        [10, 11],
        [8, 16],
        [10, 21],
        [15, 23],
        [20, 21],
        [22, 16],
        [24, 11],
        [29, 9],
        [34, 11],
        [36, 16],
        [34, 21],
        [29, 23],
        [24, 21],
        [22, 16],
      ].map(([x, y]) => ({ x: x!, y: y! })),
      checkpointRadiusM: 1.65,
      laneRadiusM: 2.15,
    };
    const legacy = {
      ...old,
      checkpoints: old.checkpoints.map(({ x, y }) => ({
        x: x + 257,
        y: y + 84,
      })),
    };
    const parsed = ShipperSchema.parse({
      ...shipper,
      drivingExam: { ...shipper.drivingExam, courses: { A1: legacy } },
    });
    expect(parsed.drivingExam.courses).toEqual(shipper.drivingExam.courses);
    const { retryCooldown, practicalSeconds } = shipper.drivingExam;
    const questions = [
      { text: "Câu cũ", options: ["A", "B"], critical: true, correct: 0 },
    ];
    const passScore = 1;
    const snapshot = { questions, passScore, retryCooldown, practicalSeconds };
    expect(
      DrivingExamSnapshotSchema.parse({ ...snapshot, course: legacy }).course,
    ).toEqual(old);
    expect(
      DrivingExamSnapshotSchema.parse({ ...snapshot, course }).course,
    ).toEqual(course);
  });

  it("lượt mới nâng sa hình Published mặc định, lượt đã trả phí giữ tuyến cũ", () => {
    const { shipper } = DEFAULT_GAMEPLAY_CONFIG;
    const { retryCooldown, practicalSeconds, courses } = shipper.drivingExam;
    const oldB = {
      checkpoints: [
        [14, 50],
        [19, 50],
        [23, 49],
        [27, 52],
        [30, 56],
        [34, 59],
        [38, 58],
        [41, 54],
      ].map(([x, y]) => ({ x: x!, y: y! })),
      checkpointRadiusM: 1.8,
      laneRadiusM: 2.8,
    };
    const published = (course: typeof oldB) =>
      ShipperSchema.parse({
        ...shipper,
        drivingExam: {
          ...shipper.drivingExam,
          courses: { A1: courses.A1, B: course },
        },
      }).drivingExam.courses.B;
    expect(published(oldB)).toEqual(courses.B);
    const custom = { ...oldB, laneRadiusM: 2.9 };
    expect(published(custom)).toEqual(custom);
    const questions = [
      { text: "Câu cũ", options: ["A", "B"], critical: true, correct: 0 },
    ];
    const passScore = 1;
    const snapshot = {
      questions,
      passScore,
      retryCooldown,
      practicalSeconds,
      course: oldB,
    };
    expect(DrivingExamSnapshotSchema.parse(snapshot).course).toEqual(oldB);
  });

  it.each([
    ["A1", "motorbike"],
    ["B", "car"],
  ] as const)(
    "sa hình %s không cắt vật cản với xe %s",
    (license, vehicle: VehicleCode) => {
      const course =
        DEFAULT_GAMEPLAY_CONFIG.shipper.drivingExam.courses[license];
      for (const point of course.checkpoints)
        expect(drivingGroundWalkable(point, vehicle)).toBe(true);
      expect(drivingGroundWalkable({ x: 0.5, y: 0.5 }, vehicle)).toBe(false);
    },
  );

  it("đi qua cửa chính, hành lang và cửa sân nhưng không đi xuyên tường sảnh", () => {
    const { code, arrival } = DRIVING_GROUND;
    for (let y = arrival.y; y >= DRIVING_LOBBY_EXIT.y; y -= 0.25)
      expect(interiorWalkable(code, { x: arrival.x, y })).toBe(true);
    expect(interiorWalkable(code, DRIVING_CHECK_IN)).toBe(true);
    expect(interiorWalkable(code, DRIVING_STATIONS.A1.theory)).toBe(true);
    expect(interiorWalkable(code, DRIVING_STATIONS.B.theory)).toBe(true);
    expect(interiorWalkable(code, { x: 145, y: 122 })).toBe(false);
  });

  it("chặn quầy, bàn và ghế phụ nhưng vẫn tới được ghế thi hai hạng", () => {
    const walk = (x: number, y: number) =>
      interiorWalkable(DRIVING_GROUND.code, { x, y });
    expect(walk(156.5, 127.6)).toBe(false);
    for (const { theory } of Object.values(DRIVING_STATIONS)) {
      expect(walk(theory.x, theory.y - 1.55)).toBe(false);
      for (const side of [-1, 1]) {
        for (const row of [-1, 1]) {
          const x = theory.x + side * 3.35;
          const y = theory.y + row * 1.48;
          expect(walk(x, y - 0.35)).toBe(false);
          expect(walk(x, y + 0.47)).toBe(false);
        }
      }
      for (let i = 0; i <= 70; i++)
        expect(walk(theory.x, theory.y + i / 10)).toBe(true);
    }
  });

  it("chặn ghế chờ nhưng chừa chân để ngồi ở sảnh và các sân", () => {
    for (const [code, x, y] of [
      [DRIVING_GROUND.code, 157.7, 114.7],
      [DRIVING_GROUND.code, 166.3, 114.7],
      [DRIVING_YARDS.A1.code, 117, 82.3],
      [DRIVING_YARDS.B.code, 195, 103.3],
      [DRIVING_FORMER_B.code, 195, 103.3],
    ] as const) {
      expect(interiorWalkable(code, { x, y })).toBe(false);
      expect(interiorWalkable(code, { x, y: y + 0.5 })).toBe(true);
    }
  });

  it("sân B mới dùng ngã tư ở giữa và giữ collision sân B trước cho lượt cũ", () => {
    expect(
      drivingGroundWalkable({ x: 218, y: 56 }, "car", DRIVING_YARDS.B.code),
    ).toBe(true);
    expect(
      drivingGroundWalkable({ x: 195, y: 35 }, "car", DRIVING_YARDS.B.code),
    ).toBe(false);
    expect(
      drivingGroundWalkable({ x: 195, y: 35 }, "car", DRIVING_FORMER_B.code),
    ).toBe(true);
    const parking = DRIVING_STATIONS.B.return;
    const finish =
      DEFAULT_GAMEPLAY_CONFIG.shipper.drivingExam.courses.B.checkpoints.at(-1)!;
    expect(DRIVING_B_EXIT_ROAD[0]).toEqual([finish.x, finish.y]);
    const start =
      DEFAULT_GAMEPLAY_CONFIG.shipper.drivingExam.courses.B.checkpoints[0]!;
    const beforeStart = DRIVING_B_EXIT_ROAD.at(-2)!;
    expect(beforeStart[0]).toBeLessThan(start.x);
    expect(beforeStart[1]).toBeLessThan(start.y);
    expect(parking.x + parking.r).toBeLessThan(
      DRIVING_STATIONS.B.pickup.x - DRIVING_STATIONS.B.pickup.r,
    );
    for (const [[x, y], [tx, ty]] of DRIVING_B_EXIT_ROAD.slice(1).map(
      (point, i) => [DRIVING_B_EXIT_ROAD[i]!, point] as const,
    )) {
      for (let t = 0; t <= 1; t += 0.05)
        expect(
          drivingGroundWalkable(
            { x: x + (tx - x) * t, y: y + (ty - y) * t },
            "car",
            DRIVING_YARDS.B.code,
          ),
        ).toBe(true);
    }
    expect(interiorWalkable(DRIVING_YARDS.B.code, { x: 184, y: 104.5 })).toBe(
      true,
    );
  });

  it("từ chối tuyến Published có làn chạy qua bồn cây dù các cọc nằm ngoài", () => {
    const { shipper } = DEFAULT_GAMEPLAY_CONFIG;
    const parsed = ShipperSchema.safeParse({
      ...shipper,
      drivingExam: {
        ...shipper.drivingExam,
        courses: {
          B: {
            checkpoints: [
              { x: 182, y: 66 },
              { x: 208, y: 66 },
              { x: 210, y: 73 },
            ],
            laneRadiusM: 2.8,
            checkpointRadiusM: 1.6,
          },
        },
      },
    });
    expect(parsed.success).toBe(false);
  });
});

it("dốc B lên 10% qua 6 m, đỉnh bằng và xuống lại mặt đường trong tổng 15 m", () => {
  const { x, y, length, climb, grade, halfWidth } = DRIVING_B_RAMP;
  const foot = x - length / 2;
  expect(drivingRampHeight(foot, y)).toBe(0);
  expect(drivingRampHeight(foot + 1, y)).toBeCloseTo(grade);
  expect(drivingRampHeight(foot + climb, y)).toBeCloseTo(1.5);
  expect(drivingRampHeight(x, y)).toBeCloseTo(1.5);
  expect(drivingRampHeight(x + length / 2, y)).toBe(0);
  expect(drivingRampHeight(x, y + halfWidth + 0.01)).toBe(0);
});

it("mỗi map chỉ dùng vùng di chuyển của chính nó", () => {
  const codes = [
    DRIVING_GROUND.code,
    DRIVING_YARDS.A1.code,
    DRIVING_YARDS.B.code,
  ];
  const arrivals = [
    DRIVING_GROUND.arrival,
    DRIVING_YARDS.A1.spawn,
    DRIVING_YARDS.B.spawn,
  ];
  for (const [roomIndex, code] of codes.entries()) {
    for (const [spawnIndex, point] of arrivals.entries()) {
      expect(interiorWalkable(code, point)).toBe(roomIndex === spawnIndex);
    }
  }
});
