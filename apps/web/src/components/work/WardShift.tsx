"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { JobStateEvent } from "@avoria/contracts";
import { playSound } from "@avoria/game-client/audio";
import type { WardAction } from "@avoria/game-client/ward-desk";
import { JOBS_CONFIG as J, WARD_FAULT_TEXT, type WardFault } from "@avoria/game-config";
import { WorkFrame } from "./WorkFrame";
import styles from "./WorkShift.module.css";

const WardDesk = dynamic(() => import("@avoria/game-client/ward-desk"), { ssr: false });

type Session = NonNullable<JobStateEvent["session"]>;
type Challenge = NonNullable<Session["challenge"]>;
interface WardShiftProps {
  challenge: Challenge;
  left: number;
  serverNow(): number;
  onAct(round: string, action: WardAction): void;
  onQuit(): void;
  onFailed(): void;
}

/** Ca Duyệt hồ sơ ở quầy 3D; máy chủ vẫn ra đề và chấm. */
export function WardShift({ challenge, left, serverNow, onAct, onQuit, onFailed }: WardShiftProps) {
  // Giữ hồ sơ cũ trên bàn tới lúc máy chủ cho làm hồ sơ mới, để kịp thấy con dấu và lý do sai.
  const [shown, setShown] = useState(challenge);
  const [stamped, setStamped] = useState<WardAction>();
  const now = useRef(serverNow);
  now.current = serverNow;
  useEffect(() => {
    if (challenge.round === shown.round) return;
    if (challenge.correct !== undefined) playSound(challenge.correct ? "ui_reward" : "ui_error");
    const timer = setTimeout(() => {
      setShown(challenge);
      setStamped(undefined);
    }, Math.max(0, challenge.startedAt - now.current()));
    return () => clearTimeout(timer);
  }, [challenge, shown.round]);
  const judged = challenge.round !== shown.round ? challenge : undefined;
  const goal = J.papers.targetOrders;
  return (
    <WorkFrame
      name={J.papers.name}
      progress={`Hồ sơ đạt ${challenge.completed}/${goal}`}
      left={left}
      tone={judged && (judged.correct ? "good" : "bad")}
      onQuit={onQuit}
      stage={
        <WardDesk
          round={shown.round}
          dossier={shown.dossier!}
          stamped={stamped}
          correct={judged?.correct}
          today={new Date(serverNow()).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" })}
          onStamp={(action) => {
            setStamped(action);
            playSound("piece_place");
            onAct(shown.round, action);
          }}
          onFailed={onFailed}
        />
      }
    >
        {!judged
          ? shown.completed === 0
            ? "So đơn với căn cước và người đứng trước quầy. Khớp hết thì duyệt."
            : shown.dossier!.purpose
          : judged.correct
            ? judged.lastFault ? `Tinh mắt! ${WARD_FAULT_TEXT[judged.lastFault as WardFault]}` : "Hồ sơ hợp lệ, xong một việc!"
            : `Trừ một hồ sơ. ${judged.lastFault ? WARD_FAULT_TEXT[judged.lastFault as WardFault] : "Bộ này đủ và khớp, đáng lẽ được duyệt."}`}
    </WorkFrame>
  );
}

interface WorkResultProps {
  name: string;
  done: number;
  goal: number;
  finished: NonNullable<JobStateEvent["finished"]>;
  onClose(): void;
}

/** Bảng kết ca: sao theo số lượt đạt, kèm mốc cần cho sao kế tiếp. */
export function WorkResult({ name, done, goal, finished, onClose }: WorkResultProps) {
  const stars = done >= goal ? 3 : done >= goal * 0.6 ? 2 : done > 0 ? 1 : 0;
  const next = stars === 3 ? 0 : Math.ceil(stars === 2 ? goal : stars === 1 ? goal * 0.6 : 1) - done;
  useEffect(() => playSound(stars ? "ui_quest_done" : "ui_close"), [stars]);
  return createPortal(
    <section className={`${styles.shift} ${styles.ended}`} role="dialog" aria-label="Kết ca">
      <div className={styles.result}>
        <strong>Kết ca {name}</strong>
        <div className={styles.stars} role="img" aria-label={`${stars} trên 3 sao`}>
          {"★".repeat(stars)}{"☆".repeat(3 - stars)}
        </div>
        <div>{done} lượt đạt · +{finished.xu} Xu{finished.tickets > 0 && ` · +${finished.tickets} Phiếu`}</div>
        <div>{next > 0 ? `Thêm ${next} lượt đạt là lên ${stars + 1} sao.` : "Ca hoàn hảo, bà con khen nức nở!"}</div>
        <button type="button" className="gpn-btn" autoFocus onClick={onClose}>Xong</button>
      </div>
    </section>,
    document.body,
  );
}
