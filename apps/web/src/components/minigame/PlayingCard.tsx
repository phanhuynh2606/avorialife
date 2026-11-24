"use client";

import type React from "react";

// Bộ bài Tây dùng chung cho mọi game bài. Mã lá kiểu Tiến Lên: rank*4 + suit,
// rank 0..12 = 3..K, A, 2; suit 0..3 = ♠ ♣ ♦ ♥. Game khác truyền thẳng rank/suit.
export const CARD_RANKS = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"] as const;
export const CARD_SUITS = ["♠", "♣", "♦", "♥"] as const;

export const CARD_BACKS = [
  { id: "crimson", name: "Đỏ Son Trống Đồng", src: "/minigames/cards/back-crimson.webp" },
  { id: "jade", name: "Xanh Ngọc Cố Đô", src: "/minigames/cards/back-jade.webp" },
] as const;

/**
 * Chọn mặt sau theo hạt giống (vd. mã bàn): mọi lá úp dùng chung 1 mẫu để không lộ bài qua mặt sau,
 * tải lại trang hay người khác cùng bàn đều ra cùng mẫu.
 */
export function pickCardBack(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return CARD_BACKS[Math.abs(h) % CARD_BACKS.length]!.src;
}

export const cardLabel = (c: number) => `${CARD_RANKS[Math.floor(c / 4)]}${CARD_SUITS[c % 4]}`;

// 2 màu: ♠♣ đen, ♦♥ đỏ; 4 màu: ♠ đen, ♣ xanh lá, ♦ xanh dương, ♥ đỏ
const TWO_COLOR = ["#1f2a37", "#1f2a37", "#c0281f", "#c0281f"];
const FOUR_COLOR = ["#1f2a37", "#1d7a33", "#1f5fc0", "#c0281f"];

type Props =
  | ({ code: number } | { rank: string; suit: number }) & { faceDown?: false; fourColor?: boolean; picked?: boolean; onClick?: () => void; style?: React.CSSProperties }
  | { faceDown: true; backSrc: string; style?: React.CSSProperties };

// Toạ độ (x%, y%, lộn ngược?) các biểu tượng chất trên mặt bài Tây chuẩn cho lá 2..10
const PIPS: Record<string, readonly [number, number, boolean?][]> = {
  "2": [[50, 20], [50, 80, true]],
  "3": [[50, 18], [50, 50], [50, 82, true]],
  "4": [[30, 20], [70, 20], [30, 80, true], [70, 80, true]],
  "5": [[30, 20], [70, 20], [50, 50], [30, 80, true], [70, 80, true]],
  "6": [[30, 18], [70, 18], [30, 50], [70, 50], [30, 82, true], [70, 82, true]],
  "7": [[30, 18], [70, 18], [50, 34], [30, 50], [70, 50], [30, 82, true], [70, 82, true]],
  "8": [[30, 18], [70, 18], [50, 34], [30, 50], [70, 50], [50, 66, true], [30, 82, true], [70, 82, true]],
  "9": [[30, 16], [70, 16], [30, 38], [70, 38], [50, 50], [30, 62, true], [70, 62, true], [30, 84, true], [70, 84, true]],
  "10": [[30, 15], [70, 15], [50, 27], [30, 38], [70, 38], [30, 62, true], [70, 62, true], [50, 73, true], [30, 85, true], [70, 85, true]],
};
const COURT: Record<string, string> = { J: "⚜", Q: "♛", K: "♚" };

/** Lá ngửa vẽ bằng CSS/SVG tỉ lệ 5:7 chuẩn bài Tây (đủ hoa văn 2..10, hình J/Q/K, góc đối xứng). */
export function PlayingCard(props: Props) {
  if (props.faceDown)
    // eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh nhỏ, không cần tối ưu của next/image
    return <img className="pc-card pc-back" src={props.backSrc} alt="" style={props.style} />;
  const { fourColor, picked, onClick, style: extra, ...face } = props;
  const [rank, suit] = "code" in face ? [CARD_RANKS[Math.floor(face.code / 4)]!, face.code % 4] : [face.rank, face.suit];
  const symbol = CARD_SUITS[suit]!;
  const style = { ...extra, color: (fourColor ? FOUR_COLOR : TWO_COLOR)[suit] };
  const pips = PIPS[rank];
  const crown = COURT[rank];
  const inner = (
    <>
      <span className="pc-corner tl">
        <b>{rank}</b>
        <i>{symbol}</i>
      </span>
      <span className="pc-corner br" aria-hidden>
        <b>{rank}</b>
        <i>{symbol}</i>
      </span>
      {pips ? (
        <span className="pc-pips" aria-hidden>
          {pips.map(([x, y, flip], i) => (
            <span key={i} className={flip ? "flip" : undefined} style={{ left: `${x}%`, top: `${y}%` }}>
              {symbol}
            </span>
          ))}
        </span>
      ) : crown ? (
        <span className="pc-court" aria-hidden>
          <em>{crown}</em>
          <b>{symbol}</b>
        </span>
      ) : (
        <span className="pc-ace" aria-hidden>{symbol}</span>
      )}
      <span className="pc-pip-mini" aria-hidden>{symbol}</span>
    </>
  );
  const cls = `pc-card${picked ? " picked" : ""}${rank === "2" ? " heo" : ""}`;
  return onClick ? (
    <button type="button" className={cls} style={style} onClick={onClick} aria-pressed={picked} aria-label={rank + symbol}>
      {inner}
    </button>
  ) : (
    <span className={cls} style={style} role="img" aria-label={rank + symbol}>
      {inner}
    </span>
  );
}

/** Xấp bài úp của đối thủ: vài lá xòe nhẹ kèm huy hiệu số lá gọn. */
export function CardBackStack({ count, backSrc }: { count: number; backSrc: string }) {
  return (
    <span className="pc-stack" aria-label={`${count} lá úp`}>
      {Array.from({ length: Math.min(count, 3) }, (_, i) => (
        <PlayingCard key={i} faceDown backSrc={backSrc} style={{ left: i * 4 }} />
      ))}
      <b>{count}</b>
    </span>
  );
}
