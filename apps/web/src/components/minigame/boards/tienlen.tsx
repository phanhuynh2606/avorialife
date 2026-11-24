"use client";

import { tienlenRules as R } from "@avoria/domain";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { sfx } from "../../../lib/minigame-sfx";
import { CardTable, dealVars, SeatTag, dealFx, slideFrom, spotOf, useCountdown } from "../CardTable";
import { fx, usePrev } from "../fx";
import { CardBackStack, PlayingCard, cardLabel, pickCardBack } from "../PlayingCard";
import type { BoardProps } from "./types";

interface TienLenView {
  hand: number[] | null;
  counts: number[];
  turn: number;
  table: { seat: number; combo: { cards: number[] } } | null;
  passed: number[];
  finished: number[];
  mustInclude: number;
  toiTrang: { seat: number; kind: string } | null;
  over: boolean;
  penalties: number[] | null;
  ledger: { items: { from: number; to: number; pts: number; label: string }[]; net: number[] } | null;
}

// Nhận cú chặt cho hiệu ứng: dùng luật nhận bộ của domain; rank 12 là Heo
const hasHeo = (cs: number[]) => cs.some((c) => c >> 2 === 12);
function isHang(cs: number[]) {
  const cb = R.classify(cs);
  return cb?.type === "quad" || (cb?.type === "pairseq" && cb.len >= 3);
}

