import {
  DEFAULT_GAMEPLAY_CONFIG,
  VEHICLES,
  type HanoiAmbientTrack,
} from "@avoria/game-config";
import type { AmbientKind } from "./ambient-models";

type Link = HanoiAmbientTrack["links"][number];
type Leg = Omit<HanoiAmbientTrack, "links">;
const SPEED = { car: 9, motorbike: 10, walker: 1.35 };
const LENGTH = { car: 2.8, motorbike: 1.05, walker: 0.3 };
const WIDTH = { car: 1.12, motorbike: 0.38, walker: 0.3 };
const NEARBY_RADIUS = 25;
const HEADWAY_SECONDS = 0.85;
const LEAD_SPEED_WEIGHT = 0.3;
const BRAKE = 6;
const MAX_YIELD_SECONDS = 3;
const ARRIVAL_TOLERANCE = 0.45;
const JUNCTION_BUFFER = 3.2;
// Phanh gấp khi bị tạt đầu sát: dừng kịp như xe thật thay vì khựng đứng một khung.
const EMERGENCY_BRAKE = 12;
const HORN_SPEED = 3;
// Va chạm với xe người chơi: tốc độ áp sát tối thiểu, thời gian đứng lại và đà lùi.
const CONTACT_SPEED = 1.5;
const CONTACT_REACH = 0.2;
const CONTACT_HOLD_SECONDS = 1.5;
const RECOIL_SHARE = 0.35;
const MAX_RECOIL_SPEED = 2.5;
const RECOIL_DECEL = 6;

/** Cùng lịch mặc định với Crab, chỉ điều chỉnh số instance trong giới hạn đồ họa. */
/** Người chơi thật đang thấy ngoài phố; mỗi người thay chỗ một bot cùng loại. */
export const streetPlayers: Record<AmbientKind, number> = { car: 0, motorbike: 0, walker: 0 };

export function countStreetPlayers(
  players: Iterable<{ riding?: boolean; vehicle?: string | null }>,
) {
  const counts: Record<AmbientKind, number> = { car: 0, motorbike: 0, walker: 0 };
  for (const { riding, vehicle } of players)
    counts[
      !riding || !vehicle ? "walker" : VEHICLES[vehicle]?.kind === "car" ? "car" : "motorbike"
    ]++;
  return counts;
}

export function ambientDensity(hour: number) {
  const { demandByHour, nightBonus } = DEFAULT_GAMEPLAY_CONFIG.shipper;
  const minute = Math.round(hour * 60);
  if (
    demandByHour.some(
      ({ startMinute, endMinute }) =>
        minute >= startMinute && minute < endMinute,
    )
  )
    return 1;
  const { startMinute, endMinute } = nightBonus;
  const night =
    startMinute < endMinute
      ? minute >= startMinute && minute < endMinute
      : minute >= startMinute || minute < endMinute;
  return night ? 0.35 : 0.7;
}

interface Body {
  speed?: number;
  x: number;
  z: number;
  yaw: number;
  halfLength: number;
  halfWidth: number;
}
export interface RoadUser extends Body {
  kind: AmbientKind;
  track: HanoiAmbientTrack;
  leg: Leg;
  next: Link;
  offset: number;
  traveled: number;
  speed: number;
  steering: number;
  waiting: number;
  priorityUntil: number;
  /** Tín hiệu âm thanh và hình ảnh của bước vừa chạy. */
  skidding: boolean;
  honk: boolean;
  impact: number;
  hold: number;
  recoil: number;
}
type Obstacle = (x: number, z: number) => boolean;
const angle = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));

function choose(track: HanoiAmbientTrack) {
  return track.links[Math.floor(Math.random() * track.links.length)]!;
}

