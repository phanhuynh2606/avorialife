import { useEffect, type ReactNode } from "react";
import { holdPause3d } from "../../lib/pause-3d";
import styles from "./WorkShift.module.css";

interface WorkFrameProps {
  name: string;
  progress: string;
  left: number;
  tone?: "good" | "bad";
  stage: ReactNode;
  /** Nút phụ cạnh dưới màn hình. */
  tools?: ReactNode;
  compact?: boolean;
  onQuit(): void;
  onMinimize?(): void;
  children: ReactNode;
}

/** Khung toàn màn hình của một ca ở quầy 3D: cảnh, thanh tiến độ và lời nhắc. Phố phía sau tạm dừng vẽ. */
export function WorkFrame({ name, progress, left, tone, stage, tools, compact, onQuit, onMinimize, children }: WorkFrameProps) {
  useEffect(() => holdPause3d(), []);
  // Phố nghe phím ở window: chặn tại document để E, M, WASD không mở bảng hay đẩy nhân vật rời quầy.
  useEffect(() => {
    const block = (e: KeyboardEvent) => e.stopPropagation();
    document.addEventListener("keydown", block);
    return () => document.removeEventListener("keydown", block);
  }, []);
  return (
    <section className={`${styles.shift} ${compact ? styles.compact : ""}`} aria-label={name}>
      <div className={styles.stage}>{stage}</div>
      <div className={styles.bar}>
        <span aria-live="polite">{progress}</span>
        <span className={`${styles.time} ${left <= 10 ? styles.urgent : ""}`}>{left}s</span>
        {onMinimize && <button type="button" className="gpn-btn sm alt" onClick={onMinimize}>Thu nhỏ</button>}
        <button type="button" className="gpn-btn sm alt" onClick={onQuit}>Bỏ ca</button>
      </div>
      <div className={`${styles.note} ${tone ? styles[tone] : ""}`} role="status">{children}</div>
      {tools && <div className={styles.tools}>{tools}</div>}
    </section>
  );
}
