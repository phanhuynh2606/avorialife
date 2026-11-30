import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { GiftcodeModule } from "../giftcode/giftcode.module";
import { AnalyticsService } from "../analytics/analytics.service";
import { AdminAnalyticsController } from "./admin-analytics.controller";
import { AdminAuthController, AdminController } from "./admin.controller";
import { AdminAuthService } from "./admin-auth.service";
import { AdminService } from "./admin.service";
import { AdminGuard } from "./admin-rbac";
import { ModerationService } from "./moderation.service";

@Module({
  imports: [AuthModule, GiftcodeModule],
  controllers: [AdminAuthController, AdminController, AdminAnalyticsController],
  providers: [
    AdminAuthService,
    AdminService,
    ModerationService,
    AdminGuard,
    AnalyticsService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
  exports: [ModerationService],
})
export class AdminModule {}
