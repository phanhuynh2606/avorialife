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
  drivingExamStart,
  gradeDrivingTheory,
} from "@avoria/domain";
import {
  DRIVING_LICENSE,
  DRIVING_SCORE,
  drivingScore,
  DRIVING_GROUND,
  DRIVING_CHECK_IN,
  DRIVING_STATIONS,
  atDrivingStation,
  drivingCoursePrecinct,
  DrivingExamSnapshotSchema,
  DrivingLicenseSchema,
  LICENSE_CENTER_POI,
  EXAM_VEHICLES,
} from "@avoria/game-config";
import { drawDrivingTheory } from "@avoria/game-config/driving-theory";
import {
  DRIVING_EXAM_ACTION,
  DRIVING_THEORY_RESULT,
  type DrivingExamBoard,
  type DrivingExamCommand,
  type DrivingExamView,
  type DrivingFault,
} from "@avoria/contracts";
import { lockPlayer } from "../../common/player-state";
import { assertNearPoi } from "../../common/poi-range";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { GameConfigService } from "../game-config/game-config.service";

// Chờ client báo kết quả sát giờ trước khi đóng lượt vì hết giờ.
const REPORT_GRACE_MS = 10_000;
const { THEORY, SAFETY, PRACTICE, FAILED, PASSED } = DrivingExamPhase;
const activePhases = [THEORY, SAFETY, PRACTICE];
const isActive = (attempt: DrivingExamAttempt) =>
  attempt.phase !== FAILED && attempt.phase !== PASSED;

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
    faults: attempt.faults as DrivingFault[],
    next,
    course: snapshot.course,
    questions:
      attempt.phase === THEORY
        ? snapshot.questions.map(({ text, options, critical, image }) => ({
            ...(image && { image }),
            text,
            options,
            critical,
          }))
        : [],
  };
}

// PO chọn để client chấm sa hình (23/12/2026); máy chủ chỉ lưu và loại lượt đậu nhanh hơn xe chạy hết đường.
const MAX_COURSE_MPS = 20;
const minPracticeMs = ({ checkpoints }: Snapshot["course"]) =>
  (checkpoints.reduce(
    (sum, p, i) =>
      i ? sum + Math.hypot(p.x - checkpoints[i - 1]!.x, p.y - checkpoints[i - 1]!.y) : 0,
    0,
  ) /
    MAX_COURSE_MPS) *
  1000;

@Injectable()
export class LicenseService {
  constructor(
    private readonly db: PrismaClient,
    private readonly redis: RedisTokenService,
    private readonly config: GameConfigService,
  ) {}

  async board(playerId: string): Promise<DrivingExamBoard> {
    const [{ data }, player, attempts] = await Promise.all([
      this.config.get("shipper"),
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
      questionCountB,
      passScoreB,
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
          now >= attempt.deadlineAt.getTime() + REPORT_GRACE_MS
            ? this.advance(playerId, {
                action: DRIVING_EXAM_ACTION.JUDGE,
                attemptId: attempt.id,
              })
            : view(attempt),
        ),
    );
    return {
      attempts: views,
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
        questionCountB,
        passScoreB,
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
    const { data } = await this.config.get("shipper");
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
      // Cố định đề và sa hình đã trả phí để Admin publish giữa lượt không đổi luật.
      const attempt = await tx.drivingExamAttempt.create({
        data: {
          playerId,
          license: license.data,
          requestKey: key,
          snapshot: {
            ...drawDrivingTheory(cfg, license.data, randomInt),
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
      const fail = (result: string, failedAt = now, faults: string[] = []) =>
        save({
          phase: FAILED,
          result,
          faults,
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
        attempt.deadlineAt
      ) {
        const { report } = command;
        if (!report)
          return now.getTime() < attempt.deadlineAt.getTime() + REPORT_GRACE_MS
            ? view(attempt)
            : fail("timeout", attempt.deadlineAt);
        const { result, faults } = report;
        if (result === "timeout")
          return fail(result, attempt.deadlineAt, faults);
        if (result === "score") return fail(result, now, faults);
        if (
          drivingScore(faults.length) < DRIVING_SCORE.pass ||
          now.getTime() <
            attempt.startedAt.getTime() + minPracticeMs(snapshot.course)
        )
          throw new BadRequestException("Kết quả sa hình không hợp lệ");
        if (!player.drivingLicenses.includes(attempt.license))
          await tx.player.update({
            where: { id: playerId },
            data: { drivingLicenses: { push: attempt.license } },
          });
        return save({ phase: PASSED, result, faults });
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
    const raw = await this.redis.get("presence:" + attempt.playerId);
    const parsed = examPresence.safeParse(raw ? JSON.parse(raw) : null);
    const presence = parsed.success ? parsed.data.exam : null;
    if (presence?.attemptId !== attempt.id)
      throw new BadRequestException("Hãy vào Bãi sát hạch để bắt đầu");
    const expected = EXAM_VEHICLES[DrivingLicenseSchema.parse(attempt.license)];
    const start = snapshot.course.checkpoints[0]!;
    if (presence.vehicle !== expected)
      throw new BadRequestException("Hãy nhận xe thi của trung tâm");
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
