import { Injectable, Optional, UnauthorizedException } from "@nestjs/common";
import { RedisTokenService } from "../services/redis-token.service";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";

export interface JwtPayload {
  sub: string; // accountId
  playerId: string;
  username: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, "jwt") {
  constructor(@Optional() private readonly redis?: RedisTokenService) {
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
    // Admin vừa ban: access token cũ (còn tới 15 phút) bị chặn ngay
    if (await this.redis?.get(`banned:${payload.sub}`))
      throw new UnauthorizedException("Tài khoản đã bị khóa");
    return payload;
  }
}
