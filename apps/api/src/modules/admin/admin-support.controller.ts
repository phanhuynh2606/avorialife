import { createHash } from "node:crypto";
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import {
  ADMIN_SUPPORT,
  AdminSupportListQuerySchema,
  SupportAdminUpdateSchema,
  SupportCompensateSchema,
  type AdminSupportListQuery,
  type AdminSupportTicket,
  type SupportCompensatePreview,
  type SupportAdminUpdate,
  type SupportCompensate,
} from "@avoria/contracts";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { SupportService } from "../support/support.service";
import { AdminService } from "./admin.service";
import { AdminAction, AdminGuard, type AdminPayload } from "./admin-rbac";
import { CurrentAdmin } from "./audit";

@Controller("admin/v1")
@UseGuards(AdminGuard)
export class AdminSupportController {
  constructor(
    private readonly support: SupportService,
    private readonly admin: AdminService,
  ) {}

  @Get(ADMIN_SUPPORT)
  @AdminAction("reports.read")
  list(@Query(new ZodValidationPipe(AdminSupportListQuerySchema)) q: AdminSupportListQuery) {
    return this.support.adminList(q);
  }

  @Get(`${ADMIN_SUPPORT}/:id`)
  @AdminAction("reports.read")
  detail(@Param("id", ParseUUIDPipe) id: string) {
    return this.support.adminDetail(id);
  }

  @Patch(`${ADMIN_SUPPORT}/:id`)
  @AdminAction("reports.resolve")
  update(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(SupportAdminUpdateSchema)) input: SupportAdminUpdate,
  ) {
    return this.support.adminUpdate(admin, id, input);
  }

  // Đền bù là cộng tài sản nên cùng quyền với cộng/trừ tài sản người chơi (chỉ OWNER)
  @Post(`${ADMIN_SUPPORT}/:id/compensate`)
  @AdminAction("players.adjust")
  async compensate(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(SupportCompensateSchema)) input: SupportCompensate,
  ): Promise<SupportCompensatePreview | AdminSupportTicket> {
    const { confirmToken, ...body } = input;
    // Token gắn đúng phiếu + nội dung: đổi Xu/vật phẩm/lý do sau bước 1 là phải xem trước lại
    const bodyHash = createHash("sha256").update(JSON.stringify({ ticket: id, ...body })).digest("hex");
    const items = await this.admin.resolveItems(body.items);
    if (!confirmToken) {
      const target = await this.support.compensationTarget(id);
      return {
        preview: {
          ...target,
          xu: body.xu,
          items: items.map((i) => ({ code: i.code, name: i.name, quantity: i.quantity })),
          reason: body.reason,
        },
        confirmToken: await this.admin.issueConfirmToken(admin, bodyHash),
      };
    }
    const release = await this.admin.consumeConfirmToken(admin, bodyHash, confirmToken);
    try {
      return await this.support.compensate(admin, id, { xu: body.xu, items }, body.reason);
    } catch (error) {
      await release();
      throw error;
    }
  }
}
