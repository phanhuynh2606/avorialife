import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { FarmingController } from "./farming.controller";
import { FarmingService } from "./farming.service";
import { PrismaFarmingRepository } from "./repositories/prisma-farming.repository";

@Module({
  controllers: [FarmingController],
  providers: [
    PrismaFarmingRepository,
    FarmingService,
    {
      provide: PrismaClient,
      useFactory: () => getDatabaseClient(),
    },
  ],
  exports: [FarmingService],
})
export class FarmingModule {}
