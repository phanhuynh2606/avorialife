import { randomInt, randomUUID } from "node:crypto";
import type {
  ActIntent,
  CmdIntent,
  CreateIntent,
  JoinIntent,
  LobbyAck,
  MinigameCode,
  MinigameVenue,
  TableSpot,
} from "@avoria/contracts";
import { MINIGAMES } from "@avoria/domain";
import {
  INTERIORS,
  MINIGAME_CODES,
  MOLE_GAME_POI,
  minigameAvailable,
  resolveTableRules,
  TableRulesError,
} from "@avoria/game-config";
import {
  WAGER_BLOCK_MESSAGE,
  WagerBlockedError,
  type MinigameWalletStore,
} from "./wallet-store";

import {
  type ActorMode,
  BOT_NAMES,
  CODE_ALPHABET,
  DEFAULT_BOT_LEVEL,
  type HubDeps,
  HubError,
  type HubPlayer,
  type HumanSeat,
  SECOND_MS,
  type Table,
  type TableSeat,
  humanSeat,
  isHuman,
  requireAvailable,
  requireRange,
  seatOf,
  seatView,
  summary,
} from "./table";
export { HubError, type HubDeps, type HubPlayer } from "./table";

const SETTLE_RETRY_MS = [1_000, 5_000, 30_000, 120_000];
export type { MinigameWalletStore };

export class MinigameHub {
  private readonly tables = new Map<string, Table>();
  private readonly members = new Map<string, Table>();
  private readonly actTimes = new Map<string, number[]>();

  constructor(private readonly deps: HubDeps) {}

  async lobby(playerId: string, venue: MinigameVenue): Promise<LobbyAck> {
    const table = this.members.get(playerId);
    if (table) this.resume(table, playerId);
    const config = await this.deps.config.get();
    return {
      ok: true,
      tables: [...this.tables.values()]
        .filter((entry) => entry.venue === venue)
        .map(summary),
      games: MINIGAME_CODES.filter(
        (code) => MINIGAMES[code] && minigameAvailable(config, code, venue),
      ).map((code) => {
        const g = config.games[code];
        return {
          code,
          name: g.name,
          economy: g.economy.filter((mode) => mode !== "ticket"),
          players: g.players,
          presets: Object.entries(g.presets).map(([key, p]) => ({
            key,
            name: p.name,
            xu: p.xu,
          })),
          defaultPreset: g.defaultPreset ?? null,
          tweaks: g.tweaks,
        };
      }),
      stakes: config.economy.xu_wager.stakes,
      myTableId: this.tableOf(playerId),
      moleEnabled: venue === MOLE_GAME_POI && config.mole.enabled,
      ...(this.deps.rooms ? { rooms: this.deps.rooms(venue) } : {}),
    };
  }

