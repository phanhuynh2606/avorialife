import { z } from "zod";
import type { MinigameConfig } from "./config";
import { TYPHU_OPTS, TYPHU_PRESETS } from "./minigame-typhu";

export const MINIGAME_CODES = [
  "caro",
  "oanquan",
  "cotuong",
  "covua",
  "cothu",
  "bantau",
  "cangua",
  "tienlen",
  "baucua",
  "typhu",
  "tala",
  "sam",
] as const;
export type MinigameCode = (typeof MINIGAME_CODES)[number];

export const ECONOMY_MODES = [
  "free_chips",
  "ticket",
  "xu_reward",
  "xu_wager",
] as const;
export type EconomyMode = (typeof ECONOMY_MODES)[number];

export const COMPLIANCE_TIERS = [
  "clean_skill",
  "card_party",
  "card_wager",
] as const;
export type ComplianceTier = (typeof COMPLIANCE_TIERS)[number];

export const MINIGAME_VENUES = ["cong_vien", "khu_tro_choi"] as const;
export type MinigameVenue = (typeof MINIGAME_VENUES)[number];
/** Mã POI có bàn cờ (mã venue trùng mã POI). */
export const isMinigameVenue = (code: string): code is MinigameVenue => (MINIGAME_VENUES as readonly string[]).includes(code);
export type MinigameGameConfig = MinigameConfig["games"][MinigameCode];

const int = z.number().int().nonnegative();
const pos = z.number().int().positive();
export const MOLE_MIN_LEVEL = 10;
export const MOLE_GAME_POI = "khu_tro_choi";

const DEFAULT_QUICK = {
  quizCount: 8,
  questionMs: 6000,
  lakeTickets: 10,
  ringMs: 30000,
  ringThrows: 8,
  ringSweepMs: 1250,
  ringWidth: 18,
  rhythmMs: 45000,
  beatMs: 600,
  perfectMs: 65,
  goodMs: 150,
  latencyMs: 120,
  paidRounds: 5,
  maxTickets: 5,
  weeklyPercent: 70,
};

const QuickGameSchema = z
  .object({
    quizCount: z.number().int().min(5).max(10),
    questionMs: z.number().int().min(3000).max(12000),
    lakeTickets: z
      .number()
      .int()
      .min(0)
      .max(100)
      .default(DEFAULT_QUICK.lakeTickets),
    ringMs: z
      .number()
      .int()
      .min(15000)
      .max(60000)
      .default(DEFAULT_QUICK.ringMs),
    ringThrows: z
      .number()
      .int()
      .min(1)
      .max(20)
      .default(DEFAULT_QUICK.ringThrows),
    ringSweepMs: z
      .number()
      .int()
      .min(600)
      .max(3000)
      .default(DEFAULT_QUICK.ringSweepMs),
    ringWidth: z.number().int().min(5).max(40).default(DEFAULT_QUICK.ringWidth),
    rhythmMs: z.number().int().min(30000).max(60000),
    beatMs: z.number().int().min(500).max(1500),
    perfectMs: z.number().int().min(20).max(100),
    goodMs: z.number().int().min(101).max(180),
    latencyMs: z.number().int().min(0).max(130),
    paidRounds: z.number().int().min(0).max(5),
    maxTickets: z.number().int().min(1).max(10),
    weeklyPercent: z.number().int().min(1).max(100),
  })
  .refine(
    ({ quizCount, questionMs }) =>
      quizCount * questionMs >= 30000 && quizCount * questionMs <= 60000,
    "Ván đố vui phải dài 30–60 giây",
  );
const MoleGameSchema = z.object({
  enabled: z.boolean(),
  durationMs: pos.max(120_000),
  gridSize: pos.min(2).max(5),
  spawnEveryMs: pos,
  lastSpawnMs: pos,
  visibleMs: pos,
  moleChance: z.number().min(0).max(1),
  molePoints: pos,
  chickPenalty: pos,
  rewards: z.array(z.object({ minScore: pos, tickets: int })).min(1).max(10),
}).strict().refine(
  (g) => g.lastSpawnMs >= g.spawnEveryMs &&
    g.lastSpawnMs + g.visibleMs <= g.durationMs &&
    g.lastSpawnMs / g.spawnEveryMs <= 240 &&
    Math.ceil(g.visibleMs / g.spawnEveryMs) <= g.gridSize ** 2 &&
    g.rewards.every((r, i) => i === 0 || r.minScore > g.rewards[i - 1]!.minScore),
  "Kiểm tra lại lịch chuột, sức chứa lưới và thứ tự các mốc thưởng",
);
export type MoleGameConfig = z.infer<typeof MoleGameSchema>;

