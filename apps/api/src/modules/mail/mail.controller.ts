import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiRoutes } from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { MailService } from "./mail.service";

// Nhận thư idempotent theo mail id (nhận rồi → 409) nên không cần Idempotency-Key
@Controller(ApiRoutes.MAIL.BASE)
@UseGuards(JwtAuthGuard)
export class MailController {
  constructor(private readonly mail: MailService) {}

  @Get()
  public async list(@CurrentUser() user: JwtPayload) {
    return this.mail.list(user.playerId);
  }

  @Post(ApiRoutes.MAIL.CLAIM_ALL)
  public async claimAll(@CurrentUser() user: JwtPayload) {
    return this.mail.claimAll(user.playerId);
  }

  @Post(ApiRoutes.MAIL.CLAIM)
  public async claim(
    @CurrentUser() user: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.mail.claim(user.playerId, id);
  }
}
