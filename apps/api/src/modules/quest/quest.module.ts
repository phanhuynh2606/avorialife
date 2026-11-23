import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { QuestController } from "./quest.controller";
import { MinigamePlayedWorker } from "./minigame-played.worker";
import { QuestService } from "./quest.service";

@Module({
  imports: [AuthModule],
  controllers: [QuestController],
  providers: [
    QuestService,
    MinigamePlayedWorker,
    {
      provide: PrismaClient,
      useFactory: () => getDatabaseClient(),
    },
  ],
  // Farming/Shop import để ghi tiến độ nhiệm vụ sau mỗi hành động
  exports: [QuestService],
})
export class QuestModule {}
