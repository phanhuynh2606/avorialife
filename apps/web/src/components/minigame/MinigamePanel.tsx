"use client";

import { useEffect, useState } from "react";
import { WinBurst } from "./WinBurst";
import { MinigameFxLayer, useTurnTitle } from "./fx";
import type { EconomyMode, LobbyAck, MinigameCode, MinigameVenue, TableView } from "@avoria/contracts";
import type { createRealtimeClient, MinigameEvent, MinigameReply } from "../../lib/realtime";
import { GamePanel } from "../ui";
import { hintsAllowed } from "../../lib/minigame";
import { BOARDS } from "./boards";
import { QuickRules } from "./QuickRules";

type Rt = ReturnType<typeof createRealtimeClient>;
type Call = (event: MinigameEvent, payload?: unknown) => Promise<boolean>;

const VENUE_NAME: Record<MinigameVenue, string> = { khu_tro_choi: "Khu Trò Chơi Anh Phúc", cong_vien: "Cờ bàn đá Công Viên" };
const TWEAK_NAME: Record<string, string> = { maxRounds: "Số vòng", size: "Cỡ bàn", veHeo: "Về heo", turns: "Số lượt", sam: "Báo Sâm",
  eatPay: "Tiền ăn cây", chotPay: "Ăn chốt", denLang: "Đền làng", uKhan: "Ù khan", thoiPay: "Thối 2 (mỗi lá)", bao1: "Báo 1 đền làng" };
const TWEAK_VALUE: Record<string, string> = { "0": "Không giới hạn", heoHang: "Heo hàng", heo: "Chỉ heo", free: "Tự do", true: "Có", false: "Không" };
// Nhãn riêng theo khoá khi số 0 nghĩa là "tắt" chứ không phải "không giới hạn"
const TWEAK_VALUE_BY_KEY: Record<string, string> = { "eatPay:0": "Tắt", "chotPay:0": "Tắt", "thoiPay:0": "Tắt", "eatPay:1": "Cây k trả k" };
// Sảnh không có sự kiện đẩy: tải lại định kỳ khi đang mở
const LOBBY_REFRESH_MS = 5_000;
const NONE = "__none";

const economyName = (e: EconomyMode, stake = 0) =>
  e === "xu_wager" ? (stake ? `Cược ${stake} Xu` : "Cược Xu") : e === "xu_reward" ? "Thưởng Xu" : "Chơi vui";

