// Vào/ra phòng trong nhà (showroom…): phòng là vùng realtime riêng "in:<mã>" nên ai cùng trong phòng mới thấy nhau.
// Chỗ cửa ngoài phố giữ trong socket.data.interior để presence/checkpoint vẫn ghi ở phố (API kiểm "đứng gần" như cũ).
import { InteriorEnterIntentSchema, RealtimeEvents } from "@avoria/contracts";
import { INTERIORS, interiorZone, isNearPoi, type Point, type ZoneId } from "@avoria/game-config";

export interface InteriorSocketData {
  zoneId?: string;
  pos?: Point;
  riding?: boolean;
  lastMoveAt: number;
  lifecycle: number;
  interior?: { code: string; door: Point; doorZone: ZoneId };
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
}

export function registerInteriorHandlers<S extends InteriorSocket>(socket: S, deps: InteriorDeps<S>): void {
  // Phố → phòng: phải đứng ở cửa POI; trong phòng đi bộ, không xe
  socket.on(RealtimeEvents.INTERIOR_ENTER, async (raw) => {
    const parse = InteriorEnterIntentSchema.safeParse(raw);
    if (!parse.success) return deps.fail(socket, "BAD_INTERIOR", "Gói vào nhà không hợp lệ");
    const { code } = parse.data;
    const d = socket.data;
    const def = INTERIORS[code];
    if (!def || !d.pos || !d.zoneId || d.interior) return deps.fail(socket, "BAD_INTERIOR", "Không vào được chỗ này");
    if (!isNearPoi(d.pos, def.poi)) return deps.fail(socket, "NOT_IN_RANGE", "Hãy tới gần cửa rồi vào");
    const lifecycle = d.lifecycle;
    const door = { ...d.pos };
    const doorZone = d.zoneId as ZoneId;
    deps.leaveZone(socket);
    d.interior = { code, door, doorZone };
    d.pos = { ...def.spawn };
    d.riding = false;
    d.lastMoveAt = Date.now();
    await deps.enterZone(socket, interiorZone(code), lifecycle);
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