  async create(
    player: HubPlayer,
    intent: CreateIntent,
  ): Promise<{ tableId: string }> {
    const { game, venue, economy } = intent;
    // Mở bàn từ sảnh trong Cung Giải Trí: tự gắn vào bàn 3D còn trống đúng trò để ai cũng thấy người ngồi
    const spot = intent.spot ?? this.freeSpot(player, venue, game);
    requireRange(player, venue, intent.spot?.room);
    const config = await this.deps.config.get();
    requireRange(player, venue, intent.spot?.room);
    if (this.members.has(player.playerId)) {
      throw new HubError("ALREADY_AT_TABLE", "Bạn đang ở một bàn khác");
    }
    requireAvailable(config, game, venue);
    const def = MINIGAMES[game]!;
    const gameConfig = config.games[game];
    if (economy === "ticket" || !gameConfig.economy.includes(economy)) {
      throw new HubError(
        "ECONOMY_UNAVAILABLE",
        "Chế độ này chưa mở cho trò chơi",
      );
    }
    const stake = economy === "xu_wager" ? (intent.stake ?? 0) : 0;
    if (
      economy === "xu_wager" &&
      !config.economy.xu_wager.stakes.includes(stake)
    ) {
      throw new HubError("BAD_STAKE", "Mức cược không hợp lệ");
    }
    if (spot) {
      // Bàn 3D giới hạn tự nhiên theo số bàn × số phòng nên không áp trần số bàn
      const hall = INTERIORS[venue];
      if (hall?.kind !== "game_hall" || hall.tables[spot.slot]?.game !== game)
        throw new HubError("BAD_SPOT", "Bàn này không chơi trò đó");
      if (this.spotTable(venue, spot))
        throw new HubError(
          "SPOT_TAKEN",
          "Bàn này vừa có người mở, hãy ngồi vào",
        );
    } else {
      const here = [...this.tables.values()].filter(
        (table) => table.venue === venue && !table.spot,
      );
      if (here.length >= config.runtime.maxTablesPerVenue) {
        throw new HubError("VENUE_FULL", "Địa điểm đã hết chỗ mở bàn");
      }
      if (
        here.filter((table) => table.game === game).length >=
        config.runtime.maxTablesPerGame
      ) {
        throw new HubError(
          "VENUE_FULL",
          "Trò này đã đủ bàn, hãy vào một bàn đang chờ",
        );
      }
    }
    let rules: ReturnType<typeof resolveTableRules>;
    let opts: unknown;
    try {
      rules = resolveTableRules(
        gameConfig,
        economy,
        intent.preset,
        intent.tweaks,
      );
      // Luật chốt lúc mở bàn: Admin publish config mới chỉ áp dụng cho bàn mở sau
      opts = def.parseOpts(rules.opts);
    } catch (e) {
      if (e instanceof TableRulesError)
        throw new HubError("BAD_RULES", e.message);
      throw e;
    }
    let code: string;
    do {
      code = Array.from(
        { length: 5 },
        () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
      ).join("");
    } while ([...this.tables.values()].some((table) => table.code === code));

    const seats = Array<TableSeat>(gameConfig.players[1]).fill(null);
    seats[0] = humanSeat(player);
    const table: Table = {
      id: randomUUID(),
      code,
      game,
      venue,
      economy,
      stake,
      status: "waiting",
      hostId: player.playerId,
      seats,
      spectators: new Map(),
      // Luật bàn lấy từ config publish để client không tự đặt tham số gameplay.
      def,
      config,
      opts,
      rules: rules.label,
      ...(spot ? { spot } : {}),
      botLevel: intent.botLevel ?? DEFAULT_BOT_LEVEL,
      turn: 0,
      deadline: null,
      starting: false,
      actors: new Map(),
    };
    this.tables.set(table.id, table);
    this.members.set(player.playerId, table);
    this.broadcast(table);
    return { tableId: table.id };
  }

  async join(player: HubPlayer, intent: JoinIntent): Promise<void> {
    const table =
      "quick" in intent
        ? this.quickTable(intent.quick)
        : "spot" in intent
          ? player.interior &&
            this.spotTable(player.interior.code as MinigameVenue, intent.spot)
          : "tableId" in intent
            ? this.tables.get(intent.tableId)
            : [...this.tables.values()].find(
                (entry) => entry.code === intent.code,
              );
    if (!table) throw new HubError("TABLE_NOT_FOUND", "Không tìm thấy bàn");
    if (this.members.get(player.playerId) === table) {
      this.resume(table, player.playerId, player.ip);
      return;
    }
    const config = await this.deps.config.get();
    if (this.tables.get(table.id) !== table)
      throw new HubError("TABLE_NOT_FOUND", "Không tìm thấy bàn");
    requireRange(player, table.venue);
    if (this.members.has(player.playerId))
      throw new HubError("ALREADY_AT_TABLE", "Bạn đang ở một bàn khác");
    requireAvailable(config, table.game, table.venue);
    // Bàn 3D đang chơi hoặc đã đủ ghế thì ngồi xem, có ghế trống mới bấm Ngồi
    const watch =
      ("spectate" in intent && intent.spectate) ||
      ("spot" in intent && (table.status !== "waiting" || !table.seats.includes(null)));
    if (watch) table.spectators.set(player.playerId, humanSeat(player));
    else {
      this.requireWaiting(table);
      table.seats[this.emptySeat(table)] = humanSeat(player);
    }
    this.members.set(player.playerId, table);
    this.broadcast(table);
  }

