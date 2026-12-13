import { randomUUID } from "node:crypto";
import {
  DRIVING_EXAM_ACTION,
  DRIVING_EXAM_PHASE,
  SHIPPER_RUNNING,
  DrivingExamBoardSchema,
  DrivingExamViewSchema,
} from "@avoria/contracts";
import { type DrivingExamAttempt, type PrismaClient } from "@avoria/database";
import { DRIVING_PATH_GRACE_MS, drivingPathKey } from "@avoria/domain";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  DRIVING_STATIONS,
  DRIVING_CHECK_IN,
  DRIVING_GROUND,
  DrivingExamSnapshotSchema,
  LICENSE_CENTER_POI,
} from "@avoria/game-config";
import { afterEach, expect, it, vi } from "vitest";
import type { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";
import { LicenseService } from "../src/modules/license/license.service";
import { VehicleService } from "../src/modules/city/vehicle.service";

const { charge, lock, lockRow } = vi.hoisted(() => ({
  charge: vi.fn(),
  lock: vi.fn(),
  lockRow: vi.fn(),
}));
vi.mock("@avoria/database", async (original) => ({
  ...(await original<typeof import("@avoria/database")>()),
  applyLedger: charge,
}));
vi.mock("../src/common/player-state", () => ({
  lockPlayer: lock,
  lockPlayerRow: lockRow,
}));

const { shipper, vehicles } = DEFAULT_GAMEPLAY_CONFIG;
const { THEORY, SAFETY, JUDGE, ABANDON } = DRIVING_EXAM_ACTION;
const { FAILED, PASSED, PRACTICE } = DRIVING_EXAM_PHASE;

function fixture(
  ownedKinds = ["motorbike"],
  activeVehicle: string | null = ownedKinds[0] ?? null,
) {
  charge.mockReset();
  const player = { drivingLicenses: [] as string[], activeVehicle };
  lock.mockResolvedValue(player);
  const now = Date.now();
  let attempt: DrivingExamAttempt | null = null;
  const position = {
    ...LICENSE_CENTER_POI.at,
    zoneId: LICENSE_CENTER_POI.zoneId,
    cityVisit: "visit",
    vehicle: null,
  };
  let lobby: { x: number; y: number } | undefined = DRIVING_CHECK_IN;
  let examPresence: object | undefined;
  const paths = new Map<string, string[]>();
  const tx = {
    playerVehicle: {
      findMany: vi.fn(async () => ownedKinds.map((kind) => ({ kind }))),
    },
    player: {
      update: vi.fn(async () => {
        player.drivingLicenses.push("A1");
      }),
    },
    npcRide: { findFirst: vi.fn().mockResolvedValue(null) },
    drivingExamAttempt: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { playerId_requestKey: { requestKey: string } };
        }) =>
          attempt?.requestKey === where.playerId_requestKey.requestKey
            ? attempt
            : null,
      ),
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: { id?: string; license?: string; phase?: unknown };
        }) => {
          if (where.id) return where.id === attempt?.id ? attempt : null;
          if (where.phase)
            return attempt?.phase === FAILED || attempt?.phase === PASSED
              ? null
              : attempt;
          return where.license === attempt?.license ? attempt : null;
        },
      ),
      create: vi.fn(async ({ data }: { data: Partial<DrivingExamAttempt> }) => {
        attempt = {
          id: randomUUID(),
          phase: "THEORY",
          createdAt: new Date(now),
          startedAt: null,
          deadlineAt: null,
          retryAt: null,
          cityVisit: null,
          result: null,
          playerId: "player",
          license: "A1",
          requestKey: "request",
          snapshot: {},
          ...data,
        };
        return attempt;
      }),
      update: vi.fn(async ({ data }: { data: Partial<DrivingExamAttempt> }) => {
        attempt = { ...attempt!, ...data };
        return attempt;
      }),
    },
  };
  const db = {
    playerVehicle: tx.playerVehicle,
    player: { findUniqueOrThrow: async () => player },
    drivingExamAttempt: tx.drivingExamAttempt,
    $transaction: async (callback: (client: typeof tx) => unknown) =>
      callback(tx),
  };
  const redis = {
    get: async () =>
      JSON.stringify({
        ...position,
        exam: examPresence,
        ...(lobby && {
          interiorCode: DRIVING_GROUND.code,
          riding: false,
          lobby,
        }),
      }),
    readList: async (key: string) => paths.get(key) ?? [],
  };
  const config = {
    get: async (domain: string) => ({
      data: domain === "vehicles" ? vehicles : shipper,
    }),
  };
  const service = new LicenseService(
    db as unknown as PrismaClient,
    redis as unknown as RedisTokenService,
    config as unknown as GameConfigService,
  );
  return {
    service,
    tx,
    paths,
    now,
    player,
    snapshot: () => DrivingExamSnapshotSchema.parse(attempt?.snapshot),
    goToTheory: (_attemptId: string, station = DRIVING_STATIONS.A1.theory) => {
      lobby = station;
    },
    goToCheckIn: () => {
      lobby = DRIVING_CHECK_IN;
    },
    leaveExam: () => {
      lobby = undefined;
      examPresence = undefined;
    },
    goToStart: (attemptId: string, vehicle = "motorbike") => {
      lobby = undefined;
      examPresence = {
        attemptId,
        cityVisit: position.cityVisit,
        vehicle,
        ...shipper.drivingExam.courses.A1.checkpoints[0]!,
      };
    },
  };
}

