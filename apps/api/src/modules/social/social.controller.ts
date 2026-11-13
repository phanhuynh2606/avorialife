import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ApiRoutes,
  FarmHelp,
  FarmHelpSchema,
  FarmSteal,
  FarmStealSchema,
  FriendRespond,
  FriendRespondSchema,
  GiftSend,
  GiftSendSchema,
  UsernameRequest,
  UsernameRequestSchema,
} from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { SocialService } from "./social.service";
import { StealService } from "./steal.service";
import { requireIdempotencyKey } from "../../common/idempotency";

// Bạn bè, chặn, thăm/giúp/thả tim vườn, tặng quà (PD-28). Thả tim/giúp idempotent theo giới hạn ngày nên không cần Idempotency-Key
@Controller()
@UseGuards(JwtAuthGuard)
export class SocialController {
  constructor(
    private readonly social: SocialService,
    private readonly stealing: StealService,
  ) {}

  @Get(ApiRoutes.SOCIAL.FRIENDS)
  public async friends(@CurrentUser() u: JwtPayload) {
    return this.social.friends(u.playerId);
  }

  @Post(`${ApiRoutes.SOCIAL.FRIENDS}/request`)
  public async request(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(UsernameRequestSchema)) b: UsernameRequest,
  ) {
    return this.social.request(u.playerId, b.username);
  }

  @Post(`${ApiRoutes.SOCIAL.FRIENDS}/respond`)
  public async respond(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(FriendRespondSchema)) b: FriendRespond,
  ) {
    return this.social.respond(u.playerId, b.playerId, b.accept);
  }

  @Delete(`${ApiRoutes.SOCIAL.FRIENDS}/:id`)
  public async unfriend(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.social.unfriend(u.playerId, id);
  }

  @Post(ApiRoutes.SOCIAL.BLOCKS)
  public async block(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(UsernameRequestSchema)) b: UsernameRequest,
  ) {
    return this.social.block(u.playerId, b.username);
  }

  @Delete(`${ApiRoutes.SOCIAL.BLOCKS}/:id`)
  public async unblock(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.social.unblock(u.playerId, id);
  }

  @Get(`${ApiRoutes.SOCIAL.FARMS}/:username`)
  public async visit(
    @CurrentUser() u: JwtPayload,
    @Param("username") username: string,
  ) {
    return this.social.visit(u.playerId, username);
  }

  @Post(`${ApiRoutes.SOCIAL.FARMS}/:username/help`)
  public async help(
    @CurrentUser() u: JwtPayload,
    @Param("username") username: string,
    @Body(new ZodValidationPipe(FarmHelpSchema)) b: FarmHelp,
  ) {
    return this.social.help(u.playerId, username, b.plotIndex, b.action);
  }

  @Post(`${ApiRoutes.SOCIAL.FARMS}/:username/heart`)
  public async heart(
    @CurrentUser() u: JwtPayload,
    @Param("username") username: string,
  ) {
    return this.social.heart(u.playerId, username);
  }

  @Post(ApiRoutes.SOCIAL.GIFTS)
  public async gift(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(GiftSendSchema)) b: GiftSend,
  ) {
    return this.social.gift(u.playerId, b.username, b.itemCode, b.quantity);
  }

  // Vặt trộm (Lv 11, PD-05): kết quả cố định theo hash nên retry không đổi; mỗi ô/vụ chỉ 1 lần
  @Post(`${ApiRoutes.SOCIAL.FARMS}/:username/steal`)
  public async steal(
    @CurrentUser() u: JwtPayload,
    @Param("username") username: string,
    @Body(new ZodValidationPipe(FarmStealSchema)) b: FarmSteal,
  ) {
    return this.stealing.stealFrom(
      u.playerId,
      username,
      b.treeCode ? { treeCode: b.treeCode } : { plotIndex: b.plotIndex! },
    );
  }

  @Get(ApiRoutes.SOCIAL.FARM_LOG)
  public async farmLog(@CurrentUser() u: JwtPayload) {
    return this.stealing.log(u.playerId);
  }

  @Get(ApiRoutes.SOCIAL.DOG)
  public async dog(@CurrentUser() u: JwtPayload) {
    return this.stealing.dog(u.playerId);
  }

  // Express 5 bỏ regex trong đường dẫn (":action(buy|…)" làm API không khởi động): kiểm tra action trong handler
  @Post(`${ApiRoutes.SOCIAL.DOG}/:action`)
  public async dogAction(
    @CurrentUser() u: JwtPayload,
    @Param("action") action: string,
    @Headers("idempotency-key") key?: string,
  ) {
    if (action !== "buy" && action !== "feed" && action !== "upgrade")
      throw new NotFoundException(`Không có thao tác chó canh: ${action}`);
    return this.stealing.dogAction(
      u.playerId,
      action,
      requireIdempotencyKey(key),
    );
  }
}