  tableOf(playerId: string): string | null {
    return this.members.get(playerId)?.id ?? null;
  }

  /** Rời bàn chủ động (khác rớt mạng): nhả ghế ngay, giữa ván thì bỏ cuộc; đọc sảnh sau đó không kéo lại bàn. */
  leave(playerId: string): void {
    const table = this.members.get(playerId);
    const index = table ? seatOf(table, playerId) : -1;
    const seat = table?.seats[index];
    if (!table || !isHuman(seat) || table.starting) {
      this.disconnect(playerId);
      return;
    }
    if (table.status !== "playing") {
      this.removeHuman(table, playerId);
      return;
    }
    seat.cancelHold?.();
    seat.cancelHold = undefined;
    seat.connected = false;
    seat.away = true;
    this.members.delete(playerId);
    this.actTimes.delete(playerId);
    this.forfeit(table, index);
  }

  disconnect(playerId: string): void {
    const table = this.members.get(playerId);
    if (!table) return;
    if (table.spectators.delete(playerId)) {
      this.members.delete(playerId);
      this.actTimes.delete(playerId);
      return;
    }
    const seat = table.seats[seatOf(table, playerId)];
    if (!isHuman(seat) || !seat.connected) return;
    seat.connected = false;
    if (table.status === "waiting") this.holdWaitingSeat(table, seat);
    if (table.status === "playing") {
      this.markPlayingAway(table, seat);
      this.scheduleActors(table);
    }
    this.broadcast(table);
  }

  async cmd(playerId: string, intent: CmdIntent): Promise<void> {
    const table = this.requireTable(playerId);
    if (intent.cmd === "sit") {
      const player = table.spectators.get(playerId);
      if (!player) throw new HubError("ALREADY_SEATED", "Bạn đã có ghế");
      if (table.status === "playing") {
        // Giữa ván chỉ thế chỗ Bot: bàn có Bot luôn là Chơi vui nên không đụng tới Xu
        if (
          intent.seat === undefined ||
          table.seats[intent.seat]?.kind !== "bot"
        )
          throw new HubError(
            "SEAT_TAKEN",
            "Chỉ ngồi thế được ghế Bot khi ván đang chơi",
          );
        table.seats[intent.seat] = player;
        table.spectators.delete(playerId);
        this.scheduleActors(table);
      } else {
        this.requireWaiting(table);
        table.seats[this.emptySeat(table, intent.seat)] = player;
        table.spectators.delete(playerId);
      }
    } else {
      if (table.hostId !== playerId)
        throw new HubError("NOT_HOST", "Chỉ chủ bàn có thể dùng lệnh này");
      if (intent.cmd === "rematch") {
        if (table.status !== "ended")
          throw new HubError("NOT_ENDED", "Ván chưa kết thúc");
        // Chỗ bàn 3D đã có bàn khác mở trong lúc bàn này kết thúc: không cho 2 bàn chung 1 chỗ
        if (table.spot && this.spotTable(table.venue, table.spot))
          throw new HubError("SPOT_TAKEN", "Chỗ này đã có bàn mới, hãy mở bàn ở chỗ trống khác");
        table.cancelExpiry?.();
        table.match = undefined;
        table.status = "waiting";
        table.notice = undefined;
        for (const seat of table.seats) {
          if (isHuman(seat) && !seat.connected)
            this.holdWaitingSeat(table, seat);
        }
      } else {
        this.requireWaiting(table);
        switch (intent.cmd) {
          case "start":
            await this.start(table, playerId);
            return;
          case "addBot": {
            const index = this.emptySeat(table, intent.seat);
            const names = table.seats.flatMap((seat) =>
              seat ? [seat.name] : [],
            );
            const initials = new Set(
              names.map((name) => name.charAt(0).toLocaleLowerCase("vi")),
            );
            const name =
              BOT_NAMES.find(
                (candidate) =>
                  !initials.has(candidate.charAt(0).toLocaleLowerCase("vi")),
              ) ?? BOT_NAMES.find((candidate) => !names.includes(candidate));
            if (!name)
              throw new HubError(
                "BOT_UNAVAILABLE",
                "Không còn tên bot phù hợp",
              );
            table.seats[index] = { kind: "bot", name };
            break;
          }
          case "removeBot":
            if (
              intent.seat === undefined ||
              table.seats[intent.seat]?.kind !== "bot"
            ) {
              throw new HubError("BAD_SEAT", "Ghế này không có bot");
            }
            table.seats[intent.seat] = null;
            break;
        }
      }
    }
    this.broadcast(table);
  }