afterEach(() => vi.useRealTimers());

it.each([
  [{ riding: true }, false, false, "Xuống xe trước khi đổi xe"],
  [{ vehicle: "motorbike" }, false, false, "Xuống xe trước khi đổi xe"],
  [
    { riding: false },
    true,
    false,
    "Hoàn thành hoặc hủy đơn Crab trước khi đổi xe",
  ],
  [
    { riding: false },
    false,
    true,
    "Kết thúc lượt thi sát hạch trước khi đổi xe",
  ],
] as const)(
  "chặn đổi và cất xe với presence %j, đơn %s, lượt thi %s",
  async (presence, order, exam, message) => {
    const tx = {
      player: { update: vi.fn() },
      shipperOrder: {
        findFirst: vi.fn(async () => (order ? { id: "order" } : null)),
      },
      drivingExamAttempt: {
        findFirst: vi.fn(async () => (exam ? { id: "exam" } : null)),
      },
    };
    const db = {
      $transaction: async (callback: (client: typeof tx) => unknown) =>
        callback(tx),
    };
    const redis = {
      get: vi.fn(async () => JSON.stringify(presence)),
      publish: vi.fn(),
    };
    const service = new VehicleService(
      db as unknown as PrismaClient,
      redis as unknown as RedisTokenService,
      {} as GameConfigService,
    );
    for (const kind of ["car", null]) {
      await expect(service.setActive("player", kind)).rejects.toMatchObject({
        status: 409,
        message,
      });
    }
    expect(tx.player.update).not.toHaveBeenCalled();
    expect(redis.publish).not.toHaveBeenCalled();
    if (order)
      expect(tx.shipperOrder.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { playerId: "player", status: { in: [...SHIPPER_RUNNING] } },
        }),
      );
    if (exam)
      expect(tx.drivingExamAttempt.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            playerId: "player",
            phase: {
              in: [
                DRIVING_EXAM_PHASE.THEORY,
                DRIVING_EXAM_PHASE.SAFETY,
                PRACTICE,
              ],
            },
          },
        }),
      );
  },
);

it.each([
  ["A1", ["bicycle"], "Cần có xe máy hoặc xe điện để thi bằng A1"],
  ["A1", ["bicycle", "car"], "Cần có xe máy hoặc xe điện để thi bằng A1"],
  ["B", ["bicycle", "motorbike"], "Cần có ô tô để thi bằng B"],
] as const)(
  "từ chối đăng ký %s khi chỉ có xe sai hạng",
  async (license, kinds, message) => {
    const { service, tx } = fixture([...kinds]);
    await expect(
      service.start("player", license, "missing"),
    ).rejects.toMatchObject({
      status: 400,
      message,
    });
    expect(tx.playerVehicle.findMany).toHaveBeenCalledWith({
      where: { playerId: "player" },
      select: { kind: true },
    });
    expect(tx.drivingExamAttempt.create).not.toHaveBeenCalled();
    expect(charge).not.toHaveBeenCalled();
    expect(
      DrivingExamBoardSchema.parse(await service.board("player"))
        .missingVehicleReasons,
    ).toMatchObject({ [license]: message });
  },
);

