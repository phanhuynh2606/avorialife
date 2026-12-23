"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CareerIntent,
  CareerView,
  JobStateEvent,
} from "@avoria/contracts";
import { playSound } from "@avoria/game-client/audio";
import type { DrinkToolProps } from "@avoria/game-client/drink-bar";
import { JOBS_CONFIG as J, jobGauge } from "@avoria/game-config";
import { useSetting } from "../../lib/settings";
import { WorkFrame } from "./WorkFrame";
import styles from "./WorkShift.module.css";

const DrinkBar = dynamic(() => import("@avoria/game-client/drink-bar"), {
  ssr: false,
});

const COLORS: Record<string, string> = {
  "Trà sữa": "#a8622f",
  "Trà đào": "#e08a3c",
  Matcha: "#6d9a3f",
  "Cà phê sữa": "#4d2a18",
  "Trà trái cây phối vị": "#d2553f",
};
const TOPPING = { pearls: "Trân châu", pudding: "Pudding" } as const;
const REACT_MS = 900;

/** Khách vừa được phục vụ đứng lại một nhịp để vui hoặc buồn, rồi khách kế tiếp mới tới. */
export function useGuest(served: number, happy = true) {
  const [guest, setGuest] = useState(served);
  useEffect(() => {
    if (guest === served) return;
    playSound(happy ? "ui_reward" : "ui_error");
    const timer = setTimeout(() => setGuest(served), REACT_MS);
    return () => clearTimeout(timer);
  }, [guest, served, happy]);
  return {
    guest,
    mood:
      guest === served
        ? undefined
        : happy
          ? ("happy" as const)
          : ("sad" as const),
  };
}

interface BaristaShiftProps {
  view: CareerView;
  shift: NonNullable<CareerView["shift"]>;
  total: number;
  serverNow: number;
  left: number;
  onAct(
    action: Extract<CareerIntent, { id: string; index?: never }>["action"],
  ): void;
  onStop(): void;
  onMinimize(): void;
  onFailed(): void;
}

/** Ca Pha chế: làm đúng phiếu bằng đồ vật trên quầy; máy chủ giữ mực rót và chấm ly. */
export function BaristaShift({
  view,
  shift: c,
  total,
  serverNow,
  left,
  onAct,
  onStop,
  onMinimize,
  onFailed,
}: BaristaShiftProps) {
  const low = useSetting("quality") === "Thấp";
  const t = c.target;
  const [quitting, setQuitting] = useState(false);
  const { guest, mood } = useGuest(c.completed);
  const clock = useRef(0);
  useEffect(() => {
    clock.current = serverNow - Date.now();
  }, [serverNow]);
  const cup = useRef(c);
  cup.current = c;
  const level = (key: "base" | "milk") => {
    const now = cup.current;
    const flow =
      now.pouring === key
        ? (Math.max(0, Date.now() + clock.current - now.since) * 100) /
          view.pourMs
        : 0;
    return Math.min(1, (now[key] + flow) / 100);
  };
  const near = (key: "base" | "milk") =>
    Math.abs(c[key] - t[key]) * 100 <= t[key] * view.tolerance;
  const busy = !!c.pouring;
  const locked = busy || c.mixed;
  const ready =
    near("base") &&
    near("milk") &&
    c.sugar === t.sugar &&
    c.ice === t.ice &&
    c.topping === t.topping;
  const add = (
    kind: "sugar" | "ice" | "pearls" | "pudding",
    label: string,
    active: boolean,
  ): DrinkToolProps => ({
    kind,
    label,
    active,
    disabled: locked,
    onPress: () => {
      playSound("ui_click");
      onAct(kind);
    },
  });
  const pour = (kind: "base" | "milk", label: string): DrinkToolProps => ({
    kind,
    label,
    active: near(kind),
    disabled: c.mixed || (busy && c.pouring !== kind),
    onPress: () => onAct(kind),
    onRelease: onStop,
  });
  const check = (ok: boolean, text: string) => (
    <span className={ok ? styles.done : ""}>
      {ok ? "✓ " : ""}
      {text}
    </span>
  );
  const over = (["base", "milk"] as const).some(
    (key) => (c[key] - t[key]) * 100 > t[key] * view.tolerance,
  );
  return (
    <WorkFrame
      name="Pha chế"
      progress={`Ly ${c.completed + 1}/${total}`}
      left={left}
      compact
      onMinimize={onMinimize}
      onQuit={() => setQuitting(true)}
      tools={
        quitting ? (
          <>
            <button
              type="button"
              className="gpn-btn"
              onClick={() => setQuitting(false)}
            >
              Làm tiếp
            </button>
            <button
              type="button"
              className="gpn-btn alt"
              onClick={() => onAct("quit")}
            >
              Bỏ ca, không nhận công
            </button>
          </>
        ) : c.mixed || over ? (
          <button
            type="button"
            className="gpn-btn alt"
            disabled={busy}
            onClick={() => onAct(c.mixed ? "reset" : "drain")}
          >
            {c.mixed ? "Làm lại ly" : "Quá vạch, chắt hết"}
          </button>
        ) : null
      }
      stage={
        <DrinkBar
          low={low}
          drink={t.drink}
          guest={guest}
          mood={mood}
          color={COLORS[t.drink] ?? "#a8622f"}
          levels={() => [level("base"), level("milk")]}
          marks={[
            { at: t.base / 100, margin: (t.base * view.tolerance) / 10000 },
            {
              at: (t.base + t.milk) / 100,
              margin: (t.milk * view.tolerance) / 10000,
            },
          ]}
          pouring={c.pouring}
          ice={c.ice}
          topping={c.topping}
          mixed={c.mixed}
          tools={[
            pour("base", "Giữ: cốt"),
            pour("milk", "Giữ: sữa"),
            add("sugar", "Đường", c.sugar),
            add("ice", "Nhiều đá", c.ice),
            add("pearls", "Trân châu", c.topping === "pearls"),
            add("pudding", "Pudding", c.topping === "pudding"),
          ]}
          glass={
            c.mixed
              ? { label: "Đưa khách", onPress: () => onAct("serve") }
              : ready && !busy
                ? {
                    label: "Lắc ly",
                    onPress: () => {
                      playSound("piece_place");
                      onAct("shake");
                    },
                  }
                : undefined
          }
          onFailed={onFailed}
        />
      }
    >
      <span className={styles.ticket}>
        <strong>{t.drink}</strong>
        {check(near("base"), "Cốt tới vạch xanh")}
        {check(near("milk"), "Sữa tới vạch cam")}
        {check(c.sugar === t.sugar, t.sugar ? "Có đường" : "Không đường")}
        {check(c.ice === t.ice, t.ice ? "Nhiều đá" : "Ít đá")}
        {check(c.topping === t.topping, TOPPING[t.topping])}
      </span>
    </WorkFrame>
  );
}