  act(playerId: string, intent: ActIntent): void {
    const table = this.requireTable(playerId);
    const now = this.deps.now();
    const times = (this.actTimes.get(playerId) ?? []).filter(
      (time) => now - time < SECOND_MS,
    );
    if (times.length >= table.config.runtime.actRatePerSec) {
      throw new HubError("RATE_LIMITED", "Bạn thao tác quá nhanh");
    }
    times.push(now);
    this.actTimes.set(playerId, times);
    if (table.status !== "playing" || !table.match)
      throw new HubError("NOT_PLAYING", "Bàn chưa bắt đầu ván");
    if (intent.turn !== table.turn)
      throw new HubError("STALE_TURN", "Lượt chơi đã thay đổi");
    const seat = seatOf(table, playerId);
    const human = table.seats[seat];
    if (
      !isHuman(human) ||
      !human.connected ||
      !table.def.actors(table.match.state).includes(seat)
    ) {
      throw new HubError("NOT_YOUR_TURN", "Chưa đến lượt bạn");
    }
    const applied = table.def.apply(
      table.match.state,
      seat,
      intent.action,
      this.deps.rng,
    );
    if (!applied.ok) throw new HubError("BAD_ACTION", applied.reason);
    this.advance(table, applied.state);
  }

  close(): void {
    for (const table of this.tables.values()) this.deleteTable(table);
  }

  private requireTable(playerId: string): Table {
    const table = this.members.get(playerId);
    if (!table) throw new HubError("TABLE_NOT_FOUND", "Bạn chưa vào bàn");
    return table;
  }

  /** Bàn đang chờ còn ghế đúng trò/loại/mức cược, ưu tiên bàn đông nhất để ván bắt đầu sớm. */
  private quickTable(
    q: Extract<JoinIntent, { quick: unknown }>["quick"],
  ): Table {
    const open = [...this.tables.values()].filter(
      (t) =>
        t.venue === q.venue &&
        t.game === q.game &&
        t.economy === q.economy &&
        t.stake === (q.economy === "xu_wager" ? q.stake : 0) &&
        t.status === "waiting" &&
        !t.starting &&
        t.seats.includes(null),
    );
    const best = open.sort(
      (a, b) => b.seats.filter(Boolean).length - a.seats.filter(Boolean).length,
    )[0];
    if (!best)
      throw new HubError(
        "NO_OPEN_TABLE",
        "Chưa có bàn nào hợp, mở bàn mới nhé",
      );
    return best;
  }

