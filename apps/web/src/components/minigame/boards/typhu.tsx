"use client";

import { useEffect, useRef, useState } from "react";
import { Dice3D } from "../Dice3D";
import { fx, usePrev } from "../fx";
import type { BoardProps } from "./types";
import { TyPhuTradeForm } from "./TyPhuTradeForm";

// Khớp TyPhuView của domain (chỉ phần bàn 2D cần)
type Tile =
  | { kind: "go" | "jail" | "parking" | "goToJail" }
  | { kind: "tax"; name: string; amount: number }
  | { kind: "card"; deck: "tin" | "quy" }
  | { kind: "street"; name: string; group: string; price: number; house: number; rent: number[] }
  | { kind: "station" | "utility"; name: string; price: number };
type Phase =
  | { t: "roll" | "manage" | "travel" | "over" }
  | { t: "buy"; tile: number }
  | { t: "auction"; tile: number; bid: number; leader: number | null; bidders: number[]; at: number }
  | { t: "debt"; amount: number; to: number | null }
  | { t: "trade"; offer: { from: number; to: number; give: Side; get: Side } };
interface Side { cash: number; tiles: number[]; jailCards: number }
interface SideImpact { groups: string[]; stations: boolean; winsNow: boolean }
interface TyPhuView {
  board: Tile[];
  players: { cash: number; pos: number; jailed: boolean; jailCards: string[]; bankrupt: boolean }[];
  tiles: { owner: number | null; houses: number; mortgaged: boolean }[];
  bank: { houses: number; hotels: number };
  turn: number;
  phase: Phase;
  rolled: boolean;
  lastRoll: [number, number] | null;
  round: number;
  log: string[];
  winner: number | null;
  landed: number | null;
  tradeImpact?: { from: SideImpact; to: SideImpact };
  debtPlan?: { steps: { kind: "sell" | "mortgage"; tile: number; gain: number }[]; enough: boolean };
  rules: { auction: boolean; jailFine: number; buyback: boolean; buybackMult: number; travelFee: number; maxRounds: number; buildOnLanding: boolean; landmark: boolean };
  built: boolean;
}

const GROUP: Record<string, string> = {
  nau: "#8b5a2b", xanhNhat: "#8fd3f4", hong: "#d9539b", cam: "#f08a24",
  do: "#d7322e", vang: "#f2c81b", xanhLa: "#2f9e48", xanhDam: "#1f4fa3",
};
const TOKEN = ["#d7322e", "#1f4fa3", "#2f9e48", "#f2c81b", "#8e44ad", "#f08a24"];
const CORNER: Record<string, string> = { go: "Xuất Phát", jail: "Tù / Thăm", parking: "Bãi Đỗ Xe", goToJail: "Vào Tù" };
// Ô góc và ô rút thẻ có ảnh minh hoạ; Vào Tù dùng chung ảnh song sắt
const CORNER_ICON: Record<string, string> = { go: "go", jail: "jail", parking: "parking", goToJail: "jail" };
const tileIcon = (t: Tile) => (t.kind === "card" ? t.deck : CORNER_ICON[t.kind]);

const GROUP_NAME: Record<string, string> = {
  nau: "Nâu", xanhNhat: "Xanh nhạt", hong: "Hồng", cam: "Cam", do: "Đỏ", vang: "Vàng", xanhLa: "Xanh lá", xanhDam: "Xanh đậm",
};

// Cảnh báo kèo giúp 1 bên gom bộ hoặc thắng ngay
function impactText(who: string, x: SideImpact): string | null {
  if (x.winsNow) return `${who} thắng ngay nếu nhận kèo này`;
  const parts = [...x.groups.map((g) => `đủ bộ ${GROUP_NAME[g] ?? g}`), ...(x.stations ? ["đủ 4 bến xe"] : [])];
  return parts.length ? `${who} gom ${parts.join(", ")}` : null;
}

const label = (t: Tile) =>
  "name" in t ? t.name : t.kind === "card" ? (t.deck === "tin" ? "Tin Phố" : "Quỹ Xóm") : CORNER[t.kind] ?? "";

