import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { GiftcodeModule } from "../giftcode/giftcode.module";
import { FeedbackModule } from "../feedback/feedback.module";
import { AdminFeedbackController } from "./admin-feedback.controller";
import { SupportModule } from "../support/support.module";
import { AdminSupportController } from "./admin-support.controller";
import { AnalyticsService } from "../analytics/analytics.service";
import { AdminAnalyticsController } from "./admin-analytics.controller";
import { AdminObservationsController } from "./admin-observations.controller";
import { AdminObservationsService } from "./admin-observations.service";
import { AdminAuthController, AdminController } from "./admin.controller";
import { AdminAuthService } from "./admin-auth.service";
import { AdminService } from "./admin.service";
import { AdminGuard } from "./admin-rbac";
import { ModerationService } from "./moderation.service";
import { AdminEventSchedulesService } from "./admin-event-schedules.service";
import { AdminOpsController } from "./admin-ops.controller";
import { AdminOpsService } from "./admin-ops.service";
import { AdminWorkerQueuesController } from "./admin-worker-queues.controller";
import { AdminWorkerQueuesService } from "./admin-worker-queues.service";

@Module({
  imports: [AuthModule, GiftcodeModule, FeedbackModule, SupportModule],
  controllers: [
    AdminAuthController,
    AdminController,
    AdminAnalyticsController,
    AdminObservationsController,
    AdminOpsController,
    AdminWorkerQueuesController,
    AdminFeedbackController,
    AdminSupportController,
  ],
  providers: [
    AdminAuthService,
    AdminService,
    ModerationService,
    AdminGuard,
    AnalyticsService,
    AdminObservationsService,
    AdminEventSchedulesService,
    AdminOpsService,
    AdminWorkerQueuesService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
  exports: [ModerationService],
})
export class AdminModule {}