  /** Bàn 3D trống đúng trò, ưu tiên tầng đang đứng rồi tới các tầng khác; ngoài Cung Giải Trí thì không có. */
  private freeSpot(player: HubPlayer, venue: MinigameVenue, game: MinigameCode): TableSpot | undefined {
    const hall = INTERIORS[venue];
    if (hall?.kind !== "game_hall" || player.interior?.code !== venue) return undefined;
    const here = player.interior.room;
    const rooms = [here, ...Array.from({ length: hall.floors }, (_, i) => i + 1).filter((r) => r !== here)];
    for (const room of rooms)
      for (const [slot, t] of hall.tables.entries())
        if (t.game === game && !this.spotTable(venue, { room, slot })) return { room, slot };
    throw new HubError("VENUE_FULL", "Trò này đã kín hết bàn ở mọi tầng, hãy vào xem một bàn");
  }

  /** Bàn chưa kết thúc đang gắn ở bàn 3D này (mỗi chỗ tối đa 1). */
  private spotTable(venue: MinigameVenue, spot: TableSpot): Table | undefined {
    return [...this.tables.values()].find(
      (t) =>
        t.venue === venue &&
        t.spot?.room === spot.room &&
        t.spot.slot === spot.slot &&
        t.status !== "ended",
    );
  }

  private requireWaiting(table: Table): void {
    if (table.status !== "waiting" || table.starting) {
      throw new HubError("NOT_WAITING", "Bàn không còn chờ người chơi");
    }
  }

  private emptySeat(table: Table, requested?: number): number {
    const index = requested ?? table.seats.indexOf(null);
    if (table.seats[index] !== null)
      throw new HubError("SEAT_UNAVAILABLE", "Ghế không còn trống");
    return index;
  }

  private async start(table: Table, playerId: string): Promise<void> {
    const config = await this.deps.config.get();
    this.requireWaiting(table);
    if (this.members.get(playerId) !== table || table.hostId !== playerId) {
      throw new HubError("NOT_HOST", "Chỉ chủ bàn có thể bắt đầu");
    }
    requireAvailable(config, table.game, table.venue);
    const gameConfig = config.games[table.game];
    const seats = table.seats.filter((seat) => seat !== null);
    if (
      seats.length < gameConfig.players[0] ||
      seats.length > gameConfig.players[1] ||
      seats.some((seat) => isHuman(seat) && !seat.connected)
    ) {
      throw new HubError("NOT_ENOUGH_PLAYERS", "Bàn chưa đủ người sẵn sàng");
    }
    const hasBot = seats.some((seat) => seat.kind === "bot");
    const economy = hasBot ? "free_chips" : table.economy;
    if (!hasBot && !gameConfig.economy.includes(economy)) {
      throw new HubError(
        "ECONOMY_UNAVAILABLE",
        "Chế độ này chưa mở cho trò chơi",
      );
    }
    const stake = economy === "xu_wager" ? table.stake : 0;
    const state = table.def.create(seats.length, table.opts, this.deps.rng);
    let matchId: string | undefined;
    if (economy !== "free_chips") {
      const wallet = this.deps.wallet;
      if (!wallet)
        throw new HubError("WALLET_UNAVAILABLE", "Chế độ Xu chưa sẵn sàng");
      const players = seats.flatMap((seat, index) =>
        isHuman(seat)
          ? [{ playerId: seat.playerId, ip: seat.ip, seat: index }]
          : [],
      );
      table.starting = true;
      try {
        if (economy === "xu_wager") {
          if (!config.economy.xu_wager.stakes.includes(stake)) {
            throw new HubError("BAD_STAKE", "Mức cược không hợp lệ");
          }
          const check = await wallet.checkWager(
            players,
            stake,
            config.economy.xu_wager,
          );
          if (!check.ok) {
            const who = seats.find(
              (x) => isHuman(x) && x.playerId === check.playerId,
            );
            throw new HubError(
              check.reason,
              `${who && isHuman(who) ? who.name + ": " : ""}${WAGER_BLOCK_MESSAGE[check.reason]}`,
            );
          }
        }
        if (
          economy === "xu_reward" &&
          players.length < config.economy.xu_reward.minPlayers
        ) {
          throw new HubError(
            "NOT_ENOUGH_PLAYERS",
            "Bàn chưa đủ người để nhận thưởng Xu",
          );
        }
        if (
          players.some(({ seat }) => {
            const player = seats[seat];
            return isHuman(player) && !player.connected;
          })
        ) {
          throw new HubError("PLAYER_AWAY", "Có người vừa mất kết nối");
        }
        // Xu có thể vừa bị tiêu ở nơi khác giữa lúc kiểm và lúc trừ cược: ví từ chối thì báo đúng lý do
        ({ matchId } = await wallet
          .openMatch({
            tableId: table.id,
            game: table.game,
            venue: table.venue,
            economy: economy as "xu_reward" | "xu_wager",
            stake,
            players,
          })
          .catch((e: unknown) => {
            if (e instanceof WagerBlockedError)
              throw new HubError(e.reason, e.message);
            throw e;
          }));
      } finally {
        table.starting = false;
      }
    }
    if (this.tables.get(table.id) !== table) return;
    table.economy = economy;
    table.stake = stake;
    table.config = config;
    table.notice = hasBot ? "Bàn có Bot nên không chơi bằng Xu" : undefined;
    // Plugin dùng chỉ số ghế liên tiếp nên chỉ dồn ghế trước khi tạo ván.
    table.seats = [
      ...seats,
      ...Array<TableSeat>(gameConfig.players[1] - seats.length).fill(null),
    ];
    table.status = "playing";
    table.match = {
      id: matchId,
      state,
      startedAt: this.deps.now(),
      forfeited: false,
      result: null,
    };
    for (const seat of seats) {
      if (isHuman(seat) && !seat.connected) {
        seat.cancelHold?.();
        this.markPlayingAway(table, seat);
      }
    }
    this.updateMatch(table);
  }

