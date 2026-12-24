import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  DRIVING_EXAM_ACTION,
  DRIVING_EXAM_PHASE,
  DRIVING_THEORY_RESULT,
  type DrivingExamView,
} from "@avoria/contracts";
import {
  DRIVING_LICENSE,
  DRIVING_SCORE,
  drivingScore,
  DRIVING_EXAM_SHOP_POI,
  DRIVING_STAGE,
  DRIVING_COURSE_LAYOUT,
  DRIVING_B_RULES,
  DRIVING_STAGE_NAMES,
  POIS,
  type DrivingLicense,
} from "@avoria/game-config";
import { useSitShortcut } from "../../hooks/use-sit-shortcut";
import type { DrivingExamState } from "../../hooks/use-driving-exam";
import { pinCityPoi } from "../../lib/city-pin";
import { Icon } from "../icons";
import { AlertDialog, Sheet } from "../ui";
import { drillStages, type Drill } from "./drill-route";
import styles from "./DrivingExam.module.css";

const { THEORY, SAFETY, PRACTICE, PASSED, FAILED } = DRIVING_EXAM_PHASE;
const { START, THEORY: SUBMIT, SAFETY: CHECK, ABANDON } = DRIVING_EXAM_ACTION;
const COURSE_NAMES = { A1: "Sa hình xe máy", B: "Sa hình ô tô" };
export const FAILURE_TEXT: Record<string, string> = {
  [DRIVING_THEORY_RESULT.SCORE]:
    "Bạn chưa đủ điểm sàn để đậu lý thuyết.",
  [DRIVING_THEORY_RESULT.CRITICAL]:
    "Trượt lý thuyết vì trả lời sai câu điểm liệt.",
  off_course: "Xe ra ngoài vạch.",
  no_stop: "Không dừng hẳn trước vạch dừng (người đi bộ, dốc hoặc đường sắt).",
  red_light: "Vượt đèn đỏ ở ngã tư.",
  too_slow: "Chưa đạt 20 km/h ở bài tăng tốc.",
  no_reverse: "Cần chạy quá ô rồi lùi vào chuồng.",
  rollback: "Xe tụt dốc quá 0,5 m.",
  wheel_track: "Bánh phải đã ra ngoài vệt.",
  no_park: "Chưa dừng hẳn trong ô đỗ.",
  score: `Sa hình còn dưới ${DRIVING_SCORE.pass} điểm.`,
  timeout: "Hết giờ thực hành.",
  interrupted: "Mất dấu xe, đổi phiên phố hoặc rời xe trong khi thi.",
  abandoned: "Bạn đã bỏ lượt thi.",
};

interface DrivingExamPanelProps {
  exam: DrivingExamState;
  onClose(): void;
  inGround?: boolean;
  onEnter?: () => void;
  onDrill?(drill: Drill): void;
}

