import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { PrismaPlayerOnboardingRepository } from "./repositories/prisma-player-onboarding.repository";
import { BcryptPasswordHasher } from "./services/bcrypt-password.hasher";
import { RedisTokenService } from "./services/redis-token.service";
import { JwtStrategy } from "./strategies/jwt.strategy";

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: "jwt" }),
    JwtModule.register({}),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    BcryptPasswordHasher,
    RedisTokenService,
    {
      provide: PrismaClient,
      useFactory: () => getDatabaseClient(),
    },
    {
      provide: PrismaPlayerOnboardingRepository,
      useFactory: (prisma: PrismaClient) =>
        new PrismaPlayerOnboardingRepository(prisma),
      inject: [PrismaClient],
    },
  ],
  exports: [AuthService, PassportModule, JwtModule, RedisTokenService],
})
export class AuthModule {}
