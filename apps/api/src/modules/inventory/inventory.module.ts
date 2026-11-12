import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { QuestModule } from "../quest/quest.module";
import { InventoryController } from "./inventory.controller";
import { InventoryService } from "./inventory.service";

@Module({
  imports: [AuthModule, QuestModule],
  controllers: [InventoryController],
  providers: [
    InventoryService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class InventoryModule {}
