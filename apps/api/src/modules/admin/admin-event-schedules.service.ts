import { isDeepStrictEqual } from "node:util";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  EventScheduleStatus,
  Prisma,
  PrismaClient,
  readEventDefinition,
  readEventCatalog,
  type EventSchedule,
} from "@avoria/database";
import { OpsEventCreateSchema, OpsEventEditSchema } from "@avoria/contracts";
import {
  DAY_MS,
  EventComponentsSchema,
  EventOverrideSchema,
  EventTargetsSchema,
} from "@avoria/game-config";
import { writeAudit } from "./audit";
import type { AdminPayload } from "./admin-rbac";

const eventJson = {
  enabledComponents: EventComponentsSchema,
  communityGoalTargets: EventTargetsSchema,
  configOverride: EventOverrideSchema.nullable(),
};
export const EventCreateSchema = OpsEventCreateSchema.extend(eventJson);
export const EventEditSchema = OpsEventEditSchema.extend({
  enabledComponents: eventJson.enabledComponents.optional(),
  communityGoalTargets: eventJson.communityGoalTargets.optional(),
  configOverride: eventJson.configOverride.optional(),
});
type EventCreate = ReturnType<typeof EventCreateSchema.parse>;
type EventEdit = ReturnType<typeof EventEditSchema.parse>;

const { DRAFT, SCHEDULED, LIVE, ENDED, CLOSED } = EventScheduleStatus;
type Tx = Prisma.TransactionClient;

@Injectable()
export class AdminEventSchedulesService {
  constructor(private readonly prisma: PrismaClient) {}

  templates(startsAt: Date) {
    return readEventCatalog(this.prisma, startsAt);
  }

  list(): Promise<EventSchedule[]> {
    return this.prisma.eventSchedule.findMany({
      orderBy: [{ startsAt: "desc" }, { id: "asc" }],
    });
  }

  async create(
    admin: AdminPayload,
    { reason, ...input }: EventCreate,
  ): Promise<EventSchedule> {
    const data = {
      ...input,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      claimEndsAt: new Date(input.claimEndsAt),
    };
    return this.prisma.$transaction(async (tx) => {
      await this.validate(tx, { ...data, status: DRAFT });
      const after = await tx.eventSchedule.create({
        data: {
          ...data,
          configOverride: data.configOverride ?? Prisma.DbNull,
          createdBy: admin.sub,
        },
      });
      await writeAudit(tx, {
        admin,
        action: "ops.event.create",
        targetType: "event_schedule",
        targetId: after.id,
        reason,
        after,
      });
      return after;
    });
  }

  edit(admin: AdminPayload, id: string, { reason, ...input }: EventEdit) {
    return this.change(
      admin,
      id,
      reason,
      "ops.event.edit",
      async (tx, before) => {
        const { startsAt, endsAt, claimEndsAt, configOverride, ...fields } =
          input;
        const dates = {
          startsAt:
            startsAt === undefined ? before.startsAt : new Date(startsAt),
          endsAt: endsAt === undefined ? before.endsAt : new Date(endsAt),
          claimEndsAt:
            claimEndsAt === undefined
              ? before.claimEndsAt
              : new Date(claimEndsAt),
        };
        const next = {
          ...before,
          ...fields,
          ...dates,
          configOverride:
            configOverride === undefined
              ? before.configOverride
              : configOverride,
        };
        await this.validate(tx, next, before);
        return tx.eventSchedule.update({
          where: { id },
          data: {
            ...fields,
            ...dates,
            configOverride:
              configOverride === null ? Prisma.DbNull : configOverride,
          },
        });
      },
    );
  }

  schedule(admin: AdminPayload, id: string, reason: string, updatedAt: Date) {
    return this.change(
      admin,
      id,
      reason,
      "ops.event.schedule",
      async (tx, before) => {
        if (+before.updatedAt !== +updatedAt)
          throw new ConflictException(
            "Bản nháp đã thay đổi. Làm mới danh sách và kiểm tra lại trước khi lên lịch.",
          );
        if (before.status !== DRAFT)
          throw new ConflictException("Chỉ có thể lên lịch cho bản nháp");
        await this.validate(tx, { ...before, status: SCHEDULED }, before);
        return tx.eventSchedule.update({
          where: { id },
          data: { status: SCHEDULED },
        });
      },
    );
  }

