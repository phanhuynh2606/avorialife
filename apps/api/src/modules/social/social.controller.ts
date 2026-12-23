import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from "@nestjs/common";
import {
  ApiRoutes,
  DirectMessageSend,
  DirectMessageSendSchema,
  TreeRevive,
  TreeReviveSchema,
  FarmHelp,
  FarmHelpSchema,
  FarmSteal,
  FarmStealSchema,
  FarmStealResponse,
  FarmStealResponseSchema,
  FriendRespond,
  FriendRespondSchema,
  GiftSend,
  GiftSendSchema,
  ReferralClaimRequest,
  ReferralClaimRequestSchema,
  UsernameRequest,
  UsernameRequestSchema,
} from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { requireIdempotencyKey } from "../../common/idempotency";
import { SocialService } from "./social.service";
import { StealService } from "./steal.service";
import { ReferralService } from "./referral.service";
import { MessageService } from "./message.service";

// Bạn bè, chặn, thăm/giúp/thả tim vườn, tặng quà (PD-28). Thả tim/giúp idempotent theo giới hạn ngày nên không cần Idempotency-Key
@Controller()
@UseGuards(JwtAuthGuard)
export class SocialController {
  constructor(
    private readonly social: SocialService,
    private readonly stealing: StealService,
    private readonly referrals: ReferralService,
    private readonly messages: MessageService,
  ) {}

  @Get(ApiRoutes.SOCIAL.FRIENDS)
  public async friends(@CurrentUser() u: JwtPayload) {
    return this.social.friends(u.playerId);
  }

  @Get(ApiRoutes.SOCIAL.REFERRALS)
  public referralOverview(@CurrentUser() u: JwtPayload) {
    return this.referrals.overview(u.playerId);
  }

  @Put(`${ApiRoutes.SOCIAL.REFERRALS}/:id/claim`)
  @HttpCode(204)
  public claimReferral(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ReferralClaimRequestSchema))
    body: ReferralClaimRequest,
  ) {
    return this.referrals.claim(u.playerId, id, body.milestoneLevel);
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

  @Get(`${ApiRoutes.SOCIAL.FRIENDS}/:id/messages`)
  public async directMessages(@CurrentUser() u: JwtPayload, @Param("id", ParseUUIDPipe) id: string) {
    return this.messages.list(u.playerId, id);
  }

  @Post(`${ApiRoutes.SOCIAL.FRIENDS}/:id/messages`)
  public async sendDirectMessage(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(DirectMessageSendSchema)) b: DirectMessageSend,
  ) {
    return this.messages.send(u.playerId, id, b.message);
  }

  @Get(ApiRoutes.SOCIAL.BLOCKS)
  public async blocks(@CurrentUser() u: JwtPayload) {
    return this.social.blocks(u.playerId);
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

  @Post(`${ApiRoutes.SOCIAL.FARMS}/:username/rescue-tree`)
  public rescueTree(
    @CurrentUser() u: JwtPayload,
    @Param("username") username: string,
    @Body(new ZodValidationPipe(TreeReviveSchema)) body: TreeRevive,
  ) {
    return this.social.rescueTree(u.playerId, username, body);
  }

  @Post(`${ApiRoutes.SOCIAL.FARMS}/:username/help`)
  public async help(
    @CurrentUser() u: JwtPayload,
    @Param("username") username: string,
    @Body(new ZodValidationPipe(FarmHelpSchema)) b: FarmHelp,
  ) {
    return this.social.help(u.playerId, username, b.plotIndex, b.action, b.plantedAt);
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
    @Headers("idempotency-key") key?: string,
  ) {
    return this.social.gift(
      u.playerId, b.username, b.itemCode, b.quantity,
      key === undefined ? undefined : requireIdempotencyKey(key),
    );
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
      b.cycle,
    );
  }

  @Get(ApiRoutes.SOCIAL.FARM_LOG)
  public async farmLog(@CurrentUser() u: JwtPayload) {
    return this.stealing.log(u.playerId);
  }

  // Tha thứ / Trả đũa 1 dòng trộm trong nhật ký vườn (UPG-06): chọn 1 lần nên cần Idempotency-Key
  @Post(`${ApiRoutes.SOCIAL.FARM_LOG}/:id/respond`)
  @HttpCode(200)
  public async respondToTheft(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(FarmStealResponseSchema)) b: FarmStealResponse,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.stealing.respond(u.playerId, id, b.response, requireIdempotencyKey(key));
  }

  // Hàng đợi Giúp nhanh: bạn bè có ô cần tưới/bắt sâu/nhổ cỏ (chỉ đọc, không ghi lượt thăm)
  @Get(ApiRoutes.SOCIAL.FARM_HELP)
  public async farmHelp(@CurrentUser() u: JwtPayload) {
    return this.social.helpQueue(u.playerId);
  }

}
