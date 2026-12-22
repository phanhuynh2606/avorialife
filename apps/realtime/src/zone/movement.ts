import {
  MOVEMENT_CORRECTION_REASON,
  PlayerMoveIntentSchema,
  RealtimeEvents,
  VehicleTransitionIntentSchema,
  type MovementCorrectionEvent,
  type VehicleTransitionEvent,
} from "@avoria/contracts";
import { validatePlayerMovement, type Position } from "@avoria/domain";
import {
  drivingGroundWalkable,
  atDrivingStation,
  FUEL_CONFIG,
  interiorWalkable,
  isCityVaultLanding,
  isPathWalkable,
  RIDE_HANDLING,
  sweepHanoiVehicle,
  VEHICLES,
  vehicleSpeed,
  vehicleAcceleration,
  upgradedVehicle,
  vehicleYawDelta,
  WORLD_CONFIG,
} from "@avoria/game-config";
import type { ChatStore } from "../chat-store";
import type { ShipperRuntime } from "../shipper/runtime";
import type { GameSocket, SocketData } from "../socket-auth";
import { nearbyRooms } from "./area-of-interest";

// Quỹ thời gian đủ nuốt mạng giật vài gói, không đủ để tích dồn dịch chuyển xa.
const MOVE_CREDIT_MAX_S = 0.5;
const VEHICLE_TRANSITION_INTERVAL_MS = 750;
// Khi lên xe, tâm xe lệch khỏi vị trí đứng cạnh cửa đã được server xác nhận.
const VEHICLE_TRANSITION_RANGE_M = 2.5;

// Tốc độ cuối đoạn tối đa khi tăng ga từ vận tốc đã được server chấp nhận.
export function rideLimit(start: number, max: number, accel: number, seconds: number) {
  const initial = Math.min(start, max);
  const ramp = Math.min(seconds, (max - initial) / accel);
  const end = initial + ramp * accel;
  return { end, distance: (initial + end) * ramp / 2 + max * (seconds - ramp) };
}

export function movementBudget(
  state: Pick<SocketData, "rideSpeed" | "moveCredit">,
  from: Position,
  target: Position,
  dt: number,
  speed: number,
  accel?: number,
) {
  const distance = Math.hypot(target.x - from.x, target.y - from.y);
  const elapsed = Math.min(dt + (state.moveCredit ?? 0), 1.5);
  // driveInput tích phân bằng vận tốc cuối bước, mỗi bước tối đa 50 ms.
  const start = Math.min(speed, state.rideSpeed || (accel ?? 0) * 0.025);
  const limit = accel ? rideLimit(start, speed, accel, elapsed) : undefined;
  const valid =
    distance === 0 ||
    (elapsed > 0 &&
      validatePlayerMovement(from, target, elapsed, speed).valid &&
      (!limit || distance <= limit.distance * 1.1 + 0.1));
  // v² = v₀² + 2as. Gói đến cùng lúc vẫn tiêu phần thời gian ứng với quãng đã đi.
  const rideSpeed = accel && distance > 0
    ? Math.min(speed, Math.sqrt(start ** 2 + 2 * accel * distance))
    : 0;
  const rampSeconds = accel && rideSpeed ? (rideSpeed - start) / accel : 0;
  const rampDistance = rampSeconds * (start + rideSpeed) / 2;
  const usedSeconds = (rampSeconds + Math.max(0, distance - rampDistance) / speed) / 1.1;
  const moveCredit = Math.min(Math.max(elapsed - usedSeconds, 0), MOVE_CREDIT_MAX_S);
  return { valid, elapsed, distance, rideSpeed, moveCredit };
}

