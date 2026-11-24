"use client";

import { talaRules as R } from "@avoria/domain";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { sfx } from "../../../lib/minigame-sfx";
import { CENTER, CardTable, dealVars, SeatTag, backCard, cloneOf, dealFx, fly, slideFrom, spotOf, useCountdown } from "../CardTable";
import { fx, usePrev } from "../fx";
import { CardBackStack, PlayingCard, pickCardBack } from "../PlayingCard";
import { useFourColor } from "./tienlen";
import type { BoardProps } from "./types";

type V = R.TalaView;
// Mã Át trước (khác Tiến Lên) nên luôn truyền rank/suit, không truyền code
export const RANK_TXT = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUIT_TXT = ["♠", "♣", "♦", "♥"];
const txt = (c: number) => RANK_TXT[c >> 2]! + SUIT_TXT[c & 3]!;
const DECK = { x: CENTER.x - 14, y: CENTER.y };

export function Card({ c, four, cls, style, onClick }: { c: number; four?: boolean; cls?: string; style?: React.CSSProperties; onClick?: () => void }) {
  return (
    <span className={`ctb-c${cls ? ` ${cls}` : ""}`} style={style}>
      <PlayingCard rank={RANK_TXT[c >> 2]!} suit={c & 3} fourColor={four} onClick={onClick} />
    </span>
  );
}