const DEFAULT_MOLE_GAME: MoleGameConfig = {
  enabled: true,
  durationMs: 60_000,
  gridSize: 3,
  spawnEveryMs: 1000,
  lastSpawnMs: 57_000,
  visibleMs: 1400,
  moleChance: 0.8,
  molePoints: 10,
  chickPenalty: 15,
  rewards: [
    { minScore: 1, tickets: 2 },
    { minScore: 100, tickets: 3 },
    { minScore: 180, tickets: 4 },
    { minScore: 260, tickets: 5 },
    { minScore: 340, tickets: 6 },
  ],
};

const VenueSchema = z.object({ name: z.string().min(1) });
const GameSchema = z.object({
  name: z.string().min(1),
  enabled: z.boolean(),
  tier: z.enum(COMPLIANCE_TIERS),
  venues: z.array(z.enum(MINIGAME_VENUES)).min(1),
  economy: z.array(z.enum(ECONOMY_MODES)).min(1),
  players: z.tuple([pos, pos]).refine(([min, max]) => min <= max, {
    message: "Số ghế tối thiểu không được vượt số ghế tối đa",
  }),
  turnSec: int,
  opts: z.record(z.unknown()),
  // Bộ luật chuẩn chủ bàn chọn 1 chạm; bàn Xu chỉ được dùng preset có xu: true
  presets: z.record(z.object({ name: z.string().min(1), xu: z.boolean(), opts: z.record(z.unknown()) })),
  defaultPreset: z.string().optional(),
  // Bàn Chơi vui được chỉnh thêm các khoá này trong danh sách giá trị cho phép
  tweaks: z.record(z.array(z.unknown()).min(1)),
  // Ghép thêm vào luật của bàn cược Xu (vd. chặn giao dịch lệch giá)
  wagerOpts: z.record(z.unknown()),
});

// Tá Lả & Sâm Lốc theo boardgamevui.com (docs/references/bgvn-tala-sam-spec.md)
const TALA_GAME = {
  name: "Tá Lả (Phỏm)", enabled: true,
  tier: "card_party",
  venues: ["cong_vien", "khu_tro_choi"],
  economy: ["free_chips", "xu_reward", "xu_wager"],
  players: [2, 4],
  turnSec: 30,
  // Phần cuối ván: ù mỗi nhà 5, móm 4, Nhì/Ba/Bét 1/2/3
  // Luật phụ tắt mặc định (đúng BGVN); "Luật nhà": ăn cây k trả k, ăn chốt 4, đền làng, ù khan
  opts: { turns: 4, uPay: 5, momPay: 4, rankPay: [1, 2, 3], eatPay: 0, chotPay: 0, denLang: false, uKhan: false },
  presets: {
    chuan: { name: "4 lượt (chuẩn)", xu: true, opts: { turns: 4 } },
    nhanh: { name: "3 lượt (nhanh)", xu: true, opts: { turns: 3 } },
    luat_nha: { name: "Luật nhà (ăn cây, chốt, đền)", xu: true, opts: { turns: 4, eatPay: 1, chotPay: 4, denLang: true, uKhan: true } },
  },
  defaultPreset: "chuan",
  tweaks: { turns: [4, 3], eatPay: [0, 1], chotPay: [0, 4], denLang: [false, true], uKhan: [false, true] },
  wagerOpts: {},
} satisfies z.input<typeof GameSchema>;
const SAM_GAME = {
  name: "Sâm Lốc", enabled: true,
  tier: "card_party",
  venues: ["cong_vien", "khu_tro_choi"],
  economy: ["free_chips", "xu_reward", "xu_wager"],
  players: [2, 5],
  turnSec: 30,
  // Báo Sâm/ăn trắng ăn mỗi nhà 20, chặn Sâm người báo đền 20×(n-1), cóng 15
  // Luật phụ tắt mặc định: thối mỗi lá 2 là 2, báo 1 không chặn đền làng
  opts: { sam: true, samPay: 20, whitePay: 20, congPay: 15, thoiPay: 0, bao1: false },
  presets: { co_sam: { name: "Có báo Sâm", xu: true, opts: { sam: true } }, khong_sam: { name: "Không báo Sâm", xu: true, opts: { sam: false } } },
  defaultPreset: "co_sam",
  tweaks: { sam: [true, false], thoiPay: [0, 2], bao1: [false, true] },
  wagerOpts: {},
} satisfies z.input<typeof GameSchema>;

