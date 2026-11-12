import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { QuestModule } from "../quest/quest.module";
import { FarmingController } from "./farming.controller";
import { PrismaFarmingRepository } from "./repositories/prisma-farming.repository";

@Module({
  imports: [QuestModule],
  controllers: [FarmingController],
  providers: [
    PrismaFarmingRepository,
    {
      provide: PrismaClient,
      useFactory: () => getDatabaseClient(),
    },
  ],
  // Social dùng lại luật chăm sóc đất cho giúp vườn bạn
  exports: [PrismaFarmingRepository],
})
export class FarmingModule {}