export function DrivingExamPanel({
  exam,
  onClose,
  inGround = false,
  onEnter,
  onDrill,
}: DrivingExamPanelProps) {
  const { board, error, active, busy, offset, refresh, run } = exam;

  const [confirm, setConfirm] = useState<DrivingLicense | "abandon" | null>(
    null,
  );
  const now = useClock(offset);
  const [practice, setPractice] = useState<DrivingLicense | null>(null);
  const [theoryOutcome, setTheoryOutcome] = useState<DrivingExamView>();
  if (!active && theoryOutcome) {
    const wait = theoryOutcome.retryAt ? Date.parse(theoryOutcome.retryAt) - now : 0;
    return (
      <Sheet title={`Chưa đạt lý thuyết · Bằng ${theoryOutcome.license}`} icon={<Icon.orders />} onClose={onClose}>
        <div className="gpn-qlist">
          <p className="gpn-err" role="alert">{FAILURE_TEXT[theoryOutcome.result ?? ""] ?? "Lượt thi chưa đạt."}</p>
          {wait > 0 && <p>Thi lại sau {Math.ceil(wait / 1000)} giây</p>}
          <p>Quay lại <strong>Quầy check-in trong sảnh</strong> để đăng ký thi lại.</p>
          <button type="button" className="gpn-btn" onClick={onClose}>Đóng</button>
        </div>
      </Sheet>
    );
  }
  if (!active && practice && board && exam.stations.checkIn && onDrill) {
    const seconds = practice === DRIVING_LICENSE.B
      ? board.offer.practicalSecondsB ?? board.offer.practicalSeconds
      : board.offer.practicalSeconds;
    return (
      <Sheet title={`Luyện tập · ${practice}`} icon={<Icon.orders />} onClose={() => setPractice(null)}>
        <div className="gpn-qlist">
          <p>Chọn bài để lái xe mẫu trong sân. Miễn phí, không tính lượt thi, không cấp bằng hay thưởng.</p>
          {drillStages(practice).map(({kind}) => (
            <button key={kind} type="button" className="gpn-btn alt"
              onClick={() => onDrill({license: practice, kind, seconds})}>
              {DRIVING_STAGE_NAMES[kind]}
            </button>
          ))}
        </div>
      </Sheet>
    );
  }

  const activeVehicleReason =
    active && board?.missingVehicleReasons?.[active.license];

  if (
    active?.phase === THEORY &&
    !activeVehicleReason &&
    ((!exam.precinct && !exam.lobby) || (inGround && exam.stations.theory))
  ) {
    return (
      <TheoryPaper
        key={active.id}
        attempt={active}
        busy={busy}
        error={error}
        onClose={onClose}
        onSubmit={(answers) => {
          void run({ action: SUBMIT, attemptId: active.id, answers }).then(
            (result) => {
              if (result?.phase === SAFETY) onClose();
              if (result?.phase === FAILED) setTheoryOutcome(result);
            },
          );
        }}
      />
    );
  }

  return (
    <Sheet title="Trung tâm sát hạch" icon={<Icon.orders />} onClose={onClose}>
      <div className="gpn-qlist">
        {error && (
          <p className="gpn-err" role="alert">
            {error}
          </p>
        )}
        {!board &&
          (error ? (
            <button
              type="button"
              className="gpn-btn sm alt"
              onClick={() => void refresh()}
            >
              Tải lại
            </button>
          ) : (
            <p className="gpn-empty">Đang tải lượt thi…</p>
          ))}
        {activeVehicleReason && (
          <p className="gpn-hint">{activeVehicleReason}</p>
        )}
        {active?.phase === THEORY &&
          !activeVehicleReason &&
          (exam.precinct || exam.lobby) &&
          (!inGround || !exam.stations.theory) && (
            <button
              className="gpn-btn"
              type="button"
              onClick={() => {
                onClose();
                if (!inGround) onEnter?.();
              }}
            >
              {inGround
                ? `Đóng bảng để tới bàn giữa phòng ${active.license}`
                : "Vào sảnh check-in"}
            </button>
          )}
        {(active?.phase === SAFETY || active?.phase === PRACTICE) &&
          !activeVehicleReason && (
            <button type="button" className="gpn-btn" onClick={onClose}>
              Về sa hình
            </button>
          )}
        {(active?.phase === THEORY ||
          active?.phase === SAFETY ||
          activeVehicleReason) && (
          <button
            type="button"
            className="gpn-btn sm alt"
            disabled={busy}
            onClick={() => setConfirm("abandon")}
          >
            Bỏ lượt thi
          </button>
        )}
        {!active && board && !exam.stations.checkIn && (
          <button
            type="button"
            className="gpn-btn"
            onClick={() => {
              onClose();
              if (!inGround) onEnter?.();
            }}
          >
            {inGround ? "Đi tới quầy check-in trong sảnh" : "Vào sảnh check-in"}
          </button>
        )}
        {!active && board && exam.stations.checkIn && (
          <>
            <p>
              Sai câu điểm liệt sẽ trượt dù đủ điểm. Thực hành tối đa{" "}
              {board.offer.practicalSeconds} giây với A1 và{" "}
              {board.offer.practicalSecondsB ?? board.offer.practicalSeconds}{" "}
              giây với B. Trung tâm cấp xe thi theo hạng.
            </p>
            {Object.values(DRIVING_LICENSE).map((license) => {
              const previous = board.attempts.find(
                (attempt) => attempt.license === license,
              );
              const licensed = board.licenses.includes(license);
              const vehicleReason = board.missingVehicleReasons?.[license];
              const vehicleShop = POIS.find(
                (poi) => poi.code === DRIVING_EXAM_SHOP_POI[license],
              );
              const wait = previous?.retryAt
                ? Date.parse(previous.retryAt) - now
                : 0;
              return (
                <section key={license} className="gpn-section">
                  <h3>
                    Bằng {license} · {COURSE_NAMES[license]}
                  </h3>
                  <p>
                    Lý thuyết cần đúng ít nhất{" "}
                    {license === DRIVING_LICENSE.B
                      ? (board.offer.passScoreB ?? board.offer.passScore)
                      : board.offer.passScore}
                    /
                    {license === DRIVING_LICENSE.B
                      ? (board.offer.questionCountB ??
                        board.offer.questionCount)
                      : board.offer.questionCount}{" "}
                    câu.
                  </p>
                  {onDrill && (
                    <button type="button" className="gpn-btn sm alt" onClick={() => setPractice(license)}>
                      Luyện tập · Xe mẫu {license}
                    </button>
                  )}
                  {licensed ? (
                    <p>
                      Đã có bằng. Đến Văn phòng Phường để nâng hạng hồ sơ
                      Shipper.
                    </p>
                  ) : (
                    <>
                      <p>
                        {vehicleReason ??
                          (license === DRIVING_LICENSE.A1
                            ? "Thi bằng xe máy của trung tâm."
                            : "Thi bằng ô tô của trung tâm.")}
                      </p>
                      {previous?.phase === FAILED && (
                        <p className="gpn-hint">
                          {FAILURE_TEXT[previous.result ?? ""]}
                        </p>
                      )}
                      <button
                        type="button"
                        className="gpn-btn sm"
                        disabled={busy || wait > 0 || !!vehicleReason}
                        onClick={() => setConfirm(license)}
                      >
                        {wait > 0
                          ? `Thi lại sau ${Math.ceil(wait / 1000)} giây`
                          : `Đăng ký thi · ${board.offer.feeXu[license]} Xu`}
                      </button>
                      {vehicleReason && vehicleShop && (
                        <button
                          type="button"
                          className="gpn-btn sm alt"
                          onClick={() => {
                            pinCityPoi(vehicleShop);
                            onClose();
                          }}
                        >
                          Dẫn đường đến {vehicleShop.name}
                        </button>
                      )}
                    </>
                  )}
                </section>
              );
            })}
          </>
        )}
      </div>
      {confirm && (
        <AlertDialog
          title={
            confirm === "abandon"
              ? "Bỏ lượt thi?"
              : `Đăng ký thi bằng ${confirm}?`
          }
          message={
            confirm === "abandon"
              ? "Bạn sẽ mất lệ phí và phải chờ trước khi đăng ký lại."
              : `Lệ phí ${board?.offer.feeXu[confirm]} Xu được thu khi mở bài lý thuyết.`
          }
          action={confirm === "abandon" ? "Bỏ lượt thi" : "Nộp lệ phí"}
          cancel="Quay lại"
          destructive={confirm === "abandon"}
          onCancel={() => setConfirm(null)}
          onAction={() => {
            if (confirm === "abandon" && active)
              void run({ action: ABANDON, attemptId: active.id });
            if (confirm !== "abandon")
              void run({ action: START, license: confirm }).then((result) => {
                if (result?.phase === THEORY) onClose();
              });
            setConfirm(null);
          }}
        />
      )}
    </Sheet>
  );
}

