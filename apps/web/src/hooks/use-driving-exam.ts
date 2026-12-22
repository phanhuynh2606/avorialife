import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiRoutes,
  DRIVING_EXAM_ACTION,
  DRIVING_EXAM_PHASE,
  DrivingExamBoardSchema,
  DrivingExamViewSchema,
  type DrivingExamBoard,
  type DrivingExamCommand,
  type DrivingExamView,
  type DrivingPracticeReport,
} from "@avoria/contracts";
import {
  SHIPPER_CLASS,
  SHIPPER_CLASS_LICENSE,
  shipperClassForVehicle,
  VEHICLES,
  DRIVING_CHECK_IN,
  DRIVING_LICENSE,
  DRIVING_GROUND,
  DRIVING_LEGACY,
  DRIVING_LOBBY_EXIT,
  DRIVING_STATIONS,
  drivingCourseYard,
  DRIVING_FORMER_B,
  DRIVING_FORMER_B_RETURN,
  isDrivingInterior,
  drivingCoursePrecinct,
  atDrivingStation,
} from "@avoria/game-config";
import type { GameBridge, GameEvent } from "@avoria/game-client/bridge";
import { api, ApiError, idempotentApi } from "../lib/api";
import { judgeDrivingPractice } from "../lib/driving-judge";

const path = ApiRoutes.DRIVING_EXAM.BASE;
const { THEORY, SAFETY, PRACTICE, PASSED, FAILED } = DRIVING_EXAM_PHASE;
const STATUS_INTERVAL_MS = 1000;
const EMPTY_STATIONS = {
  position: undefined as Extract<GameEvent, { type: "cityMove" }> | undefined,
  checkIn: false,
  yardDoor: false,
  theory: false,
  pickup: false,
  start: false,
  return: false,
  riding: false,
};
const message = (error: unknown) =>
  error instanceof ApiError
    ? error.message
    : "Không kết nối được với trung tâm sát hạch";

export function drivingExamVehicleBlock(
  attempt: DrivingExamView | undefined,
  vehicle: string | null,
  inGround: boolean,
) {
  if (!attempt) return null;
  const currentClass = shipperClassForVehicle(
    vehicle ? VEHICLES[vehicle] : undefined,
  );
  if (
    !inGround &&
    (attempt.phase === THEORY || attempt.phase === SAFETY) &&
    (currentClass === SHIPPER_CLASS.BIKE ||
      SHIPPER_CLASS_LICENSE[currentClass] !== attempt.license)
  )
    return null;
  return "Kết thúc lượt thi sát hạch trước khi đổi xe";
}

