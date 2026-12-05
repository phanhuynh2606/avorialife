import {
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@avoria/database";
import { RedisTokenService } from "../auth/services/redis-token.service";
import {
  ADMIN_LOGIN_EMAIL_MAX_FAILS,
  ADMIN_LOGIN_FAIL_WINDOW_SECONDS,
  ADMIN_LOGIN_MAX_FAILS,
  ADMIN_TOKEN_TTL_SECONDS,
} from "../../common/constants";
import { hashPassword, totpStep, verifyPassword } from "./admin-crypto";
import { AdminPayload, adminJwtSecret } from "./admin-rbac";
import { writeAudit } from "./audit";

/** Tắt tạm MFA bằng env trên Dokploy (không có nút trong Admin: chiếm được tài khoản cũng không tự tắt được). */
export const adminTotpRequired = () => process.env.ADMIN_TOTP_REQUIRED !== "false";

/**
 * Kiểm mã TOTP và đánh dấu bước 30 giây đã dùng: cùng 1 mã không dùng được 2 lần (chống nhìn trộm mã).
 * Không có Redis (test) thì chỉ kiểm đúng sai.
 */
export async function consumeTotp(
  redis: RedisTokenService | undefined,
  adminId: string,
  secret: string,
  code: string | undefined,
): Promise<boolean> {
  if (!adminTotpRequired()) return true;
  if (!code) return false;
  const step = totpStep(secret, code);
  if (step === null) return false;
  return redis
    ? redis.set(`admin:totp:${adminId}:${step}`, "1", 120, true)
    : true;
}

// Email không tồn tại vẫn chạy Argon2 trên hash giả: thời gian phản hồi không lộ email Admin nào có thật
let dummyHash: Promise<string> | null = null;

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly jwt: JwtService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  // Đăng nhập = mật khẩu + TOTP bắt buộc; sai bất kỳ phần nào trả cùng 1 thông báo
  // Khóa theo cặp email + IP: người ngoài nhập sai cố ý không khóa được Admin thật ở máy khác
  public async login(email: string, password: string, code: string | undefined, ip = "") {
    const mail = email.toLowerCase();
    // Tăng đếm trước rồi so (không race khi gửi song song); thành công thì xóa đếm theo IP
    const failKey = `admin:login:fail:${mail}:${ip}`;
    const emailKey = `admin:login:email:${mail}`;
    const [byIp, byEmail] = this.redis
      ? await Promise.all([
          this.redis.incr(failKey, ADMIN_LOGIN_FAIL_WINDOW_SECONDS),
          this.redis.incr(emailKey, ADMIN_LOGIN_FAIL_WINDOW_SECONDS * 4),
        ])
      : [0, 0];
    if (byIp > ADMIN_LOGIN_MAX_FAILS || byEmail > ADMIN_LOGIN_EMAIL_MAX_FAILS)
      throw new HttpException(
        "Đăng nhập sai quá nhiều lần, thử lại sau",
        HttpStatus.TOO_MANY_REQUESTS,
      );

    const admin = await this.prisma.adminUser.findUnique({
      where: { email: mail },
    });
    const passwordOk = await verifyPassword(
      password,
      admin?.passwordHash ??
        (await (dummyHash ??= hashPassword("dummy-password"))),
    );
    const ok =
      !!admin &&
      !admin.disabled &&
      passwordOk &&
      (await consumeTotp(this.redis, admin.id, admin.totpSecret, code));
    if (!ok)
      throw new UnauthorizedException(
        "Email, mật khẩu hoặc mã xác thực không đúng",
      );

    await this.redis?.del(failKey);
    await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });
    await writeAudit(this.prisma, {
      admin: { sub: admin.id },
      action: "auth.login",
    });
    const payload: AdminPayload = {
      sub: admin.id,
      email: admin.email,
      role: admin.role,
      typ: "admin",
    };
    return {
      accessToken: await this.jwt.signAsync(payload, {
        secret: adminJwtSecret(),
        expiresIn: ADMIN_TOKEN_TTL_SECONDS,
      }),
      admin: { id: admin.id, email: admin.email, role: admin.role },
    };
  }
}