it("yêu cầu chọn đúng hạng xe trước khi đăng ký và thu lệ phí", async () => {
  const { service, player, tx } = fixture(["motorbike", "car"], "car");
  await expect(
    service.start("player", "A1", "needs-motorbike"),
  ).rejects.toMatchObject({
    status: 400,
    message: "Chọn xe đúng hạng bằng trước khi đăng ký sát hạch",
  });
  expect(tx.drivingExamAttempt.create).not.toHaveBeenCalled();
  expect(charge).not.toHaveBeenCalled();
  player.activeVehicle = "motorbike";
  await expect(
    service.start("player", "A1", "needs-motorbike"),
  ).resolves.toMatchObject({
    phase: DRIVING_EXAM_PHASE.THEORY,
  });
});

it.each([
  ["A1", "motorbike"],
  ["A1", "ebike"],
  ["B", "car"],
])(
  "cho đăng ký %s bằng xe sở hữu %s khi chưa lên xe",
  async (license, kind) => {
    const { service, tx, snapshot } = fixture([kind]);
    const started = await service.start("player", license, "eligible");
    const { questions } = DrivingExamViewSchema.parse(started);
    expect(questions).toHaveLength(license === "B" ? 10 : 7);
    expect(snapshot().passScore).toBe(license === "B" ? 8 : 6);
    expect(questions.filter((q) => q.critical)).toHaveLength(1);
    expect(questions.filter((q) => q.image)).toHaveLength(
      license === "B" ? 5 : 3,
    );
    expect(started.questions.every((q) => !("correct" in q))).toBe(true);
    expect(started).toMatchObject({
      license,
      phase: DRIVING_EXAM_PHASE.THEORY,
    });
    expect(tx.drivingExamAttempt.create).toHaveBeenCalledTimes(1);
    expect(charge).toHaveBeenCalledTimes(1);
  },
);

it("dùng lại lượt đã thu phí kể cả khi lượt cũ đã đóng; request khác không trừ phí trong cooldown", async () => {
  vi.useFakeTimers();
  const { now, service, snapshot, tx, goToTheory, leaveExam, goToCheckIn } =
    fixture();
  const initial = await service.start("player", "A1", "same");
  expect(DrivingExamViewSchema.parse(initial).questions).toHaveLength(7);
  expect(initial.questions.some((question) => "correct" in question)).toBe(
    false,
  );
  const { questions } = snapshot();
  const answers = questions.map((q) =>
    q.critical ? (q.correct + 1) % q.options.length : q.correct,
  );
  goToTheory(initial.id);
  const failed = await service.advance("player", {
    action: THEORY,
    attemptId: initial.id,
    answers,
  });
  leaveExam();
  expect(failed).toMatchObject({
    phase: FAILED,
    result: "theory_critical",
    retryAt: new Date(now + 60_000).toISOString(),
  });
  expect(await service.start("player", "A1", "same")).toMatchObject({
    id: initial.id,
    phase: FAILED,
  });
  await expect(service.start("player", "A1", "another")).rejects.toThrow(
    "Chưa hết thời gian chờ",
  );
  await expect(service.start("player", "B", "same")).rejects.toThrow(
    "Mã yêu cầu đã dùng",
  );
  expect(charge).toHaveBeenCalledExactlyOnceWith(
    tx,
    "player",
    [{ currency: "GOLD", delta: -100n }],
    "DRIVING_EXAM_FEE",
    { type: "driving_exam", id: initial.id },
    "driving-exam:same",
  );
  vi.setSystemTime(now + 60_000);
  goToCheckIn();
  expect((await service.start("player", "A1", "another")).id).not.toBe(
    initial.id,
  );
  expect(charge).toHaveBeenCalledTimes(2);
});

it("báo thiếu xe và vẫn cho bỏ lượt sau khi đã qua lý thuyết", async () => {
  const ownedKinds = ["motorbike"];
  const { service, snapshot, goToTheory } = fixture(ownedKinds);
  const { id } = await service.start("player", "A1", "lost-vehicle");
  goToTheory(id);
  await service.advance("player", {
    action: THEORY,
    attemptId: id,
    answers: snapshot().questions.map((question) => question.correct),
  });
  ownedKinds.pop();
  const board = await service.board("player");
  expect(board.attempts).toMatchObject([
    { id, phase: DRIVING_EXAM_PHASE.SAFETY },
  ]);
  expect(board.missingVehicleReasons).toHaveProperty("A1");
  expect(
    await service.advance("player", { action: ABANDON, attemptId: id }),
  ).toMatchObject({ phase: FAILED, result: "abandoned" });
  expect(charge).toHaveBeenCalledTimes(1);
});

