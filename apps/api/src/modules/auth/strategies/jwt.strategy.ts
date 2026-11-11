import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";

export interface JwtPayload {
  sub: string; // accountId
  playerId: string;
  username: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, "jwt") {
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey:
        process.env.JWT_ACCESS_SECRET ||
        process.env.JWT_SECRET ||
        "dev-insecure-jwt-secret-replace-in-production",
    });
  }

  public validate(payload: JwtPayload): JwtPayload {
    if (!payload.sub || !payload.playerId) {
      throw new UnauthorizedException("Invalid token payload");
    }
    return payload;
  }
}