/** Đặt các thẻ trạng thái ngoài phố vào cột trái HUD (#city-status); HUD chưa có thì nổi tạm ở góc trái. */
export function CityStatusSlot({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById("city-status")), []);
  return slot ? (
    createPortal(<div className={styles.slot}>{children}</div>, slot)
  ) : (
    <div className={styles.cityStatus}>{children}</div>
  );
}

interface DrivingExamHudProps {
  attempt: DrivingExamView;
  exam: DrivingExamState;
  inGround: boolean;
  onEnter: () => void;
  onAbandon: () => void;
  onTheory?: () => void;
  onYard?: () => void;
}

export function DrivingExamHud({
  attempt,
  exam,
  inGround,
  onEnter,
  onAbandon,
  onTheory,
  onYard,
}: DrivingExamHudProps) {
  const now = useClock(exam.offset);
  const remaining = attempt.deadlineAt
    ? Math.max(0, Date.parse(attempt.deadlineAt) - now)
    : 0;
  const seconds = Math.max(1, Math.floor(remaining / 1000));
  const vehicleReason = exam.board?.missingVehicleReasons?.[attempt.license];
  const isA1 = attempt.license === DRIVING_LICENSE.A1;
  const practicing = attempt.phase === PRACTICE && !vehicleReason;
  const returning = attempt.phase === PASSED || attempt.phase === FAILED;
  const modern = !!exam.precinct;
  const total = attempt.course.checkpoints.length;
  const done = Math.min(Math.max(attempt.next, 0), total);
  const stage = attempt.course.stages
    ?.filter(({ at }) => at <= attempt.next)
    .at(-1);
  const stageName =
    DRIVING_STAGE_NAMES[
      stage?.kind ?? (isA1 ? DRIVING_STAGE.FIGURE_EIGHT : DRIVING_STAGE.S_BEND)
    ];
  const theory = attempt.phase === THEORY;
  const { position } = exam.stations;
  const dx = (exam.target?.x ?? 0) - (position?.x ?? 0);
  const dy = (exam.target?.y ?? 0) - (position?.y ?? 0);
  const distance = Math.hypot(dx, dy);
  const scale = 22 / Math.max(distance, 8);
  const canSit = theory && exam.lobby && exam.stations.theory && !vehicleReason;
  useSitShortcut(canSit ? onTheory : undefined);
  const faults = attempt.faults ?? [];
  const lastFault = useRecentFault(faults);
  const step = practicing || returning ? 2 : theory ? 0 : 1;
  const tip = returning
    ? exam.stations.riding
      ? "Lái về ô Trả xe, dừng trong vòng xanh rồi trả xe."
      : exam.lobby
        ? "Ra phố qua cổng chính của sảnh."
        : "Đi bộ qua cổng sân để về sảnh."
    : vehicleReason
      ? vehicleReason
      : theory
        ? inGround
          ? exam.stations.theory
            ? "Nhấn E hoặc chạm “Ngồi vào bàn thi” để mở đề."
            : `Vào vòng xanh ở ghế giữa phòng ${attempt.license}, bên ${isA1 ? "trái" : "phải"} khi nhìn từ cổng vào.`
          : "Vào sảnh check-in để làm bài lý thuyết."
        : attempt.phase === SAFETY
          ? inGround
            ? exam.lobby
              ? modern
                ? `Đi tới Lối ra sân để vào sân hạng ${attempt.license}.`
                : "Lượt thi này dùng sân cũ. Hãy ra cổng chính rồi vào lại để nhận xe thi."
              : modern && !exam.stations.riding
                ? "Qua khu chờ tới vòng xanh Nhận xe."
                : "Dừng xe trong vòng vàng rồi bắt đầu chạy sa hình."
            : modern
              ? "Vào sảnh rồi đi tới Lối ra sân."
              : "Vào cổng chính để nhận xe thi của trung tâm."
          : remaining === 0
            ? "Đang chấm kết quả…"
            : attempt.next === 0
              ? "Xuất phát trong vòng vàng."
              : ((modern &&
                  stage &&
                  stageTip(
                    stage.kind,
                    attempt.next - stage.at,
                    attempt.course.layout,
                  )) ??
                `Lái chậm theo vạch tới cọc ${attempt.next + 1}/${total}.`);
  return (
    <aside
      className={`${styles.hud} ${inGround ? styles.center : ""}`}
      aria-label="Thi bằng lái xe"
    >
      <header className={styles.head}>
        <span className={styles.badge} aria-hidden>
          <Icon.drivingExam />
        </span>
        <span className={styles.title}>
          <strong>Thi bằng {attempt.license}</strong>
          <small>
            {returning
              ? drivingExamOutcome(attempt)
              : attempt.phase === THEORY
                ? "Lý thuyết"
                : practicing
                  ? (stageName ?? "Sa hình")
                  : "Chuẩn bị thực hành"}
            {practicing && <b> · {drivingScore(faults.length)} điểm</b>}
          </small>
        </span>
        {position && exam.target && (
          <svg
            width="64"
            height="64"
            viewBox="-32 -32 64 64"
            role="img"
            aria-label={`Mục tiêu cách ${Math.round(distance)} m`}
          >
            <circle r="30" fill="#102637" stroke="#80caba" />
            <g transform={`rotate(${(position.heading * 180) / Math.PI})`}>
              <path d="M-28 0H28 M0 -28V28" stroke="#406269" />
              <line
                x2={dx * scale}
                y2={dy * scale}
                stroke="#ffca36"
                strokeDasharray="3 2"
              />
              <circle cx={dx * scale} cy={dy * scale} r="5" fill="#ffca36" />
            </g>
            <path d="M0 -7L5 5L0 3L-5 5Z" fill="white" />
          </svg>
        )}
        {practicing && remaining > 0 && (
          <span
            className={`${styles.timer} ${seconds <= 15 ? styles.urgent : ""}`}
          >
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </span>
        )}
      </header>
      <ol className={styles.steps} aria-label="Các bước thi">
        {["Lý thuyết", "Chuẩn bị", "Sa hình"].map((label, i) => (
          <li
            key={label}
            className={
              i < step ? styles.done : i === step ? styles.current : undefined
            }
          >
            <span aria-hidden>{i + 1}</span>
            {label}
          </li>
        ))}
      </ol>
      <p className={vehicleReason ? styles.warn : styles.tip}>{tip}</p>
      {practicing && lastFault && (
        <p className={styles.warn} role="status">
          −{DRIVING_SCORE.fault} điểm. {FAILURE_TEXT[lastFault]}
        </p>
      )}
      {practicing && (
        <div
          className={styles.track}
          role="progressbar"
          aria-label="Cọc đã qua"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
        >
          <i style={{ width: `${(done / Math.max(total, 1)) * 100}%` }} />
        </div>
      )}
      {exam.error && (
        <p role="alert" className={styles.warn}>
          {exam.error}
        </p>
      )}
      {attempt.phase === THEORY ||
      (attempt.phase === SAFETY && !vehicleReason) ||
      inGround ||
      vehicleReason ? (
        <div className={styles.actions}>
          {exam.busy ? (
            <small>Đang xử lý…</small>
          ) : theory && inGround && !canSit ? (
            <small>Chưa ở bàn {attempt.license}.</small>
          ) : returning && exam.stations.riding && !exam.stations.return ? (
            <small>Chưa tới ô trả xe.</small>
          ) : (
            attempt.phase === SAFETY &&
            modern &&
            inGround &&
            (exam.lobby
              ? !exam.stations.yardDoor && <small>Chưa tới lối ra sân.</small>
              : exam.stations.riding
                ? !exam.stations.start && (
                    <small>Chưa tới vạch xuất phát.</small>
                  )
                : !exam.stations.pickup && <small>Chưa tới ô nhận xe.</small>)
          )}
          {theory && !vehicleReason && (modern || exam.lobby) && (
            <button
              type="button"
              className="gpn-btn sm"
              disabled={inGround && !canSit}
              aria-keyshortcuts={canSit ? "E" : undefined}
              onClick={inGround ? onTheory : onEnter}
            >
              {inGround ? "Ngồi vào bàn thi" : "Vào sảnh check-in"}
            </button>
          )}
          {returning && exam.stations.riding && (
            <button
              type="button"
              className="gpn-btn sm"
              disabled={!exam.stations.return}
              onClick={() => exam.ride(false)}
            >
              Trả xe
            </button>
          )}
          {attempt.phase === SAFETY &&
            !vehicleReason &&
            modern &&
            exam.lobby && (
              <button
                type="button"
                className="gpn-btn sm"
                disabled={!exam.stations.yardDoor}
                onClick={onYard}
              >
                Ra sân hạng {attempt.license}
              </button>
            )}
          {attempt.phase === SAFETY && !vehicleReason && !exam.lobby && (
            <button
              type="button"
              className="gpn-btn sm"
              disabled={
                exam.busy ||
                (modern &&
                  inGround &&
                  (exam.stations.riding
                    ? !exam.stations.start
                    : !exam.stations.pickup))
              }
              onClick={
                inGround
                  ? modern && !exam.stations.riding
                    ? () => exam.ride(true)
                    : () =>
                        void exam.run({ action: CHECK, attemptId: attempt.id })
                  : onEnter
              }
            >
              {inGround
                ? modern && !exam.stations.riding
                  ? "Nhận xe"
                  : isA1
                    ? "Đội mũ và xuất phát"
                    : "Thắt dây và xuất phát"
                : modern
                  ? "Vào sảnh"
                  : isA1
                    ? "Đội mũ và vào bãi"
                    : "Thắt dây an toàn và vào bãi"}
            </button>
          )}
          {!returning && (inGround || vehicleReason) && (
            <button
              type="button"
              className="gpn-btn sm alt"
              disabled={exam.busy}
              onClick={onAbandon}
            >
              {inGround ? "Bỏ lượt thi" : "Bỏ thi"}
            </button>
          )}
        </div>
      ) : null}
    </aside>
  );
}

