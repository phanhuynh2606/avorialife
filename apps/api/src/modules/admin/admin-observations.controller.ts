import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import {
  ADMIN_OBSERVATIONS,
  AdminGuildQuerySchema,
  AdminMarketQuerySchema,
  type AdminGuildQuery,
  type AdminMarketQuery,
} from "@avoria/contracts";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { AdminAction, AdminGuard } from "./admin-rbac";
import { AdminObservationsService } from "./admin-observations.service";

@Controller("admin/v1")
@UseGuards(AdminGuard)
export class AdminObservationsController {
  constructor(private readonly observations: AdminObservationsService) {}

  @Get(ADMIN_OBSERVATIONS.MARKET)
  @AdminAction("analytics.read")
  public market(
    @Query(new ZodValidationPipe(AdminMarketQuerySchema))
    query: AdminMarketQuery,
  ) {
    return this.observations.market(query);
  }

  @Get(ADMIN_OBSERVATIONS.JOBS)
  @AdminAction("analytics.read")
  public jobs() {
    return this.observations.jobs();
  }

  @Get(ADMIN_OBSERVATIONS.GUILDS)
  @AdminAction("analytics.read")
  public guilds(
    @Query(new ZodValidationPipe(AdminGuildQuerySchema)) query: AdminGuildQuery,
  ) {
    return this.observations.guilds(query);
  }

  @Get(ADMIN_OBSERVATIONS.GAMES)
  @AdminAction("analytics.read")
  public games() {
    return this.observations.games();
  }
}
