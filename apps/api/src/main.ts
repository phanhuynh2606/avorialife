import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors();
  const port = process.env["API_PORT"] || 4000;
  await app.listen(port);
  console.log(`[Avoria API] Server running on port ${port}`);
}

bootstrap().catch((err) => {
  console.error("[Avoria API] Startup error:", err);
  process.exit(1);
});
