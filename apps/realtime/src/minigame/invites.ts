import { randomUUID } from "node:crypto";
import type {
  MinigameCode,
  MinigameInvite,
  MinigameInviteOptions,
  MinigameVenue,
} from "@avoria/contracts";
import { MINIGAMES } from "@avoria/domain";
import {
  INTERIORS,
  MINIGAME_CODES,
  PARK_POI_CODE,
  isMinigameVenue,
  minigameAvailable,
  parkAreaIndex,
  type MinigameConfig,
} from "@avoria/game-config";
import type { MinigameConfigSource } from "./config-source";
import type { MinigameHub } from "./hub";
import {
  HubError,
  inRange,
  SECOND_MS,
  type Cancel,
  type HubPlayer,
} from "./table";

interface InvitePlace {
  venue: MinigameVenue;
  area: number;
}

interface PendingInvite {
  view: MinigameInvite;
  inviterId: string;
  game: MinigameCode;
  place: InvitePlace;
  cancel: Cancel;
}

interface InviteDeps {
  config: MinigameConfigSource;
  player(id: string): HubPlayer | undefined;
  isBlocked(a: string, b: string): Promise<boolean>;
  emit(id: string, invite: MinigameInvite | null): void;
  now(): number;
  setTimer(fn: () => void, ms: number): Cancel;
}

const LOCATION_HINT = "Ra công viên hoặc Cung Giải Trí để rủ chơi";

export class MinigameInvites {
  private readonly incoming = new Map<string, PendingInvite>();
  private readonly cooldowns = new Map<string, Cancel>();
  private readonly sending = new Map<
    string,
    { targetId: string; game: MinigameCode; promise: Promise<void> }
  >();

  constructor(
    private readonly deps: InviteDeps,
    private readonly hub: MinigameHub,
  ) {}

  async options(
    inviter: HubPlayer,
    targetId: string,
  ): Promise<MinigameInviteOptions> {
    const config = await this.deps.config.get();
    const target = this.deps.player(targetId);
    const place =
      targetId !== inviter.playerId && target && sharedPlace(inviter, target);
    if (!place) return { ok: true, venue: null, games: [] };
    const games = MINIGAME_CODES.filter((game) =>
      isInviteGame(config, game, place.venue),
    ).map((code) => ({ code, name: config.games[code].name }));
    return { ok: true, venue: place.venue, games };
  }

  async send(
    inviter: HubPlayer,
    targetId: string,
    game: MinigameCode,
  ): Promise<void> {
    if (targetId === inviter.playerId) throw unavailable();
    const current = this.sending.get(inviter.playerId);
    if (current?.targetId === targetId && current.game === game)
      return current.promise;
    if (current) {
      throw new HubError(
        "INVITE_SENDING",
        "Đang gửi lời mời, hãy đợi một chút",
      );
    }
    const promise = this.deliver(inviter, targetId, game);
    this.sending.set(inviter.playerId, { targetId, game, promise });
    try {
      await promise;
    } finally {
      this.sending.delete(inviter.playerId);
    }
  }

  async reply(
    guest: HubPlayer,
    id: string,
    accept: boolean,
  ): Promise<{ tableId?: string }> {
    const invite = this.pendingFor(guest.playerId);
    if (!invite || invite.view.id !== id) throw expired();
    if (!accept) {
      this.remove(guest.playerId, id);
      return {};
    }
    const [config, blocked] = await Promise.all([
      this.deps.config.get(),
      this.deps.isBlocked(invite.inviterId, guest.playerId),
    ]);
    if (this.pendingFor(guest.playerId) !== invite) throw expired();
    this.remove(guest.playerId, id);
    if (blocked) throw unavailable();
    const inviter = this.deps.player(invite.inviterId);
    if (!inviter)
      throw new HubError("INVITER_OFFLINE", "Người mời đã rời trò chơi");
    const place = sharedPlace(inviter, guest);
    if (
      !place ||
      place.venue !== invite.place.venue ||
      place.area !== invite.place.area
    ) {
      throw new HubError(
        "NOT_IN_RANGE",
        "Hai bạn không còn ở cùng khu vực chơi ban đầu",
      );
    }
    requireInviteGame(config, invite.game, place.venue);
    return this.hub.createInvitedTable(
      inviter,
      guest,
      invite.game,
      place.venue,
      config,
    );
  }

  dismissIncoming(playerId: string): void {
    const invite = this.incoming.get(playerId);
    if (invite) this.remove(playerId, invite.view.id);
  }

  close(): void {
    for (const invite of this.incoming.values()) invite.cancel();
    for (const cancel of this.cooldowns.values()) cancel();
    this.incoming.clear();
    this.cooldowns.clear();
  }

