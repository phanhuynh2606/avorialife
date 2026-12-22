/** Hai BXH tuần cá nhân (UPG-04); Vua Shipper chốt ở bảng riêng nên không nằm đây. */
export const WEEKLY_BOARDS = { FARMER: "farmer", ARCADE: "arcade" } as const;
export type WeeklyBoard = (typeof WEEKLY_BOARDS)[keyof typeof WEEKLY_BOARDS];

export const WEEKLY_BOARD_STYLES = {
  [WEEKLY_BOARDS.FARMER]: {
    name: "Nông dân chăm chỉ",
    badge: "Nông dân",
    score: "lần thu hoạch",
    color: "#8fd05a",
  },
  [WEEKLY_BOARDS.ARCADE]: {
    name: "Cao thủ Cung Giải Trí",
    badge: "Cung Giải Trí",
    score: "ván thắng",
    color: "#c98bff",
  },
} as const;

/** Mỗi bảng lấy Top 10 làm huy hiệu bảng tên tuần sau; có điểm từ 1 lượt là vào bảng. */
export const WEEKLY_BOARD_PLACES = 10;
export const WEEKLY_BOARD_MIN_SCORE = 1;

/** Mọi bảng có huy hiệu trên bảng tên, xếp theo thứ tự ưu tiên khi cùng hạng. */
export const WEEKLY_BADGE_BOARDS = {
  SHIPPER: "shipper",
  ...WEEKLY_BOARDS,
} as const;
export type NameBadgeBoard =
  (typeof WEEKLY_BADGE_BOARDS)[keyof typeof WEEKLY_BADGE_BOARDS];
export interface NameBadge {
  board: NameBadgeBoard;
  rank: number;
}

/** Chữ và màu viền bảng tên 3D của huy hiệu; cùng khuôn chữ với "Vua Shipper #N", không dùng emoji. */
export function nameBadgeStyle({ board, rank }: NameBadge) {
  if (board === WEEKLY_BADGE_BOARDS.SHIPPER)
    return { text: `Vua Shipper #${rank}`, color: "#ffd45a" };
  const { badge, color } = WEEKLY_BOARD_STYLES[board];
  return { text: `Top ${rank} ${badge}`, color };
}

const BADGE_ORDER: readonly NameBadgeBoard[] =
  Object.values(WEEKLY_BADGE_BOARDS);

/** Một người chỉ một huy hiệu trên bảng tên: hạng cao hơn trước; cùng hạng thì bảng đứng trước trong WEEKLY_BADGE_BOARDS (Vua Shipper giữ ưu tiên). */
export function betterNameBadge(a: NameBadge, b: NameBadge | null): NameBadge {
  if (!b || a.rank < b.rank) return a;
  if (b.rank < a.rank) return b;
  return BADGE_ORDER.indexOf(a.board) <= BADGE_ORDER.indexOf(b.board) ? a : b;
}
