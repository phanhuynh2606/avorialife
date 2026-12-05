import { describe, expect, it } from "vitest";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  ShipperSchema,
  LICENSE_CENTER_POI,
  drivingGroundWalkable,
  type VehicleCode,
} from "../src";

describe("config trung tâm sát hạch", () => {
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
