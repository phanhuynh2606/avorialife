import { randomUUID } from "node:crypto";
import {
  PillionAnswerSchema,
  PillionAskSchema,
  RealtimeEvents as E,
  type PillionState,
} from "@avoria/contracts";
import {
  isPathWalkable,
  isWalkable,
  VEHICLES,
  WORLD_CONFIG,
} from "@avoria/game-config";
import type { Position } from "@avoria/domain";
import type { GameSocket } from "../socket-auth";
import type { createPositionPublisher } from "./area-of-interest";

const rules = WORLD_CONFIG.pillion;

function beside(pos: Position, yaw: number) {
  for (const radius of [1.6, 1, 0.5]) {
    for (let i = 0; i < 8; i++) {
      const angle =
        yaw + (i % 2 ? Math.PI : 0) + (Math.floor(i / 2) * Math.PI) / 4;
      const point = {
        x: pos.x + radius * Math.cos(angle),
        y: pos.y - radius * Math.sin(angle),
      };
      if (isWalkable(point) && isPathWalkable(pos, point)) return point;
    }
  }
  return pos;
}

export function createPillion(
  deps: {
    areFriends?(a: string, b: string): Promise<boolean>;
    minigameInviteBlocked?(a: string, b: string): Promise<boolean>;
    loadMarriage?(id: string): Promise<{ spouseId: string } | null>;
  },
  fail: (s: GameSocket, code: string, message: string) => void,
) {
  type Rider = {
    socket: GameSocket;
    busy(): boolean;
    publish: ReturnType<typeof createPositionPublisher>;
    passengers: Set<Rider>;
    driver?: Rider;
    invite?: { id: string; driver: Rider; expiresAt: number; vehicle: string };
  };
  const online = new Map<string, Rider>();

  function travel(guest: Rider, driver: Rider, leave = false) {
    const d = guest.socket.data,
      source = driver.socket.data;
    const prev = d.pos;
    if (!prev) return;
    const yaw = source.vehicleYaw ?? d.npcRideYaw ?? 0;
    const vehicle = d.passengerVehicle ?? source.vehicle!;
    const changed = leave || !d.passengerVehicle;
    if (leave) {
      driver.passengers.delete(guest);
      guest.driver = undefined;
    }
    d.passengerVehicle = leave ? undefined : vehicle;
    d.npcRideYaw = leave ? undefined : yaw;
    d.pos = leave ? beside(prev, yaw) : source.pos!;
    d.moveCredit = 0;
    d.lastMoveAt = Date.now();
    if (changed)
      guest.socket.emit(E.PILLION_STATE, {
        driverId: source.playerId,
        driver: leave ? null : source.username,
        vehicle,
        pose: { ...d.pos, yaw },
      } satisfies PillionState);
    void guest
      .publish(prev, d.pos, d.lastMoveAt, d.lifecycle, changed)
      .catch((error) => console.error("pillion publish", error));
  }

  function update(socket: GameSocket, leaving = false) {
    const rider = online.get(socket.data.playerId);
    if (!rider || rider.socket !== socket) return;
    if (leaving) {
      rider.invite = undefined;
      if (rider.driver) travel(rider, rider.driver, true);
    }
    for (const guest of rider.passengers)
      travel(
        guest,
        rider,
        leaving ||
          !socket.data.riding ||
          !socket.data.pos ||
          guest.busy() ||
          rider.busy(),
      );
  }

  async function related(driver: Rider, guest: Rider) {
    const a = driver.socket.data,
      b = guest.socket.data;
    const [blocked, friends, spouse] = await Promise.all([
      deps.minigameInviteBlocked?.(a.playerId, b.playerId),
      deps.areFriends?.(a.playerId, b.playerId),
      deps.loadMarriage?.(a.playerId),
    ]);
    return blocked === false && (friends || spouse?.spouseId === b.playerId);
  }

  function available(driver: Rider, guest: Rider) {
    const a = driver.socket.data,
      b = guest.socket.data;
    return (
      driver !== guest &&
      driver.socket.connected &&
      guest.socket.connected &&
      a.zoneId &&
      a.zoneId === b.zoneId &&
      !a.interior &&
      !b.interior &&
      a.pos &&
      b.pos &&
      !driver.busy() &&
      !guest.busy() &&
      !guest.driver &&
      !b.riding &&
      a.riding &&
      a.vehicle &&
      driver.passengers.size + 1 < (VEHICLES[a.vehicle]?.seats ?? 1) &&
      Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y) <= rules.rangeM &&
      isPathWalkable(b.pos, a.pos)
    );
  }

  function register(
    socket: GameSocket,
    publish: Rider["publish"],
    busy: Rider["busy"],
  ) {
    const me: Rider = { socket, publish, busy, passengers: new Set() };
    const id = socket.data.playerId;
    online.set(id, me);
    let nextAsk = 0;
    const reject = () =>
      fail(
        socket,
        "PILLION_UNAVAILABLE",
        "Không thể đi cùng. Hãy kiểm tra khoảng cách, quan hệ và chỗ trống.",
      );
    socket.on(E.PILLION_ASK, async (raw: unknown) => {
      const parsed = PillionAskSchema.safeParse(raw);
      if (!parsed.success || Date.now() < nextAsk) return reject();
      nextAsk = Date.now() + rules.cooldownMs;
      const guest = online.get(parsed.data.targetId);
      if (
        !guest ||
        !available(me, guest) ||
        !(await related(me, guest).catch(() => false)) ||
        !available(me, guest) ||
        (guest.invite && guest.invite.expiresAt > Date.now())
      )
        return reject();
      const expiresAt = Date.now() + rules.inviteMs;
      const token = randomUUID();
      guest.invite = {
        driver: me,
        id: token,
        expiresAt,
        vehicle: socket.data.vehicle!,
      };
      setTimeout(() => {
        if (guest.invite?.id === token) guest.invite = undefined;
      }, rules.inviteMs).unref();
      guest.socket.emit(E.PILLION_INVITE, {
        id: token,
        name: socket.data.username,
        expiresAt,
      });
    });
    socket.on(E.PILLION_ANSWER, async (raw: unknown) => {
      const parsed = PillionAnswerSchema.safeParse(raw);
      const invite = me.invite;
      if (!parsed.success || !invite || invite.id !== parsed.data.id)
        return reject();
      me.invite = undefined;
      if (!parsed.data.accept) return;
      const driver = invite.driver;
      if (
        Date.now() >= invite.expiresAt ||
        !(await related(driver, me).catch(() => false)) ||
        Date.now() >= invite.expiresAt ||
        driver.socket.data.vehicle !== invite.vehicle ||
        !available(driver, me)
      )
        return reject();
      me.driver = driver;
      driver.passengers.add(me);
      travel(me, driver);
    });
    socket.on(E.PILLION_LEAVE, () => {
      if (me.driver) travel(me, me.driver, true);
    });
    socket.on("disconnect", () => {
      update(socket, true);
      if (online.get(id) === me) online.delete(id);
    });
  }
  return { register, update };
}