type Challenge = NonNullable<
  NonNullable<JobStateEvent["session"]>["challenge"]
>;
interface TeaShiftProps {
  challenge: Challenge;
  left: number;
  onAct(round: string, action: "hold" | "release"): void;
  onQuit(): void;
  onFailed(): void;
}

/** Ca Rót trà đá: giữ ấm và nhả đúng vạch; máy chủ đo thời gian giữ để chấm. */
export function TeaShift({
  challenge: c,
  left,
  onAct,
  onQuit,
  onFailed,
}: TeaShiftProps) {
  const low = useSetting("quality") === "Thấp";
  const rule = J.pour;
  const [served, setServed] = useState({ round: c.round, count: 0 });
  if (served.round !== c.round)
    setServed({ round: c.round, count: served.count + 1 });
  const { guest, mood } = useGuest(served.count, c.correct);
  const [pouring, setPouring] = useState(false);
  const since = useRef(0);
  // Ly vừa rót nằm lại một nhịp để thấy đúng hay lệch vạch, trừ khi đã rót ly mới.
  const still = useRef({ level: 0, until: 0, target: c.target });
  const levels = useCallback((): readonly [number, number] => {
    if (since.current)
      return [
        Math.min(1, jobGauge(Date.now() - since.current, rule.sweepMs, false)),
        0,
      ];
    return [Date.now() < still.current.until ? still.current.level : 0, 0];
  }, [rule.sweepMs]);
  const showing = mood !== undefined && !pouring;
  return (
    <WorkFrame
      name={rule.name}
      progress={`Ly đạt ${c.completed}/${rule.targetOrders}`}
      left={left}
      tone={mood && (mood === "happy" ? "good" : "bad")}
      onQuit={onQuit}
      stage={
        <DrinkBar
          low={low}
          guest={guest}
          mood={mood}
          color="#b5702c"
          levels={levels}
          marks={[
            {
              at: showing ? still.current.target : c.target,
              margin: rule.margin,
            },
          ]}
          pouring={pouring ? "base" : null}
          ice
          tools={[
            {
              kind: "base",
              label: pouring ? "Nhả đúng vạch" : "Giữ để rót",
              hotkey: " ",
              onPress: () => {
                since.current = Date.now();
                setPouring(true);
                onAct(c.round, "hold");
              },
              onRelease: () => {
                still.current = {
                  level: levels()[0],
                  until: Date.now() + REACT_MS,
                  target: c.target,
                };
                since.current = 0;
                setPouring(false);
                onAct(c.round, "release");
              },
            },
          ]}
          onFailed={onFailed}
        />
      }
    >
      {mood === "happy"
        ? "Vừa miệng! Khách khen ngon."
        : mood === "sad"
          ? "Lệch vạch rồi, khách chờ ly khác."
          : "Giữ ấm trà, nhả tay khi nước chạm vạch xanh."}
    </WorkFrame>
  );
}