// Gợi ý luật của bài đang chạy; step là số cọc đã qua kể từ cọc đầu bài.
export function stageTip(kind: string, step: number, layout?: number) {
  const S = DRIVING_STAGE;
  if (layout === DRIVING_COURSE_LAYOUT.QCVN) {
    if (
      step === 0 &&
      (kind === S.CROSSWALK || kind === S.RAILWAY || kind === S.SLOPE)
    )
      return `Dừng 1 giây, đầu xe cách vạch trắng tối đa ${DRIVING_B_RULES.stopWindowM} m.`;
    if (kind === S.WHEEL_TRACK && step <= 1)
      return "Giữ bánh phải giữa hai vạch trắng.";
    if (kind === S.S_BEND && step === 11)
      return "Chạy qua ô đỗ tới cọc rồi dừng để lùi.";
    if (
      (kind === S.S_BEND && step === 12) ||
      (kind === S.PARKING && step === 0)
    )
      return "Lùi vào chuồng rồi dừng hẳn trong ô.";
    if (kind === S.PARKING && step === 1)
      return "Dừng đủ 1 giây rồi tiến ra khỏi ô.";
  }
  if (step === 0 && (kind === S.CROSSWALK || kind === S.RAILWAY))
    return "Dừng hẳn trước vạch trắng, đầu xe không chạm vạch, rồi đi tiếp.";
  if (step === 0 && kind === S.SLOPE)
    return "Dừng hẳn trên dốc trước vạch vàng, rồi khởi hành lên đỉnh.";
  if (step === 0 && kind === S.SIGNAL)
    return "Đèn đỏ thì dừng trước vạch, đèn xanh mới qua ngã tư.";
  if (step === 1 && kind === S.ACCELERATION)
    return "Tăng tốc trên 20 km/h trước biển Về số.";
  if (step === 0 && kind === S.PARKING)
    return "Tiến vào ô đỗ, dừng hẳn trong ô.";
  if (step === 1 && kind === S.PARKING)
    return "Lùi ra khỏi ô theo vòng vàng phía sau.";
  if (step === 0 && kind === S.PARALLEL_PARKING)
    return "Vào ô ghép ngang, dừng hẳn trong ô rồi về đích.";
  return undefined;
}

