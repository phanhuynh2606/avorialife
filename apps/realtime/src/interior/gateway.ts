// Vào/ra phòng trong nhà (showroom…): phòng là vùng realtime riêng "in:<mã>" nên ai cùng trong phòng mới thấy nhau.
// Chỗ cửa ngoài phố giữ trong socket.data.interior để presence/checkpoint vẫn ghi ở phố (API kiểm "đứng gần" như cũ).
import { InteriorEnterIntentSchema, RealtimeEvents } from "@avoria/contracts";
import {
  DRIVING_GROUND,
  DRIVING_LEGACY,
  DRIVING_LOBBY_EXIT,
  atDrivingStation,
  nearInteriorDoor,
  INTERIORS,
  floorArrival,
  interiorZone,
  isDrivingInterior,
  isNearPoi,
  type Point,
  type ZoneId,
} from "@avoria/game-config";

export interface InteriorSocketData {
  zoneId?: string;
  pos?: Point;
  riding?: boolean;
  vehicle?: string | null;
  chargeUntil?: number;
  vehicleYaw?: number;
  moveCredit?: number;
  lastMoveAt: number;
  lifecycle: number;
  interior?: {
    code: string;
    room: number;
    door: Point;
    doorZone: ZoneId;
    parkedRide?: { vehicle: string; yaw?: number };
    exam?: {
      id: string;
      vehicle: string;
      start?: Point & { r: number };
      pickup?: Point & { r: number };
      return?: Point & { r: number };
    };
  };
}

interface InteriorSocket {
  data: InteriorSocketData;
  on(event: string, fn: (data: unknown) => unknown): unknown;
}

/** Hàm vùng của server.ts (rời vùng cũ, vào vùng mới kèm snapshot/spawn) và báo lỗi cho client. */
export interface InteriorDeps<S extends InteriorSocket> {
  blocked?(): boolean;
  leaveZone(socket: S, keepVisit?: boolean): void;
  enterZone(socket: S, zoneId: string, lifecycle: number): Promise<void>;
  fail(socket: S, code: string, error: string): void;
  /** Số người đang ở một vùng. */
  zoneSize(zoneId: string): number;
  examEntry?(
    socket: S,
    destination: string,
  ): Promise<
    | {
        zoneId: string;
        attemptId: string;
        vehicle: string;
        spawn: Point;
        yaw: number;
        riding?: boolean;
        start?: Point & { r: number };
        pickup?: Point & { r: number };
        return?: Point & { r: number };
      }
    | string
    | null
  >;
  examReturn?(socket: S, attemptId: string): Promise<boolean>;
}

/** Tầng đông nhất còn chỗ để người vào gặp nhau; không thì tầng trống số nhỏ nhất; 0 = mọi tầng đã đầy. */
export function pickRoom(
  capacity: number,
  floors: number,
  size: (room: number) => number,
): number {
  let best = 0;
  let bestSize = -1;
  let empty = 0;
  for (let room = 1; room <= floors; room++) {
    const n = size(room);
    if (n === 0) {
      empty ||= room;
      continue;
    }
    if (n < capacity && n > bestSize) [best, bestSize] = [room, n];
  }
  return best || empty;
}

