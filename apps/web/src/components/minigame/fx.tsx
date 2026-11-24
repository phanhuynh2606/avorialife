"use client";

// Lớp hiệu ứng dùng chung cho mọi bàn minigame: banner giữa màn, chữ bay, rung bàn, lật thẻ.
// Board chỉ gọi fx.*() khi so view trước/sau thấy sự kiện; không cần thêm field server.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

type Ev =
  | { t: "banner"; text: string; tone: "gold" | "red" }
  | { t: "float"; text: string; x: number; y: number; good: boolean }
  | { t: "card"; deck: "tin" | "quy"; text: string };

const subs = new Set<(e: Ev) => void>();
const emit = (e: Ev) => subs.forEach((f) => f(e));
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export const fx = {
  banner: (text: string, tone: "gold" | "red" = "gold") => emit({ t: "banner", text, tone }),
  /** Chữ bay lên từ giữa phần tử (vd ô vừa ăn, thẻ người chơi); không có phần tử thì bay giữa màn. */
  float: (text: string, at?: Element | null, good = true) => {
    const r = at?.getBoundingClientRect();
    emit({ t: "float", text, good, x: r ? r.left + r.width / 2 : innerWidth / 2, y: r ? r.top + r.height / 2 : innerHeight / 2 });
  },
  /** Rung khung bàn đang mở (phần tử có data-mg-board). */
  shake: () => {
    if (reduced()) return;
    document.querySelector("[data-mg-board]")?.animate(
      [{ translate: "0 0" }, { translate: "-6px 0" }, { translate: "6px 2px" }, { translate: "-4px -1px" }, { translate: "3px 0" }, { translate: "0 0" }],
      { duration: 450, easing: "ease-out" },
    );
  },
  card: (deck: "tin" | "quy", text: string) => emit({ t: "card", deck, text }),
};

/** Giá trị của lần render trước (để board so view cũ/mới mà phát hiệu ứng). */
export function usePrev<T>(v: T): T | undefined {
  const r = useRef<T | undefined>(undefined);
  useEffect(() => {
    r.current = v;
  });
  return r.current;
}

let seq = 0;

export function MinigameFxLayer() {
  const [banners, setBanners] = useState<{ id: number; text: string; tone: string }[]>([]);
  const [floats, setFloats] = useState<{ id: number; text: string; x: number; y: number; good: boolean }[]>([]);
  const [card, setCard] = useState<{ id: number; deck: string; text: string } | null>(null);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const on = (e: Ev) => {
      const id = ++seq;
      if (e.t === "banner") {
        // Tối đa 3 banner chồng nhau, mỗi cái tự tắt sau 1.2s
        setBanners((b) => [...b.slice(-2), { id, text: e.text, tone: e.tone }]);
        timers.push(setTimeout(() => setBanners((b) => b.filter((x) => x.id !== id)), 1300));
      } else if (e.t === "float") {
        setFloats((f) => [...f, { id, text: e.text, x: e.x, y: e.y, good: e.good }]);
        timers.push(setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 1400));
      } else {
        setCard({ id, deck: e.deck, text: e.text });
        timers.push(setTimeout(() => setCard((c) => (c?.id === id ? null : c)), 3400));
      }
    };
    subs.add(on);
    return () => {
      subs.delete(on);
      timers.forEach(clearTimeout);
    };
  }, []);

  return (
    <div className="mg-fx" aria-live="polite">
      <div className="mg-fx-banners">
        {banners.map((b) => (
          <div key={b.id} className={`mg-fx-banner ${b.tone}`}>{b.text}</div>
        ))}
      </div>
      {floats.map((f) => (
        <span key={f.id} className={`mg-fx-float${f.good ? "" : " bad"}`} style={{ left: f.x, top: f.y }}>
          {f.text}
        </span>
      ))}
      {card && (
        <div className="mg-fx-card-ov" role="presentation" onClick={() => setCard(null)}>
          <button
            key={card.id}
            type="button"
            className={`mg-fx-card ${card.deck}`}
            onClick={() => setCard(null)}
            aria-label="Đóng thẻ"
          >
            <span className="mg-fx-card-in">
              <span className="front" aria-hidden>
                <span className="mg-fx-card-em">{card.deck === "tin" ? "?" : "₫"}</span>
                <b>{card.deck === "tin" ? "CƠ HỘI" : "KHÍ VẬN"}</b>
              </span>
              <span className="back">
                <span className="mg-fx-card-dk">{card.deck === "tin" ? "CƠ HỘI" : "KHÍ VẬN"}</span>
                <p>{card.text}</p>
              </span>
            </span>
          </button>
          <span className="mg-fx-card-tap">Chạm để đóng</span>
        </div>
      )}
    </div>
  );
}

/** Tiêu đề tab nhấp nháy khi tới lượt mình mà đang ở tab khác. */
export function useTurnTitle(myTurn: boolean) {
  useEffect(() => {
    if (!myTurn) return;
    const base = document.title;
    let on = false;
    const id = setInterval(() => {
      if (!document.hidden) {
        document.title = base;
        return;
      }
      on = !on;
      document.title = on ? "🎲 Tới lượt bạn!" : base;
    }, 900);
    return () => {
      clearInterval(id);
      document.title = base;
    };
  }, [myTurn]);
}

/**
 * Quân trượt từ ô cũ sang ô mới khi last đổi (FLIP). Dùng offsetLeft/Top (toạ độ trước transform)
 * nên đúng cả khi bàn đang nghiêng 2.5D. Ô cần data-i = chỉ số ô trên bàn.
 */
export function useSlide(grid: React.RefObject<HTMLElement | null>, last: { from: number; to: number } | null, pieceSel: string) {
  const key = last ? `${last.from}-${last.to}` : "";
  const prevKey = usePrev(key);
  useLayoutEffect(() => {
    if (!last || prevKey === undefined || key === prevKey || reduced()) return;
    const g = grid.current;
    const from = g?.querySelector<HTMLElement>(`[data-i="${last.from}"]`);
    const to = g?.querySelector<HTMLElement>(`[data-i="${last.to}"]`);
    const pc = to?.querySelector<HTMLElement>(pieceSel);
    if (!from || !to || !pc) return;
    const dx = from.offsetLeft - to.offsetLeft;
    const dy = from.offsetTop - to.offsetTop;
    pc.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], { duration: 240, easing: "cubic-bezier(.2,.9,.3,1)" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