const FAULT_NOTICE_MS = 5000;
/** Lỗi vừa bị trừ điểm, hiện vài giây rồi ẩn. */
function useRecentFault(faults: readonly string[]) {
  const [seen, setSeen] = useState(faults.length);
  const count = faults.length;
  useEffect(() => {
    if (count === seen) return;
    const timer = setTimeout(() => setSeen(count), FAULT_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [count, seen]);
  return count > seen ? faults.at(-1) : undefined;
}

function useClock(offset: number) {
  const [, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Date.now() + offset;
}

export function drivingExamOutcome(attempt: DrivingExamView) {
  if (attempt.phase === PASSED)
    return `Đậu bằng ${attempt.license}${attempt.faults ? ` với ${drivingScore(attempt.faults.length)} điểm` : ""}! Đến Văn phòng Phường để nâng hạng Shipper.`;
  if (attempt.phase === FAILED)
    return [
      FAILURE_TEXT[attempt.result ?? ""] ?? "Lượt thi chưa đạt.",
      ...[...new Set(attempt.faults)].map((fault) => FAILURE_TEXT[fault]),
    ].join(" ");
  return null;
}

interface TheoryPaperProps {
  attempt: DrivingExamView;
  busy: boolean;
  onClose(): void;
  error: string | null;
  onSubmit(answers: number[]): void;
}

function TheoryPaper({
  attempt,
  busy,
  error,
  onClose,
  onSubmit,
}: TheoryPaperProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened] = useState(Date.now);
  const elapsed = Math.max(0, Math.floor((useClock(0) - opened) / 1000));
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(false);
  const { questions } = attempt;
  const question = questions[index]!;
  const done = Object.keys(answers).length;
  function go(next: number) {
    setZoom(false);
    setIndex(next);
  }
  return (
    <dialog
      ref={dialog}
      className={styles.terminal}
      aria-label="Thi lý thuyết lái xe"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form
        className={styles.paper}
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && done === questions.length)
            onSubmit(questions.map((_, i) => answers[i]!));
        }}
      >
        <header>
          <b>{attempt.license}</b>
          <strong>Thi lý thuyết lái xe</strong>
          <time aria-label="Thời gian đã làm">
            <span>Thời gian đã làm </span>
            {String(Math.floor(elapsed / 60)).padStart(2, "0")}:
            {String(elapsed % 60).padStart(2, "0")}
          </time>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Đóng"
          >
            ✕
          </button>
        </header>
        <main>
          <aside>
            <strong>Danh sách câu hỏi</strong>
            <span>
              Đã trả lời {done}/{questions.length} câu
            </span>
            <progress
              aria-label="Số câu đã trả lời"
              value={done}
              max={questions.length}
            />
            <div role="group" aria-label="Chọn câu hỏi">
              {questions.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  data-answered={answers[i] !== undefined}
                  aria-current={i === index ? "step" : undefined}
                  aria-label={`Câu ${i + 1}, ${answers[i] === undefined ? "chưa trả lời" : "đã trả lời"}`}
                  onClick={() => go(i)}
                >
                  {i + 1}
                  {answers[i] !== undefined && " ✓"}
                </button>
              ))}
            </div>
          </aside>
          <fieldset key={index} className={styles.question}>
            <legend aria-live="polite">
              Câu {index + 1}
              {question.critical && " (điểm liệt)"} · {question.text}
            </legend>
            {question.image && (
              <div className={styles.figure}>
                <button
                  type="button"
                  aria-pressed={zoom}
                  onClick={() => setZoom(!zoom)}
                >
                  <img
                    src={question.image}
                    alt={`Hình minh họa câu ${index + 1}`}
                  />
                  {zoom ? "Thu nhỏ" : "Phóng to hình"}
                </button>
              </div>
            )}
            <div className={styles.options}>
              {question.options.map((option, j) => (
                <label key={j}>
                  <input
                    type="radio"
                    name={`exam-${index}`}
                    checked={answers[index] === j}
                    disabled={busy}
                    onChange={() =>
                      setAnswers((prev) => ({ ...prev, [index]: j }))
                    }
                  />
                  {option}
                </label>
              ))}
            </div>
          </fieldset>
        </main>
        <footer>
          {index > 0 && (
            <button type="button" onClick={() => go(index - 1)}>
              Câu trước
            </button>
          )}
          {index + 1 < questions.length ? (
            <button
              type="button"
              className={styles.next}
              onClick={() => go(index + 1)}
            >
              Câu tiếp
            </button>
          ) : (
            done < questions.length && (
              <button
                type="button"
                className={styles.next}
                onClick={() =>
                  go(questions.findIndex((_, i) => answers[i] === undefined))
                }
              >
                Tới câu chưa làm
              </button>
            )
          )}
          <span aria-live="polite">
            {busy
              ? "Đang nộp bài…"
              : done < questions.length
                ? `Còn ${questions.length - done} câu chưa trả lời`
                : "Đã trả lời đủ"}
          </span>
          {error && <strong role="alert">{error}</strong>}
          <button type="submit" disabled={busy || done !== questions.length}>
            Nộp bài
          </button>
        </footer>
      </form>
    </dialog>
  );
}
