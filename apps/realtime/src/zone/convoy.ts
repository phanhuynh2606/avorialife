import { randomUUID } from "node:crypto";
import {
  PillionAskSchema,
  PillionAnswerSchema,
  RealtimeEvents as E,
  type ConvoyState,
} from "@avoria/contracts";
import { WORLD_CONFIG } from "@avoria/game-config";
import type { GameSocket } from "../socket-auth";
import { nearbyRooms } from "./area-of-interest";
import { RESUME_WINDOW_MS } from "./resume";

const { pillion: rules, convoy } = WORLD_CONFIG;

export function createConvoys(
  deps: {
    socialConfig?: { get(): Promise<{ convoyMaxVehicles: number }> };
    areFriends?(a: string, b: string): Promise<boolean>;
    minigameInviteBlocked?(a: string, b: string): Promise<boolean>;
  },
  fail: (s: GameSocket, code: string, message: string) => void,
) {
  type Group = {
    limit: number;
    leaderId: string;
    name: string;
    members: Set<string>;
  };
  type Invite = {
    answering?: boolean;
    id: string;
    leader: GameSocket;
    expiresAt: number;
  };
  const online = new Map<string, GameSocket>();
  const groups = new Map<string, Group>();
  const invites = new Map<GameSocket, Invite>();

  const expiry = new Map<string, NodeJS.Timeout>();
  function notify(group: Group, members: Iterable<string> = group.members) {
    for (const id of members) {
      online.get(id)?.emit(E.CONVOY_STATE, {
        leaderId: group.leaderId,
        name: group.name,
        count: group.members.size,
        limit: group.limit,
        leading: id === group.leaderId,
      } satisfies ConvoyState);
    }
  }
  function remove(id: string) {
    const group = groups.get(id);
    if (!group) return;
    if (id === group.leaderId || group.members.size === 2) {
      for (const member of group.members) {
        groups.delete(member);
        online.get(member)?.emit(E.CONVOY_STATE, null);
      }
    } else {
      group.members.delete(id);
      groups.delete(id);
      online.get(id)?.emit(E.CONVOY_STATE, null);
      notify(group);
    }
  }
  function leave(s: GameSocket) {
    invites.delete(s);
    if (online.get(s.data.playerId) !== s) return;
    remove(s.data.playerId);
    for (const [guest, invite] of invites)
      if (invite.leader === s) invites.delete(guest);
  }
  function driving(s: GameSocket) {
    const d = s.data;
    return (
      s.connected &&
      online.get(d.playerId) === s &&
      d.zoneId &&
      !d.interior &&
      d.pos &&
      d.riding &&
      d.vehicle &&
      !d.passengerVehicle
    );
  }
  function available(a: GameSocket, b: GameSocket) {
    const group = groups.get(a.data.playerId);
    return (
      a !== b &&
      driving(a) &&
      driving(b) &&
      !groups.has(b.data.playerId) &&
      (!group ||
        (group.leaderId === a.data.playerId &&
          group.members.size < group.limit)) &&
      nearbyRooms("city", a.data.pos!).includes(b.data.cell!)
    );
  }
  async function friends(a: string, b: string) {
    const [ok, blocked] = await Promise.all([
      deps.areFriends?.(a, b),
      deps.minigameInviteBlocked?.(a, b),
    ]);
    return ok && blocked === false;
  }
  function join(s: GameSocket, resumed: boolean) {
    const id = s.data.playerId;
    clearTimeout(expiry.get(id));
    expiry.delete(id);
    online.set(id, s);
    const group = groups.get(id);
    if (!group) return;
    if (!resumed || !driving(s)) return remove(id);
    notify(group, [id]);
  }
  function register(s: GameSocket) {
    const id = s.data.playerId;
    let next = 0;
    const reject = () =>
      fail(
        s,
        "CONVOY_UNAVAILABLE",
        "Cần là bạn bè, mỗi người lái một xe ở gần nhau, đoàn còn chỗ và lời mời còn hạn.",
      );
    s.on(E.CONVOY_ASK, async (raw: unknown) => {
      const parsed = PillionAskSchema.safeParse(raw);
      if (!parsed.success || Date.now() < next) return reject();
      next = Date.now() + rules.cooldownMs;
      const guest = online.get(parsed.data.targetId);
      if (
        !guest ||
        !available(s, guest) ||
        !(await friends(id, guest.data.playerId).catch(() => false)) ||
        !available(s, guest) ||
        invites.has(guest)
      )
        return reject();
      const invite = {
        id: randomUUID(),
        leader: s,
        expiresAt: Date.now() + rules.inviteMs,
      };
      invites.set(guest, invite);
      setTimeout(() => {
        if (invites.get(guest) === invite) invites.delete(guest);
      }, rules.inviteMs).unref();
      guest.emit(E.CONVOY_INVITE, {
        id: invite.id,
        name: s.data.username,
        expiresAt: invite.expiresAt,
      });
    });
    s.on(E.CONVOY_ANSWER, async (raw: unknown) => {
      const parsed = PillionAnswerSchema.safeParse(raw),
        invite = invites.get(s);
      if (!parsed.success || !invite || invite.id !== parsed.data.id)
        return reject();
      if (!parsed.data.accept) {
        invites.delete(s);
        return;
      }
      if (invite.expiresAt <= Date.now()) return reject();
      const leader = invite.leader,
        leaderId = leader.data.playerId;
      if (invite.answering) return reject();
      invite.answering = true;
      const [related, config] = await Promise.all([
        available(leader, s) && friends(leaderId, id).catch(() => false),
        deps.socialConfig?.get().catch(() => null),
      ]);
      if (invites.get(s) !== invite) return reject();
      invites.delete(s);
      if (
        !related ||
        config === null ||
        Date.now() >= invite.expiresAt ||
        !available(leader, s)
      )
        return reject();
      const group = groups.get(leaderId) ?? {
        limit: config?.convoyMaxVehicles ?? convoy.maxVehicles,
        leaderId,
        name: leader.data.username,
        members: new Set([leaderId]),
      };
      group.members.add(id);
      groups.set(id, group);
      groups.set(leaderId, group);
      notify(group);
    });
    s.on(E.CONVOY_LEAVE, () => leave(s));
    s.on("disconnect", () => {
      invites.delete(s);
      if (online.get(id) !== s) return;
      online.delete(id);
      const group = groups.get(id);
      if (!group) return;
      if (!s.data.resumeKey) return remove(id);
      expiry.set(
        id,
        setTimeout(() => {
          expiry.delete(id);
          if (!online.has(id) && groups.get(id) === group) remove(id);
        }, RESUME_WINDOW_MS).unref(),
      );
    });
  }
  return {
    register,
    join,
    leave,
    move(s: GameSocket) {
      if (!s.data.riding && groups.has(s.data.playerId)) leave(s);
    },
  };
}
