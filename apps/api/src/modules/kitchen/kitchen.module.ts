import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { KitchenController } from "./kitchen.controller";
import { KitchenService } from "./kitchen.service";

@Module({
  imports: [AuthModule],
  controllers: [KitchenController],
  providers: [
    KitchenService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class KitchenModule {}
