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
  @Get()
  public async list(@CurrentUser() user: JwtPayload) {
    return { success: true, data: await this.questService.list(user.playerId) };
  }

  // Nhận thưởng Xu của 1 nhiệm vụ đã hoàn thành
  @Post(ApiRoutes.QUESTS.CLAIM)
  public async claim(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(QuestClaimRequestSchema))
    body: QuestClaimRequest,
  ) {
    return {
      success: true,
      data: await this.questService.claim(user.playerId, body.questCode),
    };
  }
}