export function registerMovement(
  socket: GameSocket,
  deps: {
    banReconcileMs: number;
    moderation: ChatStore["getModerationState"];
    shipper?: ShipperRuntime;
    blocked(): boolean;
    fail(socket: GameSocket, code: string, message: string): void;
    kickIfBanned(socket: GameSocket): void;
    isCurrent(socket: GameSocket, lifecycle: number): boolean;
    loadVehicle(socket: GameSocket, notify: boolean): Promise<unknown>;
    flushFuel(socket: GameSocket): Promise<unknown>;
    checkEventVisit(data: SocketData, now: number): void;
    writePresence(data: SocketData): Promise<unknown>;
    onMove(): void;
    publishPosition(
      prev: Position,
      target: Position,
      now: number,
      lifecycle: number,
      ridingChanged: boolean,
    ): Promise<void>;
  },
) {
  const {
    banReconcileMs,
    fail,
    kickIfBanned,
    isCurrent,
    loadVehicle,
    flushFuel,
    checkEventVisit,
    writePresence,
    publishPosition,
  } = deps;
  let latestMove = Promise.resolve();
  const movePlayer = async (data: unknown) => {
    if (deps.blocked()) return;
    const parse = PlayerMoveIntentSchema.safeParse(data);
    if (!parse.success)
      return fail(socket, "BAD_MOVE", "Gói di chuyển không hợp lệ");
    const d = socket.data;
    const { playerId } = d;
    if (!d.zoneId || !d.pos) return fail(socket, "NOT_IN_ZONE", "Chưa ra phố");
    const { targetX, targetY, sequence } = parse.data;
    const target = { x: targetX, y: targetY };
    const lifecycle = d.lifecycle;
    const checkedAt = Date.now();
    // Đối chiếu trạng thái BAN từ DB nếu đã quá ngưỡng banReconcileMs (chống sót socket khi mất pub/sub)
    if (checkedAt - d.modCheckedAt >= banReconcileMs) {
      let mod;
      try {
        mod = await deps.moderation(playerId);
      } catch {
        return fail(
          socket,
          "MODERATION_UNAVAILABLE",
          "Hệ thống kiểm duyệt đang bận",
        );
      }
      if (!isCurrent(socket, lifecycle) || !d.pos || !d.zoneId) return;
      d.modCheckedAt = checkedAt;
      if (!mod || mod.accountStatus !== "ACTIVE") {
        return kickIfBanned(socket);
      }
    }
    if (!isCurrent(socket, lifecycle) || !d.pos || !d.zoneId) return;
    if (parse.data.riding && !d.riding && !d.interior) {
      // Gói lên xe có thể tới trước sự kiện vehicle:changed từ Redis.
      await loadVehicle(socket, false);
      if (!isCurrent(socket, lifecycle) || !d.pos || !d.zoneId) return;
    }
    const exam = d.interior?.exam;
    if (exam?.return && !parse.data.riding && d.riding &&
        (!atDrivingStation(d.pos, exam.return) || !await deps.shipper?.license?.canReturn(playerId, exam.id))) {
      socket.emit(RealtimeEvents.MOVEMENT_CORRECTION, {
        ...d.pos, sequence, riding: true, reason: MOVEMENT_CORRECTION_REASON.COLLISION,
      } satisfies MovementCorrectionEvent);
      return;
    }
    if (exam?.pickup && parse.data.riding && !d.riding) {
      const allowed = await deps.shipper?.license?.canPickUp(playerId, exam.id, d.pos, exam.pickup);
      if (!isCurrent(socket, lifecycle) || !d.pos || !d.zoneId) return;
      if (!allowed) {
        socket.emit(RealtimeEvents.MOVEMENT_CORRECTION, {
          ...d.pos, sequence, reason: MOVEMENT_CORRECTION_REASON.COLLISION, riding: false,
        } satisfies MovementCorrectionEvent);
        return;
      }
    }
    if (!isCurrent(socket, lifecycle) || !d.pos || !d.zoneId || d.interior?.exam !== exam || deps.blocked()) return;
    // Compute against the latest accepted state AFTER async lookups. Each packet only
    // spends actual server time since the last accepted move, never a free 50ms slice.
    const now = Date.now();
    // Quỹ thời gian: 2 gói đến sát nhau (gửi 150ms/gói nhưng mạng dồn) được dùng phần dư của gói trước,
    // tính trung bình vẫn không nhanh hơn tốc độ cho phép; trước đây gói dồn bị kéo lùi làm xe khựng
    const dt = Math.max(0, (now - d.lastMoveAt) / 1000);
    // Xe đang cắm sạc chưa đi được
    const inside = d.interior?.code;
    const examId = exam?.id;
    const driveVehicle = exam?.vehicle ?? d.vehicle;
    const riding =
      (!inside || !!examId) &&
      !!parse.data.riding &&
      !!driveVehicle &&
      (!!exam || Date.now() >= d.chargeUntil);
    // Xe hết xăng chỉ được dắt bộ, nhưng vẫn cho chạy bộ như người đi bộ
    const pet = inside ? null : d.walkingPet;
    const walkBonus =
      pet?.fedUntil && pet.fedUntil.getTime() > now ? pet.walkSpeedBonus : 0;
    const footSpeed = Math.max(
      WORLD_CONFIG.runSpeed,
      WORLD_CONFIG.walkSpeed * (1 + walkBonus),
    );
    const speed = riding
      ? Math.min(
          vehicleSpeed(driveVehicle!, exam ? Infinity : d.fuelM, VEHICLES, exam ? undefined : d.vehicleUpgrades),
          inside
            ? Infinity
            : (deps.shipper?.speedLimit?.(d.playerId) ?? Infinity),
        )
      : footSpeed;
    const def = riding && !exam && driveVehicle ? VEHICLES[driveVehicle] : undefined;
    const accel = def && d.riding
      ? vehicleAcceleration(speed, def.kind === "car", upgradedVehicle(def, d.vehicleUpgrades).accelMul)
      : undefined;
    const { elapsed, distance, valid: speedOk, rideSpeed, moveCredit } =
      movementBudget(d, d.pos, target, dt, speed, accel);
    const vehicleYaw = riding
      ? (parse.data.vehicleYaw ??
        (distance > 0
          ? Math.atan2(target.x - d.pos.x, target.y - d.pos.y)
          : (d.vehicleYaw ?? 0)))
      : undefined;
    const fromYaw = d.riding ? (d.vehicleYaw ?? vehicleYaw) : vehicleYaw;
    const turnRate =
      driveVehicle && VEHICLES[driveVehicle]?.kind === "car"
        ? RIDE_HANDLING.turnRate.car
        : RIDE_HANDLING.turnRate.twoWheels;
    const turnOk =
      fromYaw === undefined ||
      vehicleYaw === undefined ||
      parse.data.vehicleYaw === undefined ||
      Math.abs(vehicleYawDelta(fromYaw, vehicleYaw)) <=
        Math.max(0.1, elapsed * turnRate);
    // Khi lên xe, d.pos là chỗ người đứng cạnh cửa, chưa phải tâm xe.
    const boarding = !d.riding && riding && distance <= VEHICLE_TRANSITION_RANGE_M;
    const pathOk =
      speedOk &&
      turnOk &&
      (parse.data.vault
        ? !inside && !riding && !d.riding && isCityVaultLanding(d.pos, target)
        : inside
          ? examId && riding
            ? drivingGroundWalkable(d.pos, driveVehicle!, inside) &&
              drivingGroundWalkable(target, driveVehicle!, inside)
            : interiorWalkable(inside, d.pos, 0.3, d.interior!.room) &&
              interiorWalkable(inside, target, 0.3, d.interior!.room)
          : vehicleYaw !== undefined && fromYaw !== undefined
            ? (!boarding || isPathWalkable(d.pos, target)) &&
              !sweepHanoiVehicle(
                { ...(boarding ? target : d.pos), yaw: fromYaw },
                { ...target, yaw: vehicleYaw },
                d.vehicle!,
              ).hit
            : isPathWalkable(d.pos, target));
    if (!pathOk) {
      if (
        !inside &&
        speedOk &&
        turnOk &&
        riding &&
        !parse.data.vault &&
        d.cityVisit
      ) {
        void deps.shipper
          ?.collided(d.playerId, now)
          .catch((error) =>
            console.error("[Realtime] Không ghi được va chạm Shipper:", error),
          );
      }
      socket.emit(RealtimeEvents.MOVEMENT_CORRECTION, {
        x: d.pos.x,
        y: d.pos.y,
        sequence,
        reason: !speedOk
          ? MOVEMENT_CORRECTION_REASON.SPEED
          : !turnOk
            ? MOVEMENT_CORRECTION_REASON.TURN
            : MOVEMENT_CORRECTION_REASON.COLLISION,
        ...(parse.data.vehicleYaw !== undefined
          ? { riding: !!d.riding, vehicleYaw: d.vehicleYaw }
          : {}),
      } satisfies MovementCorrectionEvent);
      return;
    }
    d.rideSpeed = rideSpeed;
    d.moveCredit = moveCredit;
    const prevPos = d.pos;
    d.pos = target;
    checkEventVisit(d, now);
    d.lastMoveAt = now;
    if (!inside) {
      d.shipperMeters = (d.shipperMeters ?? 0) + distance;
      if (distance > 0 && d.cityVisit) {
        void deps.shipper
          ?.moved(d.playerId, {
            ...target,
            at: now,
            meters: d.shipperMeters,
            cityVisit: d.cityVisit,
            vehicle: riding ? d.vehicle ?? null : null,
          })
          .catch((error) =>
            console.error(
              "[Realtime] Không ghi được chuyển động ngoài phố:",
              error,
            ),
          );
      }
    } else if (examId && d.cityVisit && (distance > 0 || d.riding !== riding)) {
      deps.shipper?.license?.moved(
        d.playerId,
        {
          ...target,
          at: now,
          meters: 0,
          cityVisit: d.cityVisit,
          attemptId: examId,
          yaw: parse.data.vehicleYaw,
        },
        riding ? (driveVehicle ?? null) : null,
      );
    }
    d.vehicleYaw = vehicleYaw;
    const ridingChanged = !!d.riding !== riding;
    if (d.riding !== riding) {
      d.riding = riding;
      await writePresence(d);
      if (!isCurrent(socket, lifecycle) || !d.pos || !d.zoneId) return;
    }
    deps.onMove();
    if (
      riding && !exam &&
      (VEHICLES[d.vehicle!]?.energy ?? "none") !== "none" &&
      d.fuelM > 0
    ) {
      const used = Math.min(distance, d.fuelM);
      d.fuelM -= used;
      d.fuelUsed += used;
      if (
        !d.vehicleLoading &&
        (d.fuelUsed >= FUEL_CONFIG.flushEveryM || d.fuelM <= 0)
      )
        void flushFuel(socket);
    }

    await publishPosition(prevPos, target, now, lifecycle, ridingChanged);
  };
  const enqueue = (operation: () => void | Promise<void>) => {
    const lifecycle = socket.data.lifecycle;
    latestMove = latestMove
      .then(async () => {
        if (isCurrent(socket, lifecycle)) await operation();
      })
      .catch((error) =>
        console.error("[Realtime] Không xác nhận được di chuyển:", error),
      );
    return latestMove;
  };
  socket.on(RealtimeEvents.PLAYER_MOVE, (data: unknown) =>
    enqueue(() => movePlayer(data)),
  );

  let nextTransitionAt = 0;
  let nextVehicleCheckAt = 0;
  let transitionPending = false;
  socket.on(RealtimeEvents.VEHICLE_TRANSITION, (data: unknown) => {
    const receivedAt = Date.now();
    if (
      transitionPending ||
      receivedAt < nextTransitionAt ||
      !socket.data.zoneId
    )
      return;
    const parsed = VehicleTransitionIntentSchema.safeParse(data);
    if (!parsed.success) return;
    transitionPending = true;
    void enqueue(async () => {
      const d = socket.data;
      const { vehicle, mount, pose } = parsed.data;
      // Đổi xe qua API có thể tới trước bản tin Redis. Chỉ phát clip sau khi đối chiếu xe đang chọn.
      if (mount && !d.riding && vehicle !== d.vehicle) {
        if (!d.pos || d.interior || deps.blocked() || receivedAt < nextVehicleCheckAt ||
            Math.hypot(pose.x - d.pos.x, pose.y - d.pos.y) > VEHICLE_TRANSITION_RANGE_M) return;
        nextVehicleCheckAt = receivedAt + VEHICLE_TRANSITION_INTERVAL_MS;
        const lifecycle = d.lifecycle;
        await loadVehicle(socket, false);
        if (!isCurrent(socket, lifecycle)) return;
      }
      const now = Date.now();
      if (
        !d.zoneId ||
        !d.pos ||
        d.interior ||
        deps.blocked() ||
        now - receivedAt >= VEHICLE_TRANSITION_INTERVAL_MS ||
        vehicle !== d.vehicle ||
        mount === !!d.riding ||
        (mount && now < d.chargeUntil) ||
        Math.hypot(pose.x - d.pos.x, pose.y - d.pos.y) >
          VEHICLE_TRANSITION_RANGE_M
      )
        return;

      nextTransitionAt = now + VEHICLE_TRANSITION_INTERVAL_MS;
      socket
        .to(nearbyRooms(d.zoneId, d.pos))
        .emit(RealtimeEvents.VEHICLE_TRANSITION, {
          ...parsed.data,
          playerId: d.playerId,
        } satisfies VehicleTransitionEvent);
    }).then(() => {
      transitionPending = false;
    });
  });

  return () => latestMove;
}
