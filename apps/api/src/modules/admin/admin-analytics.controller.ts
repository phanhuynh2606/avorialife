import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import {
  ADMIN_ANALYTICS_OVERVIEW,
  AdminAnalyticsQuerySchema,
  type AdminAnalyticsQuery,
} from "@avoria/contracts";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { AnalyticsService } from "../analytics/analytics.service";
import { AdminAction, AdminGuard } from "./admin-rbac";

@Controller(["admin/v1", "admin"])
@UseGuards(AdminGuard)
export class AdminAnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get(ADMIN_ANALYTICS_OVERVIEW)
  @AdminAction("analytics.read")
  public overview(
    @Query(new ZodValidationPipe(AdminAnalyticsQuerySchema))
    query: AdminAnalyticsQuery,
  ) {
    return this.analytics.overview(query.days);
  }
}
