import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { renderReport } from "./report";
import { renderLivestockLifecycle } from "./livestock-lifecycle";

const livestock = process.argv.includes("--livestock");
const output = resolve(
  __dirname,
  livestock ? "../../../docs/handoff/livestock-lifecycle-sim.md" : "../REPORT-v3.md",
);
writeFileSync(output, livestock ? renderLivestockLifecycle() : renderReport());
console.log(`Đã ghi ${output}`);
