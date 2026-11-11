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
})
export class FarmingModule {}
