import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { GiftcodeController } from "./giftcode.controller";
import { GiftcodeService } from "./giftcode.service";

@Module({
  imports: [AuthModule],
  controllers: [GiftcodeController],
  providers: [
    GiftcodeService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
  exports: [GiftcodeService],
})
export class GiftcodeModule {}
