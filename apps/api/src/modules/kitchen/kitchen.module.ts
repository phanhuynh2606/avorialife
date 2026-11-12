import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { QuestModule } from "../quest/quest.module";
import { KitchenController } from "./kitchen.controller";
import { KitchenService } from "./kitchen.service";

@Module({
  imports: [AuthModule, QuestModule],
  controllers: [KitchenController],
  providers: [
    KitchenService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class KitchenModule {}
