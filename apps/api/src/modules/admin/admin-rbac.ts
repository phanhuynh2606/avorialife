import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@avoria/database";
import type { AdminRole } from "@avoria/database";

// RBAC theo action ở server (ADR-027): P1 chỉ dùng OWNER nhưng mỗi endpoint khai báo action riêng
export const ADMIN_PERMISSIONS = {
  "players.read": ["OWNER", "OPERATOR", "SUPPORT"],
  "players.adjust": ["OWNER"],
  "players.moderate": ["OWNER", "OPERATOR"],
  "players.reset_password": ["OWNER", "OPERATOR"],
  "reports.read": ["OWNER", "OPERATOR", "SUPPORT"],
  "reports.resolve": ["OWNER", "OPERATOR"],
  "chat.banned_words": ["OWNER", "OPERATOR"],
  "config.read": ["OWNER", "OPERATOR", "SUPPORT"],
  "config.publish": ["OWNER"],
  "giftcodes.manage": ["OWNER", "OPERATOR"],
  "audit.read": ["OWNER"],
  "analytics.read": ["OWNER"],
  "ops.manage": ["OWNER", "OPERATOR"],
  "ops.broadcast": ["OWNER"],
} as const satisfies Record<string, readonly AdminRole[]>;
export type AdminAction = keyof typeof ADMIN_PERMISSIONS;

export interface AdminPayload {
  sub: string;
  email: string;
  role: AdminRole;
  typ: "admin";
}

// Secret riêng: token người chơi không bao giờ qua được guard Admin
export const adminJwtSecret = () =>
  process.env.ADMIN_JWT_SECRET ||
  "dev-insecure-admin-secret-replace-in-production";

const ACTION_KEY = "adminAction";
export const AdminAction = (action: AdminAction) =>
  SetMetadata(ACTION_KEY, action);

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaClient,
  ) {}

  public async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
    const admin = token
      ? await this.jwt
          .verifyAsync<AdminPayload>(token, { secret: adminJwtSecret() })
          .catch(() => null)
      : null;
    if (!admin || admin.typ !== "admin")
      throw new UnauthorizedException("Cần đăng nhập Admin");
    // Khóa hoặc hạ quyền Admin có hiệu lực ngay: role lấy từ DB, không tin role trong token cũ
    const row = await this.prisma.adminUser.findUnique({
      where: { id: admin.sub },
      select: { role: true, disabled: true },
    });
    if (!row || row.disabled)
      throw new UnauthorizedException("Tài khoản Admin đã bị khóa");
    admin.role = row.role;

    const action = this.reflector.get<AdminAction | undefined>(
      ACTION_KEY,
      ctx.getHandler(),
    );
    // Endpoint quên khai báo action thì chặn, không mặc định cho qua
    if (
      !action ||
      !(ADMIN_PERMISSIONS[action] as readonly string[]).includes(admin.role)
    )
      throw new ForbiddenException("Không có quyền thực hiện thao tác này");
    req.admin = admin;
    return true;
  }
}