// Ô 0 ở góc dưới phải, đi ngược chiều kim đồng hồ như bàn giấy (lưới 11×11)
function cellOf(i: number): { row: number; col: number } {
  if (i <= 10) return { row: 10, col: 10 - i };
  if (i <= 20) return { row: 20 - i, col: 0 };
  if (i <= 30) return { row: 0, col: i - 20 };
  return { row: i - 30, col: 10 };
}

export default function TyPhuBoard({ view: v, mySeat, canAct, act }: BoardProps<TyPhuView>) {
  const [sel, setSel] = useState<number | null>(null);
  const [bid, setBid] = useState(0);
  const [count, setCount] = useState(1);
  const [trading, setTrading] = useState(false);
  const ph = v.phase;
  const me = mySeat === null ? null : v.players[mySeat];
  const myTurn = mySeat === v.turn && canAct;
  const prev = usePrev(v);
  const cashEls = useRef<(HTMLLIElement | null)[]>([]);
  // So view cũ/mới: tiền đổi thì chữ bay, rút thẻ thì lật thẻ, phá sản thì rung bàn
  useEffect(() => {
    if (!prev) return;
    v.players.forEach((p, k) => {
      const d = p.cash - (prev.players[k]?.cash ?? p.cash);
      if (d) fx.float(`${d > 0 ? "+" : ""}${d}`, cashEls.current[k], d > 0);
      if (p.bankrupt && !prev.players[k]?.bankrupt) { fx.banner(`Ghế ${k + 1} phá sản! 💸`, "red"); fx.shake(); }
    });
    const line = v.log[v.log.length - 1];
    if (line && line !== prev.log[prev.log.length - 1]) {
      const m = /rút (Tin Phố|Quỹ Xóm): (.*)$/.exec(line);
      if (m) fx.card(m[1] === "Tin Phố" ? "tin" : "quy", m[2]!);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);

  const tileBox = (i: number) => {
    const t = v.board[i]!;
    const st = v.tiles[i]!;
    const { row, col } = cellOf(i);
    const here = v.players.map((p, k) => (!p.bankrupt && p.pos === i ? k : -1)).filter((k) => k >= 0);
    const travelPick = ph.t === "travel" && myTurn;
    return (
      <button
        key={i}
        type="button"
        className={`tp-tile${sel === i ? " sel" : ""}${v.landed === i ? " landed" : ""}${st.mortgaged ? " mortgaged" : ""}`}
        style={{ gridRow: row + 1, gridColumn: col + 1 }}
        onClick={() => (travelPick ? act({ type: "travel", to: i }) : setSel(sel === i ? null : i))}
        title={label(t)}
      >
        {t.kind === "street" && <span className="tp-band" style={{ background: GROUP[t.group] }} />}
        {tileIcon(t) && <img className="tp-ico" src={`/minigames/typhu/${tileIcon(t)}.webp`} alt="" />}
        <span className="tp-name">{label(t)}</span>
        {"price" in t && <span className="tp-price">{t.price}</span>}
        {st.houses > 0 && (
          <span className="tp-houses">
            {st.houses === 5
              ? <img src={`/minigames/typhu/${v.rules.landmark ? "landmark" : "hotel"}.webp`} alt={v.rules.landmark ? "Landmark" : "Khách sạn"} />
              : Array.from({ length: st.houses }, (_, k) => <img key={k} src="/minigames/typhu/house.webp" alt="Nhà" />)}
          </span>
        )}
        {st.owner !== null && <span className="tp-owner" style={{ background: TOKEN[st.owner] }} />}
        <span className="tp-tokens">
          {here.map((k) => (
            <i key={k} style={{ background: TOKEN[k] }} />
          ))}
        </span>
      </button>
    );
  };

  const selTile = sel === null ? null : v.board[sel]!;
  const selState = sel === null ? null : v.tiles[sel]!;
  const iOwnSel = selState?.owner === mySeat && mySeat !== null;
  const canManage = canAct && (ph.t === "roll" || ph.t === "manage" || ph.t === "debt");

  return (
    <div className="tp-board">
      {Array.from({ length: 40 }, (_, i) => tileBox(i))}
      <div className="tp-center">
        <h3>Cờ Tỷ Phú Phố Avoria</h3>
        <p className="mg-seats-line">
          Vòng {v.round}
          {v.rules.maxRounds > 0 && `/${v.rules.maxRounds}`} · Kho: {v.bank.houses} nhà, {v.bank.hotels} khách sạn
        </p>
        {v.lastRoll && <p className="tp-dice"><Dice3D values={v.lastRoll} rollKey={v.log[v.log.length - 1] ?? ""} /></p>}

        <ul className="tp-players">
          {v.players.map((p, k) => (
            <li key={k} ref={(el) => { cashEls.current[k] = el; }} className={`${k === v.turn ? "turn" : ""}${p.bankrupt ? " out" : ""}`}>
              <i style={{ background: TOKEN[k] }} /> Ghế {k + 1}
              {k === mySeat && " (bạn)"}: {p.cash} {p.jailed && "· trong tù"} {p.jailCards.length > 0 && `· ${p.jailCards.length} thẻ ra tù`}
            </li>
          ))}
        </ul>

        {ph.t === "over" && <p className="mg-alert">{v.winner === null ? "Hoà" : `Ghế ${v.winner + 1} thắng!`}</p>}

        {canAct && (
          <div className="mg-actions">
            {ph.t === "roll" && (
              <>
                {me?.jailed && !v.rolled && (
                  <>
                    <button className="gpn-btn" type="button" onClick={() => act({ type: "payJail" })}>Nộp phạt {v.rules.jailFine}</button>
                    {me.jailCards.length > 0 && (
                      <button className="gpn-btn" type="button" onClick={() => act({ type: "useJailCard" })}>Dùng thẻ ra tù</button>
                    )}
                  </>
                )}
                <button className="gpn-btn" type="button" onClick={() => act({ type: "roll" })}>Đổ xúc xắc</button>
              </>
            )}
            {ph.t === "buy" && (
              <>
                <button className="gpn-btn" type="button" onClick={() => act({ type: "buy" })}>
                  Mua {label(v.board[ph.tile]!)} ({"price" in v.board[ph.tile]! ? (v.board[ph.tile] as { price: number }).price : 0})
                </button>
                <button className="gpn-btn" type="button" onClick={() => act({ type: "decline" })}>{v.rules.auction ? "Không mua (đấu giá)" : "Không mua"}</button>
              </>
            )}
            {ph.t === "auction" && (
              <>
                <span>
                  Đấu giá {label(v.board[ph.tile]!)} — giá {ph.bid}
                  {ph.leader !== null && ` (ghế ${ph.leader + 1})`}
                </span>
                <input type="number" min={ph.bid + 1} value={Math.max(bid, ph.bid + 10)} onChange={(e) => setBid(Number(e.target.value))} />
                <button className="gpn-btn" type="button" onClick={() => act({ type: "bid", amount: Math.max(bid, ph.bid + 10) })}>Trả giá</button>
                <button className="gpn-btn" type="button" onClick={() => act({ type: "passBid" })}>Bỏ</button>
              </>
            )}
            {ph.t === "travel" && (
              <>
                <span>Chọn ô trên bàn để du lịch (vé {v.rules.travelFee})</span>
                <button className="gpn-btn" type="button" onClick={() => act({ type: "skipTravel" })}>Ở lại</button>
              </>
            )}
            {ph.t === "debt" && (
              <>
                <span>Phải trả {ph.amount} — bán nhà / thế chấp đất (bấm ô) rồi trả</span>
                {v.debtPlan && (
                  <small className="tp-plan">
                    Tự bán sẽ:{" "}
                    {v.debtPlan.steps.map((x) => `${x.kind === "sell" ? "bán nhà" : "thế chấp"} ${label(v.board[x.tile]!)} (+${x.gain})`).join(", ") || "không có gì để bán"}
                    {!v.debtPlan.enough && " — vẫn không đủ, sẽ phá sản"}
                  </small>
                )}
                <button className="gpn-btn" type="button" onClick={() => act({ type: "payDebt" })}>Trả nợ</button>
                <button className="gpn-btn" type="button" onClick={() => act({ type: "autoPayDebt" })}>Tự bán để trả</button>
                <button className="gpn-btn" type="button" onClick={() => act({ type: "bankrupt" })}>Tuyên bố phá sản</button>
              </>
            )}
            {ph.t === "trade" && (
              <>
                <span>
                  Ghế {ph.offer.from + 1} đề nghị: đưa {ph.offer.give.cash} + {ph.offer.give.tiles.map((i) => label(v.board[i]!)).join(", ") || "—"}
                  {" "}đổi {ph.offer.get.cash} + {ph.offer.get.tiles.map((i) => label(v.board[i]!)).join(", ") || "—"}
                </span>
                {v.tradeImpact &&
                  [impactText(`Ghế ${ph.offer.from + 1}`, v.tradeImpact.from), impactText("Bạn", v.tradeImpact.to)]
                    .filter(Boolean)
                    .map((w) => (
                      <small key={w} className="mg-alert">⚠️ {w}</small>
                    ))}
                <button className="gpn-btn" type="button" onClick={() => act({ type: "tradeAccept" })}>Đồng ý</button>
                <button className="gpn-btn" type="button" onClick={() => act({ type: "tradeReject" })}>Từ chối</button>
              </>
            )}
            {ph.t === "manage" && (
              <>
                {v.rules.buyback && me && v.landed === me.pos && v.tiles[me.pos]!.owner !== null && v.tiles[me.pos]!.owner !== mySeat && (
                  <button className="gpn-btn" type="button" onClick={() => act({ type: "buyback" })}>Mua lại ô này (×{v.rules.buybackMult})</button>
                )}
                <button className="gpn-btn" type="button" onClick={() => act({ type: "endTurn" })}>Kết thúc lượt</button>
              </>
            )}
          </div>
        )}
        {myTurn && (ph.t === "roll" || ph.t === "manage") && mySeat !== null && (
          trading ? (
            <TyPhuTradeForm
              mySeat={mySeat}
              players={v.players}
              tiles={v.tiles}
              label={(i) => label(v.board[i]!)}
              onSend={(to, give, get) => {
                act({ type: "trade", to, give, get });
                setTrading(false);
              }}
              onClose={() => setTrading(false)}
            />
          ) : (
            <button className="gpn-btn" type="button" onClick={() => setTrading(true)}>🤝 Đề nghị giao dịch</button>
          )
        )}
        {!canAct && ph.t !== "over" && <small>{myTurn ? "" : `Đang chờ ghế ${v.turn + 1}…`}</small>}

        {selTile && selState && (
          <div className="mg-card tp-detail">
            <b>{label(selTile)}</b>
            {selTile.kind === "street" && (
              <small>
                Giá {selTile.price} · nhà {selTile.house} · thuê {selTile.rent.join(" / ")}
              </small>
            )}
            {selState.owner !== null && <small>Chủ: ghế {selState.owner + 1}{selState.mortgaged && " (đang thế chấp)"}</small>}
            {iOwnSel && canManage && (
              <div className="mg-actions">
                {selTile.kind === "street" && ph.t !== "debt" && selState.houses < 5 && (
                  // Kiểu Việt: xây 1–4 nhà một lần ở ô vừa dừng; đủ 4 nhà thì lần dừng sau lên Landmark
                  v.rules.buildOnLanding && selState.houses < 4 ? (
                    <>
                      <select value={Math.min(count, 4 - selState.houses)} onChange={(e) => setCount(Number(e.target.value))}>
                        {Array.from({ length: 4 - selState.houses }, (_, k) => (
                          <option key={k} value={k + 1}>{k + 1} nhà</option>
                        ))}
                      </select>
                      <button className="gpn-btn" type="button" onClick={() => act({ type: "build", tile: sel, count: Math.min(count, 4 - selState.houses) })}>
                        Xây
                      </button>
                    </>
                  ) : (
                    <button className="gpn-btn" type="button" onClick={() => act({ type: "build", tile: sel })}>
                      {selState.houses === 4 ? (v.rules.landmark ? "Lên Landmark" : "Lên khách sạn") : "Xây"}
                    </button>
                  )
                )}
                {selState.houses > 0 && <button className="gpn-btn" type="button" onClick={() => act({ type: "sell", tile: sel })}>Bán nhà</button>}
                {!selState.mortgaged && <button className="gpn-btn" type="button" onClick={() => act({ type: "mortgage", tile: sel })}>Thế chấp</button>}
                {selState.mortgaged && ph.t !== "debt" && (
                  <button className="gpn-btn" type="button" onClick={() => act({ type: "unmortgage", tile: sel })}>Chuộc</button>
                )}
              </div>
            )}
          </div>
        )}

        <ol className="tp-log">
          {v.log.slice(-6).map((l, k) => (
            <li key={k}>{l}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}
