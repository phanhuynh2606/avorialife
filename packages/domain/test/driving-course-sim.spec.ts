import { describe, expect, it } from "vitest";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  DRIVING_B_RULES,
  DRIVING_SIGNAL_LAMP,
  DRIVING_STAGE,
  drivingParkingBays,
  drivingSignalLamp,
  drivingStopLines,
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

type Hold = (at: number) => number;

// Tuyến lái theo luật từng bài: chèn điểm dừng trước vạch, giữ xe trong ô, chờ đèn xanh.
type Skip = "stop" | "signal" | "park";

function lawfulRoute(course: DrivingCourse, deadline: number, skip?: Skip) {
  const rules = DRIVING_B_RULES;
  const brief: Hold = () => rules.stopMs + 300;
  const lamp = (t: number) => drivingSignalLamp(t - deadline);
  const onset = (at: number, color: number) => {
    let wait = 0;
    while (!(lamp(at + wait) === color && lamp(at + wait - 100) !== color))
      wait += 100;
    return wait;
  };
  const red: Hold = (at) => onset(at, DRIVING_SIGNAL_LAMP.RED);
  const green: Hold = (at) => {
    if (lamp(at) === DRIVING_SIGNAL_LAMP.GREEN) {
      let left = 0;
      while (lamp(at + left) === DRIVING_SIGNAL_LAMP.GREEN) left += 100;
      if (left >= 5000) return 0;
    }
    return onset(at, DRIVING_SIGNAL_LAMP.GREEN);
  };
  const inserted = new Map<number, Point>();
  const flagged = new Map<number, Hold>();
  for (const line of drivingStopLines(course)) {
    if (line.kind === DRIVING_STAGE.SIGNAL) {
      flagged.set(line.at - 1, skip === "signal" ? red : green);
      continue;
    }
    if (skip === "stop") continue;
    const back = rules.noseM + 1;
    inserted.set(line.at, {
      x: line.x - line.dir.x * back,
      y: line.y - line.dir.y * back,
    });
  }
  for (const bay of skip === "park" ? [] : drivingParkingBays(course)) {
    flagged.set(bay.at, brief);
  }
  const points: Point[] = [];
  const holds = new Map<number, Hold>();
  course.checkpoints.forEach((point, i) => {
    const stop = inserted.get(i);
    if (stop) {
      holds.set(points.length, brief);
      points.push(stop);
    }
    const hold = flagged.get(i);
    if (hold) holds.set(points.length, hold);
    points.push(point);
  });
  return { points, holds };
}

