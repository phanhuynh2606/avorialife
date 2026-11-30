import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  PrismaClient,
  type MailBroadcast,
  type Prisma,
} from "@avoria/database";
import {
  fitsBroadcastItemStacks,
  type OpsAnnouncementWrite,
  type OpsBroadcastWrite,
  type OpsMaintenanceWrite,
} from "@avoria/contracts";
import { GameConfigService } from "../game-config/game-config.service";
import { OpsStatusService } from "../ops/ops-status.service";
import type { AdminPayload } from "./admin-rbac";
import { writeAudit } from "./audit";

type Tx = Prisma.TransactionClient;
const orderBy = { startsAt: "desc" } as const;

@Injectable()
export class AdminOpsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly status: OpsStatusService,
    private readonly config: GameConfigService,
  ) {}

  announcements() {
    return this.prisma.announcement.findMany({ orderBy });
  }

  maintenance() {
    return this.prisma.maintenanceWindow.findMany({ orderBy });
  }

  broadcasts(): Promise<MailBroadcast[]> {
    return this.prisma.mailBroadcast.findMany({
      orderBy: { createdAt: "desc" },
    });
  }

  async saveAnnouncement(
    admin: AdminPayload,
    input: OpsAnnouncementWrite,
    id?: string,
  ) {
    const { reason, startsAt, endsAt, ...fields } = input;
    const data = {
      ...fields,
      startsAt: new Date(startsAt),
      endsAt: new Date(endsAt),
    };
    const result = await this.prisma.$transaction(async (tx) => {
      if (id)
        await tx.$queryRaw`SELECT id FROM announcements WHERE id = ${id} FOR NO KEY UPDATE`;
      const before = id
        ? await tx.announcement.findUnique({ where: { id } })
        : null;
      if (id && !before)
        throw new NotFoundException("Không tìm thấy thông báo");
      const after = id
        ? await tx.announcement.update({ where: { id }, data })
        : await tx.announcement.create({
            data: { ...data, createdBy: admin.sub },
          });
      await writeAudit(tx, {
        admin,
        action: id ? "ops.announcement.edit" : "ops.announcement.create",
        targetType: "announcement",
        targetId: after.id,
        reason,
        before,
        after,
      });
      return after;
    });
    await this.status.invalidate();
    return result;
  }

  async createMaintenance(admin: AdminPayload, input: OpsMaintenanceWrite) {
    const { reason, startsAt, endsAt, ...fields } = input;
    const result = await this.prisma.$transaction(async (tx) => {
      const after = await tx.maintenanceWindow.create({
        data: {
          ...fields,
          startsAt: new Date(startsAt),
          endsAt: new Date(endsAt),
          createdBy: admin.sub,
        },
      });
      await writeAudit(tx, {
        admin,
        action: "ops.maintenance.create",
        targetType: "maintenance_window",
        targetId: after.id,
        reason,
        after,
      });
      return after;
    });
    await this.status.invalidate();
    return result;
  }

  editMaintenance(admin: AdminPayload, id: string, input: OpsMaintenanceWrite) {
    const { reason, startsAt, endsAt, ...fields } = input;
    return this.changeMaintenance(admin, id, reason, "ops.maintenance.edit", {
      ...fields,
      startsAt: new Date(startsAt),
      endsAt: new Date(endsAt),
    });
  }

  cancelMaintenance(admin: AdminPayload, id: string, reason: string) {
    return this.changeMaintenance(admin, id, reason, "ops.maintenance.cancel", {
      cancelledAt: new Date(),
    });
  }

  private async changeMaintenance(
    admin: AdminPayload,
    id: string,
    reason: string,
    action: string,
    data: Pick<
      Prisma.MaintenanceWindowUpdateInput,
      "mode" | "message" | "startsAt" | "endsAt" | "cancelledAt"
    >,
  ) {
    const result = await this.prisma.$transaction(async (tx: Tx) => {
      await tx.$queryRaw`SELECT id FROM maintenance_windows WHERE id = ${id} FOR NO KEY UPDATE`;
      const before = await tx.maintenanceWindow.findUnique({ where: { id } });
      if (!before) throw new NotFoundException("Không tìm thấy lịch bảo trì");
      if (before.cancelledAt)
        throw new ConflictException("Lịch bảo trì đã hủy");
      const after = await tx.maintenanceWindow.update({ where: { id }, data });
      await writeAudit(tx, {
        admin,
        action,
        targetType: "maintenance_window",
        targetId: id,
        reason,
        before,
        after,
      });
      return after;
    });
    await this.status.invalidate();
    return result;
  }

  async createBroadcast(
    admin: AdminPayload,
    input: OpsBroadcastWrite,
  ): Promise<MailBroadcast> {
    if (input.rewardItems.length) {
      const { data } = await this.config.get("inventory");
      if (!fitsBroadcastItemStacks(input.rewardItems, data.MAX_STACK)) {
        throw new BadRequestException(
          "Mỗi thư chỉ được đính kèm tối đa 5 ngăn vật phẩm",
        );
      }
    }
    return this.prisma.$transaction(async (tx) => {
      const codes = input.rewardItems.map(({ code }) => code);
      if (
        codes.length &&
        (await tx.itemDefinition.count({ where: { code: { in: codes } } })) !==
          codes.length
      ) {
        throw new BadRequestException("Có mã vật phẩm chưa tồn tại");
      }
      const after = await tx.mailBroadcast.create({
        data: { ...input, createdBy: admin.sub },
      });
      await writeAudit(tx, {
        admin,
        action: "ops.broadcast.create",
        targetType: "mail_broadcast",
        targetId: after.id,
        reason: input.reason,
        after,
      });
      return after;
    });
  }
}
