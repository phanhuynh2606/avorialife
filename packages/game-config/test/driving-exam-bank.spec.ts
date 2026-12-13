import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { DrivingExamConfigSchema } from "../src/driving-exam";
import { drawDrivingTheory } from "../src/driving-theory";
import questions from "../src/driving-exam/questions.json";

it("giữ đúng bộ câu hỏi A1/B, đáp án và ảnh theo mã câu", () => {
  expect(questions).toHaveLength(100);
  expect(new Set(questions.map((q) => q.id)).size).toBe(100);
  const a1 = questions.filter((q) => q.licenseClasses.includes("A1"));
  expect(a1).toHaveLength(60);
  expect(a1.filter((q) => q.critical)).toHaveLength(9);
  expect(questions.filter((q) => q.critical)).toHaveLength(15);
  expect(questions.filter((q) => q.chapter === 5)).toHaveLength(25);
  expect(questions.filter((q) => q.chapter === 6)).toHaveLength(15);

  for (const q of questions) {
    expect(q.licenseClasses).toContain("B");
    expect(q.text.trim()).not.toBe("");
    expect(q.options[q.correct]?.trim(), q.id).toBeTruthy();
    if (q.chapter !== 5 && q.chapter !== 6) {
      expect(q.image).toBeUndefined();
      continue;
    }
    const folder = q.chapter === 5 ? "signs" : "situations";
    expect(q.image).toBe(`/driving-exam/${folder}/${q.id.toLowerCase()}.webp`);
    const file = new URL(`../../../apps/web/public${q.image}`, import.meta.url);
    expect(readFileSync(file).toString("ascii", 8, 12)).toBe("WEBP");
  }
});

it("giữ nguyên đề riêng đã publish trước khi tách điểm sàn A1/B", () => {
  const custom = questions
    .slice(0, 5)
    .map(({ text, options, correct }, i) => ({
      text,
      options,
      correct,
      critical: i === 0,
    }));
  const cfg = DrivingExamConfigSchema.parse({ questions: custom });
  const paper = drawDrivingTheory(cfg, "B", () => 0);
  expect(paper.passScore).toBe(4);
  expect(paper.questions).toHaveLength(5);
  expect(paper.questions).toEqual(expect.arrayContaining(custom));
});

it.each(["A1", "B"] as const)(
  "lọc đúng hạng %s và giữ thứ tự đáp án",
  (license) => {
    const cfg = DrivingExamConfigSchema.parse({});
    const paper = drawDrivingTheory(cfg, license, (n) => n - 1);
    for (const item of paper.questions) {
      const source = questions.find(
        (q) => q.text === item.text && q.image === item.image,
      );
      expect(source?.licenseClasses).toContain(license);
      expect(item.options).toEqual(source?.options);
      expect(item.correct).toBe(source?.correct);
    }
  },
);
