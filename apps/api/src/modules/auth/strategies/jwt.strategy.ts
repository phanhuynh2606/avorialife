import { Injectable, Optional, UnauthorizedException } from "@nestjs/common";
import { RedisTokenService } from "../services/redis-token.service";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { PrismaClient } from "@avoria/database";
import { GameConfigService } from "../../game-config/game-config.service";

export interface JwtPayload {
  sub: string; // accountId
  playerId: string;
  username: string;
  /** Mã phiên đăng nhập: máy đăng nhập sau thay mã, token của máy trước hết hiệu lực. */
  sid?: string;
}

export const sessionKey = (accountId: string) => `auth:sid:${accountId}`;
export const sessionReplaced = () =>
  new UnauthorizedException({ code: "SESSION_REPLACED", message: "Tài khoản vừa đăng nhập ở máy khác" });

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, "jwt") {
  constructor(
    @Optional() private readonly redis?: RedisTokenService,
    @Optional() private readonly prisma?: PrismaClient,
    @Optional() private readonly config?: GameConfigService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey:
        process.env.JWT_ACCESS_SECRET ||
        process.env.JWT_SECRET ||
        "dev-insecure-jwt-secret-replace-in-production",
    });
  }

  public async validate(payload: JwtPayload): Promise<JwtPayload> {
    if (!payload.sub || !payload.playerId) {
      throw new UnauthorizedException("Invalid token payload");
    }
    // Admin vừa ban hoặc máy khác vừa đăng nhập: access token cũ (còn tới 15 phút) bị chặn ngay
    const [banned, sid] = await Promise.all([
      this.redis?.get(`banned:${payload.sub}`),
      payload.sid ? this.redis?.get(sessionKey(payload.sub)) : null,
    ]);
    if (banned) throw new UnauthorizedException("Tài khoản đã bị khóa");
    if (sid && sid !== payload.sid) throw sessionReplaced();
    await this.touchActive(payload.playerId);
    return payload;
  }

  // Giữ last_active_at mới khi đang chơi (tối đa 1 lần ghi/giờ). Vắng đủ mốc hồi hương thì để nguyên
  // cho GET /v1/retention phát hiện và gửi quà, dù client gọi API khác trước.
  private async touchActive(playerId: string) {
    if (!this.prisma || !this.config) return;
    const { data } = await this.config.get("retention");
    const now = Date.now();
    await this.prisma.player.updateMany({
      where: {
        id: playerId,
        lastActiveAt: {
          lt: new Date(now - 3_600_000),
          gt: new Date(now - data.comeback.shortMinDays * 86_400_000),
        },
      },
      data: { lastActiveAt: new Date(now) },
    });
  }
}
