import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  GuildActionSchema,
  KioskActionSchema,
  type KioskAction,
  GuildLeaderboardQuerySchema,
  GuildRoutes,
  type GuildAction,
  type GuildLeaderboardQuery,
} from "@avoria/contracts";
import { requireIdempotencyKey } from "../../common/idempotency";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { GuildService } from "./guild.service";

@Controller(GuildRoutes.BASE)
@UseGuards(JwtAuthGuard)
export class GuildController {
  constructor(private readonly guild: GuildService) {}

  @Get()
  public status(@CurrentUser() user: JwtPayload) {
    return this.guild.status(user.playerId);
  }

  @Get(GuildRoutes.KIOSKS + "/names")
  kioskNames() {
    return this.guild.kioskNames();
  }

  @Get(GuildRoutes.KIOSKS)
  kiosks(@CurrentUser() user: JwtPayload) {
    return this.guild.kiosks(user.playerId);
  }
  @Post(GuildRoutes.KIOSKS)
  kiosk(
    @CurrentUser() user: JwtPayload,
    @Headers("idempotency-key") key: string | undefined,
    @Body(new ZodValidationPipe(KioskActionSchema)) action: KioskAction,
  ) {
    return this.guild.kiosks(user.playerId, {
      action,
      key: requireIdempotencyKey(key),
    });
  }

  @Get("directory")
  public directory(
    @CurrentUser() user: JwtPayload,
    @Query("search") search: unknown,
  ) {
    return this.guild.directory(
      user.playerId,
      typeof search === "string" ? search.trim().slice(0, 24) : "",
    );
  }

  @Get(GuildRoutes.LEADERBOARD)
  public leaderboard(
    @Query(new ZodValidationPipe(GuildLeaderboardQuerySchema))
    query: GuildLeaderboardQuery,
  ) {
    return this.guild.leaderboard(query);
  }

  @Post(GuildRoutes.ACTIONS)
  public action(
    @CurrentUser() user: JwtPayload,
    @Headers("idempotency-key") key: string | undefined,
    @Body(new ZodValidationPipe(GuildActionSchema)) action: GuildAction,
  ) {
    return this.guild.action(user.playerId, action, requireIdempotencyKey(key));
  }
}
