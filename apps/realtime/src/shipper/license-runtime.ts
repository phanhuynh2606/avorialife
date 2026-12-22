import { DrivingExamPhase, type PrismaClient } from "@avoria/database";
import {
  EXAM_VEHICLES,
  DRIVING_LICENSE,
  DRIVING_LEGACY,
  DRIVING_FORMER_B,
  DRIVING_FORMER_B_RETURN,
  drivingCourseYard,
  DRIVING_STATIONS,
  drivingCoursePrecinct,
  atDrivingStation,
  DrivingExamSnapshotSchema,
  SHIPPER_CLASS,
  shipperClassForVehicle,
  type VehicleDef,
} from "@avoria/game-config";

export function createLicenseRuntime(db: PrismaClient) {
  return {
    async entry(
      playerId: string,
      vehicles: Record<string, VehicleDef>,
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
      const vehicle =
        attempt.license === DRIVING_LICENSE.A1
          ? EXAM_VEHICLES.A1
          : EXAM_VEHICLES.B;
      if (
        !vehicle ||
        !Object.hasOwn(vehicles, vehicle) ||
        shipperClassForVehicle(vehicles[vehicle]) !== expected
      )
        return "Xe thi của trung tâm chưa sẵn sàng";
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
      if (attempt.phase !== DrivingExamPhase.SAFETY)
        return "Hãy hoàn thành lý thuyết trước khi vào bãi";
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
            in: [DrivingExamPhase.PASSED, DrivingExamPhase.FAILED],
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
  };
}

export type LicenseRuntime = ReturnType<typeof createLicenseRuntime>;
