import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ActiveEventsResponseSchema,
  ApiRoutes,
  EventClaimRequestSchema,
  EventClaimResponseSchema,
  EventContributeRequestSchema,
  EventContributeResponseSchema,
  EventRedeemRequestSchema,
  EventRedeemResponseSchema,
  EventScheduleIdSchema,
  type EventClaimRequest,
  type EventContributeRequest,
  type EventRedeemRequest,
} from "@avoria/contracts";
import { requireIdempotencyKey } from "../../common/idempotency";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import type { JwtPayload } from "../auth/strategies/jwt.strategy";
import { EventsService } from "./events.service";

@Controller(ApiRoutes.EVENTS.BASE)
@UseGuards(JwtAuthGuard)
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get(ApiRoutes.EVENTS.ACTIVE)
  async active(@CurrentUser() user: JwtPayload) {
    return ActiveEventsResponseSchema.parse(
      await this.events.active(user.playerId),
    );
  }

  @Post(ApiRoutes.EVENTS.QUEST_CLAIM)
  async claim(
    @CurrentUser() user: JwtPayload,
    @Param("scheduleId", new ZodValidationPipe(EventScheduleIdSchema))
    scheduleId: string,
    @Body(new ZodValidationPipe(EventClaimRequestSchema))
    body: EventClaimRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return EventClaimResponseSchema.parse(
      await this.events.claim(
        user.playerId,
        scheduleId,
        body,
        requireIdempotencyKey(key),
      ),
    );
  }

  @Post(ApiRoutes.EVENTS.COMMUNITY_CONTRIBUTE)
  async contribute(
    @CurrentUser() user: JwtPayload,
    @Param("scheduleId", new ZodValidationPipe(EventScheduleIdSchema))
    scheduleId: string,
    @Body(new ZodValidationPipe(EventContributeRequestSchema))
    body: EventContributeRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return EventContributeResponseSchema.parse(
      await this.events.contribute(
        user.playerId,
        scheduleId,
        body,
        requireIdempotencyKey(key),
      ),
    );
  }

  @Post(ApiRoutes.EVENTS.SHOP_REDEEM)
  async redeem(
    @CurrentUser() user: JwtPayload,
    @Param("scheduleId", new ZodValidationPipe(EventScheduleIdSchema))
    scheduleId: string,
    @Body(new ZodValidationPipe(EventRedeemRequestSchema))
    body: EventRedeemRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return EventRedeemResponseSchema.parse(
      await this.events.redeem(
        user.playerId,
        scheduleId,
        body,
        requireIdempotencyKey(key),
      ),
    );
  }
}
