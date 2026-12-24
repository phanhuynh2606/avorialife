"use client";

import { useSetting } from "../../lib/settings";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { CareerIntent, CareerView, Dining, JobStateEvent } from "@avoria/contracts";
import { playSound } from "@avoria/game-client/audio";
import { STALL_INGREDIENTS, STALL_RECIPES } from "@avoria/game-config";
import { WorkFrame } from "./WorkFrame";
import styles from "./FoodShift.module.css";

const FoodCounter = dynamic(() => import("@avoria/game-client/food-counter"), { ssr: false });

interface DiningProps {
  shift: NonNullable<CareerView["shift"]>;
  tables: Dining;
  now: number;
  total: number;
  send(intent: CareerIntent): void;
  onFailed(): void;
  onMinimize(): void;
}

export function DiningShift({ shift, tables, now, total, send, onFailed, onMinimize }: DiningProps) {
  const low = useSetting("quality") === "Thấp";
  const [selected, select] = useState(0);
  const [quitting, setQuitting] = useState(false);
  const [wrong, setWrong] = useState<number>();
  const destination = useRef<number | undefined>(undefined);
  const active = tables[selected]?.state === "tray" ? selected : tables.findIndex((t) => t.state === "tray");
  const ready = tables.filter(
    (t) => (t.state === "preparing" || t.state === "cooking" || t.state === "ready") && t.readyAt <= now,
  ).length;
  const previous = useRef({ shift, ready });
  useEffect(() => {
    const last = previous.current;
    if (shift.fixes > last.shift.fixes) {
      playSound("ui_error");
      setWrong(destination.current);
    } else if (shift.version !== last.shift.version || ready > last.ready) {
      setWrong(undefined);
      const delivered = tables.some((t, i) => t.state === "dirty" && last.shift.dining?.[i]?.state !== "dirty");
      playSound(
        delivered || shift.completed > last.shift.completed
          ? "ui_reward"
          : ready > last.ready
            ? "ui_notify"
            : "piece_place",
      );
    }
    previous.current = { shift, ready };
  }, [shift, tables, ready]);
  const identity = { id: shift.id, version: shift.version };
  const tray = tables[active];
  return (
    <WorkFrame
      className={styles.food}
      name="Nhà hàng"
      progress={`${shift.endsAt ? (shift.chef ? "Bếp" : "Bàn") : "Học"} ${shift.completed}/${total}`}
      left={Math.max(0, Math.ceil((shift.deadline - now) / 1000))}
      compact
      onQuit={() => setQuitting(true)}
      onMinimize={onMinimize}
      tools={
        quitting && (
          <>
            <button className="gpn-btn" onClick={() => setQuitting(false)}>
              Tiếp tục
            </button>
            <button className="gpn-btn alt" onClick={() => send({ ...identity, action: "quit" })}>
              Xác nhận bỏ ca
            </button>
          </>
        )
      }
      stage={
        <FoodCounter
          low={low}
          tables={tables}
          chef={!!shift.chef}
          partner={!!shift.partner}
          active={active}
          now={now}
          wrong={wrong}
          select={select}
          onFailed={onFailed}
          act={(action, index) => {
            destination.current = action === "deliverA" ? 0 : action === "deliverB" ? 1 : undefined;
            send({ ...identity, action, index });
          }}
        />
      }
    >
      <strong>{shift.partner ? "Ca cùng bạn" : "Bếp Dì Út"}</strong> ·{" "}
      {shift.message || (shift.chef ? "Nhận phiếu rồi nấu theo yêu cầu." : "Chạm bàn để ghi món.")}
      {tray && (
        <div>
          Khay · Bàn {active ? "B" : "A"} · {tray.dish} · {tray.noOnions ? "Không hành" : "Có hành"}
        </div>
      )}
    </WorkFrame>
  );
}

interface StallProps {
  stall: NonNullable<NonNullable<JobStateEvent["session"]>["stall"]>;
  left: number;
  now: number;
  onAct(code: string): void;
  onFailed(): void;
  onQuit(): void;
}

export function StallShift({ stall, left, now, onAct, onFailed, onQuit }: StallProps) {
  const low = useSetting("quality") === "Thấp";
  const recipe = STALL_RECIPES.find((r) => r.code === stall.orderCode)!;
  const remaining = Math.max(0, stall.orderEndsAt - Math.max(now, stall.orderStartedAt));
  const previous = useRef(stall);
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    const last = previous.current;
    if (stall !== last) {
      const done = stall.completed > last.completed;
      const missed = stall.orderStartedAt !== last.orderStartedAt;
      const error = stall.mistakes > last.mistakes;
      if (done || missed || error || stall.step !== last.step) {
        playSound(done ? "ui_reward" : missed || error ? "ui_error" : "piece_place");
        setFeedback(
          done
            ? "Khách nhận món!"
            : error
              ? "Sai thứ tự, làm lại từ đầu."
              : missed
                ? "Hết giờ, chuyển món mới."
                : "",
        );
      }
      previous.current = stall;
    }
  }, [stall]);
  return (
    <WorkFrame
      className={styles.food}
      name="Phụ quán Dì Út"
      progress={`Phụ quán ${stall.completed}/${stall.targetOrders}`}
      compact
      left={left}
      onQuit={onQuit}
      stage={<FoodCounter low={low} stall={stall} act={onAct} onFailed={onFailed} />}
    >
      <strong>
        {recipe.name} · {Math.ceil(remaining / 1000)}s
      </strong>
      <progress
        className={styles.time}
        aria-label="Thời gian còn lại của món"
        value={remaining}
        max={stall.orderDurationMs}
      />
      <div className={styles.steps}>
        {recipe.steps.map((code, i) => (
          <span key={code} aria-current={i === stall.step ? "step" : undefined}>
            {i < stall.step ? "✓ " : i + 1 + ". "}
            {STALL_INGREDIENTS.find((g) => g.code === code)?.name}
          </span>
        ))}
      </div>
      {feedback}
    </WorkFrame>
  );
}
