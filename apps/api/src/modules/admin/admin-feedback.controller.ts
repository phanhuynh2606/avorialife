import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from "@nestjs/common";
import { ADMIN_FEEDBACK, FeedbackAdminUpdateSchema, type FeedbackAdminUpdate } from "@avoria/contracts";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { FeedbackService } from "../feedback/feedback.service";
import { AdminAction, AdminGuard, type AdminPayload } from "./admin-rbac";
import { CurrentAdmin } from "./audit";

@Controller("admin/v1")
@UseGuards(AdminGuard)
export class AdminFeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get(ADMIN_FEEDBACK)
  @AdminAction("reports.read")
  list(@Query("status") status?: string) {
    return this.feedback.adminList(status || undefined);
  }

  @Patch(`${ADMIN_FEEDBACK}/:id`)
  @AdminAction("reports.resolve")
  update(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(FeedbackAdminUpdateSchema)) input: FeedbackAdminUpdate,
  ) {
    return this.feedback.adminUpdate(admin, id, input);
  }
}