export const MinigameSchema = z.object({
  // Cấu hình PUBLISHED trước khi có trò solo vẫn dùng được.
  quick: QuickGameSchema.default(DEFAULT_QUICK),
  mole: MoleGameSchema.default(DEFAULT_MOLE_GAME),
  tiers: z.object({
    clean_skill: z.boolean(),
    card_party: z.boolean(),
    card_wager: z.boolean(),
  }),
  runtime: z.object({
    awayMs: pos,
    seatHoldMs: pos,
    botDelayMs: z.tuple([int, int]).refine(([min, max]) => min <= max, {
      message: "Độ trễ bot tối thiểu không được vượt độ trễ tối đa",
    }),
    maxTablesPerVenue: pos,
    // mỗi trò tối đa chừng này bàn để một trò đông không chiếm hết chỗ của trò khác (cấu hình cũ chưa có thì lấy 10)
    maxTablesPerGame: pos.default(10),
    endedTableTtlMs: pos,
    actRatePerSec: pos,
    inviteTtlSeconds: pos.max(3600).default(30),
    inviteMaxPending: pos.max(100).default(3),
    invitePairCooldownSeconds: pos.max(3600).default(60),
  }),
  economy: z.object({
    free_chips: z.object({ startChips: pos }),
    xu_reward: z.object({
      win: int,
      draw: int,
      lose: int,
      dailyCap: int,
      minPlayers: pos,
    }),
    xu_wager: z.object({
      stakes: z.array(pos).min(1),
      rakePercent: z.number().min(0).max(20),
      minLevel: pos,
      dailyNetWinCap: int,
      maxPairMatchesPerDay: pos,
      minMatchSec: pos,
      blockSameIp: z.boolean(),
    }),
    ticket: z.object({
      dailyCap: int,
      win: int.default(5),
      draw: int.default(3),
      lose: int.default(2),
      oanquanWin: int.default(6),
      oanquanLose: int.default(3),
    }),
  }),
  venues: z
    .object({
      cong_vien: VenueSchema,
      khu_tro_choi: VenueSchema,
    })
    .strict(),
  games: z
    .object({
      caro: GameSchema,
      oanquan: GameSchema,
      cotuong: GameSchema,
      covua: GameSchema,
      cothu: GameSchema,
      bantau: GameSchema,
      cangua: GameSchema,
      tienlen: GameSchema,
      baucua: GameSchema,
      typhu: GameSchema,
      // Game thêm sau: config đã publish trên DB chưa có khoá này thì lấy mặc định trong code
      tala: GameSchema.default(TALA_GAME),
      sam: GameSchema.default(SAM_GAME),
    })
    .strict(),
});

// Game chỉ được bật khi plugin tương ứng đã sẵn sàng.
const boardGame = {
  enabled: false,
  tier: "clean_skill",
  venues: ["cong_vien", "khu_tro_choi"],
  economy: ["free_chips", "xu_reward", "xu_wager"],
  players: [2, 2],
  turnSec: 30,
  opts: {},
  presets: {},
  tweaks: {},
  wagerOpts: {},
} satisfies Omit<MinigameGameConfig, "name">;

