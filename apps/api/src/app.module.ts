import { Module } from "@nestjs/common";
import { HealthController } from "./health/health.controller";
import { AuthModule } from "./modules/auth/auth.module";
import { CharacterModule } from "./modules/character/character.module";

@Module({
  imports: [AuthModule, CharacterModule],
  controllers: [HealthController],
})
export class AppModule {}
