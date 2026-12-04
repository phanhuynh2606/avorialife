import { Body, Controller, Get, Headers, Optional, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import { SUPPORT_ROUTES, SupportCreateSchema, type SupportCreate } from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { requireIdempotencyKey, withIdempotency } from "../../common/idempotency";
import { SupportService } from "./support.service";

@Controller(SUPPORT_ROUTES.BASE)
@UseGuards(JwtAuthGuard)
export class SupportController {
  constructor(
    private readonly support: SupportService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  @Get()
  public mine(@CurrentUser() user: JwtPayload) {
    return this.support.mine(user.playerId);
  }

  @Get(SUPPORT_ROUTES.DETAIL)
  public detail(@CurrentUser() user: JwtPayload, @Param("id", ParseUUIDPipe) id: string) {
    return this.support.detail(user.playerId, id);
  }

  // Idempotency-Key: mạng chập chờn bấm gửi lại không tạo 2 phiếu
  @Post()
  public create(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(SupportCreateSchema)) body: SupportCreate,
    @Headers("idempotency-key") key?: string,
  ) {
    return withIdempotency(this.redis, "support-create", user.playerId, requireIdempotencyKey(key), () =>
      this.support.create(user.playerId, body),
    );
  }
}