export const MINIGAME_CONFIG: MinigameConfig = MinigameSchema.parse({
  quick: DEFAULT_QUICK,
  mole: DEFAULT_MOLE_GAME,
  tiers: { clean_skill: true, card_party: true, card_wager: true },
  runtime: {
    awayMs: 8000,
    seatHoldMs: 12000,
    botDelayMs: [600, 2500],
    maxTablesPerVenue: 60,
    maxTablesPerGame: 10,
    endedTableTtlMs: 120000,
    actRatePerSec: 8,
  },
  economy: {
    free_chips: { startChips: 1000 },
    xu_reward: { win: 30, draw: 10, lose: 5, dailyCap: 300, minPlayers: 2 },
    xu_wager: {
      stakes: [50, 100, 200, 500],
      rakePercent: 5,
      minLevel: 5,
      dailyNetWinCap: 3000,
      maxPairMatchesPerDay: 3,
      minMatchSec: 15,
      blockSameIp: true,
    },
    ticket: { dailyCap: 30, win: 5, draw: 3, lose: 2, oanquanWin: 6, oanquanLose: 3 },
  },
  venues: {
    cong_vien: { name: "Bàn đá Công Viên" },
    khu_tro_choi: { name: "Khu Trò Chơi Anh Phúc" },
  },
  games: {
    caro: {
      ...boardGame,
      name: "Cờ Caro", enabled: true,
      opts: {
        size: 15,
        minSize: 13,
        maxSize: 19,
        block: true,
        winLength: 5,
        botRadius: 2,
        botTopMoves: 5,
        botWeights: [0, 1, 12, 130, 1600, 100000],
      },
      presets: {
        chan_hai_dau: { name: "Chặn 2 đầu", xu: true, opts: { block: true } },
        tu_do: { name: "Tự do", xu: true, opts: { block: false } },
      },
      defaultPreset: "chan_hai_dau",
      tweaks: { size: [13, 15, 17, 19] },
    },
    oanquan: {
      ...boardGame,
      name: "Ô Ăn Quan", enabled: true,
      opts: {
        non: false,
        pitsPerSide: 5,
        seedsPerPit: 5,
        quanValue: 10,
        minQuanSeeds: 5,
      },
      presets: {
        chuan: { name: "Chuẩn", xu: true, opts: { non: false } },
        cam_quan_non: { name: "Cấm ăn quan non", xu: true, opts: { non: true } },
      },
      defaultPreset: "chuan",
    },
    cotuong: { ...boardGame, name: "Cờ Tướng", enabled: true, turnSec: 60, opts: { maxPlies: 300, repeatDraw: 3 } },
    covua: { ...boardGame, name: "Cờ Vua", enabled: true, turnSec: 60, opts: { maxPlies: 400, repeatDraw: 3, fiftyMove: 100 } },
    cothu: {
      ...boardGame,
      name: "Cờ Thú", enabled: true,
      opts: {
        terrain: [
          "..bBb..",
          "...b...",
          ".......",
          ".~~.~~.",
          ".~~.~~.",
          ".~~.~~.",
          ".......",
          "...a...",
          "..aAa..",
        ],
        // Quân ghế 1 xếp theo bậc; ghế 0 xoay đối xứng để cả hai có cùng thế xuất phát.
        upperSetup: ["7.....6", ".3...2.", "1.5.4.8"],
        ratRank: 1,
        elephantRank: 8,
        jumpRanks: [6, 7],
        trappedRank: 0,
        repeatLimit: 3,
        botDepths: [1, 2, 4],
        botTrapPenalty: 8,
      },
    },
    bantau: {
      ...boardGame,
      name: "Bắn Tàu", enabled: true,
      venues: ["khu_tro_choi"],
      opts: { size: 10, fleet: [5, 4, 3, 3, 2], again: true, touch: true },
    },
    cangua: {
      ...boardGame,
      name: "Cờ Cá Ngựa", enabled: true,
      venues: ["khu_tro_choi"],
      players: [2, 4],
      opts: {
        fun: false,
        dice: 1,
        moveMode: "total",
        exit2: "d16",
        exit1: "6",
        noJump: true,
        homeRule: "vn",
        dblUp: true,
        dblHalf: true,
        winRule: "top4",
        triple: true,
        playOn: false,
      },
      // PO 23/11: ngoài đời phổ biến 1 xúc xắc, vào chuồng kiểu vn; Vui nhộn lấy biến thể BGVN
      presets: {
        truyen_thong: { name: "🐴 Truyền thống", xu: true, opts: { dice: 1, fun: false, homeRule: "vn", dblUp: true } },
        vui_nhon: { name: "🎉 Vui nhộn", xu: true, opts: { dice: 2, fun: true, homeRule: "thru" } },
      },
      defaultPreset: "truyen_thong",
      // Mỗi vùng chơi khác nhau nên bàn Chơi vui được đổi
      tweaks: { dice: [1, 2], exit1: ["6", "16"], homeRule: ["vn", "thru", "count"] },
    },
    tienlen: {
      ...boardGame,
      name: "Tiến Lên Miền Nam", enabled: true,
      tier: "card_wager",
      players: [2, 4],
      opts: { toiTrang: true, chatChong: true, veHeo: "heoHang", toiTrangExtra: false },
      presets: { mien_nam: { name: "Miền Nam chuẩn", xu: true, opts: {} } },
      defaultPreset: "mien_nam",
      // Bàn Xu luôn chơi luật chuẩn (5 trường hợp tới trắng); bàn Chơi vui được đổi cách về heo, bật tới trắng đồng màu/không J-Q-K
      tweaks: { veHeo: ["heoHang", "heo", "free"], toiTrangExtra: [false, true] },
    },
    baucua: {
      ...boardGame,
      name: "Bầu Cua Tôm Cá", enabled: true,
      tier: "card_wager",
      economy: ["free_chips", "xu_reward"],
      players: [1, 8],
      turnSec: 20,
      // Chip ảo chỉ sống trong ván, cháy túi được cứu trợ để chơi tiếp
      opts: { rounds: 10, chips: [5, 10, 20, 50], startChips: 100, relief: 20 },
    },
    typhu: {
      ...boardGame,
      name: "Cờ Tỷ Phú Phố Avoria", enabled: true,
      venues: ["khu_tro_choi"],
      players: [2, 6],
      turnSec: 60,
      opts: TYPHU_OPTS,
      presets: TYPHU_PRESETS,
      defaultPreset: "co_dien",
      tweaks: { maxRounds: [0, 20, 30, 40, 50] },
      wagerOpts: { tradeMaxSkew: 0.3 },
    },
    tala: TALA_GAME,
    sam: SAM_GAME,
  },
} satisfies z.input<typeof MinigameSchema>);

