import {
  Body, Controller, Get, Injectable, Param, ParseIntPipe, ParseUUIDPipe,
  Post, Query, Res, UseGuards,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import {
  FEEDBACK_ROUTES,
  FeedbackCreateSchema,
  FeedbackListQuerySchema,
  type FeedbackCreate,
  type FeedbackListQuery,
} from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { FeedbackService } from "./feedback.service";

/** Trang góp ý xem công khai: có token thì biết mình đã vote chưa, không có vẫn xem được. */
@Injectable()
class OptionalJwtGuard extends AuthGuard("jwt") {
  override handleRequest<T>(_err: unknown, user: T) {
    return (user || null) as T;
  }
}

@Controller(FEEDBACK_ROUTES.BASE)
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get()
  @UseGuards(OptionalJwtGuard)
  public list(
    @CurrentUser() user: JwtPayload | null,
    @Query(new ZodValidationPipe(FeedbackListQuerySchema)) q: FeedbackListQuery,
  ) {
    return this.feedback.list(q, user?.playerId ?? null);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  public create(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(FeedbackCreateSchema)) body: FeedbackCreate,
  ) {
    return this.feedback.create(user.playerId, body);
  }

  @Post(FEEDBACK_ROUTES.VOTE)
  @UseGuards(JwtAuthGuard)
  public vote(@CurrentUser() user: JwtPayload, @Param("id", ParseUUIDPipe) id: string) {
    return this.feedback.toggleVote(user.playerId, id);
  }

  @Get(FEEDBACK_ROUTES.IMAGE)
  public async image(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("index", ParseIntPipe) index: number,
    @Res() res: { setHeader(k: string, v: string): void; end(b: Buffer): void },
  ) {
    const img = await this.feedback.image(id, index);
    res.setHeader("Content-Type", img.type);
    // Ảnh góp ý không đổi sau khi gửi
    res.setHeader("Cache-Control", "public, max-age=86400, immutable");
    res.end(img.bytes);
  }
}
