import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiRoutes, TreeCode, TreeCodeSchema, TreeRevive, TreeReviveSchema } from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { requireIdempotencyKey } from "../../common/idempotency";
import { TreesService } from "./trees.service";

// Vườn cây ăn quả (PD-10). Hái idempotent theo ready_at nên không cần Idempotency-Key; mua cây giống thì cần
@Controller(ApiRoutes.TREES.BASE)
@UseGuards(JwtAuthGuard)
export class TreesController {
  constructor(private readonly trees: TreesService) {}

  @Get()
  public async list(@CurrentUser() u: JwtPayload) {
    return this.trees.list(u.playerId);
  }

  @Post(ApiRoutes.TREES.PLANT)
  public async plant(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(TreeCodeSchema)) b: TreeCode,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.trees.plant(u.playerId, b.treeCode, requireIdempotencyKey(key));
  }

  @Post(ApiRoutes.TREES.REVIVE)
  public revive(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(TreeReviveSchema)) body: TreeRevive,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.trees.revive(u.playerId, body, requireIdempotencyKey(key));
  }

  @Post(ApiRoutes.TREES.DIG)
  public async dig(@CurrentUser() u: JwtPayload): Promise<unknown> {
    return this.trees.dig(u.playerId);
  }

  @Post(ApiRoutes.TREES.HARVEST)
  public async harvest(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(TreeCodeSchema)) b: TreeCode,
  ) {
    return this.trees.harvest(u.playerId, b.treeCode);
  }
}