it("kết thúc lượt hết giờ khi quay lại sau lúc mất kết nối", async () => {
  vi.useFakeTimers();
  const { service, now, snapshot, goToStart, goToTheory } = fixture();
  const { id } = await service.start("player", "A1", "offline");
  goToTheory(id);
  await service.advance("player", {
    action: THEORY,
    attemptId: id,
    answers: snapshot().questions.map((q) => q.correct),
  });
  goToStart(id);
  await service.advance("player", { action: SAFETY, attemptId: id });
  vi.setSystemTime(now + 120_000 + DRIVING_PATH_GRACE_MS);
  expect((await service.board("player")).attempts).toEqual([
    expect.objectContaining({ id, phase: FAILED, result: "timeout" }),
  ]);
});

it("bỏ lượt đang chạy sa hình và áp dụng thời gian chờ", async () => {
  vi.useFakeTimers();
  const { service, now, snapshot, goToStart, goToTheory } = fixture();
  const { id } = await service.start("player", "A1", "abandon");
  goToTheory(id);
  await service.advance("player", {
    action: THEORY,
    attemptId: id,
    answers: snapshot().questions.map((q) => q.correct),
  });
  goToStart(id);
  await service.advance("player", { action: SAFETY, attemptId: id });
  expect(
    await service.advance("player", { action: ABANDON, attemptId: id }),
  ).toMatchObject({
    phase: FAILED,
    result: "abandoned",
    retryAt: new Date(
      now + shipper.drivingExam.retryCooldown * 1000,
    ).toISOString(),
  });
});

it("chỉ cấp bằng sau khi đúng quy trình và đường do realtime ghi hợp lệ", async () => {
  vi.useFakeTimers();
  const {
    service,
    now,
    snapshot,
    goToStart,
    goToTheory,
    leaveExam,
    paths,
    player,
    tx,
  } = fixture();
  const { id } = await service.start("player", "A1", "exam");
  expect(
    (await service.advance("player", { action: JUDGE, attemptId: id })).phase,
  ).toBe("THEORY");
  expect(player.drivingLicenses).toEqual([]);
  const { course, questions } = snapshot();
  const sampleMs = shipper.arrivalSampleMs;
  const theory = {
    action: THEORY,
    attemptId: id,
    answers: questions.map((q) => q.correct),
  };
  await expect(service.advance("player", theory)).rejects.toThrow(
    "đúng bàn thi",
  );
  goToTheory(id, DRIVING_STATIONS.B.theory);
  await expect(service.advance("player", theory)).rejects.toThrow(
    "đúng bàn thi",
  );
  goToTheory(id);
  await service.advance("player", theory);
  leaveExam();
  await expect(
    service.advance("player", { action: SAFETY, attemptId: id }),
  ).rejects.toThrow("Bãi sát hạch");
  goToStart(id, "car");
  await expect(
    service.advance("player", { action: SAFETY, attemptId: id }),
  ).rejects.toThrow("Hãy lên xe máy hoặc xe điện");
  goToStart(id);
  expect(
    (await service.advance("player", { action: SAFETY, attemptId: id })).phase,
  ).toBe(PRACTICE);
  const samples = course.checkpoints.map((point, index) => ({
    ...point,
    at: now + (index + 1) * sampleMs,
    cityVisit: "visit",
    correctVehicle: true,
    trail: [],
  }));
  paths.set(
    drivingPathKey(id),
    samples.map((sample) => JSON.stringify(sample)).reverse(),
  );
  vi.setSystemTime(samples.at(-1)!.at);
  expect(
    (await service.advance("player", { action: JUDGE, attemptId: id })).phase,
  ).toBe(PASSED);
  expect(
    (await service.advance("player", { action: JUDGE, attemptId: id })).phase,
  ).toBe(PASSED);
  expect(player.drivingLicenses).toEqual(["A1"]);
  expect(tx.player.update).toHaveBeenCalledTimes(1);
});

it("chặn đăng ký ngoài sảnh và chặn nộp lý thuyết tại quầy check-in", async () => {
  const { service, snapshot, leaveExam, goToCheckIn } = fixture();
  leaveExam();
  await expect(service.start("player", "A1", "desk")).rejects.toThrow(
    "quầy check-in",
  );
  goToCheckIn();
  const attempt = await service.start("player", "A1", "desk");
  await expect(
    service.advance("player", {
      action: THEORY,
      attemptId: attempt.id,
      answers: snapshot().questions.map((question) => question.correct),
    }),
  ).rejects.toThrow("bàn thi lý thuyết");
});
