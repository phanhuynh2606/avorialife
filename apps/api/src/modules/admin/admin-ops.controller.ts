import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ADMIN_OPS,
  EventScheduleIdSchema,
  OpsAnnouncementWriteSchema,
  OpsBroadcastWriteSchema,
  OpsMaintenanceWriteSchema,
  OpsReasonSchema,
  OpsEventTemplatesQuery,
  OpsScheduleEventSchema,
  type OpsAnnouncementWrite,
  type OpsBroadcastWrite,
  type OpsMaintenanceWrite,
} from "@avoria/contracts";
import { EventComponentsSchema } from "@avoria/game-config";
import type { EventSchedule, MailBroadcast } from "@avoria/database";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import {
  AdminEventSchedulesService,
  EventCreateSchema,
  EventEditSchema,
} from "./admin-event-schedules.service";
import { AdminOpsService } from "./admin-ops.service";
import { AdminAction, AdminGuard, type AdminPayload } from "./admin-rbac";
import { CurrentAdmin } from "./audit";

const idPipe = new ZodValidationPipe(EventScheduleIdSchema);
const reasonPipe = new ZodValidationPipe(OpsReasonSchema);
const announcementPipe = new ZodValidationPipe(OpsAnnouncementWriteSchema);
const maintenancePipe = new ZodValidationPipe(OpsMaintenanceWriteSchema);

@Controller("admin/v1")
@UseGuards(AdminGuard)
export class AdminOpsController {
  constructor(
    private readonly events: AdminEventSchedulesService,
    private readonly ops: AdminOpsService,
  ) {}

  @Get(ADMIN_OPS.EVENTS)
  @AdminAction("ops.manage")
  listEvents(): Promise<EventSchedule[]> {
    return this.events.list();
  }

  @Get(ADMIN_OPS.EVENT_TEMPLATES)
  @AdminAction("ops.manage")
  templates(
    @Query(new ZodValidationPipe(OpsEventTemplatesQuery))
    query: ReturnType<typeof OpsEventTemplatesQuery.parse>,
  ) {
    return this.events.templates(
      query.startsAt ? new Date(query.startsAt) : new Date(),
    );
  }

  @Post(ADMIN_OPS.EVENTS)
  @AdminAction("ops.manage")
  createEvent(
    @CurrentAdmin() admin: AdminPayload,
    @Body(new ZodValidationPipe(EventCreateSchema))
    input: ReturnType<typeof EventCreateSchema.parse>,
  ): Promise<EventSchedule> {
    return this.events.create(admin, input);
  }

  @Patch(`${ADMIN_OPS.EVENTS}/:id`)
  @AdminAction("ops.manage")
  editEvent(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", idPipe) id: string,
    @Body(new ZodValidationPipe(EventEditSchema))
    input: ReturnType<typeof EventEditSchema.parse>,
  ): Promise<EventSchedule> {
    return this.events.edit(admin, id, input);
  }

  @Post(`${ADMIN_OPS.EVENTS}/:id/schedule`)
  @AdminAction("ops.manage")
  scheduleEvent(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", idPipe) id: string,
    @Body(new ZodValidationPipe(OpsScheduleEventSchema))
    input: ReturnType<typeof OpsScheduleEventSchema.parse>,
  ): Promise<EventSchedule> {
    return this.events.schedule(
      admin,
      id,
      input.reason,
      new Date(input.updatedAt),
    );
  }

  @Post(`${ADMIN_OPS.EVENTS}/:id/toggle`)
  @AdminAction("ops.manage")
  toggleEvent(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", idPipe) id: string,
    @Body(
      new ZodValidationPipe(
        OpsReasonSchema.extend({ enabledComponents: EventComponentsSchema }),
      ),
    )
    input: {
      reason: string;
      enabledComponents: ReturnType<typeof EventComponentsSchema.parse>;
    },
  ): Promise<EventSchedule> {
    return this.events.toggle(admin, id, input.reason, input.enabledComponents);
  }

  @Get(ADMIN_OPS.ANNOUNCEMENTS)
  @AdminAction("ops.manage")
  listAnnouncements() {
    return this.ops.announcements();
  }

  @Post(ADMIN_OPS.ANNOUNCEMENTS)
  @AdminAction("ops.manage")
  createAnnouncement(
    @CurrentAdmin() admin: AdminPayload,
    @Body(announcementPipe) input: OpsAnnouncementWrite,
  ) {
    return this.ops.saveAnnouncement(admin, input);
  }

  @Patch(`${ADMIN_OPS.ANNOUNCEMENTS}/:id`)
  @AdminAction("ops.manage")
  editAnnouncement(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", idPipe) id: string,
    @Body(announcementPipe) input: OpsAnnouncementWrite,
  ) {
    return this.ops.saveAnnouncement(admin, input, id);
  }

  @Get(ADMIN_OPS.MAINTENANCE)
  @AdminAction("ops.manage")
  listMaintenance() {
    return this.ops.maintenance();
  }

  @Post(ADMIN_OPS.MAINTENANCE)
  @AdminAction("ops.manage")
  createMaintenance(
    @CurrentAdmin() admin: AdminPayload,
    @Body(maintenancePipe) input: OpsMaintenanceWrite,
  ) {
    return this.ops.createMaintenance(admin, input);
  }

  @Patch(`${ADMIN_OPS.MAINTENANCE}/:id`)
  @AdminAction("ops.manage")
  editMaintenance(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", idPipe) id: string,
    @Body(maintenancePipe) input: OpsMaintenanceWrite,
  ) {
    return this.ops.editMaintenance(admin, id, input);
  }

  @Post(`${ADMIN_OPS.MAINTENANCE}/:id/cancel`)
  @AdminAction("ops.manage")
  cancelMaintenance(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", idPipe) id: string,
    @Body(reasonPipe) input: { reason: string },
  ) {
    return this.ops.cancelMaintenance(admin, id, input.reason);
  }

  @Get(ADMIN_OPS.BROADCASTS)
  @AdminAction("ops.broadcast")
  listBroadcasts(): Promise<MailBroadcast[]> {
    return this.ops.broadcasts();
  }

  @Post(ADMIN_OPS.BROADCASTS)
  @AdminAction("ops.broadcast")
  createBroadcast(
    @CurrentAdmin() admin: AdminPayload,
    @Body(new ZodValidationPipe(OpsBroadcastWriteSchema))
    input: OpsBroadcastWrite,
  ): Promise<MailBroadcast> {
    return this.ops.createBroadcast(admin, input);
  }
}
