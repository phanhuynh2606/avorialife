import { useEffect, useMemo, useState } from "react";
import { createGameBridge } from "@avoria/game-client/bridge";
import { drivingGrader } from "@avoria/domain";
import {
  DRIVING_STAGE,
  DRIVING_LICENSE,
  DRIVING_YARDS,
  DRIVING_STAGE_NAMES,
  EXAM_VEHICLES,
} from "@avoria/game-config";
import { loadSettings } from "../../lib/settings";
import { GameCanvas } from "./PlayPanels";
import { stageTip, FAILURE_TEXT } from "./DrivingExam";
import { MobileDriveControls } from "./MobileDriveControls";
import { hillStart, drillRoute, type Drill } from "./drill-route";
import styles from "./DrivingDrill.module.css";

export function DrivingDrill({
  drill,
  onBack,
}: {
  drill: Drill;
  onBack(): void;
}) {
  // This bridge has no realtime or exam API subscribers.
  const bridge = useMemo(createGameBridge, []);
  const settings = useMemo(loadSettings, []);
  const route = useMemo(() => drillRoute(drill), [drill]);
  const [attempt, retry] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [next, setNext] = useState(1);
  const [faults, setFaults] = useState<readonly string[]>([]);
  const [left, setLeft] = useState(drill.seconds);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const { spawn, course, full, first } = route;
    let pose = { x: spawn.x, y: spawn.y, yaw: spawn.vehicleYaw };
    let start = 0,
      finished = false,
      mounted = false,
      marker = -1;
    const stalled = hillStart();
    let grader: ReturnType<typeof drivingGrader> | undefined;
    const stop = bridge.onEvent((event) => {
      if (event.type === "cityMove" && !finished) {
        if (mounted && !event.riding) {
          finished = true;
          setFeedback("Bạn đã rời xe mẫu.");
        }
        if (!event.riding) return;
        mounted = true;
        setReady(true);
        pose = { x: event.x, y: event.y, yaw: event.vehicleYaw ?? pose.yaw };
      }
    });
    if (attempt) {
      mounted = true;
      bridge.send({ type: "citySync", ...spawn });
      bridge.send({ type: "toggleRide", on: true });
    }
    const timer = setInterval(() => {
      if (!mounted || finished) return;
      const now = Date.now();
      if (!start) start = now;
      const deadline = start + drill.seconds * 1000;
      grader ??= drivingGrader(course, deadline);
      const grade = grader({ ...pose, at: now });
      setFaults(grade.faults.map((fault) => fault));
      setLeft(Math.max(0, Math.ceil((deadline - now) / 1000)));
      if (
        grade.result === "running" &&
        drill.kind === DRIVING_STAGE.SLOPE &&
        stalled(pose.x, now)
      ) {
        finished = true;
        setFeedback(
          "Chết máy khi khởi hành ngang dốc. Giữ ga đều sau khi dừng đúng vạch.",
        );
        return;
      }
      if (marker !== grade.next && grade.result === "running") {
        marker = grade.next;
        setNext(marker);
        bridge.send({
          type: "drivingCourse",
          course: full,
          checkpoint: first + marker,
          target: course.checkpoints[marker],
          signalEpoch: deadline,
        });
      }
      if (grade.result !== "running") {
        finished = true;
        setFeedback(
          grade.result === "passed"
            ? `Hoàn thành bài luyện, ${grade.faults.length ? `mắc ${grade.faults.length} lỗi.` : "không mắc lỗi!"}`
            : (FAILURE_TEXT[grade.result] ?? "Hãy thử lại."),
        );
      }
    }, 100);
    return () => {
      stop();
      clearInterval(timer);
    };
  }, [bridge, route, drill, attempt]);
  return (
    <main className={styles.ground}>
      <GameCanvas
        bridge={bridge}
        place="interior"
        interior={DRIVING_YARDS[drill.license].code}
        citySpawn={route.spawn}
        vehicle={EXAM_VEHICLES[drill.license]}
        initialQuality={settings.quality}
        paused={!!feedback}
        initialFovDeg={settings.fovDeg}
      />
      <aside className={styles.card}>
        <strong>
          Luyện {drill.license} · {DRIVING_STAGE_NAMES[drill.kind]}
        </strong>
        <div role="status">
          {feedback ||
            (ready
              ? `Cọc ${next}/${route.course.checkpoints.length - 1} · Còn ${left} giây`
              : "Đang chuẩn bị xe mẫu…")}
        </div>
        {!feedback && (
          <div>
            {stageTip(
              drill.kind,
              Math.max(0, next - route.offset),
              route.course.layout,
            ) || "Lái qua các vòng vàng theo thứ tự."}
          </div>
        )}
        {faults.length > 0 && (
          <div>Lỗi {faults.length}: {FAILURE_TEXT[faults.at(-1)!]}</div>
        )}
        <div className="gpn-row-wrap">
          <button
            type="button"
            disabled={!ready}
            className="gpn-btn sm"
            onClick={() => {
              setFeedback("");
              setLeft(drill.seconds);
              setNext(1);
              setFaults([]);
              retry((n) => n + 1);
            }}
          >
            Thử lại
          </button>
          <button type="button" className="gpn-btn sm alt" onClick={onBack}>
            Về sảnh
          </button>
        </div>
      </aside>
      <MobileDriveControls
        bridge={bridge}
        car={drill.license === DRIVING_LICENSE.B}
        mode={settings.driveMode}
        leftHand={settings.leftHand}
        sens={settings.steerSens}
        touchMode={settings.touchControls}
        btnSize={settings.btnSize}
        btnHeight={settings.btnHeight}
        btnOpacity={settings.btnOpacity}
        haptic={settings.haptic}
      />
    </main>
  );
}
