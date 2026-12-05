import { describe, expect, it } from "vitest";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  ShipperSchema,
  sweepHanoiVehicle,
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

  it.each([
    ["A1", "motorbike"],
    ["B", "car"],
  ] as const)(
    "sa hình %s không cắt vật cản với xe %s",
    (license, vehicle: VehicleCode) => {
      const course =
        DEFAULT_GAMEPLAY_CONFIG.shipper.drivingExam.courses[license];
      let previousYaw: number | undefined;
      for (let i = 1; i < course.checkpoints.length; i++) {
        const from = course.checkpoints[i - 1]!;
        const to = course.checkpoints[i]!;
        const yaw = Math.atan2(to.x - from.x, to.y - from.y);
        const turn = sweepHanoiVehicle(
          { ...from, yaw: previousYaw ?? yaw },
          { ...from, yaw },
          vehicle,
        );
        const move = sweepHanoiVehicle(
          { ...from, yaw },
          { ...to, yaw },
          vehicle,
        );
        expect(turn.hit, `vướng khi đổi hướng tại cọc ${i}`).toBeNull();
        expect(move.hit, `vướng đoạn ${i} đến ${i + 1}`).toBeNull();
        previousYaw = yaw;
      }
    },
  );
});
