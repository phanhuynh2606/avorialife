// Dựng đồ thị DI của API (không mở cổng) để bắt lỗi Nest chỉ lộ ra khi khởi động, ví dụ `import type` làm mất kiểu inject.
const path = require("node:path");
const api = path.resolve(__dirname, "../apps/api");
require(require.resolve("reflect-metadata", { paths: [api] }));
const { NestFactory } = require(require.resolve("@nestjs/core", { paths: [api] }));
const { AppModule } = require(path.join(api, "dist/app.module.js"));
NestFactory.createApplicationContext(AppModule, { logger: ["error"], abortOnError: false })
  .then(async (app) => { await app.close(); console.log("API DI OK"); process.exit(0); })
  .catch((e) => { console.error(e); process.exit(1); });
