// Kiểu bàn/ghế, lỗi Hub và các hàm thuần quanh một bàn minigame (hub.ts chỉ giữ vòng đời bàn).
import type {
  BotLevel,
  EconomyMode,
  GameResult,
  MinigameCode,
  MinigameVenue,
  SeatView,
  TableSpot,
  TableSummary,
  TableView,
} from "@avoria/contracts";
import { MINIGAMES, type MinigameDefinition } from "@avoria/domain";
import {
  isNearPoi,
  inParkArea,
  isWalkable,
  PARK_POI_CODE,
  minigameAvailable,
  type MinigameConfig,
} from "@avoria/game-config";
import type { MinigameConfigSource } from "./config-source";
import { type MinigameWalletStore } from "./wallet-store";

export interface HubPlayer {
  playerId: string;
  name: string;
  ip: string;
  level?: number;
  pos: { x: number; y: number } | null;
  /** Đang trong phòng nào (mã POI + số phòng); lúc đó pos là toạ độ trong phòng. */
  interior?: { code: string; room: number } | null;
}

export type WalletPlayer = Pick<HubPlayer, "playerId" | "ip">;

export type Cancel = () => void;

export interface HubDeps {
  config: MinigameConfigSource;
  emit(playerId: string, ev: TableView | null): void;
  balanceChanged?(playerId: string): void;
  now(): number;
  rng(): number;
  wallet?: MinigameWalletStore;
  /** Tính nước bot ngoài luồng chính (worker thread); không có thì tính ngay tại chỗ. */
  botMove?(
    code: MinigameCode,
    view: unknown,
    seat: number,
    level: BotLevel,
  ): Promise<unknown>;
  /** Các phòng đang mở của địa điểm chia phòng và số người mỗi phòng. */
  rooms?(venue: MinigameVenue): { room: number; people: number }[];
  /** Báo người thật vừa chơi xong 1 ván (nhiệm vụ d_minigame, Tâm trạng). */
  played?(playerIds: string[]): void;
  freeMatchFinished?(match: {
    tableId: string;
    game: string;
    venue: string;
    startedAt: number;
    forfeited: boolean;
  }, at: Date): void;
  setTimer(fn: () => void, ms: number): Cancel;
}

export class HubError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HubError";
  }
}

export interface HumanSeat extends WalletPlayer {
  kind: "human";
  name: string;
  connected: boolean;
  away: boolean;
  cancelHold?: Cancel;
}

export interface BotSeat {
  kind: "bot";
  name: string;
}

export type TableSeat = HumanSeat | BotSeat | null;
export type ActorMode = "human" | "bot";

export interface Match {
  id?: string;
  state: unknown;
  deadlineKey?: number;
  startedAt: number;
  startedWithBot: boolean;
  forfeited: boolean;
  result: GameResult | null;
}

export interface Table {
  id: string;
  code: string;
  game: MinigameCode;
  venue: MinigameVenue;
  economy: EconomyMode;
  stake: number;
  status: TableSummary["status"];
  hostId: string;
  seats: TableSeat[];
  spectators: Map<string, HumanSeat>;
  def: MinigameDefinition;
  config: MinigameConfig;
  opts: unknown;
  rules: string | null;
  /** Bàn gắn với bàn 3D trong Cung Giải Trí. */
  spot?: TableSpot;
  botLevel: BotLevel;
  turn: number;
  deadline: number | null;
  notice?: string;
  match?: Match;
  starting: boolean;
  cancelExpiry?: Cancel;
  actors: Map<number, { mode: ActorMode; cancel: Cancel }>;
}

export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const BOT_NAMES = [
  "Mochi",
  "Bơ",
  "Pudding",
  "Kẹo",
  "Xôi",
  "Đậu",
  "Nấm",
  "Sữa",
];
export const DEFAULT_BOT_LEVEL: BotLevel = 2;
export const SECOND_MS = 1000;

export function tableAtSpot(
  tables: Iterable<Table>,
  venue: MinigameVenue,
  spot: TableSpot,
): Table | undefined {
  for (const table of tables) {
    if (table.venue === venue && table.spot?.room === spot.room &&
      table.spot.slot === spot.slot && table.status !== "ended") return table;
  }
  return undefined;
}

export function humanSeat(player: HubPlayer): HumanSeat {
  return {
    kind: "human",
    playerId: player.playerId,
    name: player.name,
    ip: player.ip,
    connected: true,
    away: false,
  };
}

export function isHuman(seat: TableSeat | undefined): seat is HumanSeat {
  return seat?.kind === "human";
}

export function seatOf(table: Table, playerId: string): number {
  return table.seats.findIndex(
    (seat) => isHuman(seat) && seat.playerId === playerId,
  );
}

export function summary(table: Table): TableSummary {
  return {
    id: table.id,
    code: table.code,
    game: table.game,
    economy: table.economy,
    stake: table.stake,
    seats: table.seats.length,
    filled: table.seats.filter(Boolean).length,
    status: table.status,
    rules: table.rules,
    ...(table.spot
      ? {
          spot: table.spot,
          players: table.seats.map((s) => (isHuman(s) ? s.playerId : null)),
        }
      : {}),
  };
}

export function seatView(seat: TableSeat): SeatView {
  if (seat === null) return { kind: "empty" };
  if (seat.kind === "bot") return { kind: "bot", name: seat.name };
  const { kind, playerId, name, connected, away } = seat;
  return { kind, playerId, name, connected, away };
}

// Trong nhà thì pos là toạ độ phòng: chỉ cần đang ở đúng nơi (room bỏ trống = phòng nào cũng được)
export function inRange(
  player: HubPlayer,
  venue: MinigameVenue,
  room?: number,
) {
  const { pos, interior } = player;
  return venue === PARK_POI_CODE
    ? !interior && !!pos && inParkArea(pos) && isWalkable(pos)
    : interior
      ? interior.code === venue && (room === undefined || interior.room === room)
      : !!pos && isNearPoi(pos, venue);
}

export function requireRange(player: HubPlayer, venue: MinigameVenue, room?: number): void {
  if (!inRange(player, venue, room)) {
    throw new HubError(
      "NOT_IN_RANGE",
      venue === PARK_POI_CODE ? "Bạn cần đứng trong khu công viên" : "Bạn cần đứng gần địa điểm này ngoài phố",
    );
  }
}

export function requireAvailable(
  config: MinigameConfig,
  game: MinigameCode,
  venue: MinigameVenue,
) {
  if (!MINIGAMES[game] || !minigameAvailable(config, game, venue)) {
    throw new HubError("GAME_UNAVAILABLE", "Trò chơi chưa mở tại địa điểm này");
  }
}
