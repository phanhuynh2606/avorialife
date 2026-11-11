import { Module } from "@nestjs/common";
import { HealthController } from "./health/health.controller";
import { AuthModule } from "./modules/auth/auth.module";
import { CharacterModule } from "./modules/character/character.module";
import { FarmingModule } from "./modules/farming/farming.module";
import { ShopModule } from "./modules/shop/shop.module";

@Module({
  imports: [AuthModule, CharacterModule, FarmingModule, ShopModule],
  controllers: [HealthController],
})
export class AppModule {}
