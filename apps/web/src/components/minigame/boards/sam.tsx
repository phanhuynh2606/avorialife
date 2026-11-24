"use client";

import { samRules as R } from "@avoria/domain";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { sfx } from "../../../lib/minigame-sfx";
import { CardTable, dealVars, SeatTag, dealFx, slideFrom, spotOf, useCountdown } from "../CardTable";
import { fx, usePrev } from "../fx";
import { CardBackStack, pickCardBack } from "../PlayingCard";
import { Card } from "./tala";
import { useFourColor } from "./tienlen";
import type { BoardProps } from "./types";

type V = R.SamView;
const KIND: Record<R.ComboType, string> = { single: "lá lẻ", pair: "đôi", triple: "sám cô", four: "tứ quý", straight: "sảnh" };
const kindOf = (cb: R.Combo) => (cb.t === "straight" ? `sảnh ${cb.n} lá` : KIND[cb.t]);

export default function SamBoard({ view: v, tableId, mySeat, seats, canAct, act, hints, deadline }: BoardProps<V>) {
  const n = v.counts.length;
  const name = (s: number) => (s === mySeat ? "Bạn" : seats[s]?.name ?? `Ghế ${s + 1}`);
  const back = pickCardBack(tableId);
  const [four] = useFourColor();
  const secs = useCountdown(v.phase === "play" ? deadline : null);
  const root = useRef<HTMLDivElement>(null);
  const pile = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<number[]>([]);
  const hintIdx = useRef(0);
  const hand = v.hand ?? [];
  // Lá không còn trên tay (vừa đánh) thì tự bỏ chọn
  useEffect(() => setSel((p) => p.filter((c) => hand.includes(c))), [hand.join()]);
  useEffect(() => {
    hintIdx.current = 0;
  }, [v.table?.cards.join(), v.turn]);
  const myTurn = canAct && v.phase === "play" && v.turn === mySeat;
  const why = sel.length ? R.canPlay(hand, v.table?.cb ?? null, sel) : null;

  // Bộ vừa đánh trượt ra từ ghế người đánh; báo Sâm kèn + banner
  const prevLast = usePrev(v.last);
  useLayoutEffect(() => {
    const l = v.last;
    if (!l || JSON.stringify(l) === JSON.stringify(prevLast)) return;
    if (l.type === "play") {
      slideFrom(root.current, pile.current, spotOf(n, mySeat, l.by));
      sfx.card();
    } else if (l.type === "sam") {
      sfx.samCall();
      fx.banner(`🔥 ${name(l.by)} báo Sâm!`, "red");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(v.last)]);

  // Ván mới: chia 10 lá
  const total = v.counts.reduce((a, b) => a + b, 0);
  const prevTotal = usePrev(total);
  const [dealt, setDealt] = useState(0);
  useEffect(() => {
    if (total === n * 10 && !v.last && (prevTotal === undefined || prevTotal < total)) {
      dealFx(root.current, back, n, mySeat, 10);
      if (prevTotal !== undefined) setDealt((k) => k + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, v.last === null]);
  const prevPhase = usePrev(v.phase);
  useEffect(() => {
    if (prevPhase === undefined && v.phase === "play") return;
    if (v.phase !== "ended" || prevPhase === "ended" || v.winner === null) return;
    const w = name(v.winner);
    fx.banner(v.white ? `🎉 ${w} ăn trắng: ${v.white.kind}` : v.block ? `⛔ ${w} chặn Sâm!` : v.sam === v.winner ? `🔥 ${w} thắng Sâm!` : `🏆 ${w} về nhất${v.owe?.to === v.winner ? ` · ${name(v.owe.by)} không chặn báo 1, đền làng` : ""}`, "gold");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.phase]);

  // Gợi ý xoay vòng qua các bộ hợp lệ: cầm lượt ưu tiên bộ dài, đang chặt ưu tiên bộ nhỏ
  const suggest = () => {
    const list = R.allCombos(hand)
      .filter((cs) => R.beats(v.table?.cb ?? null, R.combo(cs)) && !R.badFinish(hand, cs))
      .sort((a, b) => (v.table ? R.combo(a)!.top - R.combo(b)!.top : b.length - a.length || R.combo(a)!.top - R.combo(b)!.top));
    if (!list.length) return;
    setSel(list[hintIdx.current++ % list.length]!);
  };
  const toggle = (c: number) => setSel((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));

  const header =
    v.phase === "ended" ? "🏁 Hết ván" : v.stage === "sam" ? "🔥 Ai báo Sâm?" : v.table ? `🃏 Đang chặt ${kindOf(v.table.cb)}` : "🃏 Lượt mới – đánh gì cũng được";

  return (
    <div className="mg-sam">
      <CardTable
        n={n}
        me={mySeat}
        felt="radial-gradient(ellipse at 50% 40%, #2b5fa8, #1c3f78 78%)"
        rootRef={root}
        seat={(s) => (
          <>
            <SeatTag
              s={s}
              name={name(s)}
              sub={v.forfeited.includes(s) ? "bỏ cuộc" : `🂠 ${v.counts[s]} lá`}
              turn={v.phase === "play" && v.turn === s}
              dim={v.passed[s] || v.forfeited.includes(s)}
              secs={secs}
              extra={
                <span className="ctb-tags">
                  {v.sam === s && <i className="ctb-badge hot">🔥 báo Sâm</i>}
                  {v.counts[s] === 1 && v.phase === "play" && <i className="ctb-badge hot">báo 1</i>}
                  {v.passed[s] && v.phase === "play" && <i className="ctb-badge">bỏ lượt</i>}
                  {s !== mySeat && v.phase === "play" && <CardBackStack count={v.counts[s]!} backSrc={back} />}
                </span>
              }
            />
            {v.reveal && s !== mySeat && v.reveal[s]!.length > 0 && (
              <div className="ctb-rows"><div className="ctb-row reveal">{v.reveal[s]!.map((c) => <Card key={c} c={c} four={four} cls="mini" />)}</div></div>
            )}
          </>
        )}
        center={
          <>
            <span className="ctb-pill">{header}</span>
            {v.phase === "ended" && v.chips ? (
              <div className="ctb-result">
                <ol>
                  {[v.winner!, ...v.counts.map((_, i) => i).filter((i) => i !== v.winner)].map((s) => {
                    const x = v.chips![s]!;
                    return <li key={s}>{name(s)} <em className={x >= 0 ? "up" : "down"}>{x > 0 ? "+" : ""}{x}</em></li>;
                  })}
                </ol>
              </div>
            ) : v.stage === "sam" ? (
              <span className="ctb-by">{myTurn ? "🔥 Báo Sâm? Tới bạn quyết định." : `Chờ ${name(v.turn)}…`}</span>
            ) : v.table ? (
              <div className="mg-pile">
                <div ref={pile} className="mg-hand fan" style={{ ["--n" as string]: v.table.cards.length }}>
                  {v.table.cards.map((c, i) => <Card key={c} c={c} four={four} style={{ ["--d" as string]: i - (v.table!.cards.length - 1) / 2 }} />)}
                </div>
                <span className="ctb-by">{name(v.tableBy!)} · {kindOf(v.table.cb)}</span>
              </div>
            ) : (
              <span className="ctb-by">{myTurn ? "Bạn được đánh tự do" : `${name(v.turn)} mở vòng mới`}</span>
            )}
          </>
        }
        footer={
          v.hand && (
            <div className="ctb-foot">
              <div className={`ctb-acts${myTurn ? " mg-turn-dock" : ""}`}>
                {v.stage === "sam" && v.phase === "play" ? (
                  <>
                    <span className="ctb-hint">10 lá về trước mà không bị chặn: ăn mỗi nhà {v.opts.samPay}; bị chặn đền cả làng</span>
                    <button type="button" className="gpn-btn alt" disabled={!myTurn} onClick={() => act({ type: "skip" })}>Không báo</button>
                    <button type="button" className="gpn-btn ctb-u" disabled={!myTurn} onClick={() => act({ type: "sam" })}>🔥 Báo Sâm</button>
                  </>
                ) : (
                  <>
                    <span className={`ctb-hint${why ? " bad" : ""}`}>{myTurn ? (sel.length ? why ?? "Bộ này đánh được 👍" : "👆 Chọn lá để đánh") : ""}</span>
                    {v.table && <button type="button" className="gpn-btn alt" disabled={!myTurn} onClick={() => act({ type: "pass" })}>🙅 Bỏ lượt</button>}
                    {hints && <button type="button" className="gpn-btn alt" disabled={!myTurn} onClick={suggest}>💡 Gợi ý</button>}
                    <button type="button" className="gpn-btn" disabled={!myTurn || !sel.length || !!why} onClick={() => act({ type: "play", cards: sel })}>
                      🃏 Đánh {sel.length || ""} lá
                    </button>
                  </>
                )}
              </div>
              <div className="mg-hand mine" key={dealt} style={dealVars(n, hand.length)}>
                {hand.map((c, i) => (
                  <Card key={c} c={c} four={four} cls={sel.includes(c) ? "sel" : ""} style={{ ["--i" as string]: i }} onClick={v.phase === "play" && v.stage === "play" ? () => toggle(c) : undefined} />
                ))}
              </div>
            </div>
          )
        }
      />
    </div>
  );
}
