import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ApiRoutes,
  DRIVING_EXAM_ACTION,
  DrivingExamCommandSchema,
  type DrivingExamCommand,
} from "@avoria/contracts";
import { requireIdempotencyKey } from "../../common/idempotency";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { LicenseService } from "./license.service";

@Controller(ApiRoutes.DRIVING_EXAM.BASE)
@UseGuards(JwtAuthGuard)
export class LicenseController {
  constructor(private readonly exams: LicenseService) {}

  @Get()
  board(@CurrentUser() user: JwtPayload) {
    return this.exams.board(user.playerId);
  }

  @Post()
  command(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(DrivingExamCommandSchema))
    body: DrivingExamCommand,
    @Headers("idempotency-key") key?: string,
  ) {
    return body.action === DRIVING_EXAM_ACTION.START
      ? this.exams.start(
          user.playerId,
          body.license,
          requireIdempotencyKey(key),
        )
      : this.exams.advance(user.playerId, body);
  }
}