export function spawnRoadUser(
  kind: AmbientKind,
  track: HanoiAmbientTrack,
  t: number,
  bounds?: { min: { x: number; z: number }; max: { x: number; z: number } } | null,
): RoadUser {
  return {
    kind,
    track,
    leg: track,
    next: choose(track),
    offset: track.length * t,
    yaw: track.yaw,
    x: track.a.x + (track.b.x - track.a.x) * t,
    z: track.a.y + (track.b.y - track.a.y) * t,
    // Giữ khoảng nhường đường cũ, chỉ nới khi thân xe thật vượt ra ngoài.
    halfLength: bounds ? Math.max(LENGTH[kind], -bounds.min.z, bounds.max.z) : LENGTH[kind],
    halfWidth: bounds ? Math.max(WIDTH[kind], -bounds.min.x, bounds.max.x) : WIDTH[kind],
    speed: SPEED[kind],
    steering: 0,
    traveled: 0,
    waiting: 0,
    priorityUntil: 0,
    honk: false,
    skidding: false,
    impact: 0,
    hold: 0,
    recoil: 0,
  };
}

// Separating axes of both oriented footprints, including rotated cars at junctions.
export function overlap(a: Body, b: Body) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  if (dx * dx + dz * dz > 40) return false;
  // Pedestrians and the player have circular footprints. Turning in place
  // must never trap a walker against the side of a stopped vehicle.
  if (a.halfWidth === a.halfLength && b.halfWidth === b.halfLength)
    return dx * dx + dz * dz < (a.halfWidth + b.halfWidth) ** 2;
  if (a.halfWidth === a.halfLength || b.halfWidth === b.halfLength) {
    const box = a.halfWidth === a.halfLength ? b : a;
    const radius = box === a ? b.halfWidth : a.halfWidth;
    const fx = Math.sin(box.yaw),
      fz = Math.cos(box.yaw);
    const side = Math.max(0, Math.abs(dx * fz - dz * fx) - box.halfWidth);
    const end = Math.max(0, Math.abs(dx * fx + dz * fz) - box.halfLength);
    return side * side + end * end < radius * radius;
  }
  const c = Math.abs(Math.cos(a.yaw - b.yaw)),
    s = Math.abs(Math.sin(a.yaw - b.yaw));
  function separated(p: Body, q: Body) {
    const fx = Math.sin(p.yaw),
      fz = Math.cos(p.yaw);
    return (
      Math.abs(dx * fx + dz * fz) >=
        p.halfLength + c * q.halfLength + s * q.halfWidth ||
      Math.abs(dx * fz - dz * fx) >=
        p.halfWidth + c * q.halfWidth + s * q.halfLength
    );
  }
  return !separated(a, b) && !separated(b, a);
}

function reverse(a: RoadUser, tracks: HanoiAmbientTrack[]) {
  if (a.leg !== a.track) {
    const back = tracks[a.next.to]!.reverse;
    if (back === undefined) return;
    const lane = tracks[back]!;
    const link = lane.links.find((l) => l.to === a.track.reverse);
    if (!link?.turn) return;
    a.track = lane;
    a.next = link;
    a.leg = link.turn;
    a.offset = a.leg.length - a.offset;
    a.speed = 0;
    return;
  }
  if (a.track.reverse === undefined) return;
  a.track = tracks[a.track.reverse]!;
  a.leg = a.track;
  a.offset = a.leg.length - a.offset;
  a.next = choose(a.track);
  a.speed = 0;
}

function advance(a: RoadUser, tracks: HanoiAmbientTrack[], distance: number) {
  a.traveled += distance;
  a.offset += distance;
  while (a.offset >= a.leg.length) {
    a.offset -= a.leg.length;
    if (a.leg === a.track && a.next.turn) a.leg = a.next.turn;
    else {
      a.track = tracks[a.next.to]!;
      a.leg = a.track;
      a.next = choose(a.track);
    }
  }
  place(a);
}

function exitYaw(a: RoadUser, tracks: HanoiAmbientTrack[]) {
  return (
    (a.leg === a.track ? a.next.turn?.yaw : undefined) ?? tracks[a.next.to]!.yaw
  );
}

function yieldsAtJunction(
  a: RoadUser,
  b: RoadUser,
  traffic: RoadUser[],
  ta: number,
  tb: number,
  det: number,
) {
  const first = a.priorityUntil > a.traveled;
  const second = b.priorityUntil > b.traveled;
  if (first !== second) return second;
  if (!first) {
    if (Math.abs(ta - tb) > ARRIVAL_TOLERANCE) return ta > tb;
    // With +Z forward, traffic approaching from the right travels along +X.
    if (Math.abs(det) >= 0.12) return det < 0;
  }
  return traffic.indexOf(a) > traffic.indexOf(b);
}

