import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { renderReport } from "./report";

const output = resolve(__dirname, "../REPORT-v3.md");
writeFileSync(output, renderReport());
console.log(`Đã ghi ${output}`);
