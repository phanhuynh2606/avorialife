import type { DrivingExamView, DrivingPracticeReport } from "@avoria/contracts";
import { drivingGrader, type DrivingGrade } from "@avoria/domain";
import type { GameBridge, GameEvent } from "@avoria/game-client/bridge";

const TICK_MS = 200;
const PROGRESS_KEY = "avoria.drivingExam";

type Progress = Pick<DrivingGrade, "next" | "faults">;

/** Tiến độ lượt thi lưu trên máy, để tải lại trang giữa bài vẫn chạy tiếp. */
function savedProgress(attemptId: string): Progress | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? "null");
    return saved?.id === attemptId ? saved : undefined;
  } catch {
    return undefined;
  }
}

function saveProgress(id: string, { next, faults }: Progress) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ id, next, faults }));
  } catch {
    // Trình duyệt chặn lưu trữ thì chỉ mất khả năng nối lại sau khi tải trang.
  }
}

/** Chấm sa hình ngay trên máy người chơi; mạng chậm hay máy khựng không tạo ra lỗi. */
export function judgeDrivingPractice(
  bridge: GameBridge,
  { id, course }: Pick<DrivingExamView, "id" | "course">,
  deadline: number,
  last: Extract<GameEvent, { type: "cityMove" }> | undefined,
  onProgress: (progress: Progress) => void,
  onResult: (report: DrivingPracticeReport) => void,
) {
  const from = savedProgress(id);
  const grader = drivingGrader(course, deadline, from);
  let shown: Progress = from ?? { next: 1, faults: [] };
  let ended = false;
  if (from) onProgress(from);
  const grade = () => {
    // Rời xe thì tạm ngưng chấm, lên xe lại chạy tiếp; đồng hồ vẫn tính.
    const now = Date.now();
    if (ended || (!last?.riding && now <= deadline)) return;
    const { result, next, faults } = grader({
      x: last?.x ?? 0,
      y: last?.y ?? 0,
      yaw: last?.vehicleYaw,
      at: now,
    });
    if (next !== shown.next || faults.length !== shown.faults.length) {
      shown = { next, faults: [...faults] };
      onProgress(shown);
      if (result === "running") saveProgress(id, shown);
    }
    if (result === "running") return;
    ended = true;
    onResult({ result, faults: [...faults] });
  };
  const off = bridge.onEvent((event) => {
    if (event.type !== "cityMove") return;
    last = event;
    grade();
  });
  // Đứng yên không phát cityMove, vẫn phải chấm để tính thời gian dừng xe và hết giờ.
  const timer = setInterval(grade, TICK_MS);
  return () => {
    off();
    clearInterval(timer);
  };
}
