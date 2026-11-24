import type { MinigameCode } from "@avoria/game-config";
import type { MinigameDefinition } from "./types";
import { bantauGame } from "./games/bantau";
import { baucuaGame } from "./games/baucua";
import { canguaGame } from "./games/cangua";
import { caroGame } from "./games/caro";
import { cothuGame } from "./games/cothu";
import { cotuongGame } from "./games/cotuong";
import { covuaGame } from "./games/covua";
import { oanquanGame } from "./games/oanquan";
import { samGame } from "./games/sam";
import { talaGame } from "./games/tala";
import { tienlenGame } from "./games/tienlen";
import { typhuGame } from "./games/typhu";

// Game chưa có plugin thì hub từ chối mở bàn dù config có bật
export const MINIGAMES: Partial<Record<MinigameCode, MinigameDefinition<any, any, any>>> = {
  bantau: bantauGame,
  baucua: baucuaGame,
  cangua: canguaGame,
  caro: caroGame,
  cothu: cothuGame,
  cotuong: cotuongGame,
  covua: covuaGame,
  oanquan: oanquanGame,
  tienlen: tienlenGame,
  typhu: typhuGame,
  tala: talaGame,
  sam: samGame,
};
