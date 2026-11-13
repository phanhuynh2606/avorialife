import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { QuestModule } from "../quest/quest.module";
import { MarketController } from "./market.controller";
import { MarketService } from "./market.service";

@Module({
  imports: [AuthModule, QuestModule],
  controllers: [MarketController],
  providers: [
    MarketService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class MarketModule {}
