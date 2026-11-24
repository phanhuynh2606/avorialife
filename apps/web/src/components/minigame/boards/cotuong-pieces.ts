// Dùng chung cho bàn Cờ Tướng 2D và 3D: tên quân, danh tính quân để trượt đúng con, quân đã ăn, điểm thế cờ.
// Bàn 9 cột × 10 hàng, ô i = hàng*9 + cột; Đỏ viết hoa ở dưới (hàng 9), Đen viết thường ở trên.
export type Board = (string | null)[];

export const VIET: Record<string, string> = { K: "Tướng", A: "Sĩ", E: "Tượng", H: "Mã", R: "Xe", C: "Pháo", P: "Tốt" };
// Chữ Hán truyền thống: Đỏ và Đen dùng chữ khác nhau cho cùng loại quân
export const HAN: Record<string, string> = {
  K: "帥", A: "仕", E: "相", H: "傌", R: "俥", C: "炮", P: "兵",
  k: "將", a: "士", e: "象", h: "馬", r: "車", c: "砲", p: "卒",
};
export const label = (p: string, han: boolean) => (han ? HAN[p]! : VIET[p.toUpperCase()]!);
export const isRed = (p: string) => p === p.toUpperCase();

const FULL: Record<string, number> = { K: 1, A: 2, E: 2, H: 2, R: 2, C: 2, P: 5 };
const ORDER = "RHCEAPK";
/** Quân đã bị ăn của một bên = 16 quân chuẩn − quân còn trên bàn. */
export function captured(board: Board, red: boolean): string[] {
  const left: Record<string, number> = {};
  for (const p of board) if (p && isRed(p) === red) left[p.toUpperCase()] = (left[p.toUpperCase()] ?? 0) + 1;
  const out: string[] = [];
  for (const k of ORDER) for (let n = FULL[k]! - (left[k] ?? 0); n > 0; n--) out.push(red ? k : k.toLowerCase());
  return out;
}

// Giá trị quân để vẽ thanh thế cờ (chỉ ước lượng vật chất, không phải bot)
const VALUE: Record<string, number> = { K: 0, A: 2, E: 2, H: 4, C: 4.5, R: 9, P: 1 };
/** Điểm vật chất Đỏ − Đen; Tốt qua sông tính gấp đôi. */
export function material(board: Board): number {
  let s = 0;
  board.forEach((p, i) => {
    if (!p) return;
    const k = p.toUpperCase();
    const row = Math.floor(i / 9);
    const crossed = k === "P" && (isRed(p) ? row <= 4 : row >= 5);
    s += (isRed(p) ? 1 : -1) * VALUE[k]! * (crossed ? 2 : 1);
  });
  return s;
}

/**
 * Gán id ổn định cho từng quân để giao diện trượt đúng con khi đi.
 * Có nước cuối thì chuyển id từ ô đi sang ô đến; lệch với bàn (ván mới, vào giữa ván) thì đánh id lại từ đầu.
 */
export function trackIds(prev: Map<number, string> | null, prevBoard: Board | null, board: Board, last: { from: number; to: number } | null) {
  if (prev && prevBoard && last && prevBoard[last.from] && board[last.to] === prevBoard[last.from]) {
    const next = new Map(prev);
    const id = next.get(last.from);
    next.delete(last.from);
    if (id) next.set(last.to, id);
    if (board.every((p, i) => !!p === next.has(i))) return next;
  }
  if (prev && board.every((p, i) => !!p === prev.has(i))) return prev;
  const fresh = new Map<number, string>();
  board.forEach((p, i) => p && fresh.set(i, `${p}${i}`));
  return fresh;
}

/** Kiểu mặt quân: chữ Việt, chữ Hán, hoặc hình vẽ. */
export type Face = "viet" | "han" | "icon";
// 7 hình vẽ (SVG path, khung 100×100, tô evenodd): Tướng vương miện, Sĩ khiên, Tượng voi, Xe bánh xe, Mã đầu ngựa, Pháo khẩu pháo, Tốt nón lá.
// Dùng được cả trong <svg> (2D) lẫn Path2D trên canvas (mặt quân 3D).
export const ICON: Record<string, string> = {
  K: "M14 72 L20 32 L35 52 L50 20 L65 52 L80 32 L86 72 Z M14 78 H86 V88 H14 Z",
  A: "M50 12 L84 24 V48 C84 70 68 82 50 90 C32 82 16 70 16 48 V24 Z M50 26 L72 34 V48 C72 62 62 71 50 76 C38 71 28 62 28 48 V34 Z",
  E: "M20 70 C18 46 34 32 56 32 C74 32 86 44 86 58 V80 H74 V66 H58 V80 H46 V66 C40 66 34 70 32 80 C26 84 18 82 14 76 C20 76 22 74 20 70 Z M64 44 A4 4 0 1 0 64.1 44 Z",
  R: "M50 12 A38 38 0 1 0 50.01 12 Z M50 24 A26 26 0 1 1 49.99 24 Z M46 24 H54 V76 H46 Z M24 46 H76 V54 H24 Z M50 42 A8 8 0 1 0 50.01 42 Z",
  H: "M28 88 L32 62 C22 58 20 44 28 34 L44 16 L50 26 L58 18 C72 24 84 40 82 54 L68 52 L58 48 C58 62 64 74 72 88 Z M60 30 A4 4 0 1 0 60.1 30 Z",
  C: "M10 50 L72 30 L78 44 L16 66 Z M72 30 L84 26 L88 38 L78 44 Z M24 74 A14 14 0 1 0 52 74 A14 14 0 1 0 24 74 Z M32 74 A6 6 0 1 1 44 74 A6 6 0 1 1 32 74 Z",
  P: "M8 70 L50 18 L92 70 Q50 84 8 70 Z M40 78 L44 90 H56 L60 78 Z",
};
export const faceText = (p: string, face: Face) => label(p, face === "han");

