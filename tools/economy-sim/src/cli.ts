import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { renderReport } from "./report";
import { renderLivestockLifecycle } from "./livestock-lifecycle";
import { renderEarlyGame } from "./early-game";

const livestock = process.argv.includes("--livestock");
const earlyGame = process.argv.includes("--early-game");
const output = resolve(
  __dirname,
  livestock
    ? "../../../docs/handoff/livestock-lifecycle-sim.md"
    : earlyGame ? "../../../docs/handoff/early-game/sim.md" : "../REPORT-v3.md",
);
writeFileSync(output, livestock ? renderLivestockLifecycle() : earlyGame ? renderEarlyGame() : renderReport());
console.log(`Đã ghi ${output}`);
