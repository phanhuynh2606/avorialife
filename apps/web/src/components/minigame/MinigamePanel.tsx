"use client";

import { useEffect, useRef, useState } from "react";
import { WinBurst } from "./WinBurst";
import { MinigameFxLayer, useTurnTitle } from "./fx";
import type { EconomyMode, LobbyAck, MinigameCode, MinigameVenue, TableSpot, TableView } from "@avoria/contracts";
import type { createRealtimeClient, MinigameEvent, MinigameReply } from "../../lib/realtime";
import { GiGame } from "../icons";
import { InviteButton } from "../play/VoiceDock";
import { GamePanel } from "../ui";
import { hintsAllowed } from "../../lib/minigame";
import { BOARDS } from "./boards";
import { QuickRules } from "./QuickRules";
import { LobbyBoard, economyName } from "./LobbyBoard";
import { QuickGame } from "./QuickGame";
import { MoleGame } from "./MoleGame";
import { MOLE_GAME_POI, INTERIORS, MINIGAME_CONFIG, MOLE_MIN_LEVEL } from "@avoria/game-config";
import { GameSelect } from "../GameSelect";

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


export function MinigamePanel({
  voiceHostRef,
  venue,
  rt,
  table,
  onClose,
  onBalanceChanged,
  onLeft,
  onToast,
  game,
  spot,
  room,
  onRoom,
}: {
  voiceHostRef: (host: HTMLDivElement | null) => void;
  venue: MinigameVenue;
  rt: Rt;
  table: TableView | null;
  /** Mở từ một bàn trong Cung Giải Trí: chỉ hiện bàn của trò này, Mở bàn chọn sẵn trò này. */
  game?: MinigameCode;
  /** Bấm E ở bàn 3D: ngồi vào bàn đó, bàn trống thì mở bàn ngay tại chỗ. */
  spot?: TableSpot;
  /** Tầng đang đứng (Cung Giải Trí) và đổi sang tầng khác. */
  room?: number;
  onRoom?: (room: number) => void;
  onClose: () => void;
  onBalanceChanged: () => Promise<unknown>;
  onLeft: () => void;
  onToast: (m: string) => void;
}) {
  const [lobby, setLobby] = useState<LobbyAck | null>(null);
  const [creating, setCreating] = useState(false);
  const [quick, setQuick] = useState<"quiz" | "rhythm" | null>(null);
  const [moleOpen, setMoleOpen] = useState(false);
  const [createGame, setCreateGame] = useState<MinigameCode | undefined>(game);
  // bàn 3D chưa có ai mở: form Mở bàn sẽ gắn vào đúng chỗ này
  const [spotFree, setSpotFree] = useState(false);
  const hall = INTERIORS[venue];
  const floors = hall?.kind === "game_hall" ? hall.floors : 1;
  const capacity = hall?.kind === "game_hall" ? hall.roomCapacity : 0;

  const call: Call = async (event, payload) => {
    const r = await rt.minigame<MinigameReply>(event, payload);
    if (!r.ok) onToast(r.error);
    return r.ok;
  };

  useEffect(() => {
    if (!spot || table) return;
    void rt.minigame<MinigameReply>("MINIGAME_JOIN", { spot }).then((r) => {
      if (r.ok) return;
      if (r.code !== "TABLE_NOT_FOUND") return onToast(r.error);
      setSpotFree(true);
      setCreating(true);
    });
  }, [rt, spot, table, onToast]);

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

  const gameName = (c: MinigameCode) => lobby?.games.find((g) => g.code === c)?.name ?? MINIGAME_CONFIG.games[c].name;
  const quickJoin = async (quickGame: MinigameCode, economy: EconomyMode, stake: number) => {
    const r = await rt.minigame<MinigameReply>("MINIGAME_JOIN", { quick: { venue, game: quickGame, economy, stake } });
    if (r.ok) return;
    // không có bàn hợp thì mở bàn mới đúng lựa chọn, luật chuẩn
    if (r.code !== "NO_OPEN_TABLE") return onToast(r.error);
    await call("MINIGAME_CREATE", { venue, game: quickGame, economy, ...(economy === "xu_wager" ? { stake } : {}) });
  };

  return (
    <GamePanel title={room ? `${VENUE_NAME[venue]} · Tầng ${room}` : VENUE_NAME[venue]} icon={<GiGame />} size={!table || (table.game === "typhu" && table.status === "playing") ? "wide" : "lg"} onClose={onClose}>
      {table ? (
        <>
          {table.mySeat !== null && (
            <div className="mg-actions">
              {table.status === "waiting" && <InviteButton />}
              <div ref={voiceHostRef} />
            </div>
          )}
          <TableScreen table={table} name={gameName(table.game)} call={call} onLeft={onLeft} />
        </>
      ) : quick ? (
        <QuickGame game={quick} rt={rt} onBack={() => setQuick(null)} onBalanceChanged={onBalanceChanged} />
      ) : moleOpen ? (
        <MoleGame onBalanceChanged={onBalanceChanged} onBack={() => setMoleOpen(false)} />
      ) : creating && lobby && lobby.games.length > 0 ? (
        <CreateForm
          lobby={lobby}
          game={createGame}
          onBack={() => setCreating(false)}
          onCreate={async (intent) => {
            if (await call("MINIGAME_CREATE", { venue, ...intent, ...(spotFree && intent.game === game ? { spot } : {}) })) setCreating(false);
          }}
        />
      ) : (
        <>
        <LobbyBoard
          extra={<>
            {room && onRoom && floors > 1 && (
              <div className="mg-rooms" role="group" aria-label="Đổi tầng">
                {Array.from({ length: floors }, (_, i) => i + 1).map((n) => {
                  const people = lobby?.rooms?.find((r) => r.room === n)?.people ?? 0;
                  const full = people >= capacity;
                  return (
                    <button key={n} type="button" className={n === room ? "is-on" : ""} disabled={n === room || full} onClick={() => onRoom(n)}>
                      Tầng {n} · {people}/{capacity}
                    </button>
                  );
                })}
              </div>
            )}
            {!game && venue === MOLE_GAME_POI && <>
              <button type="button" className="gpn-btn sm" onClick={() => setQuick("quiz")}>Đố vui Việt Nam</button>
              <button type="button" className="gpn-btn sm" onClick={() => setQuick("rhythm")}>Nhịp điệu</button>
            </>}
            {!game && lobby?.moleEnabled && (
              <button type="button" className="gpn-btn sm alt" onClick={() => setMoleOpen(true)}>Đuổi Chuột Đồng · Cấp {MOLE_MIN_LEVEL}</button>
            )}
          </>}
          lobby={lobby}
          game={game}
          onJoin={(tableId) => void call("MINIGAME_JOIN", { tableId })}
          onWatch={(tableId) => void call("MINIGAME_JOIN", { tableId, spectate: true })}
          onQuick={(g, economy, stake) => void quickJoin(g, economy, stake)}
          onCreate={(g) => {
            setCreateGame(g);
            setCreating(true);
          }}
          onCode={(c) => void call("MINIGAME_JOIN", { code: c })}
        />
        </>
      )}
    </GamePanel>
  );
}

