// Vào/ra phòng trong nhà (showroom…): phòng là vùng realtime riêng "in:<mã>" nên ai cùng trong phòng mới thấy nhau.
// Chỗ cửa ngoài phố giữ trong socket.data.interior để presence/checkpoint vẫn ghi ở phố (API kiểm "đứng gần" như cũ).
import { InteriorEnterIntentSchema, RealtimeEvents } from "@avoria/contracts";
import {
  DRIVING_GROUND,
  INTERIORS,
  floorArrival,
  interiorZone,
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
    exam?: { id: string; vehicle: string; doorYaw?: number };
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
  examEntry?(socket: S): Promise<
    | {
        zoneId: string;
        attemptId: string;
        vehicle: string;
        spawn: Point;
        yaw: number;
      }
    | string
    | null
  >;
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
    if (deps.blocked?.()) return deps.fail(socket, "RIDE_IN_PROGRESS", "Hãy kết thúc chuyến Crab trước khi vào nhà.");
    const parse = InteriorEnterIntentSchema.safeParse(raw);
    if (!parse.success)
      return deps.fail(socket, "BAD_INTERIOR", "Gói vào nhà không hợp lệ");
    const { code, room: wanted } = parse.data;
    const d = socket.data;
    const def = INTERIORS[code];
    // Đang trong nhà này mà xin phòng khác = đổi phòng, giữ chỗ cửa ngoài phố cũ
    const moving =
      def?.kind === "game_hall" &&
      d.interior?.code === code &&
      wanted !== undefined &&
      wanted !== d.interior.room;
    if (!def || !d.pos || !d.zoneId || (d.interior && !moving))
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
    const lifecycle = d.lifecycle;
    if (def.kind === DRIVING_GROUND.kind) {
      exam = await deps.examEntry?.(socket).catch(() => null);
      if (d.lifecycle !== lifecycle || d.interior || !d.zoneId || !d.pos)
        return;
      if (!isNearPoi(d.pos, def.poi))
        return deps.fail(
          socket,
          "NOT_IN_RANGE",
          "Hãy dừng xe trong vòng xanh trước vòm bên phải",
        );
      if (!exam || typeof exam === "string")
        return deps.fail(
          socket,
          "BAD_INTERIOR",
          exam ?? "Chưa kết nối được với bãi sát hạch. Hãy thử lại",
        );
    }
    if (deps.blocked?.()) return deps.fail(socket, "RIDE_IN_PROGRESS", "Hãy kết thúc chuyến Crab trước khi vào nhà.");
    const door = d.interior?.door ?? { ...d.pos };
    const doorZone = d.interior?.doorZone ?? (d.zoneId as ZoneId);
    deps.leaveZone(socket, !!exam);
    // đi thang lên thì ló ra ở lỗ thang xuống tầng trên, đi xuống thì đứng chân thang lên tầng dưới
    const from = d.interior?.room;
    const spawn =
      exam?.spawn ??
      (hall && from ? floorArrival(hall, from, room) : def.spawn);
    d.interior = {
      code,
      room,
      door,
      doorZone,
      ...(exam && {
        exam: {
          id: exam.attemptId,
          vehicle: exam.vehicle,
          doorYaw: d.vehicleYaw,
        },
      }),
    };
    d.pos = { ...spawn };
    d.riding = !!exam;
    d.vehicleYaw = exam?.yaw;
    d.moveCredit = 0;
    d.lastMoveAt = Date.now();
    await deps.enterZone(
      socket,
      exam?.zoneId ?? interiorZone(code, room),
      lifecycle,
    );
  });

  // Phòng → phố: về đúng chỗ cửa lúc vào
  socket.on(RealtimeEvents.INTERIOR_LEAVE, async () => {
    const d = socket.data;
    if (!d.interior) return;
    const { door, doorZone, exam } = d.interior;
    const lifecycle = d.lifecycle;
    deps.leaveZone(socket);
    d.interior = undefined;
    d.pos = { ...door };
    if (exam) {
      d.riding =
        d.vehicle === exam.vehicle && Date.now() >= (d.chargeUntil ?? 0);
      d.vehicleYaw = d.riding ? exam.doorYaw : undefined;
    }
    d.moveCredit = 0;
    d.lastMoveAt = Date.now();
    await deps.enterZone(socket, doorZone, lifecycle);
  });
}