export default function TaLaBoard({ view: v, tableId, mySeat, seats, canAct, act, hints, deadline }: BoardProps<V>) {
  const n = v.counts.length;
  const name = (s: number) => (s === mySeat ? "Bạn" : seats[s]?.name ?? `Ghế ${s + 1}`);
  const back = pickCardBack(tableId);
  const [four] = useFourColor();
  const secs = useCountdown(v.phase === "play" ? deadline : null);
  const root = useRef<HTMLDivElement>(null);
  const topCard = useRef<HTMLDivElement>(null);
  // Bản ẩn của lá vừa bị ăn để nhân bản bay về ghế người ăn (lúc này lá đã rời chồng bài)
  const ateRef = useRef<HTMLSpanElement>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [sendPick, setSendPick] = useState<number[]>([]);
  const tap = useRef<{ c: number; t: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    setSel(null);
    setSendPick([]);
  }, [v.hand?.length, v.stage]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 2000);
    return () => clearTimeout(t);
  }, [note]);

  const me = mySeat ?? -1;
  const hand = v.hand ?? [];
  const eaten = v.eaten[me] ?? [];
  const myLaid = v.laid[me] !== null && v.laid[me] !== undefined;
  const myTurn = canAct && v.phase === "play" && v.turn === me;
  const eatOk = myTurn && v.stage === "draw" && v.offer !== null && R.canEat(hand, eaten, v.offer);
  const uOk = myTurn && v.stage !== "draw" && !myLaid && R.uCard(hand, eaten) !== null;
  const arr = myLaid
    ? { melds: [], rest: hand, left: hand.reduce((t, c) => t + R.pts(c), 0) }
    : R.arrange(hand, eaten) ?? { melds: [], rest: hand, left: hand.reduce((t, c) => t + R.pts(c), 0) };
  const sendable = myTurn && v.stage === "send" ? R.sendableCards(v.laid, hand) : [];
  const sendableSet = new Set(sendable);

  // Hiệu ứng theo nước vừa đi: đánh, bốc, ăn, hạ phỏm, gửi bài
  const prevLast = usePrev(v.last);
  const prevFines = usePrev(v.fines);
  useLayoutEffect(() => {
    const l = v.last;
    if (!l || JSON.stringify(l) === JSON.stringify(prevLast)) return;
    if (l.card !== null) {
      slideFrom(root.current, topCard.current, spotOf(n, mySeat, l.by));
      sfx.card();
    } else if ("drew" in l) {
      fly(root.current, backCard(back), DECK, spotOf(n, mySeat, l.by));
      sfx.card();
    } else if ("laid" in l) {
      sfx.card();
      if (l.laid > 0) fx.banner(`📥 ${name(l.by)} hạ ${l.laid} phỏm`, "gold");
    } else if ("sent" in l) {
      l.sent.forEach((x, idx) => fly(root.current, backCard(back), spotOf(n, mySeat, l.by), spotOf(n, mySeat, x.to), idx * 90, 380));
      sfx.eat();
      fx.banner(`📤 ${name(l.by)} gửi ${l.sent.map((x) => txt(x.c)).join(", ")}`, "gold");
    } else {
      fly(root.current, cloneOf(ateRef.current?.firstElementChild ?? null), CENTER, spotOf(n, mySeat, l.eatenBy), 0, 420);
      sfx.eat();
      // Luật phụ: báo luôn tiền ăn cây / ăn chốt vừa trả
      const fine = (v.fines[l.eatenBy] ?? 0) - (prevFines?.[l.eatenBy] ?? 0);
      const chot = v.opts.chotPay > 0 && fine === v.opts.chotPay && v.turns[l.by]! >= v.opts.turns;
      fx.banner(`🍽️ ${name(l.eatenBy)} ${chot ? "ĂN CHỐT" : "ăn"} ${txt(l.ate)}${fine > 0 ? ` · ${name(l.by)} trả ${fine}` : ""}`, chot ? "red" : "gold");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(v.last)]);

  // Ván mới: chia 9/10 lá từ giữa bàn
  const total = v.counts.reduce((a, b) => a + b, 0);
  const prevTotal = usePrev(total);
  const [dealt, setDealt] = useState(0);
  useEffect(() => {
    if (v.phase === "play" && !v.last && (prevTotal === undefined || prevTotal < total)) {
      dealFx(root.current, back, n, mySeat, 9);
      if (prevTotal !== undefined) setDealt((k) => k + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, v.last === null]);
  const prevPhase = usePrev(v.phase);
  useEffect(() => {
    if (v.phase !== "ended" || prevPhase === "ended" || v.uBy === null) return;
    const den = v.denBy !== null ? ` · ${name(v.denBy)} đền làng` : "";
    fx.banner(`🎉 ${name(v.uBy)} ${v.khan ? "Ù khan" : "Ù"}!${den}`, "gold");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.phase]);

  const discard = (c: number) => {
    if (!myLaid && !R.canDiscard(hand, eaten, c)) {
      setNote(eaten.includes(c) ? "Lá đã ăn phải giữ lại trong phỏm." : "Đánh lá này thì phỏm có lá ăn sẽ bị vỡ.");
      return;
    }
    act({ type: "discard", card: c });
  };
  const pick = (c: number) => {
    // Bước gửi bài: nhấc nhiều lá gửi được lên để bấm Gửi
    if (myTurn && v.stage === "send") {
      if (!sendableSet.has(c)) {
        setNote("Lá này không gửi được vào phỏm nào trên bàn.");
        return;
      }
      setSendPick((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
      return;
    }
    // Chạm 2 lần cùng lá lúc đang đánh = đánh luôn
    const now = Date.now();
    if (myTurn && v.stage === "discard" && tap.current?.c === c && now - tap.current.t < 400) {
      tap.current = null;
      return discard(c);
    }
    tap.current = { c, t: now };
    setSel(sel === c ? null : c);
  };

  const seatInfo = (s: number) => {
    const d = v.done[s];
    if (v.forfeited.includes(s)) return "bỏ cuộc";
    if (d) return d.mom ? "😵 móm" : `${d.pts} điểm`;
    return `🂠 ${v.counts[s]} · lượt ${Math.min(v.opts.turns, v.turns[s]! + 1)}/${v.opts.turns}`;
  };
  const mini = (cs: number[], hot?: number | null) => cs.map((c, i) => <Card key={`${c}-${i}`} c={c} four={four} cls={`mini${c === hot && i === cs.length - 1 ? " hot" : ""}`} />);

  // Tay mình: gom từng phỏm (có gợi ý) rồi lá lẻ, tách nhóm bằng khoảng trống
  const groups = hints ? [...arr.melds, arr.rest] : [hand];
  const inMeld = new Set(hints ? arr.melds.flat() : []);

  return (
    <div className="mg-tala">
      {v.last && "ate" in v.last && <span ref={ateRef} hidden><Card c={v.last.ate} four={four} /></span>}
      <CardTable
        n={n}
        me={mySeat}
        felt="radial-gradient(ellipse at 50% 40%, #2f8f63, #1d6b48 78%)"
        rootRef={root}
        seat={(s, sp) => {
          const rows = (
            <div className="ctb-rows">
              {v.piles[s]!.length > 0 && <div className="ctb-row" title="Rác">{mini(v.piles[s]!, v.offer)}</div>}
              {v.laid[s] ? (
                <div className="ctb-row melds" title="Phỏm">
                  {v.laid[s]!.map((m, k) => <span key={k} className="ctb-meld">{mini(m)}</span>)}
                </div>
              ) : (
                s !== mySeat && v.eaten[s]!.length > 0 && <div className="ctb-row" title="Đã ăn">{mini(v.eaten[s]!)}</div>
              )}
              {v.reveal && s !== mySeat && v.reveal[s]!.length > 0 && <div className="ctb-row reveal">{mini(v.reveal[s]!)}</div>}
            </div>
          );
          const tag = (
            <SeatTag
              s={s}
              name={name(s)}
              sub={seatInfo(s)}
              turn={v.phase === "play" && v.turn === s}
              dim={v.forfeited.includes(s)}
              secs={secs}
              extra={s !== mySeat && v.phase === "play" && <CardBackStack count={v.counts[s]!} backSrc={back} />}
            />
          );
          return sp.side === "bottom" ? (
            <>
              {rows}
              {tag}
            </>
          ) : (
            <>
              {tag}
              {rows}
            </>
          );
        }}
        center={
          v.phase === "ended" ? (
            <div className="ctb-result">
              <b>🏁 Hết ván</b>
              <ol>
                {(v.order ?? []).map((s) => {
                  const d = v.done[s];
                  const why = s === v.uBy ? "ù – toàn phỏm" : d?.mom ? "móm" : `${d?.pts ?? 0} điểm`;
                  const x = v.chips?.[s] ?? 0;
                  return <li key={s}>{name(s)} · {why} <em className={x >= 0 ? "up" : "down"}>{x > 0 ? "+" : ""}{x}</em></li>;
                })}
              </ol>
            </div>
          ) : (
            <div className="ctb-tala-mid">
              <button
                type="button"
                className={`ctb-deck${myTurn && v.stage === "draw" && v.deckN > 0 ? " can-draw" : ""}`}
                disabled={!(myTurn && v.stage === "draw" && v.deckN > 0)}
                onClick={() => act({ type: "draw" })}
                title={myTurn && v.stage === "draw" ? "Bấm để bốc nọc" : undefined}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {v.deckN > 0 ? <img className="pc-card pc-back" src={back} alt="" /> : <span className="ctb-empty" />}
                <span className="ctb-pill">{v.deckN > 0 ? `Nọc ${v.deckN}` : "Hết nọc"}</span>
              </button>
              <div className="ctb-offer" ref={topCard}>
                {v.last && v.last.card !== null ? (
                  <Card
                    c={v.last.card}
                    four={four}
                    cls={v.offer !== null ? "hot big" : "big"}
                    onClick={eatOk ? () => act({ type: "eat" }) : undefined}
                  />
                ) : (
                  <span className="ctb-empty" />
                )}
                <span className="ctb-by">
                  {v.last && v.last.card !== null
                    ? `${name(v.last.by)} đánh`
                    : `Lượt ${name(v.turn)} · ${Math.min(v.opts.turns, v.turns[v.turn]! + 1)}/${v.opts.turns}`}
                </span>
                {hints && myTurn && v.stage === "draw" && v.offer !== null && (
                  <small>{eatOk ? "Bấm lá sáng để ăn hoặc bốc nọc!" : "Không ghép được phỏm – bốc nọc thôi."}</small>
                )}
              </div>
            </div>
          )
        }
        footer={
          v.hand && (
            <div className="ctb-foot">
              <div className={`ctb-acts${myTurn ? " mg-turn-dock" : ""}`}>
                <span className="ctb-hint">
                  {note ??
                    (myTurn && v.stage === "lay"
                      ? arr.melds.length > 0
                        ? `📥 Lượt cuối: bấm Hạ ${arr.melds.length} phỏm xuống bàn`
                        : "😵 Lượt cuối: chưa có phỏm (móm) – bấm xác nhận để đánh lá cuối"
                      : myTurn && v.stage === "send"
                        ? "🟦 Nhấc các lá sáng viền xanh để Gửi vào phỏm trên bàn"
                        : hints
                          ? `🟩 trong phỏm · 🟧 lá đã ăn · Điểm lá lẻ: ${arr.left}${myLaid || arr.melds.length ? "" : " · chưa có phỏm (móm)"}`
                          : "🟧 lá đã ăn phải giữ")}
                </span>
                {myTurn && v.stage === "draw" && (
                  <>
                    {eatOk && <button type="button" className="gpn-btn" onClick={() => act({ type: "eat" })}>🍽️ Ăn lá này</button>}
                    <button type="button" className="gpn-btn alt" disabled={v.deckN === 0} onClick={() => act({ type: "draw" })}>🂠 Bốc nọc</button>
                  </>
                )}
                {myTurn && v.stage === "lay" && (
                  <>
                    {uOk && <button type="button" className="gpn-btn ctb-u" onClick={() => act({ type: "u" })}>🎉 Ù!</button>}
                    <button type="button" className="gpn-btn" onClick={() => act({ type: "lay" })}>
                      {arr.melds.length > 0 ? `📥 Hạ phỏm (${arr.melds.length})` : "😵 Báo móm"}
                    </button>
                  </>
                )}
                {myTurn && v.stage === "send" && (
                  <>
                    <button
                      type="button"
                      className="gpn-btn"
                      onClick={() => act({ type: "send", cards: sendPick.length > 0 ? sendPick : sendable })}
                    >
                      📤 {sendPick.length > 0 ? `Gửi ${sendPick.length} lá` : `Gửi tất cả (${sendable.length})`}
                    </button>
                    <button type="button" className="gpn-btn alt" onClick={() => act({ type: "skipSend" })}>
                      ⏭️ Đánh rác
                    </button>
                  </>
                )}
                {myTurn && v.stage === "discard" && (
                  <>
                    {uOk && <button type="button" className="gpn-btn ctb-u" onClick={() => act({ type: "u" })}>🎉 Ù!</button>}
                    <button type="button" className="gpn-btn" disabled={sel === null} onClick={() => sel !== null && discard(sel)}>
                      🃏 Đánh {sel !== null ? txt(sel) : ""}
                    </button>
                  </>
                )}
              </div>
              <div className="mg-hand mine ctb-groups" key={dealt} style={dealVars(n, hand.length)}>
                {groups.map((g, gi) => (
                  <span key={gi} className="ctb-grp">
                    {g.map((c, i) => {
                      const isSendStage = myTurn && v.stage === "send";
                      const cls = [
                        inMeld.has(c) ? "in" : "",
                        !myLaid && eaten.includes(c) ? "eat" : "",
                        isSendStage && sendableSet.has(c) ? "sendable" : "",
                        isSendStage && !sendableSet.has(c) ? "no" : "",
                        myTurn && v.stage === "discard" && !myLaid && !R.canDiscard(hand, eaten, c) ? "no" : "",
                        (isSendStage ? sendPick.includes(c) : sel === c) ? "sel" : "",
                      ].filter(Boolean).join(" ");
                      return <Card key={c} c={c} four={four} cls={cls} style={{ ["--i" as string]: gi * 3 + i }} onClick={v.phase === "play" ? () => pick(c) : undefined} />;
                    })}
                  </span>
                ))}
              </div>
            </div>
          )
        }
      />
    </div>
  );
}
