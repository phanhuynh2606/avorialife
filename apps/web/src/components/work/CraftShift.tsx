"use client";

import { useSetting } from "../../lib/settings";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type { JobStateEvent } from "@avoria/contracts";
import { playSound } from "@avoria/game-client/audio";
import type { RepairTool } from "@avoria/game-client/bike-stand";
import { JOBS_CONFIG as J, jobGauge } from "@avoria/game-config";
import { useGuest } from "./DrinkShift";
import { WorkFrame } from "./WorkFrame";

const BikeStand = dynamic(() => import("@avoria/game-client/bike-stand"), { ssr: false });
const SalonMirror = dynamic(() => import("@avoria/game-client/salon-mirror"), { ssr: false });

type Challenge = NonNullable<NonNullable<JobStateEvent["session"]>["challenge"]>;
interface CraftShiftProps {
  challenge: Challenge;
  left: number;
  onAct(round: string, action: RepairTool | "hit"): void;
  onQuit(): void;
  onFailed(): void;
}

const TROUBLE: Record<string, RepairTool> = { "Lốp non hơi": "pump", "Xích khô": "oil", "Ốc phanh lỏng": "key" };

/** Ca Sửa xe đạp: nhìn chỗ hỏng trên xe rồi lấy đúng đồ nghề. */
export function RepairShift({ challenge: c, left, onAct, onQuit, onFailed }: CraftShiftProps) {
  const low = useSetting("quality") === "Thấp";
  const rule = J.repair;
  const [shown, setShown] = useState({ round: c.round, prompt: c.prompt, count: 0 });
  const [used, setUsed] = useState<RepairTool>();
  const { guest, mood } = useGuest(shown.count + Number(c.round !== shown.round), c.correct);
  // Xe cũ ở lại tới khi khách phản ứng xong, để thấy bánh quay hay vẫn hỏng.
  useEffect(() => {
    if (c.round === shown.round || guest === shown.count) return;
    setShown({ round: c.round, prompt: c.prompt, count: guest });
    setUsed(undefined);
  }, [c.round, c.prompt, guest, shown]);
  return (
    <WorkFrame
      name={rule.name}
      progress={`Xe xong ${c.completed}/${rule.targetOrders}`}
      left={left}
      tone={mood && (mood === "happy" ? "good" : "bad")}
      onQuit={onQuit}
      stage={
        <BikeStand
          low={low}
          guest={shown.count}
          mood={mood}
          broken={TROUBLE[shown.prompt] ?? "pump"}
          fixed={mood === "happy"}
          used={used}
          onUse={(tool) => {
            setUsed(tool);
            playSound("piece_place");
            onAct(shown.round, tool);
          }}
          onFailed={onFailed}
        />
      }
    >
      {mood === "happy" ? "Xe chạy ngon rồi!" : mood === "sad" ? `Chưa đúng. ${shown.prompt} cơ mà! Trừ một xe.` : "Nhìn vòng vàng trên xe xem hỏng gì, rồi lấy đồ nghề."}
    </WorkFrame>
  );
}

interface SnipShiftProps extends CraftShiftProps {
  serverNow(): number;
}

/** Ca Gội đầu / cắt tóc: bắt nhịp kéo; đủ số nhịp thì xong một khách. */
export function SnipShift({ challenge: c, left, serverNow, onAct, onQuit, onFailed }: SnipShiftProps) {
  const low = useSetting("quality") === "Thấp";
  const rule = J.snip;
  const { guest, mood } = useGuest(c.completed);
  const live = useRef({ c, serverNow });
  live.current = { c, serverNow };
  const position = useCallback(() => jobGauge(live.current.serverNow() - live.current.c.startedAt, live.current.c.sweepMs, true), []);
  const [cuts, setCuts] = useState({ round: c.round, hits: 0, missed: false });
  if (cuts.round !== c.round) setCuts({ round: c.round, hits: cuts.hits + Number(!!c.correct), missed: !c.correct });
  useEffect(() => {
    if (cuts.missed) playSound("ui_error");
  }, [cuts]);
  return (
    <WorkFrame
      name={rule.name}
      progress={`Khách xong ${c.completed}/${rule.targetOrders}`}
      left={left}
      tone={mood ? "good" : cuts.missed ? "bad" : undefined}
      onQuit={onQuit}
      stage={
        <SalonMirror
          low={low}
          guest={guest}
          mood={mood}
          position={position}
          target={c.target}
          margin={rule.margin}
          snips={cuts.hits}
          onSnip={() => {
            playSound("ui_click");
            onAct(c.round, "hit");
          }}
          onFailed={onFailed}
        />
      }
    >
      {mood ? "Đẹp quá! Khách tiếp theo nào." : cuts.missed ? "Lệch nhịp rồi, thử lại nhé." : `Bấm khi kéo vào vùng xanh · Nhịp ${c.hits}/${rule.hits}`}
    </WorkFrame>
  );
}