export function MinigamePanel({
  venue,
  rt,
  table,
  onClose,
  onLeft,
  onToast,
}: {
  venue: MinigameVenue;
  rt: Rt;
  table: TableView | null;
  onClose: () => void;
  /** Hub không đẩy trạng thái khi rời bàn nên trang tự xoá bàn đang hiện. */
  onLeft: () => void;
  onToast: (m: string) => void;
}) {
  const [lobby, setLobby] = useState<LobbyAck | null>(null);
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState("");

  const call: Call = async (event, payload) => {
    const r = await rt.minigame<MinigameReply>(event, payload);
    if (!r.ok) onToast(r.error);
    return r.ok;
  };

  useEffect(() => {
    if (table) return;
    let alive = true;
    const load = () =>
      void rt.minigame<LobbyAck>("MINIGAME_LOBBY", { venue }).then((r) => {
        if (!alive) return;
        if (r.ok) setLobby(r);
        else onToast(r.error ?? "Không tải được sảnh");
      });
    load();
    const t = setInterval(load, LOBBY_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [rt, venue, table, onToast]);

  const gameName = (c: MinigameCode) => lobby?.games.find((g) => g.code === c)?.name ?? c;

  return (
    <GamePanel title={VENUE_NAME[venue]} icon="🎲" size={table?.game === "typhu" && table.status === "playing" ? "wide" : "lg"} onClose={onClose}>
      {table ? (
        <TableScreen table={table} name={gameName(table.game)} call={call} onLeft={onLeft} />
      ) : creating && lobby && lobby.games.length > 0 ? (
        <CreateForm
          lobby={lobby}
          onBack={() => setCreating(false)}
          onCreate={async (intent) => {
            if (await call("MINIGAME_CREATE", { venue, ...intent })) setCreating(false);
          }}
        />
      ) : (
        <div className="mg-lobby">
          <div className="mg-actions">
            <button className="gpn-btn" type="button" disabled={!lobby?.games.length} onClick={() => setCreating(true)}>
              + Mở bàn
            </button>
            <input
              className="mg-code"
              placeholder="Mã bàn"
              maxLength={5}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <button className="gpn-btn alt" type="button" disabled={code.length !== 5} onClick={() => void call("MINIGAME_JOIN", { code })}>
              Vào
            </button>
          </div>
          {!lobby ? (
            <p className="mg-empty">Đang tải sảnh…</p>
          ) : lobby.tables.length === 0 ? (
            <p className="mg-empty">Chưa có bàn nào. Mở bàn mới hoặc chơi với Bot nhé!</p>
          ) : (
            <ul className="mg-tables">
              {lobby.tables.map((t) => (
                <li key={t.id} className="mg-tbl">
                  <b>{gameName(t.game)}</b>
                  {t.rules && <span className="mg-badge">{t.rules}</span>}
                  <span className={`mg-badge eco-${t.economy}`}>{economyName(t.economy, t.stake)}</span>
                  <small>
                    {t.filled}/{t.seats} ghế · {t.status === "waiting" ? "Đang chờ" : t.status === "playing" ? "Đang chơi" : "Đã xong"} · #{t.code}
                  </small>
                  <span className="mg-actions">
                    {t.status === "waiting" && t.filled < t.seats && (
                      <button className="gpn-btn sm" type="button" onClick={() => void call("MINIGAME_JOIN", { tableId: t.id })}>
                        Vào bàn
                      </button>
                    )}
                    <button className="gpn-btn sm alt" type="button" onClick={() => void call("MINIGAME_JOIN", { tableId: t.id, spectate: true })}>
                      Xem
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </GamePanel>
  );
}

function CreateForm({
  lobby,
  onBack,
  onCreate,
}: {
  lobby: LobbyAck;
  onBack: () => void;
  onCreate: (intent: Record<string, unknown>) => void;
}) {
  const [gameCode, setGame] = useState<MinigameCode>(lobby.games[0]!.code);
  const g = lobby.games.find((x) => x.code === gameCode) ?? lobby.games[0]!;
  const [economy, setEconomy] = useState<EconomyMode>(g.economy[0]!);
  const [stake, setStake] = useState(lobby.stakes[0] ?? 0);
  const [preset, setPreset] = useState<string | null>(g.defaultPreset);
  const [tweaks, setTweaks] = useState<Record<string, unknown>>({});
  const xu = economy !== "free_chips";
  // Bàn Xu chỉ dùng preset đã duyệt và không chỉnh luật lẻ (Notion 5.8)
  const presets = g.presets.filter((p) => !xu || p.xu);
  const chosen = presets.find((p) => p.key === preset) ?? presets[0];

  const pickGame = (c: MinigameCode) => {
    const next = lobby.games.find((x) => x.code === c)!;
    setGame(c);
    setPreset(next.defaultPreset);
    setTweaks({});
    if (!next.economy.includes(economy)) setEconomy(next.economy[0]!);
  };

  return (
    <div className="mg-form">
      <label>
        Trò chơi
        <select value={gameCode} onChange={(e) => pickGame(e.target.value as MinigameCode)}>
          {lobby.games.map((x) => (
            <option key={x.code} value={x.code}>
              {x.name} ({x.players[0] === x.players[1] ? x.players[0] : `${x.players[0]}–${x.players[1]}`} người)
            </option>
          ))}
        </select>
      </label>
      <label>
        Loại bàn
        <select value={economy} onChange={(e) => setEconomy(e.target.value as EconomyMode)}>
          {g.economy.map((e) => (
            <option key={e} value={e}>
              {economyName(e)}
            </option>
          ))}
        </select>
      </label>
      {economy === "xu_wager" && (
        <label>
          Mức cược
          <select value={stake} onChange={(e) => setStake(Number(e.target.value))}>
            {lobby.stakes.map((s) => (
              <option key={s} value={s}>
                {s} Xu
              </option>
            ))}
          </select>
        </label>
      )}
      {presets.length > 0 && (
        <div className="mg-presets">
          <span>Luật chơi</span>
          <span className="mg-actions">
            {presets.map((p) => (
              <button key={p.key} type="button" className={`gpn-btn sm${chosen?.key === p.key ? "" : " alt"}`} onClick={() => setPreset(p.key)}>
                {p.name}
              </button>
            ))}
          </span>
        </div>
      )}
      {!xu &&
        Object.entries(g.tweaks).map(([k, values]) => (
          <label key={k}>
            {TWEAK_NAME[k] ?? k}
            <select
              value={k in tweaks ? JSON.stringify(tweaks[k]) : NONE}
              onChange={(e) => {
                const { [k]: _drop, ...rest } = tweaks;
                setTweaks(e.target.value === NONE ? rest : { ...rest, [k]: JSON.parse(e.target.value) as unknown });
              }}
            >
              <option value={NONE}>Theo luật</option>
              {values.map((v) => (
                <option key={JSON.stringify(v)} value={JSON.stringify(v)}>
                  {TWEAK_VALUE_BY_KEY[`${k}:${String(v)}`] ?? TWEAK_VALUE[String(v)] ?? String(v)}
                </option>
              ))}
            </select>
          </label>
        ))}
      {xu && <p className="mg-empty">Bàn Xu chơi luật chuẩn đã duyệt. Thêm Bot thì bàn thành Chơi vui (không có Xu).</p>}
      <div className="mg-actions">
        <button className="gpn-btn alt" type="button" onClick={onBack}>
          Quay lại
        </button>
        <button
          className="gpn-btn"
          type="button"
          onClick={() =>
            onCreate({
              game: gameCode,
              economy,
              ...(economy === "xu_wager" ? { stake } : {}),
              ...(chosen ? { preset: chosen.key } : {}),
              ...(!xu && Object.keys(tweaks).length ? { tweaks } : {}),
            })
          }
        >
          Mở bàn
        </button>
      </div>
    </div>
  );
}

function TableScreen({ table: t, name, call, onLeft }: { table: TableView; name: string; call: Call; onLeft: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const Board = BOARDS[t.game];
  const me = t.mySeat === null ? null : t.seatList[t.mySeat];
  const isHost = me?.kind === "human" && me.playerId === t.hostId;
  const canAct = t.status === "playing" && t.mySeat !== null && t.actors.includes(t.mySeat);
  useTurnTitle(canAct);
  const left = t.deadline ? Math.max(0, Math.ceil((t.deadline - now) / 1000)) : null;
  const r = t.result;
  // Khán giả ngồi được ghế trống khi bàn chờ, hoặc thế chỗ Bot khi đang chơi (bàn Bot luôn là Chơi vui)
  const sitTarget = (i: number) =>
    t.mySeat === null &&
    ((t.status === "waiting" && t.seatList[i]?.kind === "empty") || (t.status === "playing" && t.seatList[i]?.kind === "bot"));
  const canSit = t.seatList.some((_, i) => sitTarget(i));
  const seatName = (i: number) => {
    const s = t.seatList[i];
    return s && s.kind !== "empty" ? s.name : `Ghế ${i + 1}`;
  };

  return (
    <div className="mg-room">
      <header className="mg-room-head">
        <b>{name}</b>
        {t.rules && <span className="mg-badge">{t.rules}</span>}
        <span className={`mg-badge eco-${t.economy}`}>{economyName(t.economy, t.stake)}</span>
        <small>Mã bàn #{t.code}</small>
        {left !== null && t.status === "playing" && <span className={`mg-clock${left <= 5 ? " low" : ""}`}>⏱ {left}s</span>}
        <QuickRules game={t.game} />
      </header>
      {t.notice && <p className="mg-alert">{t.notice}</p>}
      {t.mySeat === null && (
        <p className="mg-watching" role="status">
          👀 Đang xem{canSit ? " · bấm 🪑 Ngồi vào ghế để vào chơi" : ""}
        </p>
      )}

      <ol className="mg-seats">
        {t.seatList.map((s, i) => (
          <li key={i} className={`${t.actors.includes(i) ? "turn" : ""}${i === t.mySeat ? " me" : ""}`}>
            <span>
              {s.kind === "empty" ? "Ghế trống" : s.kind === "bot" ? `🤖 ${s.name}` : `${s.name}${s.away ? " (vắng)" : ""}`}
              {s.kind === "human" && s.playerId === t.hostId && " 👑"}
            </span>
            {isHost && t.status === "waiting" && s.kind === "empty" && (
              <button className="gpn-btn sm alt" type="button" onClick={() => void call("MINIGAME_CMD", { cmd: "addBot", seat: i })}>
                + Bot
              </button>
            )}
            {isHost && t.status === "waiting" && s.kind === "bot" && (
              <button className="gpn-btn sm danger" type="button" onClick={() => void call("MINIGAME_CMD", { cmd: "removeBot", seat: i })}>
                ✕
              </button>
            )}
            {sitTarget(i) && (
              <button className="gpn-btn sm" type="button" onClick={() => void call("MINIGAME_CMD", { cmd: "sit", seat: i })}>
                {s.kind === "bot" ? "🪑 Ngồi thế Bot" : "🪑 Ngồi vào ghế"}
              </button>
            )}
          </li>
        ))}
      </ol>

      {t.view !== null ? (
        Board ? (
          <div data-mg-board className={canAct ? "my-turn" : undefined}>
          <Board
            view={t.view}
            tableId={t.id}
            hints={hintsAllowed(t.seatList)}
            mySeat={t.mySeat}
            seats={t.seatList}
            canAct={canAct}
            deadline={t.deadline}
            act={(action) => void call("MINIGAME_ACT", { turn: t.turn, action })}
          />
          <MinigameFxLayer />
          </div>
        ) : (
          <p className="mg-empty">Bàn chơi của trò này đang được làm.</p>
        )
      ) : (
        <p className="mg-empty">
          {isHost ? "Đủ người thì bấm Bắt đầu. Thiếu người có thể thêm Bot (bàn có Bot không có Xu)." : "Đang chờ chủ bàn bắt đầu…"}
        </p>
      )}

      {r && !r.draw && t.mySeat !== null && r.winners.includes(t.mySeat) && <WinBurst />}
      {r && (
        <p className="mg-alert">
          {r.draw
            ? "Hoà!"
            : t.mySeat !== null && r.winners.includes(t.mySeat)
              ? "🎉 Bạn thắng!"
              : `Thắng: ${r.winners.map(seatName).join(", ")}`}
        </p>
      )}

      <div className="mg-actions">
        {isHost && t.status === "waiting" && (
          <button className="gpn-btn" type="button" onClick={() => void call("MINIGAME_CMD", { cmd: "start" })}>
            Bắt đầu
          </button>
        )}
        {t.status === "ended" && t.mySeat !== null && (
          <button className="gpn-btn" type="button" onClick={() => void call("MINIGAME_CMD", { cmd: "rematch" })}>
            Chơi lại
          </button>
        )}
        <button className="gpn-btn alt" type="button" onClick={() => void call("MINIGAME_LEAVE").then((ok) => ok && onLeft())}>
          {t.status === "playing" && t.mySeat !== null ? "Bỏ cuộc & rời bàn" : "Rời bàn"}
        </button>
      </div>
    </div>
  );
}
