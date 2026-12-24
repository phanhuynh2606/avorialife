"use client";

import { useState } from "react";
import styles from "./tryout.module.css";

// Năm câu lấy từ bộ đề trong game (game-config/src/driving-exam/questions.json).
const QUESTIONS = [
  { image: "q0325", text: "Biển nào là biển “Cấm đi ngược chiều”?", correct: 1 },
  { image: "q0389", text: "Biển nào báo hiệu “Đường hai chiều”?", correct: 0 },
  { image: "q0380", text: "Biển nào báo hiệu “Hết đoạn đường ưu tiên”?", correct: 2 },
  { image: "q0406", text: "Biển nào là biển “Đường trơn”?", correct: 1 },
  { image: "q0306", text: "Biển nào cấm xe mô tô hai bánh đi vào?", correct: 0 },
] as const;
const PASS = 4;

/** Thi thử năm câu biển báo, chấm ngay từng câu. */
export function SignQuiz() {
  const [answers, setAnswers] = useState<number[]>([]);
  const [at, setAt] = useState(0);
  const question = QUESTIONS[at];
  const picked = answers[at];
  const score = answers.filter((answer, i) => answer === QUESTIONS[i]!.correct).length;

  if (!question)
    return (
      <div className={styles.quiz} role="status">
        <p className={styles.verdict} data-pass={score >= PASS}>{score >= PASS ? "Đậu" : "Trượt"}</p>
        <h3>Đúng {score} trên {QUESTIONS.length} câu</h3>
        <p>
          {score >= PASS
            ? "Qua lý thuyết rồi, giờ còn vòng số 8 đang chờ ngoài sân."
            : `Cần đúng ${PASS} câu. Trong game trượt cũng được thi lại, ở đây cũng vậy.`}
        </p>
        <button type="button" className={styles.next} onClick={() => { setAnswers([]); setAt(0); }}>Thi lại</button>
      </div>
    );

  return (
    <div className={styles.quiz}>
      <p className={styles.progress}>Câu {at + 1} trên {QUESTIONS.length}</p>
      <h3>{question.text}</h3>
      <img src={`/driving-exam/signs/${question.image}.webp`} alt="Ba biển báo, đánh số từ trái sang phải" loading="lazy" decoding="async" />
      <div className={styles.answers}>
        {[0, 1, 2].map((option) => (
          <button
            key={option}
            type="button"
            disabled={picked !== undefined}
            data-result={picked === undefined ? undefined : option === question.correct ? "right" : option === picked ? "wrong" : undefined}
            onClick={() => setAnswers([...answers, option])}
          >
            Biển {option + 1}
          </button>
        ))}
      </div>
      <p className={styles.result} role="status">
        {picked === undefined ? "Bấm biển bạn chọn." : picked === question.correct ? "Đúng rồi." : `Chưa đúng, phải là biển ${question.correct + 1}.`}
      </p>
      {picked !== undefined && (
        <button type="button" className={styles.next} onClick={() => setAt(at + 1)}>
          {at + 1 < QUESTIONS.length ? "Câu tiếp" : "Xem kết quả"}
        </button>
      )}
    </div>
  );
}
