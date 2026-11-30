import {
  Inject,
  Injectable,
  UnauthorizedException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@avoria/database";
import { RegisterPlayerUseCase, ConflictError } from "@avoria/domain";
import {
  ANALYTICS_EVENT,
  RegisterRequest,
  RegisterRequestSchema,
  LoginRequest,
} from "@avoria/contracts";
import { PrismaPlayerOnboardingRepository } from "./repositories/prisma-player-onboarding.repository";
import { BcryptPasswordHasher } from "./services/bcrypt-password.hasher";
import { RedisTokenService } from "./services/redis-token.service";
import { JwtPayload } from "./strategies/jwt.strategy";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
} from "../../common/constants";
import { recordEvent } from "../analytics/record-event";
import { OpsStatusService } from "../ops/ops-status.service";

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

@Injectable()
export class AuthService {
  private readonly onboardingUseCase: RegisterPlayerUseCase;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly jwtService: JwtService,
    private readonly onboardingRepo: PrismaPlayerOnboardingRepository,
    private readonly hasher: BcryptPasswordHasher,
    private readonly redisTokenService: RedisTokenService,
    @Inject(OpsStatusService)
    private readonly opsStatus: Pick<OpsStatusService, "assertLoginAllowed">,
  ) {
    this.onboardingUseCase = new RegisterPlayerUseCase(
      this.onboardingRepo,
      this.hasher,
    );
  }

  /**
   * Đăng ký tài khoản và khởi tạo dữ liệu tân thủ.
   */
  public async register(dto: RegisterRequest) {
    await this.opsStatus.assertLoginAllowed();
    try {
      const onboarded = await this.onboardingUseCase.execute({
        request: dto,
      });

      const tokens = await this.generateTokens(
        onboarded.account.id,
        onboarded.player.id,
        onboarded.player.username,
      );

      return {
        ...tokens,
        account: onboarded.account,
        player: {
          ...onboarded.player,
          currentXp: onboarded.player.currentXp.toString(),
        },
        character: onboarded.character,
        wallet: {
          gold: onboarded.wallet.gold.toString(),
          gems: onboarded.wallet.gems,
        },
        home: onboarded.home,
      };
    } catch (error) {
      if (error instanceof ConflictError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }

  /**
   * Đăng nhập người chơi và cấp cặp Dual-Token.
   */
  public async login(dto: LoginRequest) {
    await this.opsStatus.assertLoginAllowed();
    const account = await this.prisma.account.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
      include: {
        player: {
          include: {
            character: true,
            wallet: true,
          },
        },
      },
    });

    if (!account || !account.player) {
      throw new UnauthorizedException("Email hoặc mật khẩu không chính xác");
    }

    const isMatch = await this.hasher.compare(
      dto.password,
      account.passwordHash,
    );
    if (!isMatch) {
      throw new UnauthorizedException("Email hoặc mật khẩu không chính xác");
    }

    // Chỉ báo bị khóa sau khi đúng mật khẩu: người lạ không dò được trạng thái tài khoản của người khác
    if (account.status !== "ACTIVE") {
      throw new ForbiddenException(
        account.status === "BANNED"
          ? "Tài khoản đã bị cấm vì vi phạm quy định. Liên hệ hỗ trợ nếu bạn cho rằng có nhầm lẫn."
          : "Tài khoản đang bị tạm khóa. Liên hệ hỗ trợ để biết thời hạn mở lại.",
      );
    }

    const tokens = await this.generateTokens(
      account.id,
      account.player.id,
      account.player.username,
    );

    return {
      ...tokens,
      account: {
        id: account.id,
        email: account.email,
        status: account.status,
      },
      player: {
        id: account.player.id,
        username: account.player.username,
        displayName: account.player.displayName,
        level: account.player.level,
        currentXp: account.player.currentXp.toString(),
        energy: account.player.energy,
        maxEnergy: account.player.maxEnergy,
        reputation: account.player.reputation,
      },
      // màu lấy ở GET /characters/me (cần config); đây chỉ báo đã chọn nhân vật chưa
      character: account.player.character && {
        preset: account.player.character.preset,
        appearanceSetAt: account.player.character.appearanceSetAt,
      },
      wallet: account.player.wallet
        ? {
            gold: account.player.wallet.gold.toString(),
            gems: account.player.wallet.gems,
          }
        : null,
    };
  }

  /** Tên nhân vật còn trống không (màn đăng ký kiểm tra ngay khi gõ); sai luật thì nêu lý do. */
  public async displayNameAvailable(raw: string) {
    const parsed = RegisterRequestSchema.shape.displayName.safeParse(raw);
    if (!parsed.success)
      return { available: false, reason: parsed.error.issues[0]!.message };
    const taken = await this.prisma.player.findFirst({
      where: { displayName: { equals: parsed.data, mode: "insensitive" } },
      select: { id: true },
    });
    return taken
      ? { available: false, reason: "Tên này đã có người dùng" }
      : { available: true };
  }

  /**
   * Làm mới Access Token thông qua Refresh Token.
   */
  public async refreshToken(refreshToken: string) {
    try {
      const refreshSecret =
        process.env.JWT_REFRESH_SECRET ||
        "dev-insecure-refresh-secret-replace-in-production";

      const decoded = this.jwtService.verify<JwtPayload>(refreshToken, {
        secret: refreshSecret,
      });

      // 1. Kiểm tra session còn hiệu lực trên Redis
      const isValid = await this.redisTokenService.validateRefreshToken(
        decoded.sub,
        refreshToken,
      );

      if (!isValid) {
        throw new UnauthorizedException(
          "Refresh token không hợp lệ hoặc đã bị thu hồi",
        );
      }

      // 2. Kiểm tra trạng thái tài khoản thực tế trong DB
      const account = await this.prisma.account.findUnique({
        where: { id: decoded.sub },
        select: { status: true },
      });

      if (!account || account.status !== "ACTIVE") {
        await this.redisTokenService.revokeRefreshToken(decoded.sub);
        throw new UnauthorizedException(
          "Tài khoản của bạn đã bị khóa hoặc không hoạt động",
        );
      }

      return await this.generateTokens(
        decoded.sub,
        decoded.playerId,
        decoded.username,
      );
    } catch (err: any) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException(
        "Refresh token không hợp lệ hoặc đã hết hạn",
      );
    }
  }

  /**
   * Đăng xuất và thu hồi Refresh Token trên Redis.
   */
  public async logout(accountId: string): Promise<void> {
    await this.redisTokenService.revokeRefreshToken(accountId);
  }

  private async generateTokens(
    accountId: string,
    playerId: string,
    username: string,
  ): Promise<TokenPair> {
    const payload: JwtPayload = { sub: accountId, playerId, username };

    const accessSecret =
      process.env.JWT_ACCESS_SECRET ||
      process.env.JWT_SECRET ||
      "dev-insecure-jwt-secret-replace-in-production";

    const refreshSecret =
      process.env.JWT_REFRESH_SECRET ||
      "dev-insecure-refresh-secret-replace-in-production";

    const accessToken = this.jwtService.sign(payload, {
      secret: accessSecret,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    });

    const refreshToken = this.jwtService.sign(payload, {
      secret: refreshSecret,
      expiresIn: REFRESH_TOKEN_TTL_SECONDS,
    });

    // Lưu phiên vào Redis
    await this.redisTokenService.storeRefreshToken(
      accountId,
      refreshToken,
      REFRESH_TOKEN_TTL_SECONDS,
    );

    recordEvent(this.prisma, playerId, {
      name: ANALYTICS_EVENT.SESSION_START,
      payload: {},
    });
    return {
      accessToken,
      refreshToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    };
  }
}