  private resume(table: Table, playerId: string, ip?: string): void {
    const seat = table.seats[seatOf(table, playerId)];
    if (!isHuman(seat)) {
      this.emit(table, playerId, null);
      return;
    }
    if (ip !== undefined) seat.ip = ip;
    if (seat.connected) {
      this.emit(table, playerId, table.seats.indexOf(seat));
      return;
    }
    seat.cancelHold?.();
    seat.cancelHold = undefined;
    seat.connected = true;
    seat.away = false;
    this.scheduleActors(table);
    this.broadcast(table);
  }

  private holdWaitingSeat(table: Table, seat: HumanSeat): void {
    seat.cancelHold?.();
    seat.cancelHold = this.deps.setTimer(() => {
      if (table.starting) {
        this.holdWaitingSeat(table, seat);
        return;
      }
      this.removeHuman(table, seat.playerId);
    }, table.config.runtime.seatHoldMs);
  }

  private markPlayingAway(table: Table, seat: HumanSeat): void {
    seat.away = true;
    seat.cancelHold = this.deps.setTimer(() => {
      seat.cancelHold = undefined;
      const index = table.seats.indexOf(seat);
      if (table.seats.filter(Boolean).length === 2) this.forfeit(table, index);
      else this.scheduleActors(table);
    }, table.config.runtime.awayMs);
  }

  private removeHuman(table: Table, playerId: string): void {
    const index = seatOf(table, playerId);
    if (index < 0) return;
    const seat = table.seats[index];
    if (isHuman(seat)) seat.cancelHold?.();
    table.seats[index] = null;
    this.forget(table, playerId);
    const nextHost = table.seats.find(isHuman);
    if (!nextHost) this.deleteTable(table);
    else {
      if (table.hostId === playerId) table.hostId = nextHost.playerId;
      this.broadcast(table);
    }
  }

  private advance(table: Table, state: unknown): void {
    table.match!.state = state;
    table.turn++;
    this.updateMatch(table);
  }

  private forfeit(table: Table, seat: number): void {
    const match = table.match!;
    match.forfeited = true;
    this.advance(table, table.def.forfeit(match.state, seat));
  }

