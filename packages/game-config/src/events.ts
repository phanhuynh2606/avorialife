import { z } from "zod";
import { PREMIUM_FERTILIZER } from "./care";

export const EVENT_QUEST_METRIC = {
  HARVEST: "harvest",
  ORDER: "order",
  VISIT: "visit",
  LEVEL: "level",
  FRIENDS: "friends",
  BARN: "barn",
} as const;

export const EVENT_PERIOD = { DAILY: "daily", ONCE: "once" } as const;
export const EVENT_REWARD_KIND = { ITEM: "item", TITLE: "title" } as const;

const code = z.string().regex(/^[a-z0-9_]{1,64}$/);
const name = z.string().trim().min(1).max(120);
const positiveInt = z.number().int().positive().max(2_147_483_647);
export const EventComponentsSchema = z.strictObject({
  quests: z.boolean(),
  shop: z.boolean(),
  communityGoal: z.boolean(),
  minigame: z.boolean(),
  cityDecor: z.boolean(),
  loginBonus: z.boolean(),
});

export const EventTargetsSchema = z
  .tuple([positiveInt, positiveInt, positiveInt])
  .refine(([a, b, c]) => a < b && b < c, "Các mốc phải tăng dần");

const eventItem = z.strictObject({
  code,
  name,
  type: z.enum(["MATERIAL", "FASHION"]),
  quantity: positiveInt,
  isTradeable: z.boolean(),
});

const eventQuest = z
  .strictObject({
    code,
    name,
    period: z.nativeEnum(EVENT_PERIOD),
    metric: z.nativeEnum(EVENT_QUEST_METRIC),
    detail: z.string().min(1).optional(),
    target: positiveInt,
    tickets: positiveInt,
  })
  .refine(
    (q) =>
      (q.metric === EVENT_QUEST_METRIC.VISIT ||
        q.metric === EVENT_QUEST_METRIC.BARN) === Boolean(q.detail),
    "Quest thăm địa điểm hoặc xây chuồng phải có detail",
  )
  .refine(
    (q) => q.metric !== EVENT_QUEST_METRIC.VISIT || q.target === 1,
    "Quest ghé địa điểm chỉ cần một lượt",
  );

const milestone = z.strictObject({
  target: positiveInt,
  reward: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal(EVENT_REWARD_KIND.ITEM),
      item: eventItem,
    }),
    z.strictObject({ kind: z.literal(EVENT_REWARD_KIND.TITLE), code, name }),
  ]),
});

export const EventDefinitionSchema = z.strictObject({
  name,
  suggestedDays: positiveInt,
  claimDays: positiveInt,
  minimumLevel: positiveInt,
  currency: z.strictObject({
    code,
    name,
    convertRateXu: positiveInt,
    convertCapXu: positiveInt,
  }),
  quests: z
    .array(eventQuest)
    .min(1)
    .refine(
      (quests) => new Set(quests.map((q) => q.code)).size === quests.length,
    ),
  communityGoal: z.strictObject({
    name,
    metricCode: code,
    maxPerDay: positiveInt,
    minContribution: positiveInt.default(1),
    milestones: z
      .tuple([milestone, milestone, milestone])
      .refine(
        (milestones) =>
          EventTargetsSchema.safeParse(milestones.map((m) => m.target)).success,
        "Các mốc phải tăng dần",
      ),
  }),
  shop: z
    .array(
      z.strictObject({
        code,
        item: eventItem,
        price: positiveInt,
        perPlayerLimit: positiveInt.optional(),
      }),
    )
    .refine(
      (offers) => new Set(offers.map((o) => o.code)).size === offers.length,
    ),
});

export const EventsSchema = z
  .record(code, EventDefinitionSchema)
  .refine(
    (events) =>
      new Set(Object.values(events).map((e) => e.currency.code)).size ===
      Object.keys(events).length,
  );

export const EventOverrideSchema = EventDefinitionSchema.pick({
  name: true,
  minimumLevel: true,
  quests: true,
  communityGoal: true,
}).partial();

export type EventDefinition = z.infer<typeof EventDefinitionSchema>;
export type EventQuestDefinition = EventDefinition["quests"][number];
export type EventComponents = z.infer<typeof EventComponentsSchema>;

export const OPENING_TITLE = {
  code: "cu_dan_dau_tien",
  name: "Cư Dân Đầu Tiên",
};