  private async deliver(
    inviter: HubPlayer,
    targetId: string,
    game: MinigameCode,
  ): Promise<void> {
    const inviterId = inviter.playerId;
    const target = this.deps.player(targetId);
    if (!target) throw unavailable();
    const [config, blocked] = await Promise.all([
      this.deps.config.get(),
      this.deps.isBlocked(inviterId, targetId),
    ]);
    if (blocked || !this.deps.player(targetId)) throw unavailable();
    const place = sharedPlace(inviter, target);
    if (!place) throw new HubError("NOT_IN_RANGE", LOCATION_HINT);
    requireInviteGame(config, game, place.venue);
    if (this.hub.tableOf(inviterId)) {
      throw new HubError("ALREADY_AT_TABLE", "Bạn đang ở một bàn khác");
    }
    if (this.hub.tableOf(targetId)) throw unavailable();

    const current = this.pendingFor(targetId);
    if (current?.inviterId === inviterId) return;
    if (current) throw unavailable();

    const pair = `${inviterId}:${targetId}`;
    if (this.cooldowns.has(pair)) {
      throw new HubError(
        "INVITE_COOLDOWN",
        "Hãy đợi trước khi rủ lại người này",
      );
    }
    const now = this.deps.now();
    const sent = [...this.incoming.values()].filter(
      (invite) => invite.inviterId === inviterId && invite.view.expiresAt > now,
    );
    if (sent.length >= config.runtime.inviteMaxPending) {
      throw new HubError("INVITES_FULL", "Bạn có quá nhiều lời mời đang chờ");
    }

    const ttl = config.runtime.inviteTtlSeconds * SECOND_MS;
    const view = {
      id: randomUUID(),
      inviterName: inviter.name,
      gameName: config.games[game].name,
      expiresAt: now + ttl,
    };
    const cancel = this.deps.setTimer(
      () => this.remove(targetId, view.id),
      ttl,
    );
    this.cooldowns.set(
      pair,
      this.deps.setTimer(
        () => this.cooldowns.delete(pair),
        config.runtime.invitePairCooldownSeconds * SECOND_MS,
      ),
    );
    this.incoming.set(targetId, { view, inviterId, game, place, cancel });
    this.deps.emit(targetId, view);
  }

  private pendingFor(playerId: string): PendingInvite | undefined {
    const invite = this.incoming.get(playerId);
    if (invite && invite.view.expiresAt <= this.deps.now()) {
      this.remove(playerId, invite.view.id);
      return undefined;
    }
    return invite;
  }

  private remove(playerId: string, id: string): void {
    const invite = this.incoming.get(playerId);
    if (invite?.view.id !== id) return;
    invite.cancel();
    this.incoming.delete(playerId);
    this.deps.emit(playerId, null);
  }
}

function sharedPlace(a: HubPlayer, b: HubPlayer): InvitePlace | null {
  if (!a.pos || !b.pos) return null;
  const inside = a.interior;
  if (inside || b.interior) {
    return inside &&
      isMinigameVenue(inside.code) &&
      INTERIORS[inside.code]?.kind === "game_hall" &&
      inside.code === b.interior?.code &&
      inside.room === b.interior.room
      ? { venue: inside.code, area: inside.room }
      : null;
  }
  const area = parkAreaIndex(a.pos);
  return area !== -1 &&
    parkAreaIndex(b.pos) === area &&
    inRange(a, PARK_POI_CODE) &&
    inRange(b, PARK_POI_CODE)
    ? { venue: PARK_POI_CODE, area }
    : null;
}

function isInviteGame(
  config: MinigameConfig,
  game: MinigameCode,
  venue: MinigameVenue,
): boolean {
  const definition = config.games[game];
  return (
    !!MINIGAMES[game] &&
    definition.players[1] === 2 &&
    definition.economy.includes("free_chips") &&
    minigameAvailable(config, game, venue)
  );
}

function requireInviteGame(
  config: MinigameConfig,
  game: MinigameCode,
  venue: MinigameVenue,
): void {
  if (!isInviteGame(config, game, venue)) {
    throw new HubError(
      "INVITE_GAME_UNAVAILABLE",
      "Chỉ rủ được trò hai người đang mở ở đây",
    );
  }
}

function unavailable(): HubError {
  return new HubError(
    "INVITE_UNAVAILABLE",
    "Người chơi này hiện không thể nhận lời mời",
  );
}

function expired(): HubError {
  return new HubError(
    "INVITE_EXPIRED",
    "Lời mời đã hết hạn hoặc đã được trả lời",
  );
}
