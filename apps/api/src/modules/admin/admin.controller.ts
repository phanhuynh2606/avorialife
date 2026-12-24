import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ClientIp } from "../../common/client-ip";
import {
  ADMIN_PRESENCE_HISTORY,
  AdminAdjustRequest,
  AdminAdjustRequestSchema,
  AdminBannedWordRequest,
  AdminBannedWordSchema,
  AdminGiftcodeCreate,
  AdminGiftcodeCreateSchema,
  AdminLoginRequest,
  AdminLoginRequestSchema,
  AdminModerateRequest,
  AdminModerateRequestSchema,
  AdminPublishRequest,
  AdminPublishRequestSchema,
  AdminReportsQuery,
  AdminReportsQuerySchema,
  AdminResolveReportRequest,
  AdminResolveReportSchema,
  AdminResetPasswordRequest,
  AdminResetPasswordRequestSchema,
} from "@avoria/contracts";
import { z } from "zod";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { AdminAuthService, adminTotpRequired } from "./admin-auth.service";
import { AdminService } from "./admin.service";
import { AdminAction, AdminGuard, AdminPayload } from "./admin-rbac";
import { CurrentAdmin } from "./audit";

const ReasonSchema = z.object({ reason: z.string().trim().min(5).max(500) });
const PayloadSchema = z.object({ payload: z.unknown() });

@Controller("admin/v1/auth")
export class AdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}

  @Post("login")
  public async login(
    @Body(new ZodValidationPipe(AdminLoginRequestSchema))
    body: AdminLoginRequest,
    @ClientIp() ip: string,
  ) {
    return this.auth.login(body.email, body.password, body.totp, ip);
  }

  // Công khai: trang đăng nhập cần biết có hiện ô mã TOTP không
  @Get("config")
  public config() {
    return { totpRequired: adminTotpRequired() };
  }
}

