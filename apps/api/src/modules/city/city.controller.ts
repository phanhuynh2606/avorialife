import { Body, Controller, Get, Headers, Post, UseGuards } from "@nestjs/common";
import {
  ApiRoutes,
  CityNpcTalkRequest,
  CityNpcTalkRequestSchema,
  CityRestStartRequest,
  CityRestStartRequestSchema,
  FishingHookRequest,
  FishingHookRequestSchema,
  FishingReelRequest,
  FishingReelRequestSchema,
  MoleFinishRequest,
  MoleFinishRequestSchema,
  TicketRedeemRequest,
  TicketRedeemRequestSchema,
  VehicleActiveRequest,
  VehicleActiveRequestSchema,
  VehiclePlateRequest,
  VehiclePlateRequestSchema,
  VehiclePaintRequest,
  VehicleUpgradeRequest,
  VehicleBuyRequest,
  VehiclePaintRequestSchema,
  VehicleUpgradeRequestSchema,
  VehicleBuyRequestSchema,
  VehicleRefuelRequest,
  VehicleRefuelRequestSchema,
} from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { requireIdempotencyKey } from "../../common/idempotency";
import { CityService } from "./city.service";
import { VehicleService } from "./vehicle.service";
import { FishingService } from "./fishing.service";
import { MoleService } from "./mole.service";
import { TicketService } from "./ticket.service";

@Controller(ApiRoutes.CITY.BASE)
@UseGuards(JwtAuthGuard)
export class CityController {
  constructor(
    private readonly city: CityService,
    private readonly vehicles: VehicleService,
    private readonly fishing: FishingService,
    private readonly tickets: TicketService,
    private readonly mole: MoleService,
  ) {}

