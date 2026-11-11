import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { LedgerExceptionFilter } from "./common/filters/ledger-exception.filter";
import { DomainExceptionFilter } from "./common/filters/domain-exception.filter";
import { ResponseInterceptor } from "./common/response.interceptor";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors();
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
