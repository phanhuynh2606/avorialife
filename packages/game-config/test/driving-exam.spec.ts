import { describe, expect, it } from "vitest";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  DRIVING_EXAM_SHOP_POI,
  POIS,
  ShipperSchema,
  LICENSE_CENTER_POI,
  drivingGroundWalkable,
  hanoiSurfaceAt,
  isNearPoi,
  nearestCityPoi,
  toHanoiWorld,
  type VehicleCode,
} from "../src";

describe("config trung tâm sát hạch", () => {
  it("giữ vạch và phím E trong quảng trường, ngoài phần đường xe chạy", () => {
    const { at, code } = LICENSE_CENTER_POI;
    expect(nearestCityPoi(at)?.code).toBe(code);
    expect(isNearPoi(at, code)).toBe(true);

    const road = { x: 60, y: -400 };
    expect(hanoiSurfaceAt(road)).toBe("road");
    expect(isNearPoi(toHanoiWorld(road), code)).toBe(false);
    expect(nearestCityPoi(toHanoiWorld(road))?.code).not.toBe(code);
  });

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
      questionCount: 5,
      passScore: 4,
      feeXu: { A1: 100, B: 200 },
      retryCooldown: 60,
      practicalSeconds: 120,
    });
    expect(exam.questions.filter((question) => question.critical)).toHaveLength(
      1,
    );
  });

  it("đọc lại khóa courses đã publish với tọa độ phố", () => {
    const { shipper } = DEFAULT_GAMEPLAY_CONFIG;
    const course = shipper.drivingExam.courses.A1;
    const legacy = {
      ...course,
      checkpoints: course.checkpoints.map(({ x, y }) => ({
        x: x + LICENSE_CENTER_POI.at.x - 8,
        y: y + LICENSE_CENTER_POI.at.y - 32,
      })),
    };
    const parsed = ShipperSchema.parse({
      ...shipper,
      drivingExam: { ...shipper.drivingExam, courses: { A1: legacy } },
    });
    expect(parsed.drivingExam.courses).toEqual(shipper.drivingExam.courses);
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
});
