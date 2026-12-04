import { Controller, Get, Header, Query, UseGuards } from "@nestjs/common";
import {
  ApiRoutes,
  AccountOverviewQuerySchema,
  type AccountOverviewQuery,
} from "@avoria/contracts";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import type { JwtPayload } from "../auth/strategies/jwt.strategy";
import { AccountService } from "./account.service";

@Controller(ApiRoutes.ACCOUNT.BASE)
@UseGuards(JwtAuthGuard)
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get(ApiRoutes.ACCOUNT.OVERVIEW)
  @Header("Cache-Control", "private, no-store")
  public overview(
    @CurrentUser() user: JwtPayload,
    @Query(new ZodValidationPipe(AccountOverviewQuerySchema))
    query: AccountOverviewQuery,
  ) {
    return query.view === "identity"
      ? this.account.identity(user)
      : this.account.overview(user);
  }
}
