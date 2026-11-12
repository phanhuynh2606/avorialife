import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { QuestModule } from "../quest/quest.module";
import { OrdersController } from "./orders.controller";
import { OrdersService } from "./orders.service";

@Module({
  imports: [AuthModule, QuestModule],
  controllers: [OrdersController],
  providers: [
    OrdersService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class OrdersModule {}
