"use client";

// Sảnh minigame dạng lưới bàn như các game bài/cờ online: thanh chọn trò có số bàn đang mở, lọc loại bàn/mức cược,
// mỗi bàn là một thẻ vẽ mặt bàn với ghế quanh (có người/trống), chip Xu giữa bàn; bấm thẻ là vào ghế hoặc xem.
import { useState, type ReactNode } from "react";
import type { EconomyMode, LobbyAck, MinigameCode, TableSummary } from "@avoria/contracts";
import { GiPerson } from "../icons";
import styles from "./LobbyBoard.module.css";
import { GameSelect } from "../GameSelect";

// icon trò vẽ bằng GPT (design/minigame-icons/sheet.png), cắt nền: public/minigames/icons/<mã>.webp; "all" = tất cả
const Icon = ({ code, size = 44 }: { code: MinigameCode | "all"; size?: number }) => (
  <img className={styles.ico} src={`/minigames/icons/${code}.webp`} alt="" width={size} height={size} draggable={false} />
);
const ECO_CLASS: Partial<Record<EconomyMode, string | undefined>> = { xu_wager: styles.ecoWager, xu_reward: styles.ecoReward };
const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");
const STATUS = { waiting: "Đang chờ", playing: "Đang chơi", ended: "Đã xong" } as const;
const RANK = { waiting: 0, playing: 1, ended: 2 } as const;

export const economyName = (e: EconomyMode, stake = 0) =>
  e === "xu_wager" ? (stake ? `Cược ${stake} Xu` : "Cược Xu") : e === "xu_reward" ? "Thưởng Xu" : "Chơi vui";

/** Ghế xếp vòng quanh mặt bàn tròn; ghế có người tô đặc. */
function Seats({ t }: { t: TableSummary }) {
  return (
    <div className={styles.felt}>
      {Array.from({ length: t.seats }, (_, i) => {
        const a = (i / t.seats) * Math.PI * 2 - Math.PI / 2;
        return (
          <span
            key={i}
            className={cx(styles.seat, i < t.filled && styles.on)}
            style={{ left: `${50 + Math.cos(a) * 44}%`, top: `${50 + Math.sin(a) * 44}%` }}
          >
            {i < t.filled ? <GiPerson /> : "+"}
          </span>
        );
      })}
      <b className={cx(styles.chip, ECO_CLASS[t.economy])}>{t.economy === "xu_wager" ? `${t.stake} Xu` : t.economy === "xu_reward" ? "Thưởng Xu" : "Chơi vui"}</b>
    </div>
  );
}