export default function TienLenBoard({ view: v, tableId, mySeat, seats, canAct, act, deadline }: BoardProps<TienLenView>) {
  const [picked, setPicked] = useState<number[]>([]);
  // Bàn đổi (người khác vừa đánh) thì bỏ chọn để tránh gửi lá đã không còn hợp lệ
  useEffect(() => setPicked([]), [v.table?.combo.cards.join(), v.hand?.length]);
  const name = (s: number) => (s === mySeat ? "Bạn" : seats[s]?.name ?? `Ghế ${s + 1}`);
  const toggle = (c: number) => setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
  const backSrc = pickCardBack(tableId);
  const [fourColor, setFourColor] = useFourColor();
  const n = v.counts.length;
  const secs = useCountdown(canAct || !v.over ? deadline : null);
  const root = useRef<HTMLDivElement>(null);
  const pile = useRef<HTMLDivElement>(null);

  // Lượt đánh trước nằm mờ phía sau lượt mới để có cảm giác chồng bài; chặt thì chém + rung
  const prevTable = usePrev(v.table);
  const under = useRef<number[] | null>(null);
  const [chop, setChop] = useState(0);
  if (prevTable && v.table && prevTable.combo.cards.join() !== v.table.combo.cards.join()) under.current = prevTable.combo.cards;
  if (!v.table) under.current = null;
  useLayoutEffect(() => {
    if (!v.table || prevTable?.combo.cards.join() === v.table.combo.cards.join()) return;
    // Bộ vừa đánh bay ra từ ghế người đánh
    slideFrom(root.current, pile.current, spotOf(n, mySeat, v.table.seat));
    sfx.card();
    if (!prevTable || prevTable.seat === v.table.seat) return;
    if ((hasHeo(prevTable.combo.cards) || isHang(prevTable.combo.cards)) && isHang(v.table.combo.cards)) {
      fx.banner("CHẶT! 🔪", "red");
      fx.shake();
      setChop((k) => k + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.table?.combo.cards.join()]);

  // Ván mới (cả bàn đủ 13 lá, chưa ai đánh): chia bài từ giữa bàn, tay mình lật dần
  const total = v.counts.reduce((a, b) => a + b, 0);
  const prevTotal = usePrev(total);
  const [dealt, setDealt] = useState(0);
  useEffect(() => {
    const fresh = total === n * 13 && !v.table && !v.over;
    if (fresh && (prevTotal === undefined || prevTotal < total)) {
      dealFx(root.current, backSrc, n, mySeat, 13);
      // Lần mount đầu animation đã tự chạy 1 lần; chỉ tăng key khi bắt đầu ván mới trong cùng phòng để tránh giật remount
      if (prevTotal !== undefined) setDealt((k) => k + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total]);

  const status = (s: number) =>
    v.finished.includes(s) ? `về ${v.finished.indexOf(s) + 1}` : v.passed.includes(s) ? "bỏ lượt" : v.turn === s && !v.over ? "đang đánh" : `${v.counts[s]} lá`;

  return (
    <div className="mg-tienlen">
      <CardTable
        n={n}
        me={mySeat}
        felt="radial-gradient(ellipse at 50% 42%, #b3343a, #7a1d24 75%)"
        rootRef={root}
        seat={(s) => (
          <SeatTag
            s={s}
            name={name(s)}
            sub={status(s)}
            turn={v.turn === s && !v.over}
            dim={v.passed.includes(s)}
            secs={secs}
            extra={s !== mySeat && <CardBackStack count={v.counts[s]!} backSrc={backSrc} />}
          />
        )}
        center={
          <>
            {v.toiTrang && <p className="ctb-note">🎉 {name(v.toiTrang.seat)} tới trắng: {v.toiTrang.kind}!</p>}
            {v.table ? (
              <div className={`mg-pile${isHang(v.table.combo.cards) ? " hang" : ""}`}>
                {under.current && (
                  <div className="mg-hand under" aria-hidden>
                    {under.current.map((c) => <PlayingCard key={c} code={c} fourColor={fourColor} />)}
                  </div>
                )}
                <div ref={pile} className="mg-hand fan" style={{ ["--n" as string]: v.table.combo.cards.length }}>
                  {v.table.combo.cards.map((c, i) => (
                    <PlayingCard key={c} code={c} fourColor={fourColor} style={{ ["--d" as string]: i - (v.table!.combo.cards.length - 1) / 2 }} />
                  ))}
                </div>
                {chop > 0 && <span key={chop} className="mg-slash" aria-hidden />}
                <span className="ctb-by">{name(v.table.seat)}</span>
              </div>
            ) : (
              !v.over && <span className="ctb-by">{v.turn === mySeat ? "Bạn được đánh tự do" : `${name(v.turn)} mở vòng mới`}</span>
            )}
            {v.ledger && v.ledger.items.length > 0 && (
              <div className="mg-penalties">
                <p>{v.ledger.net.map((x, s) => `${name(s)} ${x > 0 ? "+" : ""}${x}`).join(" · ")} phần</p>
                <ul>
                  {v.ledger.items.map((x, k) => (
                    <li key={k}>{name(x.from)} → {name(x.to)}: {x.label} {x.pts}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        }
        footer={
          v.hand && (
            <div className="ctb-foot">
              <div className={`ctb-acts${canAct ? " mg-turn-dock" : ""}`}>
                <span className="ctb-hint">
                  {v.mustInclude >= 0 && v.hand.includes(v.mustInclude)
                    ? `Nước đầu phải có lá ${cardLabel(v.mustInclude)}`
                    : canAct ? (v.table ? "👆 Chặn bài trên bàn hoặc Bỏ lượt" : "👆 Đánh tự do") : ""}
                </span>
                <button type="button" className="gpn-btn alt" disabled={!canAct || !v.table} onClick={() => act({ type: "pass" })}>✋ Bỏ lượt</button>
                <button type="button" className="gpn-btn sm alt" aria-pressed={fourColor} title="Bật 4 màu: ♠ đen, ♣ xanh lá, ♦ xanh dương, ♥ đỏ" onClick={() => setFourColor(!fourColor)}>
                  {fourColor ? "4 màu" : "2 màu"}
                </button>
                <button type="button" className="gpn-btn" disabled={!canAct || picked.length === 0} onClick={() => act({ type: "play", cards: picked })}>Đánh</button>
              </div>
              <div className="mg-hand mine" key={dealt} style={dealVars(n, v.hand.length)}>
                {v.hand.map((c, i) => (
                  <PlayingCard
                    key={c}
                    code={c}
                    fourColor={fourColor}
                    picked={picked.includes(c)}
                    style={{ ["--i" as string]: i }}
                    onClick={canAct ? () => toggle(c) : undefined}
                  />
                ))}
              </div>
            </div>
          )
        }
      />
    </div>
  );
}

const FOUR_COLOR_KEY = "avoria.cards.fourColor";

/** Lựa chọn 2/4 màu chất lưu theo máy người chơi; storage hỏng (ẩn danh) thì dùng 2 màu. */
export function useFourColor() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    try {
      setOn(localStorage.getItem(FOUR_COLOR_KEY) === "1");
    } catch {}
  }, []);
  const set = (next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(FOUR_COLOR_KEY, next ? "1" : "0");
    } catch {}
  };
  return [on, set] as const;
}