function CreateForm({
  lobby,
  game,
  onBack,
  onCreate,
}: {
  lobby: LobbyAck;
  game?: MinigameCode;
  onBack: () => void;
  onCreate: (intent: Record<string, unknown>) => void;
}) {
  const [gameCode, setGame] = useState<MinigameCode>(lobby.games.find((x) => x.code === game)?.code ?? lobby.games[0]!.code);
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
        <GameSelect
          label="Trò chơi"
          value={gameCode}
          onValueChange={pickGame}
          options={lobby.games.map((x) => ({
            value: x.code,
            label: `${x.name} (${x.players[0] === x.players[1] ? x.players[0] : `${x.players[0]}–${x.players[1]}`} người)`,
          }))}
        />
      </label>
      <label>
        Loại bàn
        <GameSelect
          label="Loại bàn"
          value={economy}
          onValueChange={setEconomy}
          options={g.economy.map((e) => ({ value: e, label: economyName(e) }))}
        />
      </label>
      {economy === "xu_wager" && (
        <label>
          Mức cược
          <GameSelect
            label="Mức cược"
            value={stake}
            onValueChange={setStake}
            options={lobby.stakes.map((s) => ({ value: s, label: `${s} Xu` }))}
          />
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
            <GameSelect
              label={TWEAK_NAME[k] ?? k}
              value={k in tweaks ? JSON.stringify(tweaks[k]) : NONE}
              onValueChange={(value) => {
                const { [k]: _drop, ...rest } = tweaks;
                setTweaks(value === NONE ? rest : { ...rest, [k]: JSON.parse(value) as unknown });
              }}
              options={[
                { value: NONE, label: "Theo luật" },
                ...values.map((v) => ({
                  value: JSON.stringify(v),
                  label: TWEAK_VALUE_BY_KEY[`${k}:${String(v)}`] ?? TWEAK_VALUE[String(v)] ?? String(v),
                })),
              ]}
            />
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
  const boardRef = useRef<HTMLDivElement>(null);
  const boardOpen = t.view !== null;
  // Điện thoại xoay ngang chỉ đủ chỗ cho bàn: vào ván là cuộn thẳng tới bàn.
  useEffect(() => {
    if (boardOpen && matchMedia("(orientation: landscape) and (max-height: 480px)").matches)
      boardRef.current?.scrollIntoView({ block: "start" });
  }, [boardOpen]);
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
        {left !== null && t.status === "playing" && <span className={`mg-clock${left <= 5 ? " low" : ""}`}>{left}s</span>}
        <QuickRules game={t.game} />
      </header>
      {t.notice && <p className="mg-alert">{t.notice}</p>}
      {t.mySeat === null && (
        <p className="mg-watching" role="status">
          Đang xem{canSit ? " · bấm Ngồi vào ghế để vào chơi" : ""}
        </p>
      )}

      <ol className="mg-seats">
        {t.seatList.map((s, i) => (
          <li key={i} className={`${t.actors.includes(i) ? "turn" : ""}${i === t.mySeat ? " me" : ""}`}>
            <span>
              {s.kind === "empty" ? "Ghế trống" : s.kind === "bot" ? `${s.name}` : `${s.name}${s.away ? " (vắng)" : ""}`}
              {s.kind === "human" && s.playerId === t.hostId && " · Chủ bàn"}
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
                {s.kind === "bot" ? "Ngồi thế Bot" : "Ngồi vào ghế"}
              </button>
            )}
          </li>
        ))}
      </ol>

      {t.view !== null ? (
        Board ? (
          <div ref={boardRef} data-mg-board className={canAct ? "my-turn" : undefined}>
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
              ? "Bạn thắng!"
              : `Thắng: ${r.winners.map(seatName).join(", ")}`}
        </p>
      )}

      <div className="mg-actions">
        {isHost && t.status === "waiting" && (
          <button className="gpn-btn" type="button" onClick={() => void call("MINIGAME_CMD", { cmd: "start" })}>
            Bắt đầu
          </button>
        )}
        {t.status === "ended" && t.mySeat !== null && (isHost ? (
          <button className="gpn-btn" type="button" onClick={() => void call("MINIGAME_CMD", { cmd: "rematch" })}>
            Chơi lại
          </button>
        ) : <span className="mg-empty">Chờ chủ bàn mở ván mới…</span>)}
        <button className="gpn-btn alt" type="button" onClick={() => void call("MINIGAME_LEAVE").then((ok) => ok && onLeft())}>
          {t.status === "playing" && t.mySeat !== null ? "Bỏ cuộc & rời bàn" : "Rời bàn"}
        </button>
      </div>
    </div>
  );
}
