import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ApiRoutes,
  FillTroughRequestSchema,
  MarriageChestDepositSchema,
  MarriageChestWithdrawSchema,
  MarriageProposalSchema,
  type FillTroughRequest,
  type MarriageChestDeposit,
  type MarriageChestWithdraw,
  type MarriageProposalInput,
} from "@avoria/contracts";
import { requireIdempotencyKey } from "../../common/idempotency";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import type { JwtPayload } from "../auth/strategies/jwt.strategy";
import { MarriageService } from "./marriage.service";

@Controller(ApiRoutes.MARRIAGE.BASE)
@UseGuards(JwtAuthGuard)
export class MarriageController {
  constructor(private readonly marriage: MarriageService) {}

  @Get()
  state(@CurrentUser() u: JwtPayload) {
    return this.marriage.state(u.playerId);
  }

  @Post("proposals")
  propose(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(MarriageProposalSchema))
    input: MarriageProposalInput,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.marriage.propose(u.playerId, input, requireIdempotencyKey(key));
  }

  @Post("proposals/:id/accept")
  accept(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.marriage.reply(
      u.playerId,
      id,
      "accept",
      requireIdempotencyKey(key),
    );
  }

  @Post("proposals/:id/reject")
  reject(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.marriage.reply(
      u.playerId,
      id,
      "reject",
      requireIdempotencyKey(key),
    );
  }

  @Post("proposals/:id/cancel")
  cancel(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.marriage.reply(
      u.playerId,
      id,
      "cancel",
      requireIdempotencyKey(key),
    );
  }

  @Post("proposals/:id/wed")
  wed(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.marriage.wed(u.playerId, id, requireIdempotencyKey(key));
  }

  @Post("divorce")
  divorce(
    @CurrentUser() u: JwtPayload,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.marriage.divorce(u.playerId, requireIdempotencyKey(key));
  }

  @Post("chest/deposit")
  deposit(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(MarriageChestDepositSchema))
    input: MarriageChestDeposit,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.marriage.deposit(u.playerId, input, requireIdempotencyKey(key));
  }

  @Post("chest/withdraw")
  withdraw(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(MarriageChestWithdrawSchema))
    input: MarriageChestWithdraw,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.marriage.withdraw(
      u.playerId,
      input,
      requireIdempotencyKey(key),
    );
  }

  @Post("feed")
  feed(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(FillTroughRequestSchema))
    input: FillTroughRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.marriage.feed(u.playerId, input, requireIdempotencyKey(key));
  }
}