// Mọi route dưới đây qua AdminGuard: token Admin riêng + quyền theo action
@Controller("admin/v1")
@UseGuards(AdminGuard)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get("rbac")
  @AdminAction("config.read")
  public async rbac() {
    return this.admin.rbac();
  }

  @Get("live")
  @AdminAction("config.read")
  public async live() {
    return this.admin.live();
  }

  @Get(ADMIN_PRESENCE_HISTORY)
  @AdminAction("config.read")
  public presenceHistory() {
    return this.admin.presenceHistory();
  }

  @Get("players")
  @AdminAction("players.read")
  public async players(@Query("q") q = "", @Query("skip") skip = "0") {
    return this.admin.searchPlayers(q, Number(skip) || 0);
  }

  @Get("players/:id")
  @AdminAction("players.read")
  public async player(
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<unknown> {
    return this.admin.playerDetail(id);
  }

  @Get("players/:id/ledger")
  @AdminAction("players.read")
  public async ledger(
    @Param("id", ParseUUIDPipe) id: string,
    @Query("cursor") cursor?: string,
  ) {
    return this.admin.playerLedger(id, cursor);
  }

  @Post("players/:id/adjust")
  @AdminAction("players.adjust")
  public async adjust(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(AdminAdjustRequestSchema))
    body: AdminAdjustRequest,
  ) {
    return this.admin.adjust(admin, id, body);
  }

  @Post("players/:id/moderate")
  @AdminAction("players.moderate")
  public async moderate(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(AdminModerateRequestSchema))
    body: AdminModerateRequest,
  ) {
    return this.admin.moderate(admin, id, body);
  }

  @Post("players/:id/reset-password")
  @AdminAction("players.reset_password")
  @Header("Cache-Control", "no-store")
  public async resetPassword(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(AdminResetPasswordRequestSchema))
    body: AdminResetPasswordRequest,
  ) {
    return this.admin.resetPassword(admin, id, body);
  }

  @Get("config")
  @AdminAction("config.read")
  public async config() {
    return this.admin.configOverview();
  }

  @Get("config/wiki-markdown")
  @AdminAction("config.read")
  public async configWikiMarkdown() {
    return this.admin.configWikiMarkdown();
  }

  @Get("config/:domain/code")
  @AdminAction("config.read")
  public async code(@Param("domain") domain: string) {
    return this.admin.configCode(domain);
  }

  @Get("config/:domain/versions")
  @AdminAction("config.read")
  public async versions(@Param("domain") domain: string) {
    return this.admin.configVersions(domain);
  }

  @Get("config/:domain/versions/:version")
  @AdminAction("config.read")
  public async version(
    @Param("domain") domain: string,
    @Param("version", ParseIntPipe) version: number,
  ) {
    return this.admin.configVersion(domain, version);
  }

  @Post("config/:domain/validate")
  @AdminAction("config.read")
  public async validate(
    @Param("domain") domain: string,
    @Body(new ZodValidationPipe(PayloadSchema))
    body: { payload: unknown },
  ) {
    return this.admin.validateConfig(domain, body.payload);
  }

  // Rollback = publish lại payload của bản cũ (lấy từ versions/:version)
  @Post("config/:domain/publish")
  @AdminAction("config.publish")
  public async publish(
    @CurrentAdmin() admin: AdminPayload,
    @Param("domain") domain: string,
    @Body(new ZodValidationPipe(AdminPublishRequestSchema))
    body: AdminPublishRequest,
  ) {
    return this.admin.publishConfig(
      admin,
      domain,
      body.payload,
      body.totp,
      body.reason,
    );
  }

  @Get("giftcodes/redemptions")
  @AdminAction("giftcodes.manage")
  public async giftcodeRedemptions() {
    return this.admin.recentRedemptions();
  }

  // Danh sách vật phẩm cho ô chọn quà khi tạo giftcode (server chỉ nhận mã có trong item_definitions)
  @Get("items")
  @AdminAction("giftcodes.manage")
  public async items(): Promise<unknown> {
    return this.admin.listItemDefinitions();
  }

  @Get("giftcodes")
  @AdminAction("giftcodes.manage")
  public async giftcodes(): Promise<unknown> {
    return this.admin.listGiftcodes();
  }

  @Post("giftcodes")
  @AdminAction("giftcodes.manage")
  public async createGiftcode(
    @CurrentAdmin() admin: AdminPayload,
    @Body(new ZodValidationPipe(AdminGiftcodeCreateSchema))
    body: AdminGiftcodeCreate,
  ): Promise<unknown> {
    return this.admin.createGiftcode(admin, body);
  }

  @Post("giftcodes/:id/disable")
  @AdminAction("giftcodes.manage")
  public async disableGiftcode(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ReasonSchema)) body: { reason: string },
  ): Promise<unknown> {
    return this.admin.setGiftcodeDisabled(admin, id, true, body.reason);
  }

  // Bật lại mã lỡ tắt nhầm: không phải tạo mã mới và đăng lại cho cộng đồng
  @Post("giftcodes/:id/enable")
  @AdminAction("giftcodes.manage")
  public async enableGiftcode(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ReasonSchema)) body: { reason: string },
  ): Promise<unknown> {
    return this.admin.setGiftcodeDisabled(admin, id, false, body.reason);
  }

  @Get("audit")
  @AdminAction("audit.read")
  public async audit(@Query("cursor") cursor?: string): Promise<unknown> {
    return this.admin.auditLogs(cursor);
  }

  @Get("reports")
  @AdminAction("reports.read")
  public async reports(
    @Query(new ZodValidationPipe(AdminReportsQuerySchema))
    query: AdminReportsQuery,
  ): Promise<unknown> {
    return this.admin.listReports(query);
  }

  @Post("reports/:id/resolve")
  @AdminAction("reports.resolve")
  public async resolveReport(
    @CurrentAdmin() admin: AdminPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(AdminResolveReportSchema))
    body: AdminResolveReportRequest,
  ): Promise<unknown> {
    return this.admin.resolveReport(admin, id, body);
  }

  @Get("chat/banned-words")
  @AdminAction("chat.banned_words")
  public async bannedWords(): Promise<unknown> {
    return this.admin.listBannedWords();
  }

  @Post("chat/banned-words")
  @AdminAction("chat.banned_words")
  public async addBannedWord(
    @CurrentAdmin() admin: AdminPayload,
    @Body(new ZodValidationPipe(AdminBannedWordSchema))
    body: AdminBannedWordRequest,
  ): Promise<unknown> {
    return this.admin.addBannedWord(admin, body);
  }

  @Delete("chat/banned-words/:word")
  @AdminAction("chat.banned_words")
  public async deleteBannedWord(
    @CurrentAdmin() admin: AdminPayload,
    @Param("word") word: string,
    @Body(new ZodValidationPipe(ReasonSchema)) body: { reason: string },
  ): Promise<unknown> {
    return this.admin.deleteBannedWord(admin, word, body.reason);
  }
}
