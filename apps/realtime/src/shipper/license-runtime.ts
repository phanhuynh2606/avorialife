import { DrivingExamPhase, type PrismaClient } from "@avoria/database";
import {
  DRIVING_PATH_GRACE_MS,
  drivingPathKey,
  type DrivingTracePoint,
  type DrivingTraceSample,
  type ShipperPathSample,
} from "@avoria/domain";
import {
  DRIVING_LICENSE,
  DRIVING_LEGACY,
  DRIVING_FORMER_B,
  DRIVING_FORMER_B_RETURN,
  drivingCourseYard,
  DRIVING_STATIONS,
  drivingCoursePrecinct,
  atDrivingStation,
  DrivingExamSnapshotSchema,
  SHIPPER_ARRIVAL_SAMPLING,
  SHIPPER_CLASS,
  shipperClassForVehicle,
  type VehicleDef,
} from "@avoria/game-config";
import type Redis from "ioredis";

// Chặn kích thước gói nếu một nhịp ghi bị nghẽn; lượt mất dấu không thể được chấm đậu.
const MAX_TRAIL_POINTS = 64;
const BUFFER_RECOVERY_MS = 5 * 60 * 1000;

export type ExamDriver = Omit<ShipperPathSample, "at"> & {
  vehicle: string | null;
  attemptId: string;
};
type Motion = ShipperPathSample & { vehicle: string | null };
interface Track {
  id: string;
  trail: Motion[];
  discardedAt?: number;
}

