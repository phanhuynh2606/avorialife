import { expect, it } from "vitest";
import {
  DRIVING_LICENSE,
  DRIVING_YARDS,
  EXAM_VEHICLES,
  drivingGroundWalkable,
} from "@avoria/game-config";
import { gradeDrivingPractice } from "@avoria/domain";
import {
  hillStart,
  drillStages,
  drillRoute,
} from "../src/components/play/drill-route";

it("only stalls on a second stop after restarting uphill", () => {
  const stall = hillStart();
  expect(stall(216, 0)).toBe(false);
  expect(stall(216, 1200)).toBe(false);
  expect(stall(217, 1400)).toBe(false);
  expect(stall(217, 2500)).toBe(true);
  expect(stall(224, 3800)).toBe(false);
});

for (const license of Object.values(DRIVING_LICENSE)) {
  it.each(drillStages(license))(
    `starts ${license} $kind in the yard and detects a lane exit and timeout`,
    ({ kind }) => {
      const { course, spawn, first, full } = drillRoute({
        license,
        kind,
        seconds: 120,
      });
      expect(
        drivingGroundWalkable(
          spawn,
          EXAM_VEHICLES[license],
          DRIVING_YARDS[license].code,
        ),
      ).toBe(true);
      expect(course.checkpoints.length).toBeGreaterThan(1);
      expect(course.checkpoints[1]).toEqual(full.checkpoints[first + 1]);
      const exam = { course, start: 0, deadline: 1000, cityVisit: "test" };
      const sample = {
        ...spawn,
        yaw: spawn.vehicleYaw,
        at: 0,
        cityVisit: "test",
        correctVehicle: true,
        trail: [],
      };
      expect(gradeDrivingPractice([sample], exam, 0).result).toBe("running");
      expect(
        gradeDrivingPractice([{ ...sample, x: 0, y: 0 }], exam, 0).result,
      ).toBe("off_course");
      expect(gradeDrivingPractice([sample], exam, 1000).result).toBe("timeout");
    },
  );
}
