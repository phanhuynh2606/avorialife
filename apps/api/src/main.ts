import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { LedgerExceptionFilter } from "./common/filters/ledger-exception.filter";
import { DomainExceptionFilter } from "./common/filters/domain-exception.filter";
import { ResponseInterceptor } from "./common/response.interceptor";

// Thiếu secret thì code rơi về chuỗi "dev-insecure-..." công khai: chặn ngay khi chạy production
function assertSecrets() {
  if (process.env["NODE_ENV"] !== "production") return;
  const missing = ["JWT_REFRESH_SECRET", "ADMIN_JWT_SECRET"].filter(
    (k) => !process.env[k],
  );
  if (!process.env["JWT_ACCESS_SECRET"] && !process.env["JWT_SECRET"])
    missing.push("JWT_ACCESS_SECRET");
  if (missing.length)
    throw new Error(`Thiếu biến môi trường: ${missing.join(", ")}`);
}

async function bootstrap() {
  assertSecrets();
  const app = await NestFactory.create(AppModule);
  app.enableCors({ exposedHeaders: ["X-Server-Time"] });
  // Cả response lỗi cũng mang giờ server để client hiệu chỉnh đồng hồ đếm ngược
  app.use(
    (
      _req: unknown,
      res: { setHeader(k: string, v: string): void },
      next: () => void,
    ) => {
      res.setHeader("X-Server-Time", new Date().toISOString());
      next();
    },
  );
  app.useGlobalFilters(
    new LedgerExceptionFilter(),
    new DomainExceptionFilter(),
  );
  app.useGlobalInterceptors(new ResponseInterceptor());
  const port = process.env["API_PORT"] || 4000;
  await app.listen(port);
  console.log(`[Avoria API] Server running on port ${port}`);
}

bootstrap().catch((err) => {
  console.error("[Avoria API] Startup error:", err);
  process.exit(1);
});