  @Post(ApiRoutes.CITY.NPC_TALK)
  public async talkNpc(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(CityNpcTalkRequestSchema)) body: CityNpcTalkRequest,
  ) {
    return this.city.talkNpc(user.playerId, body.poiCode);
  }

  @Get(ApiRoutes.CITY.AFFINITY)
  public async affinity(@CurrentUser() user: JwtPayload) {
    return this.city.affinity(user.playerId);
  }

  @Post(ApiRoutes.CITY.RAINBOW_CLAIM)
  claimRainbow(@CurrentUser() user: JwtPayload, @Headers("idempotency-key") key?: string) {
    return this.city.claimRainbow(user.playerId, requireIdempotencyKey(key));
  }

  @Get(ApiRoutes.CITY.TEMPLE_BLESSING)
  templeBlessing(@CurrentUser() user: JwtPayload) {
    return this.city.templeBlessing(user.playerId);
  }

  @Post(ApiRoutes.CITY.TEMPLE_BLESSING_CLAIM)
  claimTempleBlessing(@CurrentUser() user: JwtPayload, @Headers("idempotency-key") key?: string) {
    return this.city.claimTempleBlessing(user.playerId, requireIdempotencyKey(key));
  }

  @Post(ApiRoutes.CITY.SALON_WASH)
  public async salonWash(
    @CurrentUser() user: JwtPayload,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return this.city.salonWash(user.playerId, requireIdempotencyKey(idempotencyKey));
  }

  @Post(ApiRoutes.CITY.FISHING_BAIT)
  public async buyBait(
    @CurrentUser() user: JwtPayload,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return this.fishing.buyBait(user.playerId, requireIdempotencyKey(idempotencyKey));
  }

  @Post(ApiRoutes.CITY.FISHING_CAST)
  public async cast(
    @CurrentUser() user: JwtPayload,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return this.fishing.cast(user.playerId, requireIdempotencyKey(idempotencyKey));
  }

  @Post(ApiRoutes.CITY.FISHING_REEL)
  public async reel(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(FishingReelRequestSchema)) body: FishingReelRequest,
  ) {
    return this.fishing.reel(user.playerId, body);
  }

  @Post(ApiRoutes.CITY.FISHING_HOOK)
  public async hook(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(FishingHookRequestSchema)) body: FishingHookRequest,
  ) {
    return this.fishing.hook(user.playerId, body.castId);
  }

  @Get(ApiRoutes.CITY.FISHING_LOG)
  public async fishingLog(@CurrentUser() user: JwtPayload) {
    return this.fishing.log(user.playerId);
  }

  @Post(ApiRoutes.CITY.MOLE_START)
  public async startMole(@CurrentUser() user: JwtPayload) {
    return this.mole.start(user.playerId);
  }

  @Post(ApiRoutes.CITY.MOLE_FINISH)
  public async finishMole(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(MoleFinishRequestSchema)) body: MoleFinishRequest,
  ) {
    return this.mole.finish(user.playerId, body);
  }

  @Post(ApiRoutes.CITY.REST_START)
  public async startRest(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(CityRestStartRequestSchema))
    body: CityRestStartRequest,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return this.city.startRest(
      user.playerId,
      body.poiCode,
      requireIdempotencyKey(idempotencyKey),
      undefined,
      body.item,
    );
  }

  @Get(ApiRoutes.CITY.VEHICLES)
  public async listVehicles(@CurrentUser() user: JwtPayload) {
    return this.vehicles.list(user.playerId);
  }

  @Post(ApiRoutes.CITY.VEHICLE_PAINT)
  public paintVehicle(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(VehiclePaintRequestSchema)) body: VehiclePaintRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.vehicles.paint(user.playerId, body, requireIdempotencyKey(key));
  }

  @Post(ApiRoutes.CITY.VEHICLE_UPGRADE)
  public upgradeVehicle(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(VehicleUpgradeRequestSchema)) body: VehicleUpgradeRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.vehicles.upgrade(user.playerId, body, requireIdempotencyKey(key));
  }

  @Post(ApiRoutes.CITY.VEHICLE_BUY)
  public async buyVehicle(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(VehicleBuyRequestSchema))
    body: VehicleBuyRequest,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return this.vehicles.buy(
      user.playerId,
      body.kind,
      requireIdempotencyKey(idempotencyKey),
      body.currency,
    );
  }

  @Post(ApiRoutes.CITY.VEHICLE_PLATE)
  public registerPlate(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(VehiclePlateRequestSchema)) body: VehiclePlateRequest,
  ) {
    return this.vehicles.registerPlate(user.playerId, body.kind);
  }

  @Post(ApiRoutes.CITY.VEHICLE_ACTIVE)
  public async setActiveVehicle(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(VehicleActiveRequestSchema))
    body: VehicleActiveRequest,
  ) {
    return this.vehicles.setActive(user.playerId, body.kind);
  }

  @Post(ApiRoutes.CITY.VEHICLE_FAST_CHARGE)
  public async fastCharge(
    @CurrentUser() user: JwtPayload,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return this.vehicles.fastCharge(
      user.playerId,
      requireIdempotencyKey(idempotencyKey),
    );
  }

  @Post(ApiRoutes.CITY.VEHICLE_RESCUE)
  public async rescue(
    @CurrentUser() user: JwtPayload,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return this.vehicles.rescue(user.playerId, requireIdempotencyKey(idempotencyKey));
  }

  @Post(ApiRoutes.CITY.VEHICLE_REFUEL)
  public async refuel(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(VehicleRefuelRequestSchema))
    body: VehicleRefuelRequest,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return this.vehicles.refuel(
      user.playerId,
      body.stationCode,
      requireIdempotencyKey(idempotencyKey),
    );
  }

  @Get(ApiRoutes.CITY.TICKET_SHOP)
  public async ticketShop(@CurrentUser() user: JwtPayload) {
    return this.tickets.overview(user.playerId);
  }

  @Post(ApiRoutes.CITY.TICKET_REDEEM)
  public async redeemTicket(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(TicketRedeemRequestSchema)) body: TicketRedeemRequest,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return this.tickets.redeem(user.playerId, body.code, requireIdempotencyKey(idempotencyKey));
  }

  @Post(ApiRoutes.CITY.CLEAN_STREET_CLAIM)
  public async claimCleanStreet(
    @CurrentUser() user: JwtPayload,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return this.tickets.claimCleanStreet(user.playerId, requireIdempotencyKey(idempotencyKey));
  }
}