export function useDrivingExam(
  enabled: boolean,
  inCity: boolean,
  interior: string | null,
  groundReady: boolean,
  panelOpen: boolean,
  theoryOpen: boolean,
  bridge: GameBridge,
  onChanged: (attempt: DrivingExamView) => void,
) {
  const inGround = isDrivingInterior(interior);
  const lobby = interior === DRIVING_GROUND.code;
  const [board, setBoard] = useState<DrivingExamBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [offset, setOffset] = useState(0);
  const [result, setCompleted] = useState<DrivingExamView>();
  const lastMove = useRef<Extract<GameEvent, { type: "cityMove" }> | undefined>(undefined);
  useEffect(() => { lastMove.current = undefined; }, [bridge, interior]);
  const [stations, setStations] = useState(EMPTY_STATIONS);
  const busyRef = useRef(false);
  const applied = useRef(0);
  const active = board?.attempts.find(
    (v) => v.phase === THEORY || v.phase === SAFETY || v.phase === PRACTICE,
  );

  const apply = useCallback((attempt: DrivingExamView) => {
    applied.current++;
    setBoard(
      (current) =>
        current && {
          ...current,
          attempts: [
            {
              ...attempt,
              course:
                current.attempts.find((item) => item.id === attempt.id)
                  ?.course ?? attempt.course,
            },
            ...current.attempts.filter(
              (item) => item.license !== attempt.license,
            ),
          ],
          licenses:
            attempt.phase === PASSED &&
            !current.licenses.includes(attempt.license)
              ? [...current.licenses, attempt.license]
              : current.licenses,
        },
    );
  }, []);

  const refresh = useCallback(
    async (stillCurrent: () => boolean = () => true) => {
      const version = applied.current;
      try {
        const next = DrivingExamBoardSchema.parse(await api(path));
        if (version !== applied.current || !stillCurrent()) return;
        setBoard((current) => ({
          ...next,
          attempts: next.attempts.map((attempt) => {
            const prior = current?.attempts.find(
              (value) =>
                value.id === attempt.id && value.phase === attempt.phase,
            );
            return prior && attempt.phase === PRACTICE ? prior : attempt;
          }),
        }));
        setOffset(Date.parse(next.serverNow) - Date.now());
        setError(null);
      } catch (e) {
        if (stillCurrent()) setError(message(e));
      }
    },
    [],
  );

  useEffect(() => {
    if (!enabled) return;
    let current = true;
    void refresh(() => current);
    return () => {
      current = false;
    };
  }, [enabled, inCity, panelOpen, refresh]);

  const attemptId = active?.id;
  const phase = active?.phase;
  const missingVehicle = !!(
    active && board?.missingVehicleReasons?.[active.license]
  );
  // Reload can restore the yard after the server has already graded the attempt.
  const completed = result ?? (!active && inGround && !lobby
    ? board?.attempts.find(({ course }) => {
        const first = course.checkpoints[0];
        return first && drivingCourseYard(first, course.layout)?.code === interior;
      })
    : undefined);
  const course = active?.course;
  const shownCourse = course ?? (inGround ? completed?.course : undefined);
  const first = shownCourse?.checkpoints[0];
  const startX = first?.x;
  const startY = first?.y;
  const startRadius = shownCourse?.checkpointRadiusM;
  const precinct = first && drivingCoursePrecinct(first);
  const yardCode = first && drivingCourseYard(first, shownCourse?.layout)?.code;
  const theoryStation =
    active?.license === DRIVING_LICENSE.B
      ? DRIVING_STATIONS.B.theory
      : DRIVING_STATIONS.A1.theory;
  const checkpoint = active?.next ?? 0;
  const deadlineAt = active?.deadlineAt;
  const yardStations = precinct && DRIVING_STATIONS[precinct];
  const destination = !inGround ? undefined
    : lobby ? phase === THEORY ? theoryStation
      : phase === SAFETY ? DRIVING_LOBBY_EXIT
      : completed ? DRIVING_GROUND.door : DRIVING_CHECK_IN
    : completed ? stations.riding
      ? yardCode === DRIVING_FORMER_B.code ? DRIVING_FORMER_B_RETURN : yardStations?.return
      : first && drivingCourseYard(first, shownCourse?.layout)?.door
    : phase === SAFETY && !stations.riding ? yardStations?.pickup
    : shownCourse?.checkpoints[checkpoint];
  const targetX = destination?.x;
  const targetY = destination?.y;
  useEffect(() => {
    // Legacy attempts enter from the street and have no return station.
    if (interior === DRIVING_LEGACY.code && completed && !active)
      bridge.emit({ type: "leaveInterior" });
  }, [bridge, interior, completed, active]);

  useEffect(() => {
    bridge.send({
      type: "drivingCourse",
      target: targetX !== undefined && targetY !== undefined ? { x: targetX, y: targetY } : undefined,
      theoryX: lobby && phase === THEORY ? theoryStation.x : undefined,
      course:
        inGround &&
        !lobby &&
        (phase === SAFETY || phase === PRACTICE || precinct || completed)
          ? shownCourse
          : undefined,
      checkpoint: active ? checkpoint : undefined,
      signalEpoch: deadlineAt ? Date.parse(deadlineAt) - offset : undefined,
    });
  }, [
    bridge,
    active,
    checkpoint,
    theoryStation,
    targetX,
    targetY,
    shownCourse,
    completed,
    inGround,
    lobby,
    phase,
    precinct,
    deadlineAt,
    offset,
  ]);
  useEffect(
    () => () => bridge.send({ type: "drivingCourse" }),
    [bridge],
  );

  useEffect(() => {
    if (!inGround) setCompleted(undefined);
    // Đứng yên không phát lại cityMove, nên chỉ reset khi đổi phòng hoặc mốc thi.
    setStations(EMPTY_STATIONS);
    if (!inGround) return;
    const zone = precinct && DRIVING_STATIONS[precinct];
    const yard = yardCode && interior === yardCode;
    const returnStation =
      yardCode === DRIVING_FORMER_B.code
        ? DRIVING_FORMER_B_RETURN
        : zone && zone.return;
    const update = (event: GameEvent) => {
      if (event.type !== "cityMove") return;
      lastMove.current = event;
      const next = {
        checkIn: lobby && atDrivingStation(event, DRIVING_CHECK_IN),
        yardDoor: lobby && atDrivingStation(event, DRIVING_LOBBY_EXIT),
        theory:
          lobby && !event.riding && atDrivingStation(event, theoryStation),
        pickup: !!(yard && zone && atDrivingStation(event, zone.pickup)),
        start: !!(
          yard &&
          startX !== undefined &&
          startY !== undefined &&
          startRadius !== undefined &&
          atDrivingStation(event, {
            x: startX,
            y: startY,
            r: startRadius,
          })
        ),
        return: !!(
          yard &&
          returnStation &&
          atDrivingStation(event, returnStation)
        ),
        riding: !!event.riding,
        position: event,
      };
      setStations((old) =>
        old.checkIn === next.checkIn &&
        old.yardDoor === next.yardDoor &&
        old.theory === next.theory &&
        old.pickup === next.pickup &&
        old.start === next.start &&
        old.return === next.return &&
        old.riding === next.riding &&
        old.position &&
        Math.hypot(old.position.x - event.x, old.position.y - event.y) < 0.5 &&
        Math.abs(old.position.heading - event.heading) < Math.PI / 36
          ? old : next,
      );
    };
    if (lastMove.current) update(lastMove.current);
    return bridge.onEvent(update);
  }, [
    bridge,
    startX,
    startY,
    startRadius,
    inGround,
    interior,
    lobby,
    precinct,
    theoryStation,
    yardCode,
  ]);

  useEffect(() => {
    if (
      !theoryOpen ||
      !lobby ||
      !stations.theory ||
      missingVehicle ||
      phase !== THEORY
    )
      return;
    const { x, y } = theoryStation;
    bridge.send({ type: "drivingTheorySeat", seat: { x, z: y, yaw: Math.PI } });
    return () => {
      bridge.send({ type: "drivingTheorySeat" });
    };
  }, [
    bridge,
    lobby,
    missingVehicle,
    phase,
    stations.theory,
    theoryOpen,
    theoryStation,
  ]);

  // Chỉ tự chấm lượt đã theo dõi từ vạch xuất phát; tải lại trang giữa bài thì máy chủ chấm tiếp.
  const watched = useRef<string | undefined>(undefined);
  const [report, setReport] = useState<{ attemptId: string } & DrivingPracticeReport>();
  const local = phase === PRACTICE && watched.current === attemptId;
  const activeRef = useRef(active);
  activeRef.current = active;
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  useEffect(() => {
    if (phase === SAFETY) watched.current = attemptId;
  }, [phase, attemptId]);
  useEffect(() => {
    const attempt = activeRef.current;
    if (!local || !attemptId || !attempt?.deadlineAt) return;
    return judgeDrivingPractice(
      bridge,
      attempt.course,
      Date.parse(attempt.deadlineAt) - offsetRef.current,
      lastMove.current,
      (next) => {
        const current = activeRef.current;
        if (current?.id === attemptId) apply({ ...current, next });
      },
      (graded) => setReport({ attemptId, ...graded }),
    );
  }, [apply, attemptId, bridge, local]);
  const graded = report?.attemptId === attemptId ? report : undefined;

  useEffect(() => {
    if (!inCity || phase !== PRACTICE || !attemptId || (local && !graded)) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    const judge = async () => {
      const version = applied.current;
      try {
        const attempt = DrivingExamViewSchema.parse(
          await api(path, {
            method: "POST",
            body: JSON.stringify({
              action: DRIVING_EXAM_ACTION.JUDGE,
              attemptId,
              report: graded && { result: graded.result, next: graded.next },
            }),
          }),
        );
        if (!current || version !== applied.current) return;
        apply(attempt);
        setError(null);
        if (attempt.phase !== PRACTICE) {
          if (attempt.phase === PASSED || attempt.phase === FAILED) {
            if (inGround) setCompleted(attempt);
            onChanged(attempt);
          }
          return;
        }
      } catch (e) {
        if (current) setError(message(e));
      }
      if (current) timer = setTimeout(judge, STATUS_INTERVAL_MS);
    };
    timer = setTimeout(judge, graded ? 0 : STATUS_INTERVAL_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [apply, attemptId, graded, inCity, inGround, local, onChanged, phase]);

  const run = useCallback(
    async (command: Exclude<DrivingExamCommand, { action: "judge" }>) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setError(null);
      try {
        const request =
          command.action === DRIVING_EXAM_ACTION.START ? idempotentApi : api;
        const attempt = DrivingExamViewSchema.parse(
          await request(path, {
            method: "POST",
            body: JSON.stringify(command),
          }),
        );
        apply(attempt);
        if (attempt.phase === FAILED && isDrivingInterior(interior) && !lobby)
          setCompleted(attempt);
        if (
          command.action === DRIVING_EXAM_ACTION.START ||
          attempt.phase === FAILED
        )
          onChanged(attempt);
        return attempt;
      } catch (e) {
        setError(message(e));
        return undefined;
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [apply, interior, lobby, onChanged],
  );

  useEffect(() => {
    if (
      groundReady &&
      !lobby &&
      phase === SAFETY &&
      attemptId &&
      !missingVehicle &&
      !precinct
    )
      void run({ action: DRIVING_EXAM_ACTION.SAFETY, attemptId });
  }, [attemptId, groundReady, lobby, missingVehicle, phase, precinct, run]);

  const ride = (on: boolean) => bridge.send({ type: "toggleRide", on });
  return {
    active,
    board,
    error,
    busy,
    offset,
    refresh,
    run,
    completed,
    precinct,
    yardCode,
    stations,
    target: destination,
    ride,
    lobby,
  };
}

export type DrivingExamState = ReturnType<typeof useDrivingExam>;
