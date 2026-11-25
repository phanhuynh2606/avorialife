// Vào/ra phòng trong nhà (showroom…): phòng là vùng realtime riêng "in:<mã>" nên ai cùng trong phòng mới thấy nhau.
// Chỗ cửa ngoài phố giữ trong socket.data.interior để presence/checkpoint vẫn ghi ở phố (API kiểm "đứng gần" như cũ).
import { InteriorEnterIntentSchema, RealtimeEvents } from "@avoria/contracts";
import { INTERIORS, floorArrival, interiorZone, isNearPoi, type Point, type ZoneId } from "@avoria/game-config";

export interface InteriorSocketData {
  zoneId?: string;
  pos?: Point;
  riding?: boolean;
  lastMoveAt: number;
  lifecycle: number;
  interior?: { code: string; room: number; door: Point; doorZone: ZoneId };
}

interface InteriorSocket {
  data: InteriorSocketData;
  on(event: string, fn: (data: unknown) => unknown): unknown;
}

/** Hàm vùng của server.ts (rời vùng cũ, vào vùng mới kèm snapshot/spawn) và báo lỗi cho client. */
export interface InteriorDeps<S extends InteriorSocket> {
  leaveZone(socket: S): void;
  enterZone(socket: S, zoneId: string, lifecycle: number): Promise<void>;
  fail(socket: S, code: string, error: string): void;
  /** Số người đang ở một vùng. */
  zoneSize(zoneId: string): number;
}

/** Tầng đông nhất còn chỗ để người vào gặp nhau; không thì tầng trống số nhỏ nhất; 0 = mọi tầng đã đầy. */
export function pickRoom(capacity: number, floors: number, size: (room: number) => number): number {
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

export function registerInteriorHandlers<S extends InteriorSocket>(socket: S, deps: InteriorDeps<S>): void {
  // Phố → phòng: phải đứng ở cửa POI; trong phòng đi bộ, không xe
  socket.on(RealtimeEvents.INTERIOR_ENTER, async (raw) => {
    const parse = InteriorEnterIntentSchema.safeParse(raw);
    if (!parse.success) return deps.fail(socket, "BAD_INTERIOR", "Gói vào nhà không hợp lệ");
    const { code, room: wanted } = parse.data;
    const d = socket.data;
    const def = INTERIORS[code];
    // Đang trong nhà này mà xin phòng khác = đổi phòng, giữ chỗ cửa ngoài phố cũ
    const moving = d.interior?.code === code && wanted !== undefined && wanted !== d.interior.room;
    if (!def || !d.pos || !d.zoneId || (d.interior && !moving)) return deps.fail(socket, "BAD_INTERIOR", "Không vào được chỗ này");
    if (!moving && !isNearPoi(d.pos, def.poi)) return deps.fail(socket, "NOT_IN_RANGE", "Hãy tới gần cửa rồi vào");
    // Chỉ Cung Giải Trí chia tầng; showroom luôn tầng 1
    const hall = def.kind === "game_hall" ? def : null;
    const size = (n: number) => deps.zoneSize(interiorZone(code, n));
    const room = !hall ? 1 : wanted ?? pickRoom(hall.roomCapacity, hall.floors, size);
    if (hall && !room) return deps.fail(socket, "ROOM_FULL", `${def.name} đã kín chỗ, quay lại sau nhé`);
    if (hall && (room > hall.floors || size(room) >= hall.roomCapacity))
      return deps.fail(socket, "ROOM_FULL", "Tầng này đã đầy, hãy chọn tầng khác");
    const lifecycle = d.lifecycle;
    const door = d.interior?.door ?? { ...d.pos };
    const doorZone = d.interior?.doorZone ?? (d.zoneId as ZoneId);
    deps.leaveZone(socket);
    // đi thang lên thì ló ra ở lỗ thang xuống tầng trên, đi xuống thì đứng chân thang lên tầng dưới
    const from = d.interior?.room;
    const spawn = hall && from ? floorArrival(hall, from, room) : def.spawn;
    d.interior = { code, room, door, doorZone };
    d.pos = { ...spawn };
    d.riding = false;
    d.lastMoveAt = Date.now();
    await deps.enterZone(socket, interiorZone(code, room), lifecycle);
  });

  // Phòng → phố: về đúng chỗ cửa lúc vào
  socket.on(RealtimeEvents.INTERIOR_LEAVE, async () => {
    const d = socket.data;
    if (!d.interior) return;
    const { door, doorZone } = d.interior;
    const lifecycle = d.lifecycle;
    deps.leaveZone(socket);
    d.interior = undefined;
    d.pos = { ...door };
    d.lastMoveAt = Date.now();
    await deps.enterZone(socket, doorZone, lifecycle);
  });
}
