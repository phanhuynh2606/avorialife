import { Body, Controller, Post, UseGuards } from "@nestjs/common";
import {
  ApiRoutes,
  CreateChatReportRequest,
  CreateChatReportSchema,
} from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { ChatService } from "./chat.service";

@Controller(ApiRoutes.CHAT.BASE)
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post(ApiRoutes.CHAT.REPORTS)
  public async createReport(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(CreateChatReportSchema))
    body: CreateChatReportRequest,
  ) {
    return this.chat.createReport(user.playerId, body);
  }
}
