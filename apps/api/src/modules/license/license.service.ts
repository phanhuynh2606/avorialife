import { randomInt } from "node:crypto";
import { z } from "zod";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  applyLedger,
  DrivingExamPhase,
  findLiveNpcRide,
  PrismaClient,
  type DrivingExamAttempt,
  type Prisma,
} from "@avoria/database";
import {
  DRIVING_PATH_GRACE_MS,
  drivingExamStart,
  drivingPathKey,
  gradeDrivingPractice,
  gradeDrivingTheory,
  type DrivingTraceSample,
} from "@avoria/domain";
import {
  DRIVING_LICENSE,
  DRIVING_GROUND,
  DRIVING_CHECK_IN,
  DRIVING_STATIONS,
  atDrivingStation,
  drivingCoursePrecinct,
  DrivingExamSnapshotSchema,
  DrivingLicenseSchema,
  LICENSE_CENTER_POI,
  SHIPPER_CLASS,
  shipperClassForVehicle,
  type VehicleDef,
} from "@avoria/game-config";
import {
  DRIVING_EXAM_ACTION,
  DRIVING_THEORY_RESULT,
  type DrivingExamBoard,
  type DrivingExamCommand,
  type DrivingExamView,
} from "@avoria/contracts";
import { lockPlayer } from "../../common/player-state";
import { assertNearPoi } from "../../common/poi-range";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { GameConfigService } from "../game-config/game-config.service";

const { THEORY, SAFETY, PRACTICE, FAILED, PASSED } = DrivingExamPhase;
const activePhases = [THEORY, SAFETY, PRACTICE];
const VEHICLE_REQUIREMENTS = {
  [DRIVING_LICENSE.A1]: {
    kind: SHIPPER_CLASS.MOTO,
    message: "Cần có xe máy hoặc xe điện để thi bằng A1",
  },
  [DRIVING_LICENSE.B]: {
    kind: SHIPPER_CLASS.CAR,
    message: "Cần có ô tô để thi bằng B",
  },
};
const isActive = (attempt: DrivingExamAttempt) =>
  attempt.phase !== FAILED && attempt.phase !== PASSED;

async function ownedVehicleClasses(
  db: Prisma.TransactionClient,
  playerId: string,
  fleet: Record<string, VehicleDef>,
) {
  const owned = await db.playerVehicle.findMany({
    where: { playerId },
    select: { kind: true },
  });
  return new Set(owned.map(({ kind }) => shipperClassForVehicle(fleet[kind])));
}

type Snapshot = ReturnType<typeof DrivingExamSnapshotSchema.parse>;
const examPresence = z.object({
  exam: z.object({
    attemptId: z.string(),
    cityVisit: z.string().min(1),
    vehicle: z.string().nullish(),
    x: z.number().finite(),
    y: z.number().finite(),
  }),
});

const lobbyPresence = z.object({
  interiorCode: z.literal(DRIVING_GROUND.code),
  riding: z.literal(false),
  lobby: z.object({ x: z.number().finite(), y: z.number().finite() }),
});

function view(
  attempt: DrivingExamAttempt,
  next = attempt.phase === PRACTICE ? 1 : 0,
): DrivingExamView {
  const snapshot = DrivingExamSnapshotSchema.parse(attempt.snapshot);
  return {
    id: attempt.id,
    license: attempt.license,
    phase: attempt.phase,
    deadlineAt: attempt.deadlineAt?.toISOString() ?? null,
    retryAt: attempt.retryAt?.toISOString() ?? null,
    result: attempt.result,
    next,
    course: snapshot.course,
    questions:
      attempt.phase === THEORY
        ? snapshot.questions.map(({ text, options, critical }) => ({
            text,
            options,
            critical,
          }))
        : [],
  };
}

@Injectable()
export class LicenseService {
  constructor(
    private readonly db: PrismaClient,
    private readonly redis: RedisTokenService,
    private readonly config: GameConfigService,
  ) {}