  private updateMatch(table: Table): void {
    const match = table.match!;
    match.result = table.def.result(match.state);
    const turnSec = table.config.games[table.game].turnSec;
    const deadlineKey = table.def.deadlineKey?.(match.state);
    const sameWindow = deadlineKey !== undefined && deadlineKey === match.deadlineKey;
    if (match.result || turnSec <= 0) table.deadline = null;
    else if (!sameWindow) table.deadline = this.deps.now() + turnSec * SECOND_MS;
    if (sameWindow && !match.result && table.deadline !== null) {
      const pending = new Set(table.def.actors(match.state));
      for (const [seat, timer] of table.actors) {
        if (timer.mode === "human" && pending.has(seat)) continue;
        timer.cancel();
        table.actors.delete(seat);
      }
    } else this.cancelActors(table);
    match.deadlineKey = deadlineKey;
    if (match.result) {
      table.status = "ended";
      for (const seat of table.seats) if (isHuman(seat)) seat.cancelHold?.();
      this.deps.played?.(
        table.seats.filter(isHuman).map((seat) => seat.playerId),
      );
      if (match.id && this.deps.wallet) {
        const wallet = this.deps.wallet;
        const { id, result, forfeited } = match;
        const duration = (this.deps.now() - match.startedAt) / SECOND_MS;
        this.retry(`tất toán ván ${id}`, () =>
          wallet.settle(id, result, duration, forfeited, table.config.economy));
      }
      // Giữ mức thưởng lúc mở bàn, áp dụng trần chung đang có hiệu lực khi trả thưởng.
      const hasBot = table.seats.some((s) => s?.kind === "bot");
      const humans = table.seats.flatMap((s, seat) => (isHuman(s) ? [{ playerId: s.playerId, seat }] : []));
      const wallet = this.deps.wallet;
      const result = match.result;
      if (!hasBot && humans.length >= 2 && wallet?.awardTickets) {
        const matchKey = match.id ?? `${table.id}:${match.startedAt}`;
        this.retry(`thưởng phiếu ${matchKey}`, () => this.deps.config.get()
          .then((current) => wallet.awardTickets?.({
            matchKey,
            game: table.game,
            result,
            players: humans,
            cfg: { ...table.config.economy.ticket, dailyCap: current.economy.ticket.dailyCap },
          })));
      }
      table.cancelExpiry = this.deps.setTimer(
        () => this.deleteTable(table),
        table.config.runtime.endedTableTtlMs,
      );
    } else this.scheduleActors(table);
    this.broadcast(table);
  }

  // Tất toán/thưởng đều idempotent theo mã ván nên lỗi DB tạm thời thử lại được, không treo cọc hay mất phiếu
  // ponytail: thử lại trong bộ nhớ; process chết giữa chừng thì recoverOpenMatches lúc khởi động hoàn cọc
  private retry(label: string, run: () => Promise<unknown>, attempt = 0): void {
    run().catch((error: unknown) => {
      const wait = SETTLE_RETRY_MS[attempt];
      if (wait === undefined) {
        console.error(`[Minigame] Bỏ cuộc ${label} sau ${attempt + 1} lần`, error);
        return;
      }
      console.warn(`[Minigame] Lỗi ${label}, thử lại sau ${wait} ms`, error);
      this.deps.setTimer(() => this.retry(label, run, attempt + 1), wait);
    });
  }

  private scheduleActors(table: Table): void {
    if (table.status !== "playing" || !table.match) return;
    for (const index of table.def.actors(table.match.state)) {
      const seat = table.seats[index];
      if (!seat) continue;
      const mode =
        seat.kind === "bot" || (seat.away && !seat.cancelHold)
          ? "bot"
          : seat.connected
            ? "human"
            : null;
      const previous = table.actors.get(index);
      if (previous?.mode === mode) continue;
      previous?.cancel();
      table.actors.delete(index);
      if (!mode || (mode === "human" && table.deadline === null)) continue;
      const [min, max] = table.config.runtime.botDelayMs;
      const delay =
        mode === "bot"
          ? min + Math.floor(this.deps.rng() * (max - min + 1))
          : Math.max(0, table.deadline! - this.deps.now());
      table.actors.set(index, {
        mode,
        cancel: this.deps.setTimer(
          () => this.autoAct(table, index, mode),
          delay,
        ),
      });
    }
  }