function driveCourse(
  course: DrivingCourse,
  vehicle: VehicleCode,
  speed: number,
  deadline = Infinity,
  lawful = true,
  { skip, climb: straight = 7 }: { skip?: Skip; climb?: number } = {},
) {
  const { speed: max, kind } = DEFAULT_GAMEPLAY_CONFIG.vehicles[vehicle];
  const car = kind === "car";
  expect(speed).toBeLessThan(max);
  const steer = RIDE_HANDLING.turnRate[car ? "car" : "twoWheels"];
  // Cùng giới hạn quay theo tốc độ như driveInput, giữ thêm 25% hành trình vô-lăng để sửa hướng.
  const radiusAt = (v: number) =>
    (v * (1 + (v / RIDE_HANDLING.steerFalloffSpeed) ** 2)) /
    (0.75 * steer * Math.min(1, v / 3));
  // Góc cua có điểm dừng thì ôm cua chậm như người lái vừa nhả phanh.
  const holdSpeed = Math.min(speed, 2.5);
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
      yaw: Math.atan2(
        (point.x - pos.x) * (backing ? -1 : 1),
        (point.y - pos.y) * (backing ? -1 : 1),
      ),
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
      const climb = car && velocity === speed ? straight : velocity;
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

  const route = lawful
    ? lawfulRoute(course, deadline, skip)
    : { points: [...course.checkpoints], holds: new Map<number, Hold>() };
  const path = route.points;
  let departing = true;
  let backing = false;
  for (let i = 1; i < path.length - 1; i++) {
    const p = path[i]!;
    const before = path[i - 1]!;
    const next = path[i + 1]!;
    const a = Math.hypot(p.x - before.x, p.y - before.y);
    const b = Math.hypot(next.x - p.x, next.y - p.y);
    const ux = (p.x - before.x) / a,
      uy = (p.y - before.y) / a;
    const vx = (next.x - p.x) / b,
      vy = (next.y - p.y) / b;
    const dot = ux * vx + uy * vy;
    const turn = Math.atan2(ux * vy - uy * vx, dot);
    const hold = route.holds.get(i);
    const reversing = dot < -0.999;
    if (reversing || Math.abs(turn) < 0.001) {
      const stop = reversing || !!hold;
      stretch(
        p,
        backing ? Math.min(speed, max * 0.22) : speed,
        stop,
        departing,
      );
      if (stop) wait(Math.max(hold?.(at) ?? 0, reversing ? 1000 : 0));
      departing = stop;
      if (reversing) backing = !backing;
      continue;
    }

    const turnSpeed = hold ? holdSpeed : speed;
    const radius = radiusAt(turnSpeed);
    const tangent = radius * Math.tan(Math.abs(turn) / 2);
    expect(tangent, `cọc ${i} (${p.x}, ${p.y})`).toBeLessThan(
      Math.min(a, b) / 2,
    );
    const entry = { x: p.x - ux * tangent, y: p.y - uy * tangent };
    const center = {
      x: entry.x - uy * radius * Math.sign(turn),
      y: entry.y + ux * radius * Math.sign(turn),
    };
    stretch(entry, speed, !!hold, departing);
    if (hold) wait(hold(at));
    departing = false;
    const angle = Math.atan2(entry.y - center.y, entry.x - center.x);
    const count = Math.ceil((radius * Math.abs(turn)) / 0.15);
    for (let j = 1; j <= count; j++) {
      const theta = angle + (turn * j) / count;
      append(
        {
          x: center.x + radius * Math.cos(theta),
          y: center.y + radius * Math.sin(theta),
        },
        (radius * Math.abs(turn) * 1000) / (count * turnSpeed),
      );
    }
  }
  stretch(path.at(-1)!, speed, true, departing);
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
      const { samples, at } = driveCourse(
        course,
        vehicle,
        speed,
        seconds * 1000,
      );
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

it.each([
  ["không dừng trước vạch", { skip: "stop" }, "no_stop"],
  ["vượt đèn đỏ", { skip: "signal" }, "red_light"],
  ["không dừng trong ô đỗ", { skip: "park" }, "no_park"],
  ["chạy dưới 20 km/h ở bài tăng tốc", { climb: 4.5 }, "too_slow"],
] as const)("sân B trượt khi %s", (_name, options, result) => {
  const course = EXAM.courses.B;
  const deadline = EXAM.practicalSecondsB * 1000;
  const { samples, at } = driveCourse(
    course,
    "car",
    3.7,
    deadline,
    true,
    options,
  );
  expect(
    gradeDrivingPractice(
      samples,
      { course, start: 0, deadline, cityVisit: VISIT },
      at,
    ).result,
  ).toBe(result);
});

it.each([
  ["tiến vào chuồng", "no_reverse"],
  ["thiếu hướng xe", "update_required"],
  ["tụt dốc", "rollback"],
  ["lệch vệt bánh phải", "wheel_track"],
] as const)("sân B phát hiện %s", (_, result) => {
  const course = EXAM.courses.B;
  const deadline = EXAM.practicalSecondsB * 1000;
  const { samples, at } = driveCourse(course, "car", 3.7, deadline);
  for (const sample of samples) {
    if (result === "update_required") delete sample.yaw;
    if (result === "no_reverse")
      sample.yaw = Math.atan2(-Math.sin(sample.yaw!), -Math.cos(sample.yaw!));
    if (
      result === "rollback" &&
      sample.x > 212 &&
      sample.x < 213 &&
      sample.y === 98
    )
      sample.x -= 1;
    if (
      result === "wheel_track" &&
      sample.x > 245 &&
      sample.x < 247 &&
      sample.y === 78
    )
      sample.y += 0.6;
  }
  expect(
    gradeDrivingPractice(
      samples,
      { course, start: 0, deadline, cityVisit: VISIT },
      at,
    ).result,
  ).toBe(result);
});

it("ôm cua sát phía trong mà không ra vạch thì vẫn tính đã qua vòng ở góc", () => {
  const { checkpoints, checkpointRadiusM, laneRadiusM } = EXAM.courses.B;
  // Tâm xe lệch 1,55 m về phía trong ở cả hai làn: thân xe vừa sát góc bó vỉa, ngoài vòng 1,8 m.
  for (const [before, corner, after] of [
    [4, 5, 6],
    [6, 7, 8],
    [8, 9, 10],
    [19, 20, 21],
    [26, 27, 28],
  ].map((ids) => ids.map((i) => checkpoints[i]!) as [Point, Point, Point])) {
    const inX = Math.sign(after.x - corner.x || before.x - corner.x);
    const inY = Math.sign(after.y - corner.y || before.y - corner.y);
    const apex = { x: corner.x + inX * 1.55, y: corner.y + inY * 1.55 };
    const samples = [before, apex, after].flatMap((to, i, all) => {
      const from = all[i - 1] ?? to;
      return Array.from({ length: 40 }, (_, k) => ({
        x: from.x + ((to.x - from.x) * (k + 1)) / 40,
        y: from.y + ((to.y - from.y) * (k + 1)) / 40,
        at: (i * 40 + k) * 100,
        cityVisit: VISIT,
        correctVehicle: true,
        trail: [],
      }));
    });
    const course = { checkpoints: [before, corner, after], checkpointRadiusM, laneRadiusM };
    expect(
      gradeDrivingPractice(samples, { course, start: 0, deadline: 1e6, cityVisit: VISIT }, 20_000),
    ).toEqual({ result: "passed", next: 3 });
  }
});