/** Chất liệu bàn + quân; 2D đổi bằng CSS custom properties, 3D đọc bảng màu này. */
export type Theme = "go" | "mun" | "ngoc" | "giay" | "da" | "hoa" | "dem";
export const THEMES: Theme[] = ["go", "mun", "ngoc", "giay", "da", "hoa", "dem"];
export const THEME_NAME: Record<Theme, string> = {
  go: "Gỗ sáng", mun: "Gỗ mun", ngoc: "Ngọc bích", giay: "Giấy dó", da: "Cờ đá", hoa: "Hoa đào", dem: "Đêm trăng",
};
// Tiếng gõ theo chất liệu quân (4 bộ âm của minigame-sfx); theme trang trí mượn bộ gần nhất
export const THEME_SOUND: Record<Theme, "go" | "mun" | "ngoc" | "da"> = {
  go: "go", mun: "mun", ngoc: "ngoc", giay: "go", da: "da", hoa: "ngoc", dem: "mun",
};
export const PALETTE: Record<Theme, { b1: string; b2: string; line: string; edge: string; pc: string; pcHi: string; red: string; black: string; table: string }> = {
  go: { b1: "#f0d39a", b2: "#e2bb76", line: "#5a3a12", edge: "#a86f32", pc: "#dcb270", pcHi: "#fbe7bf", red: "#b3261e", black: "#1f2a37", table: "#6b3f1d" },
  mun: { b1: "#4a3426", b2: "#2a1d15", line: "#e0bf86", edge: "#1a110b", pc: "#efe2c6", pcHi: "#fffaf0", red: "#c0392b", black: "#3a2a5a", table: "#20150e" },
  ngoc: { b1: "#cfeedd", b2: "#93cdb0", line: "#1f5a3a", edge: "#3f8a66", pc: "#eef9f2", pcHi: "#ffffff", red: "#b3261e", black: "#0f3a28", table: "#2a4a3a" },
  giay: { b1: "#f7f1e3", b2: "#ece2c8", line: "#3a3226", edge: "#5a4e3c", pc: "#fbf8f0", pcHi: "#ffffff", red: "#b3261e", black: "#1f1f1f", table: "#6a5a44" },
  da: { b1: "#e2dfd9", b2: "#b9b5ad", line: "#3a3a3a", edge: "#5a5650", pc: "#d6d3cc", pcHi: "#f7f6f2", red: "#c0392b", black: "#222222", table: "#4a4744" },
  hoa: { b1: "#ffe3ea", b2: "#f7bfcd", line: "#b0506a", edge: "#d98aa0", pc: "#fff3f6", pcHi: "#ffffff", red: "#c2185b", black: "#4a2a5a", table: "#6a3a48" },
  dem: { b1: "#26345a", b2: "#141d38", line: "#8fa6d8", edge: "#0c1226", pc: "#2a3558", pcHi: "#46578a", red: "#ff7a6a", black: "#f2d27a", table: "#0c1020" },
};

/** Kiểu chữ Hán trên mặt quân: chỉ dùng font sẵn có trên máy (không tải font), thiếu thì rơi về serif. */
export type HanFont = "tong" | "khai" | "butlong" | "dam" | "codien" | "viettay" | "botron";
export const HAN_FONTS: { id: HanFont; name: string; family: string; weight: number }[] = [
  { id: "tong", name: "Tống", family: '"Songti SC", "STSong", "SimSun", "Noto Serif CJK SC", serif', weight: 700 },
  { id: "khai", name: "Khải", family: '"Kaiti SC", "STKaiti", "KaiTi", "BiauKai", serif', weight: 500 },
  { id: "butlong", name: "Bút lông", family: '"STXingkai", "Xingkai SC", "LiSu", "STLiti", "KaiTi", cursive', weight: 500 },
  { id: "dam", name: "Nét đậm", family: '"Heiti SC", "SimHei", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif', weight: 900 },
  { id: "codien", name: "Cổ điển", family: '"LiSu", "STLiti", "Baoli SC", "SimSun", serif', weight: 400 },
  { id: "viettay", name: "Viết tay", family: '"Hannotate SC", "HanziPen SC", "STXingkai", "KaiTi", cursive', weight: 400 },
  { id: "botron", name: "Bo tròn", family: '"Yuanti SC", "YouYuan", "Microsoft YaHei", sans-serif', weight: 800 },
];
export const hanFont = (id: HanFont) => HAN_FONTS.find((f) => f.id === id) ?? HAN_FONTS[0]!;
