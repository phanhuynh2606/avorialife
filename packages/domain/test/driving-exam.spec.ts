import { describe, expect, it } from "vitest";
import { DRIVING_THEORY_RESULT } from "@avoria/contracts";
import { DEFAULT_GAMEPLAY_CONFIG } from "@avoria/game-config";
import {
  drivingExamStart,
  gradeDrivingPractice,
  gradeDrivingTheory,
} from "../src/driving-exam";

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
  const exam = { course, start: 100, deadline: 2000, cityVisit: "visit" };
  const sample = (at: number, x: number, y: number) => ({
    at,
    x,
    y,
    cityVisit: "visit",
    correctVehicle: true,
    trail: [],
  });
  const start = sample(200, 0, 0);
  const turn = sample(700, 8, 0);
  const finish = sample(1200, 8, 8);

  it("chấm tiếp từ cọc xuất phát đã xác nhận khi mẫu đầu nằm trên đoạn kế tiếp", () => {
    expect(
      gradeDrivingPractice([sample(300, 3, 0), turn, finish], exam, 1200),
    ).toMatchObject({ result: "passed", next: 3 });
  });

  it.each(Object.entries(DEFAULT_GAMEPLAY_CONFIG.shipper.drivingExam.courses))(
    "chấm đậu sa hình %s theo tọa độ bãi",
    (_license, course) => {
      const samples = course.checkpoints.map((p, index) =>
        sample(100 + 500 * index, p.x, p.y),
      );
      const deadline = samples.at(-1)!.at;
      // Sân B mới bắt dừng trước vạch nên lướt qua cọc là trượt ngay bài 2.
      expect(
        gradeDrivingPractice(samples, { ...exam, course, deadline }, deadline),
      ).toMatchObject(
        course.layout && _license === "B"
          ? { result: "no_stop", next: 1 }
          : { result: "passed", next: course.checkpoints.length },
      );
    },
  );

  it("đậu khi đi qua các cọc theo thứ tự, kể cả khi qua cọc giữa hai lần ghi", () => {
    expect(
      gradeDrivingPractice([start, turn, finish], exam, 1200),
    ).toMatchObject({ result: "passed", next: 3 });
    expect(
      gradeDrivingPractice(
        [start, { ...turn, y: 1.5, trail: [turn] }, finish],
        exam,
        1200,
      ),
    ).toMatchObject({ result: "passed" });
  });

  it("trượt nếu bỏ cọc, vượt vạch giữa hai mẫu, đổi xe hoặc đổi phiên phố", () => {
    expect(gradeDrivingPractice([start, finish], exam, 1200)).toMatchObject({
      result: "off_course",
    });
    expect(
      gradeDrivingPractice(
        [start, { ...turn, trail: [sample(550, 4, 3)] }, finish],
        exam,
        1200,
      ),
    ).toMatchObject({ result: "off_course" });
    expect(
      gradeDrivingPractice(
        [start, { ...turn, correctVehicle: false }],
        exam,
        700,
      ),
    ).toMatchObject({ result: "interrupted" });
    expect(
      gradeDrivingPractice([start, { ...turn, cityVisit: "other" }], exam, 700),
    ).toMatchObject({ result: "interrupted" });
  });

  it("trượt nếu hết giờ trước khi đến đích và giữ kết quả đã về đích đúng giờ", () => {
    expect(
      gradeDrivingPractice([start, turn, { ...finish, at: 2100 }], exam, 2200),
    ).toMatchObject({ result: "timeout" });
    expect(
      gradeDrivingPractice([start, turn, finish], exam, 2200),
    ).toMatchObject({ result: "passed" });
    expect(gradeDrivingPractice([start, turn], exam, 800)).toMatchObject({
      result: "running",
      next: 2,
    });
  });
});
