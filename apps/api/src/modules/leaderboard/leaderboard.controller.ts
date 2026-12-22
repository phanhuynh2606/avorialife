import { Controller, Get, Param, UseGuards } from "@nestjs/common";
import {
  ApiRoutes,
  WeeklyBoardSchema,
  type WeeklyBoardCode,
} from "@avoria/contracts";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { LeaderboardService } from "./leaderboard.service";

// BXH tuần cá nhân (UPG-04): đọc Top 10 và hạng của chính mình, chung cơ chế tuần với Vua Shipper
@Controller(ApiRoutes.LEADERBOARD.BASE)
@UseGuards(JwtAuthGuard)
export class LeaderboardController {
  constructor(private readonly leaderboard: LeaderboardService) {}

  @Get(":board")
  weekly(
    @CurrentUser() user: JwtPayload,
    @Param("board", new ZodValidationPipe(WeeklyBoardSchema))
    board: WeeklyBoardCode,
  ) {
    return this.leaderboard.weekly(board, user.playerId);
  }
}
