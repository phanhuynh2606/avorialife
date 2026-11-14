import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { QuestModule } from "../quest/quest.module";
import { ShopController } from "./shop.controller";
import { ShopService } from "./shop.service";
import { LivestockModule } from "../livestock/livestock.module";
import { FarmNpcController } from "./farm-npc.controller";

@Module({
  imports: [AuthModule, QuestModule, LivestockModule],
  controllers: [ShopController, FarmNpcController],
  providers: [
    ShopService,
    {
      provide: PrismaClient,
      useFactory: () => getDatabaseClient(),
    },
  ],
  exports: [ShopService],
})
export class ShopModule {}