export function createLicenseRuntime(db: PrismaClient, redis: Redis) {
  const active = new Map<string, Track>();
  const point = (
    { at, x, y, cityVisit, vehicle }: Motion,
    license: string,
    fleet: Record<string, VehicleDef>,
  ): DrivingTracePoint => {
    const expected =
      license === DRIVING_LICENSE.A1 ? SHIPPER_CLASS.MOTO : SHIPPER_CLASS.CAR;
    return {
      at,
      x,
      y,
      cityVisit,
      correctVehicle:
        !!vehicle &&
        Object.hasOwn(fleet, vehicle) &&
        shipperClassForVehicle(fleet[vehicle]) === expected,
    };
  };
  return {
    async entry(
      playerId: string,
      vehicle: string | null,
      vehicles: Record<string, VehicleDef>,
      riding: boolean,
      destination: string,
    ) {
      const attempt = await db.drivingExamAttempt.findFirst({
        where: {
          playerId,
          phase: { in: [DrivingExamPhase.THEORY, DrivingExamPhase.SAFETY] },
        },
        select: { id: true, license: true, snapshot: true, phase: true },
      });
      if (!attempt)
        return destination === DRIVING_LEGACY.code
          ? null
          : "Hãy đăng ký và đậu lý thuyết trước khi ra sân";
      const snapshot = DrivingExamSnapshotSchema.safeParse(attempt.snapshot);
      if (!snapshot.success)
        return "Sa hình chưa sẵn sàng. Mở Trung tâm sát hạch để bỏ thi nếu không thể tiếp tục";
      const [spawn, next] = snapshot.data.course.checkpoints;
      const precinct = drivingCoursePrecinct(spawn!);
      const yard = drivingCourseYard(spawn!, snapshot.data.course.layout);
      if (
        destination === DRIVING_LEGACY.code &&
        (precinct || attempt.phase !== DrivingExamPhase.SAFETY)
      )
        return null;
      if (
        precinct &&
        (destination !== yard?.code ||
          attempt.license !== precinct ||
          attempt.phase !== DrivingExamPhase.SAFETY)
      )
        return "Hãy đậu lý thuyết và tới đúng sân sát hạch";
      if (!precinct && destination !== DRIVING_LEGACY.code)
        return "Lượt thi hiện tại dùng sân cũ. Hãy vào từ cổng chính";
      const expected =
        attempt.license === DRIVING_LICENSE.A1
          ? SHIPPER_CLASS.MOTO
          : SHIPPER_CLASS.CAR;
      if (
        !vehicle ||
        !Object.hasOwn(vehicles, vehicle) ||
        shipperClassForVehicle(vehicles[vehicle]) !== expected
      )
        return expected === SHIPPER_CLASS.MOTO
          ? "Xuống xe, chọn và lên xe máy hoặc xe điện để thi A1"
          : "Xuống xe, chọn và lên ô tô để thi bằng B";
      if (precinct && yard)
        return {
          attemptId: attempt.id,
          vehicle,
          spawn: yard.spawn,
          start: { ...spawn!, r: snapshot.data.course.checkpointRadiusM },
          yaw: Math.PI,
          riding: false,
          pickup: DRIVING_STATIONS[precinct].pickup,
          return:
            yard.code === DRIVING_FORMER_B.code
              ? DRIVING_FORMER_B_RETURN
              : DRIVING_STATIONS[precinct].return,
        };
      if (!riding || attempt.phase !== DrivingExamPhase.SAFETY)
        return "Hãy hoàn thành lý thuyết và lên xe đúng hạng bằng trước khi vào bãi";
      return {
        attemptId: attempt.id,
        vehicle,
        riding: true,
        spawn: spawn!,
        yaw: Math.atan2(next!.x - spawn!.x, next!.y - spawn!.y),
      };
    },
    async canReturn(playerId: string, attemptId: string) {
      const attempt = await db.drivingExamAttempt.findFirst({
        where: {
          playerId,
          id: attemptId,
          phase: {
            in: [
              DrivingExamPhase.SAFETY,
              DrivingExamPhase.PASSED,
              DrivingExamPhase.FAILED,
            ],
          },
        },
        select: { id: true },
      });
      return !!attempt;
    },
    async canPickUp(
      playerId: string,
      attemptId: string,
      position: { x: number; y: number },
      pickup: { x: number; y: number; r: number },
    ) {
      if (!atDrivingStation(position, pickup)) return false;
      const attempt = await db.drivingExamAttempt.findFirst({
        where: { id: attemptId, playerId, phase: DrivingExamPhase.SAFETY },
        select: { id: true },
      });
      return !!attempt;
    },
    moved(
      playerId: string,
      sample: ShipperPathSample & { attemptId: string },
      vehicle: string | null,
    ) {
      let track = active.get(playerId);
      if (track?.id !== sample.attemptId) {
        track = { id: sample.attemptId, trail: [] };
        active.set(playerId, track);
      }
      // Lưu cả chuyển động trước nhịp đầu tiên thấy PRACTICE trong DB.
      if (track.trail.length >= MAX_TRAIL_POINTS)
        track.discardedAt = Math.max(
          track.discardedAt ?? -Infinity,
          track.trail.shift()!.at,
        );
      track.trail.push({ ...sample, vehicle });
    },
    async sample(
      driver: (playerId: string) => ExamDriver | null,
      vehicles: Record<string, VehicleDef>,
    ) {
      const rows = await db.drivingExamAttempt.findMany({
        where: {
          phase: DrivingExamPhase.PRACTICE,
          deadlineAt: { gt: new Date(Date.now() - DRIVING_PATH_GRACE_MS) },
        },
        select: {
          id: true,
          playerId: true,
          license: true,
          deadlineAt: true,
          startedAt: true,
        },
      });
      const now = Date.now();
      const pipe = redis.multi();
      const flushed: Track[] = [];
      for (const [playerId, track] of active) {
        if (driver(playerId)?.attemptId !== track.id) active.delete(playerId);
      }
      for (const attempt of rows) {
        const current = driver(attempt.playerId);
        if (
          current?.attemptId !== attempt.id ||
          !attempt.deadlineAt ||
          !attempt.startedAt
        )
          continue;
        const track = active.get(attempt.playerId);
        const startedAt = attempt.startedAt.getTime();
        const sample: DrivingTraceSample = {
          ...point({ ...current, at: now }, attempt.license, vehicles),
          trail: (track?.trail ?? [])
            .filter((motion) => motion.at >= startedAt)
            .map((motion) => point(motion, attempt.license, vehicles)),
          overflow: (track?.discardedAt ?? -Infinity) >= startedAt,
        };
        const key = drivingPathKey(attempt.id);
        const duration = attempt.deadlineAt.getTime() - startedAt;
        const capacity =
          Math.ceil(
            (duration + DRIVING_PATH_GRACE_MS) / SHIPPER_ARRIVAL_SAMPLING.minMs,
          ) + 2;
        pipe
          .lpush(key, JSON.stringify(sample))
          .ltrim(key, 0, capacity - 1)
          .pexpire(key, duration + BUFFER_RECOVERY_MS);
        const nextTrack: Track = { id: attempt.id, trail: [] };
        active.set(attempt.playerId, nextTrack);
        flushed.push(nextTrack);
      }
      if (pipe.length) {
        try {
          const results = await pipe.exec();
          const error = results?.find(([err]) => err)?.[0];
          if (error) throw error;
          if (!results) throw new Error("Redis không xác nhận ghi đường thi");
        } catch (error) {
          for (const track of flushed) track.discardedAt = Date.now();
          throw error;
        }
      }
    },
  };
}

export type LicenseRuntime = ReturnType<typeof createLicenseRuntime>;
