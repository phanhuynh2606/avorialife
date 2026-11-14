import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { QuestModule } from "../quest/quest.module";
import { LivestockController } from "./livestock.controller";
import { LivestockService } from "./livestock.service";

@Module({
  imports: [AuthModule, QuestModule],
  controllers: [LivestockController],
  providers: [
    LivestockService,
    // Dùng chung 1 PrismaClient toàn app như các module khác
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
  exports: [LivestockService],
})
export class LivestockModule {}
