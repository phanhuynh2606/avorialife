import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { LivestockController } from "./livestock.controller";
import { LivestockService } from "./livestock.service";

@Module({
  imports: [AuthModule],
  controllers: [LivestockController],
  providers: [
    LivestockService,
    // Dùng chung 1 PrismaClient toàn app như các module khác
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class LivestockModule {}
