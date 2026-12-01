import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { LivestockModule } from "../livestock/livestock.module";
import { MarriageController } from "./marriage.controller";
import { MarriageService } from "./marriage.service";

@Module({
  imports: [AuthModule, LivestockModule],
  controllers: [MarriageController],
  providers: [
    MarriageService,
    { provide: PrismaClient, useFactory: getDatabaseClient },
  ],
})
export class MarriageModule {}
