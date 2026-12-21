import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import {
  AchievementClaimSchema,
  AchievementListSchema,
  ActiveTitle,
  ActiveTitleSchema,
  ApiRoutes,
  SpinStatusSchema,
  SpinResultSchema,
} from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { RetentionService } from "./retention.service";

// Quà đăng nhập, hồi hương, sổ sưu tập, danh hiệu (PD-26/27/29). Nhận quà đăng nhập idempotent theo ngày nên không cần Idempotency-Key
@Controller()
@UseGuards(JwtAuthGuard)
export class RetentionController {
  constructor(private readonly retention: RetentionService) {}

  // Client gọi khi mở game: cập nhật lần hoạt động cuối, gửi thư hồi hương nếu đủ điều kiện
  @Get(ApiRoutes.RETENTION.STATUS)
  public async status(@CurrentUser() u: JwtPayload) {
    return this.retention.status(u.playerId);
  }

  @Post(ApiRoutes.RETENTION.LOGIN_CLAIM)
  public async claim(@CurrentUser() u: JwtPayload) {
    return this.retention.claimLogin(u.playerId);
  }

  @Get(ApiRoutes.RETENTION.COLLECTION)
  public async collection(@CurrentUser() u: JwtPayload) {
    return this.retention.collection(u.playerId);
  }

  @Get(ApiRoutes.RETENTION.SPIN)
  public async spinStatus(@CurrentUser() u: JwtPayload) {
    return SpinStatusSchema.parse(await this.retention.spinStatus(u.playerId));
  }

  @Post(ApiRoutes.RETENTION.SPIN)
  public async spin(@CurrentUser() u: JwtPayload) {
    return SpinResultSchema.parse(await this.retention.spin(u.playerId));
  }

  @Get(ApiRoutes.RETENTION.ACHIEVEMENTS)
  public async achievements(@CurrentUser() u: JwtPayload) {
    return AchievementListSchema.parse(
      await this.retention.achievements(u.playerId),
    );
  }

  @Post(ApiRoutes.RETENTION.ACHIEVEMENTS)
  public async claimAchievement(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(AchievementClaimSchema)) body: { code: string },
  ) {
    return AchievementListSchema.parse(
      await this.retention.claimAchievement(u.playerId, body.code),
    );
  }

  @Get(ApiRoutes.RETENTION.TITLES)
  public async titles(@CurrentUser() u: JwtPayload) {
    return this.retention.titles(u.playerId);
  }

  @Post(ApiRoutes.RETENTION.TITLE_ACTIVE)
  public async setTitle(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(ActiveTitleSchema)) b: ActiveTitle,
  ) {
    return this.retention.setActiveTitle(u.playerId, b.code);
  }
}
