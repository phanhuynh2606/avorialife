import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@avoria/database";
import type { AdminPayload } from "./admin-rbac";
import { currentRequestId } from "../../common/request-context";

export const CurrentAdmin = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AdminPayload =>
    ctx.switchToHttp().getRequest().admin,
);

/** Ghi audit trong cùng transaction với thay đổi: không có chuyện đổi dữ liệu mà thiếu dấu vết. */
export async function writeAudit(
  db: Prisma.TransactionClient | PrismaClient,
  entry: {
    admin: Pick<AdminPayload, "sub"> | null;
    action: string;
    targetType?: string;
    targetId?: string;
    reason?: string;
    before?: unknown;
    after?: unknown;
  },
): Promise<void> {
  const json = (v: unknown) =>
    v === undefined
      ? undefined
      : (JSON.parse(
          JSON.stringify(v, (_, x) =>
            typeof x === "bigint" ? x.toString() : x,
          ),
        ) as Prisma.InputJsonValue);
  await db.auditLog.create({
    data: {
      actorType: entry.admin ? "ADMIN" : "SYSTEM",
      actorId: entry.admin?.sub,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      reason: entry.reason,
      before: json(entry.before),
      after: json(entry.after),
      correlationId: currentRequestId(),
    },
  });
}
