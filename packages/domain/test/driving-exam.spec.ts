import { describe, expect, it } from "vitest";
import { DRIVING_THEORY_RESULT } from "@avoria/contracts";
import { DEFAULT_GAMEPLAY_CONFIG, type DrivingCourse } from "@avoria/game-config";
import {
  drivingExamStart,
  drivingGrader,
  gradeDrivingTheory,
  type DrivingPoint,
} from "../src/driving-exam";

/** Chạy cả chuỗi vị trí qua bộ chấm; hết chuỗi mà quá hạn thì tính là hết giờ. */
function grade(points: readonly DrivingPoint[], course: DrivingCourse, deadline: number, now = 0) {
  const step = drivingGrader(course, deadline);
  let graded = points.map((point) => step(point)).at(-1)!;
  if (now > deadline) graded = step({ ...points.at(-1)!, at: now });
  return graded;
}


const questions = [
  { correct: 0, critical: true },
  { correct: 1, critical: false },
  { correct: 2, critical: false },
  { correct: 0, critical: false },
  { correct: 1, critical: false },
];

describe("sát hạch bằng lái", () => {
  it("đạt điểm sàn nhưng sai câu điểm liệt vẫn trượt", () => {
    expect(gradeDrivingTheory(questions, [1, 1, 2, 0, 1], 4)).toBe(
      DRIVING_THEORY_RESULT.CRITICAL,
    );
    expect(gradeDrivingTheory(questions, [0, 0, 2, 0, 1], 4)).toBe(
      DRIVING_THEORY_RESULT.PASSED,
    );
    expect(gradeDrivingTheory(questions, [0, 0, 1, 0, 1], 4)).toBe(
      DRIVING_THEORY_RESULT.SCORE,
    );
    expect(gradeDrivingTheory(questions, [0, 1, 2, 0], 4)).toBe(
      DRIVING_THEORY_RESULT.SCORE,
    );
  });

  it("chặn thi lại trước hạn, khi đã có bằng hoặc khi có lượt đang thi", () => {
    const result = { active: false, licensed: false, retryAt: 300 };
    expect(drivingExamStart(result, 299)).toBe("cooldown");
    expect(drivingExamStart(result, 300)).toBe("charge");
    expect(drivingExamStart({ ...result, active: true }, 300)).toBe("active");
    expect(drivingExamStart({ ...result, licensed: true }, 300)).toBe(
      "licensed",
    );
  });

  const course = {
    checkpoints: [
      { x: 0, y: 0 },
      { x: 8, y: 0 },
      { x: 8, y: 8 },
    ],
    checkpointRadiusM: 1,
    laneRadiusM: 2,
  };
  const at = (time: number, x: number, y: number) => ({ at: time, x, y });
  const start = at(200, 0, 0);
  const turn = at(700, 8, 0);
  const finish = at(1200, 8, 8);

  it("đậu khi qua các cọc theo thứ tự", () => {
    expect(grade([start, turn, finish], course, 2000)).toEqual({
      result: "passed",
      next: 3,
      faults: [],
    });
  });

  it("đi sát mép làn, không chạm vòng đích, vẫn tính là đã qua cọc", () => {
    const straight = { ...course, checkpoints: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 16, y: 0 }] };
    const edge = [0, 4, 7.9, 8.2, 12, 15.9].map((x, i) => at(i * 100, x, 1.6));
    expect(grade([...edge, at(900, 16, 0)], straight, 2000)).toMatchObject({
      result: "passed",
      faults: [],
    });
  });

  it("ra vạch chỉ trừ điểm một lần rồi chạy tiếp, quay lại làn là đi tiếp được", () => {
    const wobble = [at(300, 3, 0), at(400, 4, 2.1), at(500, 5, 1.9), at(550, 5, 2.1), at(600, 6, 0)];
    expect(grade([start, ...wobble, turn, finish], course, 2000)).toEqual({
      result: "passed",
      next: 3,
      faults: ["off_course"],
    });
  });

  it("chỉ trượt khi còn dưới 80 điểm", () => {
    const exits = (count: number) =>
      Array.from({ length: count }, (_, i) => [
        at(300 + i * 40, 3, 0),
        at(320 + i * 40, 3, 5),
      ]).flat();
    expect(grade([start, ...exits(4)], course, 2000).result).toBe("running");
    expect(grade([start, ...exits(5), turn], course, 2000)).toMatchObject({
      result: "score",
      next: 1,
    });
  });

  it("tải lại trang thì chạy tiếp từ cọc và số lỗi đã lưu, không trừ điểm khi đang ở ngoài làn", () => {
    const step = drivingGrader(course, 2000, { next: 2, faults: ["off_course"] });
    expect(step(at(300, 20, 20))).toMatchObject({ result: "running", next: 2, faults: ["off_course"] });
    expect(step(at(400, 8, 4)).faults).toHaveLength(1);
    expect(step(finish).result).toBe("passed");
  });

  it("hết giờ trước khi tới đích thì trượt, đã về đích thì giữ kết quả", () => {
    expect(grade([start, turn, at(2100, 8, 8)], course, 2000).result).toBe("timeout");
    expect(grade([start, turn, finish], course, 2000, 2200).result).toBe("passed");
    expect(grade([start, turn], course, 2000)).toMatchObject({ result: "running", next: 2 });
  });

  it.each(Object.entries(DEFAULT_GAMEPLAY_CONFIG.shipper.drivingExam.courses))(
    "sa hình %s: lướt thẳng qua mọi cọc",
    (license, course) => {
      const points = course.checkpoints.map((p, i) => at(500 * i, p.x, p.y));
      const graded = grade(points, course, 1e6);
      // Sân B bắt dừng, đỗ và lùi nên lướt qua hết là mất điểm; sân A1 chỉ cần bám cọc.
      if (course.layout && license === "B")
        expect(graded.faults).toContain("no_stop");
      else expect(graded).toMatchObject({ result: "passed", faults: [] });
    },
  );
});
