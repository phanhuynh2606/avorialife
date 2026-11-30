import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Put,
  UseGuards,
} from "@nestjs/common";
import {
  NotificationRoutes,
  notificationPreferencesSchema,
  notificationsReadSchema,
  pushEndpointSchema,
  pushSubscriptionSchema,
  type NotificationPreferencesInput,
  type PushSubscriptionInput,
  type NotificationsReadInput,
} from "@avoria/contracts";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import type { JwtPayload } from "../auth/strategies/jwt.strategy";
import { NotificationsService } from "./notifications.service";

@Controller(NotificationRoutes.BASE)
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get(NotificationRoutes.PREFERENCES)
  getPreferences(@CurrentUser() user: JwtPayload) {
    return this.notifications.getPreferences(user.playerId);
  }

  @Put(NotificationRoutes.PREFERENCES)
  setPreferences(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(notificationPreferencesSchema))
    input: NotificationPreferencesInput,
  ) {
    return this.notifications.setPreferences(user.playerId, input);
  }

  @Post(NotificationRoutes.SUBSCRIPTION)
  subscribe(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(pushSubscriptionSchema))
    input: PushSubscriptionInput,
  ) {
    return this.notifications.subscribe(user.playerId, input);
  }

  @Delete(NotificationRoutes.SUBSCRIPTION)
  unsubscribe(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(pushEndpointSchema))
    input: { endpoint: string },
  ) {
    return this.notifications.unsubscribe(user.playerId, input.endpoint);
  }

  @Get(NotificationRoutes.FEED)
  feed(@CurrentUser() user: JwtPayload) {
    return this.notifications.feed(user.playerId);
  }

  @Post(NotificationRoutes.READ)
  markRead(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(notificationsReadSchema))
    input: NotificationsReadInput,
  ) {
    return this.notifications.markRead(user.playerId, input);
  }
}