export const EVENT_DECOR = {
  BANNER: { code: "decor_bang_ron_khai_truong", name: "Băng Rôn Khai Trương" },
  GATE: { code: "decor_cong_chao_hoa", name: "Cổng Chào Hoa" },
} as const;

const opening = {
  name: "Khai Trương Phố Hoa Sữa",
  suggestedDays: 14,
  claimDays: 3,
  minimumLevel: 3,
  currency: {
    code: "ticket_khai_truong",
    name: "Phiếu Khai Trương",
    convertRateXu: 2,
    convertCapXu: 500,
  },
  quests: [
    {
      code: "harvest",
      name: "Thu hoạch 15 lần",
      period: EVENT_PERIOD.DAILY,
      metric: EVENT_QUEST_METRIC.HARVEST,
      target: 15,
      tickets: 5,
    },
    {
      code: "orders",
      name: "Hoàn thành 2 đơn hàng",
      period: EVENT_PERIOD.DAILY,
      metric: EVENT_QUEST_METRIC.ORDER,
      target: 2,
      tickets: 5,
    },
    {
      code: "visit_square",
      name: "Ghé Quảng trường Bến Sen",
      period: EVENT_PERIOD.DAILY,
      metric: EVENT_QUEST_METRIC.VISIT,
      detail: "quang_truong",
      target: 1,
      tickets: 5,
    },
    {
      code: "level_5",
      name: "Lên cấp 5",
      period: EVENT_PERIOD.ONCE,
      metric: EVENT_QUEST_METRIC.LEVEL,
      target: 5,
      tickets: 20,
    },
    {
      code: "friends",
      name: "Kết bạn với 3 người",
      period: EVENT_PERIOD.ONCE,
      metric: EVENT_QUEST_METRIC.FRIENDS,
      target: 3,
      tickets: 20,
    },
    {
      code: "level_10",
      name: "Lên cấp 10",
      period: EVENT_PERIOD.ONCE,
      metric: EVENT_QUEST_METRIC.LEVEL,
      target: 10,
      tickets: 40,
    },
    {
      code: "chicken_barn",
      name: "Xây chuồng gà",
      period: EVENT_PERIOD.ONCE,
      metric: EVENT_QUEST_METRIC.BARN,
      detail: "CHICKEN",
      target: 1,
      tickets: 30,
    },
  ],
  communityGoal: {
    name: "Kho Tiệc Phường",
    metricCode: "raw_crops",
    maxPerDay: 200,
    minContribution: 1,
    milestones: [
      {
        target: 50_000,
        reward: {
          kind: EVENT_REWARD_KIND.ITEM,
          item: {
            ...EVENT_DECOR.BANNER,
            type: "MATERIAL",
            quantity: 1,
            isTradeable: false,
          },
        },
      },
      {
        target: 200_000,
        reward: {
          kind: EVENT_REWARD_KIND.ITEM,
          item: {
            code: "fashion_ao_thun_pho_hoa_sua",
            name: "Áo Thun Phố Hoa Sữa",
            type: "FASHION",
            quantity: 1,
            isTradeable: false,
          },
        },
      },
      {
        target: 500_000,
        reward: {
          kind: EVENT_REWARD_KIND.TITLE,
          code: OPENING_TITLE.code,
          name: OPENING_TITLE.name,
        },
      },
    ],
  },
  shop: [
    {
      code: "bucket_hat",
      item: {
        code: "fashion_non_tai_beo",
        name: "Nón Tai Bèo",
        type: "FASHION",
        quantity: 1,
        isTradeable: false,
      },
      price: 60,
    },
    {
      code: "flower_gate",
      item: {
        ...EVENT_DECOR.GATE,
        type: "MATERIAL",
        quantity: 1,
        isTradeable: false,
      },
      price: 120,
    },
    {
      code: "flower_bicycle",
      item: {
        code: "vehicle_skin_xe_dap_son_hoa",
        name: "Xe Đạp Sơn Hoa",
        type: "MATERIAL",
        quantity: 1,
        isTradeable: false,
      },
      price: 200,
    },
    {
      code: "premium_fertilizer",
      item: {
        code: PREMIUM_FERTILIZER.code,
        name: PREMIUM_FERTILIZER.name,
        type: "MATERIAL",
        quantity: 5,
        isTradeable: true,
      },
      price: 30,
      perPlayerLimit: 3,
    },
  ],
} satisfies EventDefinition;

export const EVENT_DEFINITIONS = {
  khai_truong: EventDefinitionSchema.parse(opening),
};