  toggle(
    admin: AdminPayload,
    id: string,
    reason: string,
    enabledComponents: EventCreate["enabledComponents"],
  ) {
    return this.change(admin, id, reason, "ops.event.toggle", (tx, before) => {
      if (before.status === CLOSED)
        throw new ConflictException("Lịch sự kiện đã đóng");
      return tx.eventSchedule.update({
        where: { id },
        data: { enabledComponents },
      });
    });
  }

  private change(
    admin: AdminPayload,
    id: string,
    reason: string,
    action: string,
    mutate: (tx: Tx, before: EventSchedule) => Promise<EventSchedule>,
  ): Promise<EventSchedule> {
    return this.prisma.$transaction(async (tx) => {
      // Serialize các thao tác kiểm tra overlap, khóa cùng row với event-close worker.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(66002)`;
      await tx.$queryRaw`SELECT id FROM event_schedules WHERE id = ${id} FOR NO KEY UPDATE`;
      const before = await tx.eventSchedule.findUnique({ where: { id } });
      if (!before) throw new NotFoundException("Không tìm thấy lịch sự kiện");
      const after = await mutate(tx, before);
      await writeAudit(tx, {
        admin,
        action,
        targetType: "event_schedule",
        targetId: id,
        reason,
        before,
        after,
      });
      return after;
    });
  }

  private async validate(
    tx: Tx,
    next: Pick<
      EventSchedule,
      | "startsAt"
      | "endsAt"
      | "claimEndsAt"
      | "status"
      | "eventCode"
      | "configOverride"
    > & { communityGoalTargets: Prisma.JsonValue; id?: string },
    before?: EventSchedule,
    now = new Date(),
  ) {
    if (!(next.startsAt < next.endsAt && next.endsAt <= next.claimEndsAt)) {
      throw new BadRequestException(
        "Thứ tự thời gian phải là bắt đầu < kết thúc ≤ hết hạn nhận thưởng",
      );
    }
    if (before) {
      if (before.status === CLOSED)
        throw new ConflictException("Lịch sự kiện đã đóng");
      if (before.status === LIVE || before.status === ENDED) {
        if (
          next.eventCode !== before.eventCode ||
          +next.startsAt !== +before.startsAt ||
          !isDeepStrictEqual(next.configOverride, before.configOverride) ||
          !isDeepStrictEqual(
            next.communityGoalTargets,
            before.communityGoalTargets,
          )
        ) {
          throw new ConflictException(
            "Không thể đổi mã, thời điểm bắt đầu, config hoặc mục tiêu của sự kiện đã chạy",
          );
        }
      }
      const extension = +next.endsAt - +before.endsAt;
      if (extension > 7 * DAY_MS)
        throw new BadRequestException("Chỉ được kéo dài tối đa 7 ngày");
      if (
        extension < 0 &&
        (+before.endsAt - +now < DAY_MS || next.endsAt <= now)
      ) {
        throw new BadRequestException(
          "Không thể rút ngắn khi còn dưới 24 giờ hoặc kết thúc trong quá khứ",
        );
      }
      if (extension !== 0 && before.status === ENDED) {
        throw new ConflictException("Sự kiện đã kết thúc");
      }
    }
    const definition = await readEventDefinition(tx, next);
    if (!definition)
      throw new BadRequestException("Mã sự kiện chưa có trong config");
    if (next.status === DRAFT) return;
    const others = await tx.eventSchedule.findMany({
      where: {
        ...(next.id ? { id: { not: next.id } } : {}),
        status: { in: [SCHEDULED, LIVE, ENDED] },
        startsAt: { lte: next.claimEndsAt },
        claimEndsAt: { gte: next.startsAt },
      },
    });
    for (const other of others) {
      const otherDefinition = await readEventDefinition(tx, other);
      if (
        !otherDefinition ||
        otherDefinition.currency.code === definition.currency.code
      ) {
        throw new ConflictException(
          "Lịch trùng khoảng thời gian sử dụng cùng loại vé",
        );
      }
    }
  }
}
