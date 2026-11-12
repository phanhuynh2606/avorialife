import { Global, Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { GameConfigController } from "./game-config.controller";
import { GameConfigService } from "./game-config.service";

// Global: mọi module gameplay inject GameConfigService mà không cần import lại
@Global()
@Module({
  imports: [AuthModule],
  controllers: [GameConfigController],
  providers: [
    GameConfigService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
  exports: [GameConfigService],
})
export class GameConfigModule {}
