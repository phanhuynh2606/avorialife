import { Body, Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
import {
  ADMIN_OPS,
  OpsQueueJobIdSchema,
  OpsReasonSchema,
} from "@avoria/contracts";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { AdminAction, AdminGuard, type AdminPayload } from "./admin-rbac";
import { AdminWorkerQueuesService } from "./admin-worker-queues.service";
import { CurrentAdmin } from "./audit";

@Controller(`admin/v1/${ADMIN_OPS.QUEUES}`)
@UseGuards(AdminGuard)
export class AdminWorkerQueuesController {
  constructor(private readonly queues: AdminWorkerQueuesService) {}

  @Get()
  @AdminAction("ops.manage")
  list() {
    return this.queues.list();
  }

  @Post(":queue/jobs/:id/retry")
  @AdminAction("ops.manage")
  retry(
    @CurrentAdmin() admin: AdminPayload,
    @Param("queue") queue: string,
    @Param("id", new ZodValidationPipe(OpsQueueJobIdSchema)) id: string,
    @Body(new ZodValidationPipe(OpsReasonSchema)) input: { reason: string },
  ) {
    return this.queues.retry(admin, queue, id, input.reason);
  }
}
