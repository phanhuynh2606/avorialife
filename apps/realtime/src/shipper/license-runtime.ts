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
interface Track {
  id: string;
  license: string;
  trail: DrivingTracePoint[];
  overflow: boolean;
}

export function createLicenseRuntime(db: PrismaClient, redis: Redis) {
  let active = new Map<string, Track>();
  let fleet: Record<string, VehicleDef> = {};
  const point = (
    sample: ShipperPathSample,
    vehicle: string | null,
    license: string,
  ): DrivingTracePoint => {
    const expected =
      license === DRIVING_LICENSE.A1 ? SHIPPER_CLASS.MOTO : SHIPPER_CLASS.CAR;
    return {
      at: sample.at,
      x: sample.x,
      y: sample.y,
      cityVisit: sample.cityVisit,
      correctVehicle:
        !!vehicle &&
        Object.hasOwn(fleet, vehicle) &&
        shipperClassForVehicle(fleet[vehicle]) === expected,
    };
  };
  return {
    async entry(
      playerId: string,
      vehicle: string,
      vehicles: Record<string, VehicleDef>,
    ) {
      const attempt = await db.drivingExamAttempt.findFirst({
        where: { playerId, phase: DrivingExamPhase.SAFETY },
        select: { id: true, license: true, snapshot: true },
      });
      if (!attempt) return null;
      const expected =
        attempt.license === DRIVING_LICENSE.A1
          ? SHIPPER_CLASS.MOTO
          : SHIPPER_CLASS.CAR;
      if (
        !Object.hasOwn(vehicles, vehicle) ||
        shipperClassForVehicle(vehicles[vehicle]) !== expected
      )
        return null;
      const snapshot = DrivingExamSnapshotSchema.safeParse(attempt.snapshot);
      if (!snapshot.success) return null;
      const [spawn, next] = snapshot.data.course.checkpoints;
      return {
        attemptId: attempt.id,
        spawn: spawn!,
        yaw: Math.atan2(next!.x - spawn!.x, next!.y - spawn!.y),
      };
    },
    moved(
      playerId: string,
      sample: ShipperPathSample & { attemptId: string },
      vehicle: string | null,
    ) {
      const track = active.get(playerId);
      if (track?.id !== sample.attemptId) return;
      if (track.trail.length >= MAX_TRAIL_POINTS) track.overflow = true;
      else track.trail.push(point(sample, vehicle, track.license));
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
      const nextActive = new Map<string, Track>();
      const pipe = redis.multi();
      fleet = vehicles;
      for (const attempt of rows) {
        const current = driver(attempt.playerId);
        if (
          current?.attemptId !== attempt.id ||
          !attempt.deadlineAt ||
          !attempt.startedAt
        )
          continue;
        const prior = active.get(attempt.playerId);
        const trace = prior?.id === attempt.id ? prior : undefined;
        const sample: DrivingTraceSample = {
          ...point({ ...current, at: now }, current.vehicle, attempt.license),
          trail: trace?.trail ?? [],
          overflow: trace?.overflow ?? false,
        };
        const key = drivingPathKey(attempt.id);
        const duration =
          attempt.deadlineAt.getTime() - attempt.startedAt.getTime();
        const capacity =
          Math.ceil(
            (duration + DRIVING_PATH_GRACE_MS) / SHIPPER_ARRIVAL_SAMPLING.minMs,
          ) + 2;
        pipe
          .lpush(key, JSON.stringify(sample))
          .ltrim(key, 0, capacity - 1)
          .pexpire(key, duration + BUFFER_RECOVERY_MS);
        nextActive.set(attempt.playerId, {
          id: attempt.id,
          license: attempt.license,
          trail: [],
          overflow: false,
        });
      }
      active = nextActive;
      if (pipe.length) {
        try {
          const results = await pipe.exec();
          const error = results?.find(([err]) => err)?.[0];
          if (error) throw error;
          if (!results) throw new Error("Redis không xác nhận ghi đường thi");
        } catch (error) {
          for (const track of active.values()) track.overflow = true;
          throw error;
        }
      }
    },
  };
}

export type LicenseRuntime = ReturnType<typeof createLicenseRuntime>;
