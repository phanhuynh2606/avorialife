import { describe, expect, it } from "vitest";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  DRIVING_STAGE,
  drivingA1Barriers,
  RIDE_HANDLING,
  drivingGroundWalkable,
  type DrivingCourse,
  type DrivingLicense,
  type Point,
  type VehicleCode,
} from "@avoria/game-config";
import {
  gradeDrivingPractice,
  type DrivingTraceSample,
} from "../src/driving-exam";

const EXAM = DEFAULT_GAMEPLAY_CONFIG.shipper.drivingExam;
const VISIT = "driving-course-sim";

function driveCourse(
  course: DrivingCourse,
  vehicle: VehicleCode,
  speed: number,
) {
  const { speed: max, kind } = DEFAULT_GAMEPLAY_CONFIG.vehicles[vehicle];
  const car = kind === "car";
  expect(speed).toBeLessThan(max);
  const steer = RIDE_HANDLING.turnRate[car ? "car" : "twoWheels"];
  // Cùng giới hạn quay theo tốc độ như driveInput, giữ thêm 25% hành trình vô-lăng để sửa hướng.
  const radius =
    (speed * (1 + (speed / RIDE_HANDLING.steerFalloffSpeed) ** 2)) /
    (0.75 * steer * Math.min(1, speed / 3));
  const accel = max / (car ? 2.4 : 1.6);
  const samples: DrivingTraceSample[] = [];
  let at = 0;
  let pos = course.checkpoints[0]!;
  const append = (point: Point, ms: number) => {
    at += ms;
    expect(drivingGroundWalkable(point, vehicle), JSON.stringify(point)).toBe(
      true,
    );
    samples.push({
      ...point,
      at,
      cityVisit: VISIT,
      correctVehicle: true,
      trail: [],
    });
    pos = point;
  };
  const wait = (ms: number) => {
    const count = Math.ceil(ms / 90);
    for (let i = 0; i < count; i++) append(pos, ms / count);
  };
  const stretch = (
    point: Point,
    velocity = speed,
    stopping = false,
    departing = false,
  ) => {
    const start = pos;
    const length = Math.hypot(point.x - start.x, point.y - start.y);
    const count = Math.max(1, Math.ceil(length / 0.15));
    for (let i = 1; i <= count; i++) {
      const distance = (length * (i - 0.5)) / count;
      const climb = car && velocity === speed ? 7 : velocity;
      const sampleSpeed = Math.min(
        climb,
        Math.sqrt((departing ? 0 : velocity ** 2) + 2 * accel * distance),
        Math.sqrt(
          (stopping ? 0 : velocity ** 2) + 5 * accel * (length - distance),
        ),
      );
      append(
        {
          x: start.x + ((point.x - start.x) * i) / count,
          y: start.y + ((point.y - start.y) * i) / count,
        },
        (length * 1000) / (count * sampleSpeed),
      );
    }
  };

  let departing = true;
  let backing = false;
  for (let i = 1; i < course.checkpoints.length - 1; i++) {
    const p = course.checkpoints[i]!;
    const before = course.checkpoints[i - 1]!;
    const next = course.checkpoints[i + 1]!;
    const a = Math.hypot(p.x - before.x, p.y - before.y);
    const b = Math.hypot(next.x - p.x, next.y - p.y);
    const ux = (p.x - before.x) / a,
      uy = (p.y - before.y) / a;
    const vx = (next.x - p.x) / b,
      vy = (next.y - p.y) / b;
    const dot = ux * vx + uy * vy;
    const turn = Math.atan2(ux * vy - uy * vx, dot);
    const stage = course.stages?.find(({ at: step }) => step === i)?.kind;
    const reversing = dot < -0.999;
    if (reversing || Math.abs(turn) < 0.001) {
      const stop =
        reversing ||
        stage === DRIVING_STAGE.CROSSWALK ||
        stage === DRIVING_STAGE.SLOPE ||
        stage === DRIVING_STAGE.RAILWAY;
      stretch(
        p,
        backing ? Math.min(speed, max * 0.22) : speed,
        stop,
        departing,
      );
      if (stop) wait(1000);
      departing = stop;
      if (reversing) backing = !backing;
      continue;
    }

    const tangent = radius * Math.tan(Math.abs(turn) / 2);
    expect(tangent, `cọc ${i} (${p.x}, ${p.y})`).toBeLessThan(
      Math.min(a, b) / 2,
    );
    const entry = { x: p.x - ux * tangent, y: p.y - uy * tangent };
    const center = {
      x: entry.x - uy * radius * Math.sign(turn),
      y: entry.y + ux * radius * Math.sign(turn),
    };
    stretch(entry, speed, false, departing);
    departing = false;
    backing = false;
    const angle = Math.atan2(entry.y - center.y, entry.x - center.x);
    const count = Math.ceil((radius * Math.abs(turn)) / 0.15);
    for (let j = 1; j <= count; j++) {
      const theta = angle + (turn * j) / count;
      append(
        {
          x: center.x + radius * Math.cos(theta),
          y: center.y + radius * Math.sin(theta),
        },
        (radius * Math.abs(turn) * 1000) / (count * speed),
      );
    }
  }
  stretch(course.checkpoints.at(-1)!, speed, true, departing);
  return { samples, at };
}

describe("lái hết sa hình với giới hạn quay và tốc độ của xe", () => {
  it.each([
    ["A1", "motorbike", 3.3, 4],
    ["B", "car", 3.7, 11],
  ] as const)(
    "%s đạt mọi cọc trước 70%% thời hạn",
    (license: DrivingLicense, vehicle: VehicleCode, speed, stages) => {
      const course = EXAM.courses[license];
      expect(course.stages).toHaveLength(stages);
      const seconds =
        license === "B" ? EXAM.practicalSecondsB : EXAM.practicalSeconds;
      const { samples, at } = driveCourse(course, vehicle, speed);
      expect(at).toBeLessThanOrEqual(seconds * 700);
      expect(
        gradeDrivingPractice(
          samples,
          {
            course,
            start: 0,
            deadline: seconds * 1000,
            cityVisit: VISIT,
          },
          at,
        ),
      ).toEqual({ result: "passed", next: course.checkpoints.length });
      console.info(
        `${license}: ${(at / 1000).toFixed(1)} giây trên ${seconds} giây`,
      );
    },
  );
});

it("sân A1 bắt lỗi chạy thẳng qua vạch cản", () => {
  const course = EXAM.courses.A1;
  const { samples, at } = driveCourse(course, "motorbike", 3.3);
  const slalom = course.stages!.find(
    ({ kind }) => kind === DRIVING_STAGE.SLALOM,
  )!;
  const barrier = drivingA1Barriers(course, slalom.at)[0]!;
  const cutAcross = samples.map((sample) =>
    Math.abs(sample.x - barrier.x) < 0.2 && Math.abs(sample.y - barrier.y) < 1.5
      ? { ...sample, y: barrier.y }
      : sample,
  );
  expect(
    gradeDrivingPractice(
      cutAcross,
      {
        course,
        start: 0,
        deadline: EXAM.practicalSeconds * 1000,
        cityVisit: VISIT,
      },
      at,
    ).result,
  ).toBe("off_course");
});