  async board(playerId: string): Promise<DrivingExamBoard> {
    const [{ data }, ownedClasses, player, attempts] = await Promise.all([
      this.config.get("shipper"),
      this.config
        .get("vehicles")
        .then(({ data: fleet }) =>
          ownedVehicleClasses(this.db, playerId, fleet),
        ),
      this.db.player.findUniqueOrThrow({
        where: { id: playerId },
        select: { drivingLicenses: true },
      }),
      Promise.all(
        Object.values(DRIVING_LICENSE).map((license) =>
          this.db.drivingExamAttempt.findFirst({
            where: { playerId, license },
            orderBy: { createdAt: "desc" },
          }),
        ),
      ),
    ]);
    const {
      feeXu,
      questionCount,
      passScore,
      practicalSeconds,
      practicalSecondsB,
      retryCooldown,
    } = data.drivingExam;
    const now = Date.now();
    const views = await Promise.all(
      attempts
        .filter((attempt) => attempt !== null)
        .map((attempt) =>
          attempt.phase === PRACTICE &&
          attempt.deadlineAt &&
          now >= attempt.deadlineAt.getTime() + DRIVING_PATH_GRACE_MS
            ? this.advance(playerId, {
                action: DRIVING_EXAM_ACTION.JUDGE,
                attemptId: attempt.id,
              })
            : view(attempt),
        ),
    );
    return {
      attempts: views,
      missingVehicleReasons: Object.fromEntries(
        Object.entries(VEHICLE_REQUIREMENTS)
          .filter(([, requirement]) => !ownedClasses.has(requirement.kind))
          .map(([license, requirement]) => [license, requirement.message]),
      ),
      licenses: [
        ...new Set([
          ...player.drivingLicenses,
          ...views
            .filter((attempt) => attempt.phase === PASSED)
            .map((attempt) => attempt.license),
        ]),
      ],
      offer: {
        feeXu,
        questionCount,
        passScore,
        practicalSeconds,
        practicalSecondsB,
        retryCooldown,
      },
      serverNow: new Date().toISOString(),
    };
  }

  async start(playerId: string, code: string, key: string) {
    const license = DrivingLicenseSchema.safeParse(code);
    if (!license.success)
      throw new BadRequestException("Hạng bằng lái không hợp lệ");
    const [{ data }, { data: fleet }] = await Promise.all([
      this.config.get("shipper"),
      this.config.get("vehicles"),
    ]);
    const cfg = data.drivingExam;
    return this.db.$transaction(async (tx) => {
      const player = await lockPlayer(tx, playerId);
      const duplicate = await tx.drivingExamAttempt.findUnique({
        where: { playerId_requestKey: { playerId, requestKey: key } },
      });
      if (duplicate) {
        if (duplicate.license !== license.data)
          throw new ConflictException("Mã yêu cầu đã dùng cho hạng bằng khác");
        return view(duplicate);
      }
      const [active, previous] = await Promise.all([
        tx.drivingExamAttempt.findFirst({
          where: { playerId, phase: { in: activePhases } },
        }),
        tx.drivingExamAttempt.findFirst({
          where: { playerId, license: license.data },
          orderBy: { createdAt: "desc" },
        }),
      ]);
      const now = Date.now();
      if (await findLiveNpcRide(tx, playerId, new Date(now)))
        throw new ConflictException(
          "Hãy kết thúc chuyến Crab trước khi đăng ký sát hạch.",
        );
      const eligibility = drivingExamStart(
        {
          active: !!active,
          licensed: player.drivingLicenses.includes(license.data),
          retryAt: previous?.retryAt?.getTime() ?? 0,
        },
        now,
      );
      if (eligibility === "active")
        throw new ConflictException(
          "Hãy tiếp tục hoặc chọn Bỏ lượt thi trong bảng Trung tâm sát hạch trước khi đăng ký lại",
        );
      if (eligibility === "licensed")
        throw new ConflictException("Bạn đã có bằng lái hạng này");
      if (eligibility === "cooldown")
        throw new BadRequestException(
          "Chưa hết thời gian chờ. Xem thời gian còn lại trong bảng Trung tâm sát hạch",
        );
      const requirement = VEHICLE_REQUIREMENTS[license.data];
      const ownedClasses = await ownedVehicleClasses(tx, playerId, fleet);
      if (!ownedClasses.has(requirement.kind))
        throw new BadRequestException(requirement.message);
      if (
        !player.activeVehicle ||
        shipperClassForVehicle(fleet[player.activeVehicle]) !== requirement.kind
      )
        throw new BadRequestException(
          "Chọn xe đúng hạng bằng trước khi đăng ký sát hạch",
        );
      if (drivingCoursePrecinct(cfg.courses[license.data].checkpoints[0]!)) {
        await this.assertLobbyStation(
          playerId,
          DRIVING_CHECK_IN,
          "Hãy đến quầy check-in để đăng ký sát hạch",
        );
      } else if (!(await this.atLobbyStation(playerId, DRIVING_CHECK_IN))) {
        await assertNearPoi(this.redis, playerId, LICENSE_CENTER_POI.code, {
          outdoorsOnly: true,
        });
      }
      const critical = cfg.questions.find((q) => q.critical)!;
      const pool = cfg.questions.filter((q) => !q.critical);
      const questions = [critical];
      while (questions.length < cfg.questionCount)
        questions.push(pool.splice(randomInt(pool.length), 1)[0]!);
      for (let i = questions.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [questions[i], questions[j]] = [questions[j]!, questions[i]!];
      }
      // Cố định đề và sa hình đã trả phí để Admin publish giữa lượt không đổi luật.
      const attempt = await tx.drivingExamAttempt.create({
        data: {
          playerId,
          license: license.data,
          requestKey: key,
          snapshot: {
            questions,
            passScore: cfg.passScore,
            retryCooldown: cfg.retryCooldown,
            practicalSeconds:
              license.data === DRIVING_LICENSE.B
                ? cfg.practicalSecondsB
                : cfg.practicalSeconds,
            course: cfg.courses[license.data],
          },
        },
      });
      const fee = cfg.feeXu[license.data];
      if (fee > 0)
        await applyLedger(
          tx,
          playerId,
          [{ currency: "GOLD", delta: -BigInt(fee) }],
          "DRIVING_EXAM_FEE",
          { type: "driving_exam", id: attempt.id },
          `driving-exam:${key}`,
        );
      return view(attempt);
    });
  }

