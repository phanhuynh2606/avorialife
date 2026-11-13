// tsx/esbuild không sinh emitDecoratorMetadata nên Nest không tiêm được dependency: dev phải build bằng tsc
import { spawn } from "node:child_process";

const tsc = spawn(
  "pnpm exec tsc -p tsconfig.build.json --watch --preserveWatchOutput",
  { stdio: ["ignore", "pipe", "inherit"], shell: true },
);
let server;
tsc.stdout.on("data", (chunk) => {
  process.stdout.write(chunk);
  // Chỉ chạy server sau lần build đầu xong, tránh đọc dist đang ghi dở; sau đó node --watch tự khởi động lại
  if (!server && /Found 0 errors/.test(chunk.toString()))
    server = spawn(
      "node --env-file-if-exists=../../.env --watch-path=dist dist/main.js",
      {
        stdio: "inherit",
        shell: true,
      },
    );
});
