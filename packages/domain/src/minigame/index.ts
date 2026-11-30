export * from "./types";
export * from "./registry";
export * from "./testing";
export * from "./economy";
export * from "./mole";
export * from "./search";
// Sinh nước hợp lệ cho client chấm ô đi được khi chọn quân (cùng luật server, chỉ đọc)
export { legalMoves as chessLegalMoves } from "./games/covua";
export { legalMoves as xiangqiLegalMoves } from "./games/cotuong";
// Hàm luật bài cho bàn Tá Lả/Sâm Lốc tự xếp phỏm, chấm lá đánh được, gợi ý bộ (cùng luật server, chỉ đọc)
export * as tienlenRules from "./games/tienlen";
export * as talaRules from "./games/tala";
export * as samRules from "./games/sam";
