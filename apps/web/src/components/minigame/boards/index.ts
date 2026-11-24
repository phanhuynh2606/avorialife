import type { BoardRegistry } from "./types";
import bantau from "./bantau";
import baucua from "./baucua";
import cangua from "./cangua";
import caro from "./caro";
import cothu from "./cothu";
import cotuong from "./cotuong";
import covua from "./covua";
import oanquan from "./oanquan";
import sam from "./sam";
import tala from "./tala";
import tienlen from "./tienlen";
import typhu from "./typhu";

// Game chưa có bàn 2D thì panel báo "đang làm", không vỡ trang
export const BOARDS: BoardRegistry = { bantau, baucua, cangua, caro, cothu, cotuong, covua, oanquan, sam, tala, tienlen, typhu };