  async advance(
    playerId: string,
    command: Exclude<DrivingExamCommand, { action: "start" }>,
  ) {
    return this.db.$transaction(async (tx) => {
      const player = await lockPlayer(tx, playerId);
      const attempt = await tx.drivingExamAttempt.findFirst({
        where: { id: command.attemptId, playerId },
      });
      if (!attempt) throw new NotFoundException("Không tìm thấy lượt thi");
      if (!isActive(attempt)) return view(attempt);
      const snapshot = DrivingExamSnapshotSchema.parse(attempt.snapshot);
      const now = new Date();
      const save = async (data: Prisma.DrivingExamAttemptUpdateInput) =>
        view(
          await tx.drivingExamAttempt.update({
            where: { id: attempt.id },
            data,
          }),
        );
      const fail = (result: string, failedAt = now) =>
        save({
          phase: FAILED,
          result,
          retryAt: new Date(failedAt.getTime() + snapshot.retryCooldown * 1000),
        });
      if (command.action === DRIVING_EXAM_ACTION.ABANDON)
        return fail("abandoned");
      if (
        command.action === DRIVING_EXAM_ACTION.THEORY &&
        attempt.phase === THEORY
      ) {
        const precinct = drivingCoursePrecinct(snapshot.course.checkpoints[0]!);
        if (precinct) {
          await this.assertLobbyStation(
            playerId,
            DRIVING_STATIONS[precinct].theory,
            "Hãy vào đúng bàn thi lý thuyết trước khi nộp bài",
          );
        } else if (
          !(await this.atLobbyStation(
            playerId,
            DRIVING_STATIONS[DrivingLicenseSchema.parse(attempt.license)]
              .theory,
          ))
        ) {
          await assertNearPoi(this.redis, playerId, LICENSE_CENTER_POI.code, {
            outdoorsOnly: true,
          });
        }
        if (
          command.answers.length !== snapshot.questions.length ||
          command.answers.some(
            (answer, i) => answer >= snapshot.questions[i]!.options.length,
          )
        )
          throw new BadRequestException(
            "Hãy chọn một đáp án hợp lệ cho mỗi câu hỏi",
          );
        const result = gradeDrivingTheory(
          snapshot.questions,
          command.answers,
          snapshot.passScore,
        );
        return result === DRIVING_THEORY_RESULT.PASSED
          ? save({ phase: SAFETY })
          : fail(result);
      }
      if (
        command.action === DRIVING_EXAM_ACTION.SAFETY &&
        attempt.phase === SAFETY
      )
        return save(await this.startPractice(attempt, snapshot));
      if (
        command.action === DRIVING_EXAM_ACTION.JUDGE &&
        attempt.phase === PRACTICE &&
        attempt.startedAt &&
        attempt.deadlineAt &&
        attempt.cityVisit
      ) {
        const samples = (await this.redis.readList(drivingPathKey(attempt.id)))
          .reverse()
          .map((raw): DrivingTraceSample => JSON.parse(raw));
        const start = attempt.startedAt.getTime();
        const deadline = attempt.deadlineAt.getTime();
        const { result, next } = gradeDrivingPractice(
          samples,
          {
            course: snapshot.course,
            start,
            deadline,
            cityVisit: attempt.cityVisit,
          },
          now.getTime(),
        );
        // Chờ nhịp ghi cuối để vẫn tính lượt qua đích sát giờ.
        if (
          result === "running" ||
          (result === "timeout" &&
            now.getTime() < deadline + DRIVING_PATH_GRACE_MS)
        )
          return view(attempt, next);
        if (result !== "passed")
          return fail(result, result === "timeout" ? attempt.deadlineAt : now);
        if (!player.drivingLicenses.includes(attempt.license))
          await tx.player.update({
            where: { id: playerId },
            data: { drivingLicenses: { push: attempt.license } },
          });
        return save({ phase: PASSED, result });
      }
      return view(attempt);
    });
  }