function desiredSpeed(
  a: RoadUser,
  tracks: HanoiAmbientTrack[],
  traffic: RoadUser[],
  player: Body,
) {
  const walking = a.kind === "walker";
  const fx = Math.sin(a.leg.yaw),
    fz = Math.cos(a.leg.yaw);
  const remaining = a.leg.length - a.offset;
  let limit = SPEED[a.kind];
  let urgent = false;
  if (!walking && remaining < 8) {
    const bend = Math.abs(angle(exitYaw(a, tracks) - a.leg.yaw));
    limit = Math.min(
      limit,
      Math.max(2.5, limit / (1 + 2 * bend)) + remaining * 0.75,
    );
  }
  function yieldTo(b: Body, speed: number) {
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const along = dx * fx + dz * fz;
    if (along <= 0) return;
    const c = Math.abs(Math.cos(b.yaw - a.leg.yaw)),
      s = Math.abs(Math.sin(b.yaw - a.leg.yaw));
    if (
      Math.abs(dx * fz - dz * fx) >
      a.halfWidth + b.halfWidth * c + b.halfLength * s + 0.12
    )
      return;
    const gap =
      along -
      a.halfLength -
      b.halfLength * c -
      b.halfWidth * s -
      (walking ? 0.15 : 0.65);
    const lead = Math.max(0, speed);
    if (walking) {
      limit = Math.min(limit, Math.max(0, gap * 1.5 + lead * 0.8));
      return;
    }
    const safe = Math.sqrt(lead * lead + 2 * BRAKE * Math.max(0, gap));
    // Phanh thường không dừng kịp trong khoảng trống còn lại.
    if (a.speed > safe) urgent = true;
    const follow = gap / HEADWAY_SECONDS + lead * LEAD_SPEED_WEIGHT;
    limit = Math.min(limit, safe, Math.max(0, follow));
  }
  yieldTo(player, (player.speed ?? 0) * Math.cos(player.yaw - a.leg.yaw));
  const playerUrgent = urgent;
  for (const b of traffic) {
    if (a === b) continue;
    const dx = b.x - a.x,
      dz = b.z - a.z;
    if (dx * dx + dz * dz > NEARBY_RADIUS ** 2) continue;
    const bx = Math.sin(b.leg.yaw),
      bz = Math.cos(b.leg.yaw);
    const dot = fx * bx + fz * bz;
    const det = fx * bz - fz * bx;
    if (
      !walking &&
      b.kind !== "walker" &&
      ((a.track.end !== undefined && a.track.end === b.track.end) ||
        a.next.to === b.next.to) &&
      a.track !== b.track
    ) {
      // Reserve a junction before entering its short connector. The first
      // vehicle must be able to finish its turn without a nose-to-nose stop.
      const otherRemaining = b.leg.length - b.offset;
      const inside = a.leg !== a.track,
        otherInside = b.leg !== b.track;
      if (inside && !otherInside) continue;
      if (
        !inside &&
        (otherInside ||
          yieldsAtJunction(
            a,
            b,
            traffic,
            remaining / SPEED[a.kind],
            otherRemaining / SPEED[b.kind],
            det,
          ))
      ) {
        limit = Math.min(
          limit,
          Math.max(0, remaining - a.halfLength - JUNCTION_BUFFER),
        );
        continue;
      }
      if (!inside && !otherInside) continue;
    }
    if (a.leg.crossing && b.kind !== "walker" && b.speed < 0.1) continue;
    yieldTo(b, b.speed * dot);
    // Compare arrival windows at an upcoming conflict point. A person
    // already crossing has priority.
    if (Math.abs(det) < 0.12) continue;
    const da = (dx * bz - dz * bx) / det,
      db = (dx * fz - dz * fx) / det;
    if (
      da <= 0 ||
      db <= 0 ||
      da > remaining + 0.1 ||
      db > b.leg.length - b.offset + 0.1
    )
      continue;
    const ta = da / SPEED[a.kind],
      tb = db / SPEED[b.kind];
    if (
      Math.abs(ta - tb) >
      (a.halfLength + b.halfWidth) / SPEED[a.kind] +
        (b.halfLength + a.halfWidth) / SPEED[b.kind] +
        0.6
    )
      continue;
    const yields =
      a.leg.crossing !== b.leg.crossing
        ? b.leg.crossing
        : !walking && b.kind !== "walker"
          ? yieldsAtJunction(a, b, traffic, ta, tb, det)
          : Math.abs(ta - tb) < 0.15
            ? traffic.indexOf(a) > traffic.indexOf(b)
            : ta > tb;
    if (yields)
      limit = Math.min(
        limit,
        Math.max(0, (da - a.halfLength - b.halfWidth - 0.7) * 1.4),
      );
  }
  return [limit, urgent, playerUrgent] as const;
}