export function LobbyBoard({
  lobby,
  game,
  onJoin,
  onWatch,
  onQuick,
  onCreate,
  onCode,
  extra,
}: {
  lobby: LobbyAck | null;
  /** Đổi tầng và trò phụ: gộp vào dải đầu sảnh cho gọn. */
  extra?: ReactNode;
  /** Mở từ bàn trong Cung Giải Trí: chọn sẵn trò đó. */
  game?: MinigameCode;
  onJoin: (tableId: string) => void;
  onWatch: (tableId: string) => void;
  onQuick: (game: MinigameCode, economy: EconomyMode, stake: number) => void;
  onCreate: (game: MinigameCode | undefined) => void;
  onCode: (code: string) => void;
}) {
  const [sel, setSel] = useState<MinigameCode | "all">(game ?? "all");
  const [eco, setEco] = useState<EconomyMode | "all">("all");
  const [stakeF, setStakeF] = useState(0);
  const [code, setCode] = useState("");
  if (!lobby) return <p className="mg-empty">Đang tải sảnh…</p>;

  const live = lobby.tables.filter((t) => t.status !== "ended");
  const count = (c: MinigameCode) => live.filter((t) => t.game === c).length;
  const shown = lobby.tables
    .filter((t) => (sel === "all" || t.game === sel) && (eco === "all" || (t.economy === eco && (eco !== "xu_wager" || !stakeF || t.stake === stakeF))))
    .sort((a, b) => RANK[a.status] - RANK[b.status] || (a.status === "waiting" ? b.filled - a.filled : b.stake - a.stake));
  // "Tất cả": vào nhanh trò đang có nhiều bàn chờ còn ghế nhất
  const waitingBy = (c: MinigameCode) => live.filter((t) => t.game === c && t.status === "waiting" && t.filled < t.seats).length;
  const busiest = lobby.games.map((g) => g.code).sort((a, b) => waitingBy(b) - waitingBy(a))[0];
  const quickGame = sel === "all" ? (busiest && waitingBy(busiest) ? busiest : undefined) : sel;
  const modes = lobby.games.find((g) => g.code === quickGame)?.economy ?? [];
  const quickEco = eco === "all" ? "free_chips" : eco;
  const canQuick = modes.includes(quickEco) && (quickEco !== "xu_wager" || lobby.stakes.length > 0);
  const name = (c: MinigameCode) => lobby.games.find((g) => g.code === c)?.name ?? c;

  const playing = live.filter((t) => t.status === "playing").reduce((n, t) => n + t.filled, 0);
  const openCount = live.filter((t) => t.status === "waiting" && t.filled < t.seats).length;
  const topStake = Math.max(0, ...live.filter((t) => t.economy === "xu_wager").map((t) => t.stake));
  const quickStake = quickEco === "xu_wager" ? stakeF || lobby.stakes[0] || 0 : 0;
  // gợi ý mở nhanh khi chưa có bàn: mỗi loại bàn trò này hỗ trợ, bàn cược lấy 2 mức thấp nhất
  const offers: [EconomyMode, number][] = quickGame
    ? modes.flatMap((e): [EconomyMode, number][] =>
        e === "xu_wager" ? lobby.stakes.slice(0, 2).map((st): [EconomyMode, number] => [e, st]) : [[e, 0]],
      )
    : [];

  return (
    <div className={styles.lb}>
      <section className={styles.hero}>
        <div className={styles.heroInfo}>
          <h3>Cung Giải Trí</h3>
          <p>
            <b>{playing}</b> người đang chơi <span className={styles.sep} /> <b>{openCount}</b> bàn đang chờ người
            {topStake > 0 && (
              <>
                <span className={styles.sep} /> bàn cược lớn nhất <b>{topStake} Xu</b>
              </>
            )}
          </p>
        </div>
        {extra && <div className={styles.extra}>{extra}</div>}
        <button type="button" className={styles.quickbtn} disabled={!canQuick} onClick={() => canQuick && quickGame && onQuick(quickGame, quickEco, quickStake)}>
          <span className={styles.quickMedal}>
            <Icon code={quickGame ?? "all"} size={30} />
          </span>
          <span className={styles.quickText}>
            <b>Vào nhanh</b>
            <small>{quickGame && !canQuick ? "Chọn loại bàn khác" : quickGame ? `${name(quickGame)} · ${economyName(quickEco, quickStake)}` : "Chọn một trò trong danh sách"}</small>
          </span>
        </button>
        <form
          className={styles.code}
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length === 5) onCode(code);
          }}
        >
          <label htmlFor="lb-code" className={styles.sr}>Vào bàn bạn bè</label>
          <div>
            <input id="lb-code" placeholder="Mã bàn bạn bè" maxLength={5} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <button className="gpn-btn sm" type="submit" disabled={code.length !== 5}>
              Vào
            </button>
          </div>
        </form>
      </section>

      <div className={styles.main}>
      <nav className={styles.games} aria-label="Chọn trò">
        <button type="button" className={sel === "all" ? styles.on : undefined} onClick={() => setSel("all")}>
          <Icon code="all" />
          <span>Tất cả</span>
          {live.length > 0 && <em>{live.length}</em>}
        </button>
        {lobby.games.map((g) => (
          <button key={g.code} type="button" className={sel === g.code ? styles.on : undefined} onClick={() => setSel(g.code)}>
            <Icon code={g.code} />
            <span>{g.name}</span>
            {count(g.code) > 0 && <em>{count(g.code)}</em>}
          </button>
        ))}
      </nav>

      <div className={styles.content}>
      <div className={styles.bar}>
        <div className={styles.tabs} aria-label="Loại bàn">
          {(["all", "free_chips", "xu_reward", "xu_wager"] as const).map((e) => (
            <button key={e} type="button" aria-pressed={eco === e} className={eco === e ? styles.on : undefined} onClick={() => setEco(e)}>
              {e === "all" ? "Mọi loại bàn" : economyName(e)}
            </button>
          ))}
          {eco === "xu_wager" && (
            <GameSelect
              label="Mức cược"
              value={stakeF}
              onValueChange={setStakeF}
              options={[
                { value: 0, label: "Mọi mức" },
                ...lobby.stakes.map((st) => ({ value: st, label: `${st} Xu` })),
              ]}
            />
          )}
        </div>
        <button type="button" className="gpn-btn sm alt" onClick={() => onCreate(quickGame)}>
          ＋ Mở bàn theo luật riêng
        </button>
      </div>

      {shown.length > 0 ? (
        <div className={styles.grid}>
          {shown.map((t) => {
            const open = t.status === "waiting" && t.filled < t.seats;
            return (
              <button key={t.id} type="button" className={cx(styles.card, t.status === "ended" && styles.ended, open && styles.open)} onClick={() => (open ? onJoin(t.id) : onWatch(t.id))}>
                <header>
                  <span className={styles.cardGame}>
                    <Icon code={t.game} size={26} /> {name(t.game)}
                  </span>
                  <small>#{t.code}</small>
                </header>
                <Seats t={t} />
                <footer>
                  <span className={cx(styles.pill, styles[t.status])}>{STATUS[t.status]}</span>
                  <span>
                    {t.filled}/{t.seats} ghế
                  </span>
                </footer>
                {t.rules && <small className={styles.rules}>{t.rules}</small>}
                <span className={styles.cta}>{open ? "Vào bàn" : "Xem"}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className={styles.empty}>
          <div className={styles.emptyFelt} aria-hidden>
            <Icon code={quickGame ?? "all"} size={96} />
          </div>
          <div>
            <h4>{quickGame ? `Chưa ai mở bàn ${name(quickGame)}` : "Chưa có bàn nào hợp bộ lọc"}</h4>
            <p>{quickGame ? "Mở một bàn, người vào sảnh sẽ thấy và ngồi cùng." : "Chọn một trò trong danh sách để mở bàn ngay."}</p>
            {quickGame && (
              <div className={styles.offers}>
                {offers.map(([e, st]) => (
                  <button key={`${e}${st}`} type="button" className={cx(styles.offer, ECO_CLASS[e])} onClick={() => onQuick(quickGame, e, st)}>
                    {e === "xu_wager" ? `Cược ${st}` : e === "xu_reward" ? "Thưởng Xu" : "Chơi vui"}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      </div>
      </div>
    </div>
  );
}
