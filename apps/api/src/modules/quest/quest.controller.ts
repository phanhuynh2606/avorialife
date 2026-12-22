import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import {
  QuestClaimRequest,
  QuestClaimRequestSchema,
  ApiRoutes,
} from "@avoria/contracts";
import { QuestService } from "./quest.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";

@Controller(ApiRoutes.QUESTS.BASE)
@UseGuards(JwtAuthGuard)
export class QuestController {
  constructor(private readonly questService: QuestService) {}

  // Danh sách nhiệm vụ tân thủ, nhiệm vụ ngày và mốc khai hoang kèm tiến độ
  @Get(ApiRoutes.QUESTS.CAREERS)
  careers(@CurrentUser() user: JwtPayload) {
    return this.questService.careers(user.playerId);
  }

  @Get()
  public async list(@CurrentUser() user: JwtPayload) {
    return await this.questService.list(user.playerId);
  }

  // Nhận thưởng 1 nhiệm vụ đã hoàn thành (kể cả trả nhiệm vụ cốt truyện)
  @Post(ApiRoutes.QUESTS.CLAIM)
  public async claim(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(QuestClaimRequestSchema))
    body: QuestClaimRequest,
  ) {
    return await this.questService.claim(user.playerId, body.questCode);
  }

  // Đổi 1 nhiệm vụ ngày (miễn phí, dailyRerollsPerDay lần/ngày)
  @Post(ApiRoutes.QUESTS.REROLL)
  public async reroll(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(QuestClaimRequestSchema))
    body: QuestClaimRequest,
  ) {
    return await this.questService.reroll(user.playerId, body.questCode);
  }

  // Nhận nhiệm vụ cốt truyện kế tiếp; trả nhiệm vụ (giao đồ + thưởng) đi qua claim
  @Post(ApiRoutes.QUESTS.STORY_ACCEPT)
  public async acceptStory(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(QuestClaimRequestSchema))
    body: QuestClaimRequest,
  ) {
    return await this.questService.acceptStory(user.playerId, body.questCode);
  }

  // Nhiệm vụ tuần + Chuyên Cần (PD-24); xem cũng là lúc tự dùng Phiếu Nghỉ cho ngày đã lỡ
  @Get(ApiRoutes.QUESTS.WEEKLY)
  public async weekly(@CurrentUser() user: JwtPayload) {
    return this.questService.weekly(user.playerId);
  }

  @Post(ApiRoutes.QUESTS.WEEKLY_CLAIM)
  public async claimWeekly(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(QuestClaimRequestSchema))
    body: QuestClaimRequest,
  ) {
    return this.questService.claimWeekly(user.playerId, body.questCode);
  }
}