export function registerInteriorHandlers<S extends InteriorSocket>(
  socket: S,
  deps: InteriorDeps<S>,
): void {
  // Kiểm cửa POI trước khi đổi vùng. Bãi sát hạch còn phải xác nhận lượt thi và xe.
  socket.on(RealtimeEvents.INTERIOR_ENTER, async (raw) => {
    if (deps.blocked?.())
      return deps.fail(
        socket,
        "RIDE_IN_PROGRESS",
        "Hãy kết thúc chuyến Crab trước khi vào nhà.",
      );
    const parse = InteriorEnterIntentSchema.safeParse(raw);
    if (!parse.success)
      return deps.fail(socket, "BAD_INTERIOR", "Gói vào nhà không hợp lệ");
    const { code, room: wanted } = parse.data;
    const d = socket.data;
    const def = INTERIORS[code];
    const origin = d.interior;
    const wantsYard = def?.kind === DRIVING_GROUND.kind && !!def.yard;
    const returning = code === DRIVING_GROUND.code && !!origin?.exam?.pickup;
    const examMove =
      (wantsYard && origin?.code === DRIVING_GROUND.code) || returning;
    // Đang trong nhà này mà xin phòng khác = đổi phòng, giữ chỗ cửa ngoài phố cũ
    const moving =
      def?.kind === "game_hall" &&
      d.interior?.code === code &&
      wanted !== undefined &&
      wanted !== d.interior.room;
    if (
      !def ||
      !d.pos ||
      !d.zoneId ||
      (origin && !moving && !examMove) ||
      (wantsYard && !examMove) ||
      code === DRIVING_LEGACY.code
    )
      return deps.fail(socket, "BAD_INTERIOR", "Không vào được chỗ này");
    if (
      !moving &&
      def.kind !== DRIVING_GROUND.kind &&
      !isNearPoi(d.pos, def.poi)
    )
      return deps.fail(socket, "NOT_IN_RANGE", "Hãy tới gần cửa rồi vào");
    // Chỉ Cung Giải Trí chia tầng; showroom luôn tầng 1
    const hall = def.kind === "game_hall" ? def : null;
    const size = (n: number) => deps.zoneSize(interiorZone(code, n));
    const room = !hall
      ? 1
      : (wanted ?? pickRoom(hall.roomCapacity, hall.floors, size));
    if (hall && !room)
      return deps.fail(
        socket,
        "ROOM_FULL",
        `${def.name} đã kín chỗ, quay lại sau nhé`,
      );
    if (hall && (room > hall.floors || size(room) >= hall.roomCapacity))
      return deps.fail(
        socket,
        "ROOM_FULL",
        "Tầng này đã đầy, hãy chọn tầng khác",
      );
    let exam;
    let nextCode = code;
    const lifecycle = d.lifecycle;
    if (def.kind === DRIVING_GROUND.kind) {
      if (returning) {
        if (
          !nearInteriorDoor(origin!.code, d.pos) ||
          d.riding ||
          !(await deps
            .examReturn?.(socket, origin!.exam!.id)
            .catch(() => false))
        )
          return deps.fail(
            socket,
            "BAD_INTERIOR",
            "Hãy hoàn tất bài thi, trả xe rồi tới cửa về sảnh",
          );
      } else {
        exam = await deps
          .examEntry?.(socket, wantsYard ? code : DRIVING_LEGACY.code)
          .catch(() => undefined);
      }
      if (
        d.lifecycle !== lifecycle ||
        d.interior !== origin ||
        !d.zoneId ||
        !d.pos
      )
        return;
      if (returning && (d.riding || !nearInteriorDoor(origin!.code, d.pos)))
        return;
      if (
        wantsYard &&
        (!atDrivingStation(d.pos, DRIVING_LOBBY_EXIT) || d.riding)
      )
        return deps.fail(
          socket,
          "NOT_IN_RANGE",
          "Hãy đi bộ tới lối ra sân trong sảnh",
        );
      if (!examMove && !isNearPoi(d.pos, def.poi))
        return deps.fail(
          socket,
          "NOT_IN_RANGE",
          "Hãy dừng xe trong vòng xanh trước vòm bên phải",
        );
      if (typeof exam === "string" || (wantsYard && !exam))
        return deps.fail(
          socket,
          "BAD_INTERIOR",
          exam ?? "Chưa kết nối được với sân sát hạch",
        );
      if (exam && !wantsYard) nextCode = DRIVING_LEGACY.code;
    }
    if (deps.blocked?.())
      return deps.fail(
        socket,
        "RIDE_IN_PROGRESS",
        "Hãy kết thúc chuyến Crab trước khi vào nhà.",
      );
    const parkedRide =
      origin?.parkedRide ??
      (!origin && d.riding && d.vehicle
        ? { vehicle: d.vehicle, yaw: d.vehicleYaw }
        : undefined);
    const door = d.interior?.door ?? { ...d.pos };
    const doorZone = d.interior?.doorZone ?? (d.zoneId as ZoneId);
    deps.leaveZone(socket, def.kind === DRIVING_GROUND.kind);
    // đi thang lên thì ló ra ở lỗ thang xuống tầng trên, đi xuống thì đứng chân thang lên tầng dưới
    const from = d.interior?.room;
    const spawn =
      exam?.spawn ??
      (returning
        ? { x: DRIVING_LOBBY_EXIT.x, y: DRIVING_LOBBY_EXIT.y + 2.4 }
        : undefined) ??
      (hall && from ? floorArrival(hall, from, room) : def.spawn);
    d.interior = {
      code: nextCode,
      room,
      door,
      doorZone,
      ...(def.kind === DRIVING_GROUND.kind && { parkedRide }),
      ...(exam && {
        exam: {
          id: exam.attemptId,
          vehicle: exam.vehicle,
          pickup: exam.pickup,
          start: exam.start,
          return: exam.return,
        },
      }),
    };
    d.pos = { ...spawn };
    d.riding = exam ? (exam.riding ?? true) : false;
    d.vehicleYaw =
      exam?.yaw ?? (def.kind === DRIVING_GROUND.kind ? Math.PI : undefined);
    d.moveCredit = 0;
    d.lastMoveAt = Date.now();
    await deps.enterZone(
      socket,
      exam?.zoneId ?? interiorZone(nextCode, room),
      lifecycle,
    );
  });

  // Phòng → phố: về đúng chỗ cửa lúc vào
  socket.on(RealtimeEvents.INTERIOR_LEAVE, async () => {
    const d = socket.data;
    if (!d.interior) return;
    const { code, door, doorZone, exam, parkedRide } = d.interior;
    if (exam?.pickup)
      return deps.fail(socket, "BAD_INTERIOR", "Hãy về sảnh qua cổng sân");
    if (
      code === DRIVING_GROUND.code &&
      (!d.pos || !nearInteriorDoor(code, d.pos))
    )
      return deps.fail(socket, "NOT_IN_RANGE", "Hãy tới cổng chính để ra phố");
    const lifecycle = d.lifecycle;
    deps.leaveZone(socket);
    d.interior = undefined;
    d.pos = { ...door };
    if (isDrivingInterior(code)) {
      d.riding =
        !!parkedRide &&
        d.vehicle === parkedRide.vehicle &&
        Date.now() >= (d.chargeUntil ?? 0);
      d.vehicleYaw = d.riding ? parkedRide?.yaw : undefined;
    }
    d.moveCredit = 0;
    d.lastMoveAt = Date.now();
    await deps.enterZone(socket, doorZone, lifecycle);
  });
}
