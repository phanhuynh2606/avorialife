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
  | ({ code: number } | { rank: string; suit: number }) & { faceDown?: false; fourColor?: boolean; picked?: boolean; onClick?: () => void }
  | { faceDown: true; backSrc: string; style?: React.CSSProperties };

/** Lá ngửa vẽ bằng CSS tỉ lệ 5:7 (có onClick thì thành nút chọn lá); lá úp là ảnh mặt sau của ván. */
export function PlayingCard(props: Props) {
  if (props.faceDown)
    // eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh nhỏ, không cần tối ưu của next/image
    return <img className="pc-card pc-back" src={props.backSrc} alt="" style={props.style} />;
  const { fourColor, picked, onClick, ...face } = props;
  const [rank, suit] = "code" in face ? [CARD_RANKS[Math.floor(face.code / 4)]!, face.code % 4] : [face.rank, face.suit];
  const symbol = CARD_SUITS[suit]!;
  const style = { color: (fourColor ? FOUR_COLOR : TWO_COLOR)[suit] };
  const inner = (
    <>
      <span className="pc-corner">
        {rank}
        <br />
        {symbol}
      </span>
      <span className="pc-pip">{symbol}</span>
    </>
  );
  const cls = `pc-card${picked ? " picked" : ""}`;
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

/** Xấp bài úp của đối thủ: vài lá chồng lệch nhau, kèm số lá còn lại. */
export function CardBackStack({ count, backSrc }: { count: number; backSrc: string }) {
  return (
    <span className="pc-stack" aria-label={`${count} lá úp`}>
      {Array.from({ length: Math.min(count, 4) }, (_, i) => (
        <PlayingCard key={i} faceDown backSrc={backSrc} style={{ left: i * 4 }} />
      ))}
      <b>{count} lá</b>
    </span>
  );
}