// Tốc độ hai thân áp vào nhau. Hộp người chơi nở thêm CONTACT_REACH vì cả hai bên đều dừng trước khi lồng nhau.
function closingSpeed(a: RoadUser, player: Body) {
  const touching = overlap(a, {
    ...player,
    halfWidth: player.halfWidth + CONTACT_REACH,
    halfLength: player.halfLength + CONTACT_REACH,
  });
  const dx = a.x - player.x,
    dz = a.z - player.z;
  const distance = Math.hypot(dx, dz);
  if (!touching || distance === 0) return 0;
  const p = player.speed ?? 0;
  return (
    ((Math.sin(player.yaw) * p - Math.sin(a.yaw) * a.speed) * dx +
      (Math.cos(player.yaw) * p - Math.cos(a.yaw) * a.speed) * dz) /
    distance
  );
}

function place(a: RoadUser) {
  const t = a.offset / a.leg.length;
  a.x = a.leg.a.x + (a.leg.b.x - a.leg.a.x) * t;
  a.z = a.leg.a.y + (a.leg.b.y - a.leg.a.y) * t;
}

// Look through the chosen connector so a short approach can brake on the preceding lane.
function stopDistance(
  a: RoadUser,
  tracks: HanoiAmbientTrack[],
  stopped: readonly boolean[],
) {
  let start = -a.offset - a.halfLength;
  const here = a.leg.signal;
  if (here && stopped[here.axis] && start + here.offset >= 0)
    return start + here.offset;
  start += a.leg.length;
  const turn = a.leg === a.track ? a.next.turn : undefined;
  if (turn) {
    if (
      turn.signal &&
      stopped[turn.signal.axis] &&
      start + turn.signal.offset >= 0
    )
      return start + turn.signal.offset;
    start += turn.length;
  }
  const next = tracks[a.next.to]!.signal;
  return next && stopped[next.axis] && start + next.offset >= 0
    ? start + next.offset
    : Infinity;
}

