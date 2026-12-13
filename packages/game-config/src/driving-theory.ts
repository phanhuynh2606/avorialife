// Entry riêng cho server. Không re-export qua index dùng chung với web.
import type { z } from "zod";
import {
  DRIVING_LICENSE,
  type DrivingExamConfigSchema,
  type DrivingLicense,
} from "./driving-exam";
import bank from "./driving-exam/questions.json";

type Config = z.infer<typeof DrivingExamConfigSchema>;
type Question = NonNullable<Config["questions"]>[number];

export function drawDrivingTheory(
  cfg: Config,
  license: DrivingLicense,
  randomInt: (limit: number) => number,
) {
  const car = license === DRIVING_LICENSE.B;
  const count = car ? cfg.questionCountB : cfg.questionCount;
  const passScore = car ? cfg.passScoreB : cfg.passScore;
  const pool =
    cfg.questions ?? bank.filter((q) => q.licenseClasses.includes(license));
  const critical = pool.filter((q) => q.critical);
  const questions: Question[] = [critical[randomInt(critical.length)]!];
  const remaining = pool.filter((q) => !q.critical);
  // Xen kẽ chủ đề để đề ngắn vẫn có biển báo và sa hình.
  const chapters = car ? [1, 5, 6, 2, 1, 5, 6, 1, 5] : [1, 5, 6, 2, 1, 5];
  while (questions.length < count) {
    const chapter = chapters[questions.length - 1];
    const matching = remaining.filter(
      (q) =>
        "chapter" in q &&
        (q.chapter === chapter || (chapter === 2 && q.chapter === 3)),
    );
    const choices = matching.length ? matching : remaining;
    const picked = choices[randomInt(choices.length)]!;
    remaining.splice(remaining.indexOf(picked), 1);
    questions.push(picked);
  }
  // Một số lựa chọn tham chiếu các ý phía trên nên chỉ đảo thứ tự câu.
  for (let i = questions.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [questions[i], questions[j]] = [questions[j]!, questions[i]!];
  }
  return {
    questions: questions.map(({ text, options, correct, critical, image }) => ({
      text,
      options,
      correct,
      critical,
      ...(image && { image }),
    })),
    passScore,
  };
}
