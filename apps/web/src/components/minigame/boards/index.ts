import type { BoardRegistry } from "./types";
import bantau from "./bantau";
import caro from "./caro";
import cothu from "./cothu";
import cotuong from "./cotuong";
import covua from "./covua";
import oanquan from "./oanquan";
import tienlen from "./tienlen";
import typhu from "./typhu";

// Game chưa có bàn 2D thì panel báo "đang làm", không vỡ trang
export const BOARDS: BoardRegistry = { bantau, caro, cothu, cotuong, covua, oanquan, tienlen, typhu };