export function minigameAvailable(
  config: MinigameConfig,
  code: MinigameCode,
  venue: MinigameVenue,
): boolean {
  const game = config.games[code];
  return game.enabled && config.tiers[game.tier] && game.venues.includes(venue);
}

export class TableRulesError extends Error {}

/**
 * Luật của 1 bàn = opts gốc ← preset ← tweaks (chỉ bàn Chơi vui) ← wagerOpts (chỉ bàn cược).
 * Trả kèm nhãn hiện ngoài sảnh để người chơi thấy luật trước khi ngồi.
 */
export function resolveTableRules(
  game: MinigameConfig["games"][MinigameCode],
  economy: (typeof ECONOMY_MODES)[number],
  presetKey?: string,
  tweaks: Record<string, unknown> = {},
): { opts: Record<string, unknown>; preset: string | null; label: string | null } {
  const key = presetKey ?? game.defaultPreset ?? null;
  const preset = key === null ? null : game.presets[key];
  if (key !== null && !preset) throw new TableRulesError("Bộ luật không tồn tại");
  const xu = economy !== "free_chips";
  if (xu && preset && !preset.xu) throw new TableRulesError("Bộ luật này chỉ dùng cho bàn Chơi vui");
  const picked: Record<string, unknown> = {};
  if (!xu)
    for (const [k, v] of Object.entries(tweaks)) {
      const allowed = game.tweaks[k];
      if (!allowed?.some((a) => JSON.stringify(a) === JSON.stringify(v))) throw new TableRulesError("Tuỳ chọn không hợp lệ");
      picked[k] = v;
    }
  const opts = { ...game.opts, ...preset?.opts, ...picked, ...(economy === "xu_wager" ? game.wagerOpts : {}) };
  const rounds = typeof opts["maxRounds"] === "number" && opts["maxRounds"] > 0 ? ` · ${opts["maxRounds"]} vòng` : "";
  return { opts, preset: key, label: preset ? preset.name + rounds : null };
}

export const SOCIAL_AUDIO = { range: 40, peers: 6, holdSeconds: 15, tableInviteSeconds: 60 } as const;