  private async assertLobbyStation(
    playerId: string,
    station: { x: number; y: number; r: number },
    message: string,
  ) {
    if (!(await this.atLobbyStation(playerId, station)))
      throw new BadRequestException(message);
  }

  private async atLobbyStation(
    playerId: string,
    station: { x: number; y: number; r: number },
  ) {
    const raw = await this.redis.get(`presence:${playerId}`);
    const parsed = lobbyPresence.safeParse(raw ? JSON.parse(raw) : null);
    return parsed.success && atDrivingStation(parsed.data.lobby, station);
  }

  private async startPractice(attempt: DrivingExamAttempt, snapshot: Snapshot) {
    const [raw, { data: fleet }] = await Promise.all([
      this.redis.get("presence:" + attempt.playerId),
      this.config.get("vehicles"),
    ]);
    const parsed = examPresence.safeParse(raw ? JSON.parse(raw) : null);
    const presence = parsed.success ? parsed.data.exam : null;
    if (presence?.attemptId !== attempt.id)
      throw new BadRequestException("Hãy vào Bãi sát hạch để bắt đầu");
    const code = presence?.vehicle;
    const kind =
      code && Object.hasOwn(fleet, code)
        ? shipperClassForVehicle(fleet[code])
        : null;
    const expected =
      VEHICLE_REQUIREMENTS[DrivingLicenseSchema.parse(attempt.license)].kind;
    const start = snapshot.course.checkpoints[0]!;
    if (kind !== expected)
      throw new BadRequestException(
        expected === SHIPPER_CLASS.MOTO
          ? "Hãy lên xe máy hoặc xe điện để thi A1"
          : "Hãy lên ô tô để thi bằng B",
      );
    if (
      Math.hypot(presence.x - start.x, presence.y - start.y) >
      snapshot.course.checkpointRadiusM
    )
      throw new BadRequestException("Hãy dừng xe trong vòng vạch xuất phát");
    const startedAt = new Date();
    return {
      phase: PRACTICE,
      startedAt,
      deadlineAt: new Date(
        startedAt.getTime() + snapshot.practicalSeconds * 1000,
      ),
      cityVisit: presence.cityVisit,
    };
  }
}
