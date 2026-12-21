import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { renderReport } from "./report";
import { renderLivestockLifecycle } from "./livestock-lifecycle";
import { renderEarlyGame } from "./early-game";
import { renderShipperEconomy } from "./shipper-economy";

import { careerTable, businessTable } from "./careers";

if (process.argv.includes("--careers")) {
  console.table(careerTable());
  console.log('Quán riêng · một giờ đầu mỗi ngày, bảy ngày');
  console.table(businessTable());
  process.exit(0);
}

const livestock = process.argv.includes("--livestock");
const earlyGame = process.argv.includes("--early-game");
const shipper = process.argv.includes("--shipper");
const output = resolve(
  __dirname,
  livestock
    ? "../../../docs/handoff/gameplay/livestock-lifecycle-sim.md"
    : earlyGame
      ? "../../../docs/handoff/gameplay/early-game/sim.md"
      : shipper
        ? "../../../docs/handoff/gameplay/shipper-economy-sim.md"
        : "../REPORT-v3.md",
);
writeFileSync(
  output,
  livestock
    ? renderLivestockLifecycle()
    : earlyGame
      ? renderEarlyGame()
      : shipper
        ? renderShipperEconomy()
        : renderReport(),
);
console.log(`Đã ghi ${output}`);
