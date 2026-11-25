"use client";

// Soát giao diện sảnh minigame (LobbyBoard) bằng dữ liệu giả: không cần realtime/đăng nhập.
import { MINIGAME_CONFIG, MINIGAME_CODES } from "@avoria/game-config";
import type { LobbyAck, TableSummary } from "@avoria/contracts";
import { LobbyBoard } from "../../../components/minigame/LobbyBoard";
import { GamePanel } from "../../../components/ui";

const T = (code: string, game: TableSummary["game"], economy: TableSummary["economy"], stake: number, seats: number, filled: number, status: TableSummary["status"], rules: string | null = null): TableSummary => ({
  id: code, code, game, economy, stake, seats, filled, status, rules,
});

const LOBBY: LobbyAck = {
  ok: true,
  tables: [
    T("K7QPZ", "tienlen", "xu_wager", 100, 4, 3, "waiting", "Miền Nam chuẩn"),
    T("M2XHD", "tienlen", "xu_wager", 500, 4, 4, "playing", "Miền Nam chuẩn"),
    T("A8RTE", "cotuong", "free_chips", 0, 2, 1, "waiting"),
    T("B3WNP", "typhu", "xu_reward", 0, 6, 5, "playing", "🎲 Cổ điển · 40 vòng"),
    T("C9LMQ", "tala", "xu_wager", 50, 4, 2, "waiting", "4 lượt (chuẩn)"),
    T("D4KJS", "baucua", "free_chips", 0, 8, 6, "playing"),
    T("E5HGF", "caro", "free_chips", 0, 2, 2, "ended"),
  ],
  games: MINIGAME_CODES.filter((c) => MINIGAME_CONFIG.games[c].venues.includes("khu_tro_choi")).map((code) => {
    const g = MINIGAME_CONFIG.games[code];
    return { code, name: g.name, economy: g.economy.filter((e) => e !== "ticket"), players: g.players, presets: [], defaultPreset: null, tweaks: {} };
  }),
  stakes: MINIGAME_CONFIG.economy.xu_wager.stakes,
  myTableId: null,
} as LobbyAck;

export default function LobbyLab() {
  const log = (m: string) => console.log("[LobbyLab]", m);
  return (
    <GamePanel title="Khu Trò Chơi Anh Phúc" icon="🎲" size="wide" onClose={() => log("close")}>
      <LobbyBoard
        lobby={LOBBY}
        onJoin={(id) => log(`join ${id}`)}
        onWatch={(id) => log(`watch ${id}`)}
        onQuick={(g, e, s) => log(`quick ${g} ${e} ${s}`)}
        onCreate={(g) => log(`create ${g}`)}
        onCode={(c) => log(`code ${c}`)}
      />
    </GamePanel>
  );
}
