import { randomInt, randomUUID } from "node:crypto";
import type { CreateIntent, TableSpot } from "@avoria/contracts";
import { MINIGAMES } from "@avoria/domain";
import {
  INTERIORS,
  resolveTableRules,
  TableRulesError,
  type MinigameConfig,
} from "@avoria/game-config";
import {
  CODE_ALPHABET,
  DEFAULT_BOT_LEVEL,
  HubError,
  humanSeat,
  requireAvailable,
  tableAtSpot,
  type HubPlayer,
  type Table,
  type TableSeat,
} from "./table";

export function createTable(
  player: HubPlayer,
  intent: CreateIntent,
  config: MinigameConfig,
  tables: Table[],
  spot?: TableSpot,
  partner?: HubPlayer,
): Table {
  const { game, venue, economy } = intent;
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
    if (tableAtSpot(tables, venue, spot))
      throw new HubError("SPOT_TAKEN", "Bàn này vừa có người mở, hãy ngồi vào");
  } else {
    const here = tables.filter((table) => table.venue === venue && !table.spot);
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
  } while (tables.some((table) => table.code === code));

  const seats = Array<TableSeat>(gameConfig.players[1]).fill(null);
  seats[0] = humanSeat(player);
  if (partner) seats[1] = humanSeat(partner);
  return {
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
}