export function stepRoadUser(
  a: RoadUser,
  tracks: HanoiAmbientTrack[],
  traffic: RoadUser[],
  player: Body,
  dt: number,
  blocked: Obstacle,
  stopped?: readonly boolean[],
) {
  const walking = a.kind === "walker";
  a.honk = false;
  a.skidding = false;
  a.impact = 0;
  if (!walking && a.hold <= 0) {
    const closing = closingSpeed(a, player);
    if (closing >= CONTACT_SPEED) {
      // Người đi bộ có thân tròn (xem overlap): chỉ bấm còi và dừng, không tính là va chạm xe.
      const driving = player.halfWidth !== player.halfLength;
      a.impact = driving ? closing : 0;
      a.honk = true;
      a.hold = CONTACT_HOLD_SECONDS;
      // Chỉ nảy lùi khi bị đâm từ phía trước; bị húc đuôi thì đứng lại.
      const ahead =
        (player.x - a.x) * Math.sin(a.yaw) + (player.z - a.z) * Math.cos(a.yaw);
      a.recoil =
        driving && ahead > 0 ? Math.min(MAX_RECOIL_SPEED, closing * RECOIL_SHARE) : 0;
    }
  }
  if (a.hold > 0) {
    a.hold = Math.max(0, a.hold - dt);
    a.speed = 0;
    a.waiting += dt;
    const back = Math.min(a.offset, a.recoil * dt);
    a.recoil = Math.max(0, a.recoil - RECOIL_DECEL * dt);
    if (back > 0) {
      const moved = { ...a, offset: a.offset - back };
      place(moved);
      if (!traffic.some((b) => b !== a && overlap(moved, b)) && !overlap(moved, player))
        Object.assign(a, moved);
    }
    return;
  }
  const turn = angle(a.leg.yaw - a.yaw);
  const [target, emergency, playerUrgent] = desiredSpeed(a, tracks, traffic, player);
  a.skidding = !walking && emergency;
  if (!walking && a.speed >= HORN_SPEED && playerUrgent) a.honk = true;
  let speed = Math.max(
    walking ? 0 : a.speed - (emergency ? EMERGENCY_BRAKE : BRAKE) * dt,
    Math.min(target, a.speed + dt * (walking ? 2 : 3.5)),
  );
  const line = !walking && stopped ? stopDistance(a, tracks, stopped) : Infinity;
  if (line < Infinity) {
    const gap = Math.max(0, line - 0.5);
    speed = Math.min(speed, Math.sqrt(2 * BRAKE * gap), gap / Math.max(dt, 1e-6));
  }
  // Reject an obstructed connector before leaving the sidewalk. This
  // includes street furniture registered after the worker planned the path.
  if (
    walking &&
    a.leg === a.track &&
    a.next.turn &&
    a.offset + speed * dt >= a.leg.length
  ) {
    const turn = a.next.turn;
    if (turn.crossing) {
      const busy = traffic.some(
        (b) =>
          b !== a &&
          b.leg.crossing &&
          (b.leg.a === turn.a || b.leg.b === turn.a),
      );
      if (busy) {
        const straight = a.track.links.find((link) => !link.turn);
        if (straight) a.next = straight;
        else reverse(a, tracks);
        return;
      }
    }
    const n = Math.ceil(turn.length / 0.12);
    for (let i = 0; i <= n; i++) {
      if (
        blocked(
          turn.a.x + ((turn.b.x - turn.a.x) * i) / n,
          turn.a.y + ((turn.b.y - turn.a.y) * i) / n,
        )
      ) {
        const straight = a.track.links.find((link) => !link.turn);
        if (straight) a.next = straight;
        else reverse(a, tracks);
        return;
      }
    }
  }
  const distance = speed * dt;
  const proposed = { ...a };
  advance(proposed, tracks, distance);
  const lead = walking
    ? 0
    : Math.max(0, 1 - (proposed.leg.length - proposed.offset) / 2) * 0.5;
  const heading =
    proposed.leg.yaw +
    lead * angle(exitYaw(proposed, tracks) - proposed.leg.yaw);
  let rotation = angle(heading - a.yaw) * (1 - Math.exp(-dt * 9));
  proposed.yaw = angle(a.yaw + rotation);
  const obstacle = walking && blocked(proposed.x, proposed.z);
  const occupied = () =>
    overlap(proposed, player) ||
    traffic.some((b) => b !== a && overlap(proposed, b));
  let collision = occupied();
  if (!walking && collision) {
    // Two long bodies can touch at the rear corners while merging. Move
    // clear before applying the next yaw change.
    proposed.yaw = a.yaw;
    rotation = 0;
    collision = occupied();
  }
  if (obstacle || collision) {
    a.speed = 0;
  } else {
    Object.assign(a, proposed);
    a.speed = speed;
  }
  const steer =
    distance > 0 && a.speed > 0 && !walking
      ? Math.atan(((a.kind === "car" ? 2.8 : 1.2) * rotation) / distance)
      : 0;
  a.steering +=
    (Math.max(-0.52, Math.min(0.52, steer)) - a.steering) *
    (1 - Math.exp(-dt * 12));
  a.waiting = a.speed < 0.05 && line > NEARBY_RADIUS ? a.waiting + dt : 0;
  // Keep the tie-break through acceleration, without bypassing occupied footprints.
  if (!walking && a.waiting >= MAX_YIELD_SECONDS)
    a.priorityUntil = a.traveled + 2 * (a.halfLength + JUNCTION_BUFFER);
  if (walking && (obstacle || a.waiting > 1.5) && Math.abs(turn) < 1) {
    reverse(a, tracks);
    a.waiting = 0;
  }
}