  private autoAct(table: Table, index: number, mode: ActorMode): void {
    const match = table.match!;
    const view = table.def.view(match.state, index);
    if (
      mode === "human" &&
      !table.def.timeoutAction &&
      table.seats.filter(Boolean).length === 2
    ) {
      this.forfeit(table, index);
      return;
    }
    if (mode === "human" && table.def.timeoutAction) {
      this.applyAuto(table, index, table.def.timeoutAction(view, index));
      return;
    }
    const local = () =>
      table.def.bot(view, index, table.botLevel, this.deps.rng);
    if (!this.deps.botMove) {
      this.applyAuto(table, index, local());
      return;
    }
    const state = match.state;
    void this.deps
      .botMove(table.game, view, index, table.botLevel)
      .catch(() => local())
      .then((action) => {
        // Trong lúc bot nghĩ, ván có thể đã đổi (bỏ cuộc, hết bàn): bỏ nước đã cũ
        // Hoặc người thật vừa ngồi thế ghế Bot thì nước bot không còn được đi
        if (
          table.match !== match ||
          match.state !== state ||
          match.result ||
          !botTurn(table.seats[index])
        )
          return;
        this.applyAuto(table, index, action);
      });
  }

  private applyAuto(table: Table, index: number, action: unknown): void {
    const match = table.match!;
    const applied = table.def.apply(match.state, index, action, this.deps.rng);
    if (applied.ok) this.advance(table, applied.state);
    else this.forfeit(table, index);
  }

  private cancelActors(table: Table): void {
    for (const { cancel } of table.actors.values()) cancel();
    table.actors.clear();
  }

  private deleteTable(table: Table): void {
    table.cancelExpiry?.();
    this.cancelActors(table);
    for (const seat of table.seats) {
      if (isHuman(seat)) {
        seat.cancelHold?.();
        this.forget(table, seat.playerId);
      }
    }
    for (const playerId of table.spectators.keys()) this.forget(table, playerId);
    this.tables.delete(table.id);
  }

  // Người đã rời bàn này có thể đang ngồi bàn khác: chỉ xoá khi còn gắn với đúng bàn này
  private forget(table: Table, playerId: string): void {
    if (this.members.get(playerId) !== table) return;
    this.members.delete(playerId);
    this.actTimes.delete(playerId);
  }

  private broadcast(table: Table): void {
    table.seats.forEach((seat, index) => {
      if (isHuman(seat) && seat.connected)
        this.emit(table, seat.playerId, index);
    });
    for (const playerId of table.spectators.keys())
      this.emit(table, playerId, null);
  }

  private emit(table: Table, playerId: string, mySeat: number | null): void {
    this.deps.emit(playerId, {
      ...summary(table),
      venue: table.venue,
      hostId: table.hostId,
      seatList: table.seats.map(seatView),
      mySeat,
      view: table.match ? table.def.view(table.match.state, mySeat) : null,
      result: table.match?.result ?? null,
      deadline: table.deadline,
      turn: table.turn,
      // Ghế đang được phép đi (Tỷ Phú đấu giá, Bắn Tàu cùng xếp tàu…) để client bật nút đúng người
      actors:
        table.match && !table.match.result
          ? table.def.actors(table.match.state)
          : [],
      notice: table.notice,
    });
  }
}

// Nước bot nghĩ xong chỉ được đi khi ghế vẫn do bot cầm: ghế Bot, hoặc người thật vắng quá hạn giữ ghế
function botTurn(seat: TableSeat | undefined): boolean {
  return seat?.kind === "bot" || (isHuman(seat) && seat.away && !seat.cancelHold);
}
