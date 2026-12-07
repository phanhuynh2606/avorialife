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
} from "@avoria/contracts";
import {
  SHIPPER_CLASS,
  SHIPPER_CLASS_LICENSE,
  shipperClassForVehicle,
  VEHICLES,
} from "@avoria/game-config";
import type { GameBridge } from "@avoria/game-client/bridge";
import { api, ApiError, idempotentApi } from "../lib/api";

const path = ApiRoutes.DRIVING_EXAM.BASE;
const { THEORY, SAFETY, PRACTICE, PASSED, FAILED } = DRIVING_EXAM_PHASE;
const STATUS_INTERVAL_MS = 1000;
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
  inGround: boolean,
  groundReady: boolean,
  panelOpen: boolean,
  bridge: GameBridge,
  onChanged: (attempt: DrivingExamView) => void,
) {
  const [board, setBoard] = useState<DrivingExamBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [offset, setOffset] = useState(0);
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
  const course = active?.course;
  const checkpoint = active?.next ?? 0;
  useEffect(() => {
    bridge.send({
      type: "drivingCourse",
      course:
        inGround && (phase === SAFETY || phase === PRACTICE)
          ? course
          : undefined,
      checkpoint,
    });
  }, [bridge, checkpoint, course, inGround, phase]);
  useEffect(
    () => () => bridge.send({ type: "drivingCourse", checkpoint: 0 }),
    [bridge],
  );

  useEffect(() => {
    if (!inCity || phase !== PRACTICE || !attemptId) return;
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
            }),
          }),
        );
        if (!current || version !== applied.current) return;
        apply(attempt);
        setError(null);
        if (attempt.phase !== PRACTICE) {
          if (attempt.phase === PASSED || attempt.phase === FAILED)
            onChanged(attempt);
          return;
        }
      } catch (e) {
        if (current) setError(message(e));
      }
      if (current) timer = setTimeout(judge, STATUS_INTERVAL_MS);
    };
    timer = setTimeout(judge, STATUS_INTERVAL_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [apply, attemptId, inCity, onChanged, phase]);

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
    [apply, onChanged],
  );

  useEffect(() => {
    if (groundReady && phase === SAFETY && attemptId && !missingVehicle)
      void run({ action: DRIVING_EXAM_ACTION.SAFETY, attemptId });
  }, [attemptId, groundReady, missingVehicle, phase, run]);

  return { active, board, error, busy, offset, refresh, run };
}

export type DrivingExamState = ReturnType<typeof useDrivingExam>;
