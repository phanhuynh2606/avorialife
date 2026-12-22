import { createHmac, randomUUID } from "node:crypto";
import {
  RealtimeEvents as E,
  VoiceChannel,
  VoiceSignal,
  type VoicePeer,
  type TableInvitation,
} from "@avoria/contracts";
import { SOCIAL_AUDIO as limits } from "@avoria/game-config";
import type { GameSocket } from "./socket-auth";
import type { MinigameHub } from "./minigame/hub";
import type { MinigameConfigSource } from "./minigame/config-source";
import { minigamePlayer } from "./minigame/gateway";
import { HubError } from "./minigame/table";
import type { ChatStore } from "./chat-store";

export function volume(a: GameSocket["data"], b: GameSocket["data"]) {
  if (
    !a.zoneId ||
    a.zoneId !== b.zoneId ||
    a.interior ||
    b.interior ||
    !a.pos ||
    !b.pos
  )
    return 0;
  return Math.max(
    0,
    1 - Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y) / limits.range,
  );
}

type Member = { socket: GameSocket; channel: string; peers: VoicePeer[] };
type Check = (a: string, b: string) => Promise<boolean>;

export function socialAudio(
  online: Map<string, GameSocket>,
  hub: MinigameHub,
  config: MinigameConfigSource,
  blocked: Check,
  friends: Check,
  chat: ChatStore,
) {
  const turn = process.env["VOICE_TURN_URL"];
  const secret = process.env["VOICE_TURN_SECRET"];
  if ((turn || secret) && (!turn || !/^turns?:[^ ]+$/.test(turn) || !secret))
    throw new Error("Invalid VOICE_TURN_URL or VOICE_TURN_SECRET");
  const active = new Map<string, Member>();
  const invitations = new Map<
    string,
    TableInvitation & { sender: string; table: string }
  >();
  const current = (m: Member) => {
    const { data: d } = m.socket;
    const table = hub.tableOf(d.playerId);
    return (
      m.socket.connected &&
      online.get(d.playerId) === m.socket &&
      d.zoneId &&
      (table
        ? hub.seatedTable(d.playerId)?.id === m.channel
        : m.channel === "street" && !d.interior)
    );
  };
  function distance(a: Member, b: Member) {
    if (a.channel !== b.channel || !current(a) || !current(b)) return 0;
    return a.channel === "street" ? volume(a.socket.data, b.socket.data) : 1;
  }
  const permissions = new Map<
    string,
    { until: number; ok: boolean; checking?: boolean }
  >();
  function permitted(key: string, check: () => Promise<boolean>) {
    const prior = permissions.get(key);
    if (prior && prior.until > Date.now()) {
      if (prior.until - Date.now() < 1500 && prior.ok && !prior.checking) {
        prior.checking = true;
        void check()
          .then((ok) => {
            prior.checking = false;
            prior.ok = ok;
            prior.until = Date.now() + 5000;
          })
          .catch(() => {
            prior.ok = false;
          });
        return true;
      }
      return prior.ok;
    }
    const entry = { until: Date.now() + 5000, ok: false };
    permissions.set(key, entry);
    void check()
      .then((ok) => {
        entry.ok = ok;
      })
      .catch(() => {
        entry.ok = false;
      });
    return false;
  }
  function refresh() {
    const links = new Set(
      [...active.values()].flatMap((m) => m.peers.map((p) => p.link)),
    );
    for (const key of sent) if (!links.has(key.slice(0, 36))) sent.delete(key);
    const now = Date.now();
    for (const [id, i] of invitations)
      if (i.expires <= now) invitations.delete(id);
    for (const [key, v] of permissions)
      if (v.until <= now - 5000) permissions.delete(key);
    const choices = new Map<string, Map<string, number>>();
    for (const [id, m] of active) {
      if (!current(m)) {
        active.delete(id);
        m.socket.emit(E.VOICE_PEERS, null);
        continue;
      }
      const allowed = permitted(id, async () => {
        const mod = await chat.getModerationState(id);
        return (
          mod?.accountStatus === "ACTIVE" &&
          (!mod.chatMutedUntil || mod.chatMutedUntil.getTime() <= Date.now())
        );
      });
      const candidates: [string, number][] = [];
      if (allowed)
        for (const [other, b] of active) {
          if (other === id) continue;
          const gain = distance(m, b);
          if (gain > 0) candidates.push([other, gain]);
        }
      candidates.sort((a, b) => b[1] - a[1]);
      choices.set(
        id,
        new Map(
          m.channel === "street"
            ? candidates.slice(0, limits.peers)
            : candidates,
        ),
      );
    }
    const next = new Map<string, VoicePeer[]>();
    for (const id of choices.keys()) next.set(id, []);
    for (const [id, list] of choices)
      for (const [other, gain] of list) {
        if (id >= other || !choices.get(other)?.has(id)) continue;
        if (
          !permitted(id + ":" + other, async () => !(await blocked(id, other)))
        )
          continue;
        const a = active.get(id)!,
          b = active.get(other)!;
        const old = a.peers.find((p) => p.peer === other);
        const link =
          old && b.peers.some((p) => p.link === old.link)
            ? old.link
            : randomUUID();
        next.get(id)!.push({
          peer: other,
          username: b.socket.data.username,
          volume: gain,
          link,
          offer: true,
        });
        next.get(other)!.push({
          peer: id,
          username: a.socket.data.username,
          volume: gain,
          link,
          offer: false,
        });
      }
    for (const [id, peers] of next) {
      const m = active.get(id)!;
      if (JSON.stringify(peers) !== JSON.stringify(m.peers))
        m.socket.emit(E.VOICE_PEERS, peers);
      m.peers = peers;
    }
  }
  const sent = new Set<string>();
  const timer = setInterval(refresh, 350);
  return {
    close: () => clearInterval(timer),
    register(socket: GameSocket) {
      const id = socket.data.playerId;
      let reset = 0,
        count = 0,
        lastInvite = 0;
      function limited() {
        if (Date.now() >= reset) {
          reset = Date.now() + 1000;
          count = 0;
        }
        return ++count > 20 || online.get(id) !== socket;
      }
      socket.on(E.VOICE_CHANNEL, (raw: unknown, ack: unknown) => {
        const channel = VoiceChannel.safeParse(raw);
        if (!channel.success || (channel.data && limited())) return;
        if (active.get(id)?.socket === socket) active.delete(id);
        if (channel.data && typeof ack === "function") {
          const username = Math.ceil(Date.now() / 1000) + 3600 + ":" + id;
          active.set(id, { socket, channel: channel.data, peers: [] });
          ack(
            turn && secret
              ? {
                  urls: turn,
                  username,
                  credential: createHmac("sha1", secret)
                    .update(username)
                    .digest("base64"),
                }
              : null,
          );
        }
      });
      socket.on(E.VOICE_SIGNAL, (raw: unknown) => {
        if (limited()) return;
        const parsed = VoiceSignal.safeParse(raw);
        if (!parsed.success) return;
        const s = parsed.data,
          a = active.get(id),
          b = active.get(s.peer);
        if (
          a?.socket !== socket ||
          !b ||
          !distance(a, b) ||
          !a.peers.some(
            (p) =>
              p.peer === s.peer &&
              p.link === s.link &&
              p.offer === (s.type === "offer"),
          ) ||
          !b.peers.some((p) => p.link === s.link)
        )
          return;
        if (sent.has(s.link + s.type)) return;
        sent.add(s.link + s.type);
        b.socket.emit(E.VOICE_SIGNAL, { ...s, peer: id });
      });
      socket.on(E.TABLE_INVITE, async (target: unknown, ack: unknown) => {
        if (typeof ack !== "function" || limited()) return;
        if (
          typeof target !== "string" ||
          target.length > 100 ||
          target === id ||
          !socket.data.zoneId
        )
          return ack("Bạn không trực tuyến");
        if (Date.now() - lastInvite < 3000) return ack("Hãy đợi vài giây");
        lastInvite = Date.now();
        try {
          if (!(await friends(id, target)) || (await blocked(id, target)))
            return ack("Không thể mời người này");
          const cfg = await config.get();
          const t = hub.seatedTable(id),
            guest = online.get(target);
          if (
            !guest?.connected ||
            !guest.data.zoneId ||
            online.get(id) !== socket
          )
            return ack("Bạn chưa vào phố hoặc đã mất kết nối");
          if (!t || t.status !== "waiting" || !t.seats.includes(null))
            return ack("Bàn không còn chỗ hoặc đã bắt đầu");
          if (invitations.has(target)) return ack("Bạn đang có lời mời khác");
          const view: TableInvitation = {
            id: randomUUID(),
            name: socket.data.username,
            game: cfg.games[t.game].name,
            venue: t.venue,
            expires: Date.now() + limits.tableInviteSeconds * 1000,
          };
          invitations.set(target, { ...view, table: t.id, sender: id });
          guest.emit(E.TABLE_INVITE, view);
          ack("Đã gửi lời mời");
        } catch {
          ack("Không gửi được lời mời");
        }
      });
      socket.on(
        E.TABLE_REPLY,
        async (key: unknown, accept: unknown, ack: unknown) => {
          if (
            typeof ack !== "function" ||
            typeof accept !== "boolean" ||
            limited()
          )
            return;
          const i = invitations.get(id);
          if (!i || i.id !== key || i.expires <= Date.now())
            return ack("Lời mời đã hết hạn");
          invitations.delete(id);
          if (!accept) return ack("");
          try {
            if (
              (await blocked(id, i.sender)) ||
              !(await friends(id, i.sender)) ||
              hub.seatedTable(i.sender)?.id !== i.table ||
              i.expires <= Date.now() ||
              online.get(id) !== socket
            )
              return ack("Lời mời không còn hiệu lực");
            await hub.join(minigamePlayer(socket), { tableId: i.table });
            ack("");
          } catch (e) {
            if (i.expires > Date.now() && !invitations.has(id))
              invitations.set(id, i);
            ack(e instanceof HubError ? e.message : "Không vào được bàn");
          }
        },
      );
    },
  };
}
