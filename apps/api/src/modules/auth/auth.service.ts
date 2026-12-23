import {
  BadRequestException,
  Logger,
  ServiceUnavailableException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@avoria/database";
import {
  RegisterPlayerUseCase,
  ConflictError,
  InvalidReferralCodeError,
} from "@avoria/domain";
import {
  ANALYTICS_EVENT,
  ChangePasswordRequest,
  RegisterRequest,
  RegisterRequestSchema,
  LoginRequest,
  ResetPasswordRequest,
} from "@avoria/contracts";
import { PrismaPlayerOnboardingRepository } from "./repositories/prisma-player-onboarding.repository";
import { BcryptPasswordHasher } from "./services/bcrypt-password.hasher";
import { RedisTokenService, revokeSessions, sessionKey } from "./services/redis-token.service";
import { resetMailer } from "./services/reset-mail";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { JwtPayload, sessionReplaced } from "./strategies/jwt.strategy";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  PLAYER_LOGIN_EMAIL_MAX_FAILS,
  PLAYER_LOGIN_FAIL_WINDOW_SECONDS,
  PLAYER_LOGIN_MAX_FAILS,
  REFRESH_TOKEN_TTL_SECONDS,
} from "../../common/constants";
import { recordEvent } from "../analytics/record-event";
import { OpsStatusService } from "../ops/ops-status.service";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

@Injectable()
export class AuthService {
  private readonly mail = resetMailer();

  public recoveryEnabled() {
    return { enabled: !!this.mail };
  }

  private async limitRecovery(key: string, max: number) {
    if (!this.mail) throw new ServiceUnavailableException("Chưa bật đặt lại mật khẩu qua email. Hãy liên hệ hỗ trợ.");
    if (await this.redisTokenService.incr(`auth:recovery:${key}`, PLAYER_LOGIN_FAIL_WINDOW_SECONDS) > max)
      throw new HttpException("Quá nhiều yêu cầu. Thử lại sau 15 phút.", HttpStatus.TOO_MANY_REQUESTS);
  }

  public async forgotPassword(raw: string, ip: string) {
    const email = raw.trim().toLowerCase();
    await this.limitRecovery(`ip:${ip}`, 10);
    await this.limitRecovery(`email:${digest(email)}`, 3);
    // Cả truy vấn tài khoản lẫn SMTP đều chạy sau khi trả lời.
    setImmediate(() => {
      void this.issueReset(email).catch(() => Logger.error("Không gửi được thư đặt lại mật khẩu", "AuthService"));
    });
    return { message: "Nếu email đã đăng ký, bạn sẽ nhận được liên kết trong ít phút. Hãy kiểm tra cả thư rác." };
  }

  private async issueReset(email: string) {
    const token = randomBytes(32).toString("hex");
    const result = await this.prisma.account.updateMany({
      where: { email },
      data: { resetHash: digest(token), resetExpiresAt: new Date(Date.now() + 30 * 60_000) },
    });
    if (result.count) await this.mail?.(email, token);
  }

  public async resetPassword(dto: ResetPasswordRequest, ip: string) {
    await this.limitRecovery(`reset:${ip}`, 10);
    const passwordHash = await this.hasher.hash(dto.newPassword);
    await this.prisma.$transaction(async (tx) => {
      const [account] = await tx.account.updateManyAndReturn({
        where: { resetHash: digest(dto.token), resetExpiresAt: { gt: new Date() } },
        data: { passwordHash, resetHash: null, resetExpiresAt: null },
        select: { id: true },
      });
      if (!account) throw new BadRequestException("Liên kết đã hết hạn hoặc đã dùng. Hãy yêu cầu liên kết mới.");
      await revokeSessions(this.redisTokenService, account.id);
    });
    return { message: "Đã đổi mật khẩu. Hãy đăng nhập bằng mật khẩu mới." };
  }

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
      if (error instanceof InvalidReferralCodeError) {
        throw new BadRequestException(error.message);
      }
      if (error instanceof ConflictError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }

  /**
   * Đăng nhập người chơi và cấp cặp Dual-Token.
   */
  public async login(dto: LoginRequest, ip = "") {
    await this.opsStatus.assertLoginAllowed();
    const mail = dto.email.toLowerCase().trim();
    // Tăng trước khi xác thực để các request song song cùng chịu giới hạn.
    const failKey = `auth:login:fail:${mail}:${ip}`;
    const emailFailKey = `auth:login:email:${mail}`;
    const [byIp, byEmail] = await Promise.all([
      this.redisTokenService.incr(failKey, PLAYER_LOGIN_FAIL_WINDOW_SECONDS),
      this.redisTokenService.incr(emailFailKey, PLAYER_LOGIN_FAIL_WINDOW_SECONDS * 4),
    ]);
    if (byIp > PLAYER_LOGIN_MAX_FAILS || byEmail > PLAYER_LOGIN_EMAIL_MAX_FAILS)
      throw new HttpException(
        "Đăng nhập sai quá nhiều lần, thử lại sau ít phút",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    const account = await this.prisma.account.findUnique({
      where: { email: mail },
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

    const { id: playerId, username } = account.player;
    const tokens = await this.prisma.$transaction(async (tx) => {
      // Giữ khóa tới khi Redis lưu sid để lần reset đồng thời luôn thu hồi được phiên này.
      const [latest] = await tx.$queryRaw<{ passwordHash: string; status: string }[]>`
        SELECT password_hash AS "passwordHash", status
        FROM accounts WHERE id = ${account.id} FOR UPDATE
      `;
      if (latest?.passwordHash !== account.passwordHash || latest.status !== "ACTIVE") {
        throw new UnauthorizedException("Email hoặc mật khẩu không chính xác");
      }
      return this.generateTokens(account.id, playerId, username);
    });
    // Chỉ xoá đếm theo IP: đếm theo email chặn dò từ nhiều IP, chủ tài khoản đăng nhập đúng không được làm mới hạn mức cho kẻ dò
    await this.redisTokenService.del(failKey).catch(() => undefined);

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

  public async changePassword(user: JwtPayload, dto: ChangePasswordRequest, _ip: string) {
    const failKey = `auth:pw:fail:${user.sub}`;
    const attempts = await this.redisTokenService.incr(failKey, PLAYER_LOGIN_FAIL_WINDOW_SECONDS);
    if (attempts > PLAYER_LOGIN_MAX_FAILS) {
      throw new HttpException(
        "Đổi mật khẩu sai quá nhiều lần, thử lại sau ít phút",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const account = await this.prisma.account.findUnique({
      where: { id: user.sub },
      select: { passwordHash: true, status: true },
    });
    if (!account || account.status !== "ACTIVE") {
      throw new ForbiddenException("Tài khoản không hoạt động");
    }
    if (!(await this.hasher.compare(dto.currentPassword, account.passwordHash))) {
      throw new BadRequestException("Mật khẩu hiện tại không đúng");
    }
    if (await this.hasher.compare(dto.newPassword, account.passwordHash)) {
      await this.redisTokenService.del(failKey);
      throw new BadRequestException("Mật khẩu mới phải khác mật khẩu hiện tại");
    }

    const passwordHash = await this.hasher.hash(dto.newPassword);
    // Không ghi đè nếu một yêu cầu khác vừa đổi hoặc đặt lại mật khẩu.
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.account.updateMany({
        where: { id: user.sub, status: "ACTIVE", passwordHash: account.passwordHash },
        data: { passwordHash, resetHash: null, resetExpiresAt: null },
      });
      if (!updated.count) throw new ConflictException("Tài khoản vừa thay đổi, hãy thử lại");
      await this.redisTokenService.del(failKey);
      return this.generateTokens(user.sub, user.playerId, user.username);
    });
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
    const refreshSecret =
      process.env.JWT_REFRESH_SECRET ||
      "dev-insecure-refresh-secret-replace-in-production";
    let decoded: JwtPayload;
    try {
      decoded = this.jwtService.verify<JwtPayload>(refreshToken, {
        secret: refreshSecret,
      });
    } catch {
      throw new UnauthorizedException(
        "Refresh token không hợp lệ hoặc đã hết hạn",
      );
    }

    // 1. Kiểm tra session còn hiệu lực trên Redis
    const isValid = await this.redisTokenService.validateRefreshToken(
      decoded.sub,
      refreshToken,
    );

    if (!isValid) {
      // Cookie cũ vì máy khác đã đăng nhập: báo rõ để web hiện màn "đăng nhập ở máy khác"
      const sid = await this.redisTokenService.get(sessionKey(decoded.sub));
      if (decoded.sid && sid && sid !== decoded.sid) throw sessionReplaced();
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

    // Giữ mã phiên: gia hạn token không đá các tab khác của cùng máy
    if (!decoded.sid) throw sessionReplaced();
    return this.generateTokens(decoded.sub, decoded.playerId, decoded.username, {
      sid: decoded.sid,
      previousToken: refreshToken,
    });
  }

  /**
   * Đăng xuất và thu hồi Refresh Token trên Redis.
   */
  public async logout(accountId: string, sid?: string): Promise<void> {
    if (sid) await this.redisTokenService.revokeSession(accountId, sid);
    else await this.redisTokenService.revokeRefreshToken(accountId);
  }

  private async generateTokens(
    accountId: string,
    playerId: string,
    username: string,
    rotation?: { sid: string; previousToken: string },
  ): Promise<TokenPair> {
    const sid = rotation?.sid ?? randomUUID();
    const payload: JwtPayload = { sub: accountId, playerId, username, sid };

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

    // Lưu phiên vào Redis; đăng nhập mới ghi đè mã phiên nên máy trước bị đăng xuất
    if (rotation) {
      const rotated = await this.redisTokenService.rotateRefreshToken(
        accountId, sid, rotation.previousToken, refreshToken,
      );
      if (!rotated) {
        if ((await this.redisTokenService.get(sessionKey(accountId))) !== sid) throw sessionReplaced();
        throw new UnauthorizedException("Refresh token đã bị thu hồi");
      }
    } else {
      await this.redisTokenService.storeRefreshToken(accountId, refreshToken, sid);
    }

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
