import "./sentry";
import "reflect-metadata";
import cookieParser from "cookie-parser";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { LedgerExceptionFilter } from "./common/filters/ledger-exception.filter";
import { DomainExceptionFilter } from "./common/filters/domain-exception.filter";
import { SentryExceptionFilter } from "./common/filters/sentry-exception.filter";
import { configureRequestBody } from "./common/request-body";
import { ResponseInterceptor } from "./common/response.interceptor";
import { requestContext } from "./common/request-context";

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
  app.enableShutdownHooks();
  // Cookie refresh (ADR-043) cần credentials, mà credentials thì không dùng được origin "*": liệt kê web + admin
  app.enableCors({
    origin: (
      process.env["WEB_ORIGINS"] ||
      "http://localhost:3000,http://localhost:3001"
    ).split(","),
    credentials: true,
    exposedHeaders: ["X-Server-Time", "X-Request-Id"],
  });
  // API chạy sau Traefik (Dokploy): lấy IP thật từ X-Forwarded-For để khóa đăng nhập sai theo IP
  app.getHttpAdapter().getInstance().set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 1));
  app.use(requestContext);
  app.use(cookieParser());
  configureRequestBody(app);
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
  // Filter bắt mọi lỗi phải khai báo trước để 2 filter riêng phía sau được ưu tiên
  app.useGlobalFilters(
    new SentryExceptionFilter(app.getHttpAdapter()),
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
