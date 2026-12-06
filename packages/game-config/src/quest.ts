// =============================================================
// Nhiệm vụ v2 (28.3 PD-22/23, 28.2 cốt truyện, ADR-045): tân thủ, ngày, cốt truyện
// =============================================================
import type { QuestConfig } from "./config";
import { FISHING_CONFIG } from "./fishing";
import { PARK_POI_CODE, WARD_CONTACT_NPC } from "./world";

/** Sự kiện domain phát sau khi hành động thành công (28.5 mục 8). Giữ tên cũ "eat" (= eat_shop), "expand". */
export const QUEST_EVENTS = [
  "plant",
  "care",
  "harvest",
  "sell",
  "eat",
  "expand",
  "fertilize",
  "eat_home",
  "eat_raw",
  "order_done",
  "tree_harvest",
  "barn_build",
  "barn_fill",
  "animal_collect",
  "animal_sell",
  "house_upgrade",
  "cook",
  "fish_catch",
  "farm_visit",
  "farm_help",
  "steal",
  "friend_add",
  "gift_send",
  "market_list",
  "market_buy",
  "market_sold",
  "poi_visit",
  "npc_talk",
  "seat_sit",
  "emote_near",
  "minigame_play",
  "job_done",
  // Giao xong một đơn Shipper (detail = loại đơn AGRI/FOOD/PASSENGER)
  "ship_done",
  "fashion_buy",
  "dog_adopt",
  "dog_feed",
  "journal_open",
  "level_up",
  // Sạch sẽ (28.6 mục 9b): gội ở tiệm, tắm nhà tắm sân vườn
  "hair_wash",
  "bath",
] as const;
export type QuestEvent = (typeof QUEST_EVENTS)[number];

export const QuestEvents = {
  PLANT: "plant",
  CARE: "care",
  HARVEST: "harvest",
  SELL: "sell",
  EAT: "eat",
  EXPAND: "expand",
  FERTILIZE: "fertilize",
  EAT_HOME: "eat_home",
  EAT_RAW: "eat_raw",
  ORDER_DONE: "order_done",
  BARN_BUILD: "barn_build",
  BARN_FILL: "barn_fill",
  ANIMAL_COLLECT: "animal_collect",
  ANIMAL_SELL: "animal_sell",
  COOK: "cook",
  TREE_HARVEST: "tree_harvest",
} as const satisfies Record<string, QuestEvent>;

export type QuestDefinition = QuestConfig["tutorial"][number];
export type StoryQuest = QuestConfig["story"][number];

// Kiểu đầu vào của bản seed (trường có mặc định được bỏ trống); khai báo tay để tránh vòng kiểu với schema
interface QuestDefInput {
  code: string;
  name: string;
  event: QuestEvent;
  alsoEvents?: QuestEvent[];
  target: number;
  rewardXu?: number;
  rewardXp?: number;
  minLevel?: number;
  group?: string;
  enabled?: boolean;
}
interface StoryInput {
  code: string;
  name: string;
  level: number;
  npc: string;
  objectives: { event: QuestEvent; target: number; filter?: string; distinct?: boolean }[];
  deliver?: { itemCode: string; quantity: number }[];
  rewardXu: number;
  rewardXp: number;
  title?: string;
  tree?: string;
}

export const TUTORIAL_QUESTS: QuestDefInput[] = [
  {
    code: "tut_plant",
    name: "Gieo hạt đầu tiên",
    event: "plant",
    target: 1,
    rewardXu: 20,
    rewardXp: 20,
  },
  {
    // Lúa mì chín 2 phút, đất không kịp khô nên không tưới được: bước 2 dạy gieo kín ô (giữ code để khoá thưởng)
    code: "tut_care",
    name: "Gieo kín 3 ô đất",
    event: "plant",
    target: 3,
    rewardXu: 20,
    rewardXp: 20,
  },
  {
    code: "tut_harvest",
    name: "Thu hoạch lần đầu",
    event: "harvest",
    target: 1,
    rewardXu: 30,
    rewardXp: 25,
  },
  {
    // Tổng 90 XP từ 4 bước đầu + tối thiểu 10 XP thu 1 ô lúa mì = 100 XP → chắc chắn lên Cấp 2 mở Cà Rốt ở bước 5
    code: "tut_sell",
    name: "Bán nông sản",
    event: "sell",
    target: 1,
    rewardXu: 30,
    rewardXp: 25,
  },
  {
    // Tạm (PO 2026-11-16): chưa có phố/tiệm cô Mai nên ăn nông sản trong túi; có phố thì đổi lại "eat" + tên cũ. Giữ code để khoá thưởng.
    code: "tut_eat_city",
    name: "Ăn 1 món trong túi đồ",
    event: "eat_raw",
    alsoEvents: ["eat_home"],
    target: 1,
    rewardXu: 50,
  },
];

// enabled: false = tính năng phát sự kiện chưa có, không được chọn (tránh nhiệm vụ không làm được)
interface QuestLocation {
  label: string;
  poi?: string;
}

export const MINIGAME_QUEST_GUIDE = {
  level: 10,
  npc: WARD_CONTACT_NPC,
  speaker: "Cô Hòa",
  title: "Chơi cờ, chơi bài",
  text: "Rảnh thì cháu ra Công viên bờ Hồ, Vườn hoa Lý Thái Tổ cạnh Nhà Bát Giác, hoặc Cung Giải Trí để chơi cờ, chơi bài nhé. Nếu cháu mở bàn ở công viên, người khác có thể xin vào chơi cùng.",
  locations: [
    { label: "Công viên", poi: PARK_POI_CODE },
    { label: "Cung Giải Trí", poi: "khu_tro_choi" },
  ],
};

const HOME_GARDEN = [{ label: "vườn nhà" }];

// Hướng dẫn hiển thị tra theo mã để nhiệm vụ từ config đã publish cũng có nơi làm.
export const DAILY_QUEST_POOL: (QuestDefInput & { locations: QuestLocation[] })[] = [
  {
    code: "d_harvest",
    locations: HOME_GARDEN,
    name: "Thu hoạch 10 lần",
    event: "harvest",
    target: 10,
    group: "farm",
    minLevel: 1,
  },
  {
    code: "d_plant",
    locations: HOME_GARDEN,
    name: "Gieo 10 hạt",
    event: "plant",
    target: 10,
    group: "farm",
    minLevel: 1,
  },
  {
    code: "d_care",
    locations: HOME_GARDEN,
    name: "Chăm sóc đất 5 lần",
    event: "care",
    target: 5,
    group: "farm",
    minLevel: 1,
  },
  {
    code: "d_sell",
    locations: [{ label: "vườn nhà, tại Sạp Anh Tín" }],
    name: "Bán 10 nông sản",
    event: "sell",
    target: 10,
    group: "economy",
    minLevel: 1,
  },
  {
    code: "d_eat_shop",
    locations: [{ label: "Tiệm Tiện Lợi Cô Mai", poi: "tiem_tien_loi" }],
    name: "Ăn 1 bữa ở Tiệm Tiện Lợi",
    event: "eat",
    target: 1,
    group: "street",
    minLevel: 1,
  },
  {
    code: "d_fertilize",
    locations: HOME_GARDEN,
    name: "Bón phân 3 lần",
    event: "fertilize",
    target: 3,
    group: "farm",
    minLevel: 2,
  },
  {
    code: "d_order",
    locations: [{ label: "Bảng Đơn hàng trên điện thoại hoặc nút Đơn hàng ở vườn nhà" }],
    name: "Hoàn thành 2 đơn hàng",
    event: "order_done",
    target: 2,
    group: "economy",
    minLevel: 3,
  },
  {
    code: "d_help",
    locations: [{ label: "vườn bạn bè" }],
    name: "Giúp vườn bạn 5 lần",
    event: "farm_help",
    target: 5,
    group: "social",
    minLevel: 4,
  },
  {
    code: "d_tree",
    locations: HOME_GARDEN,
    name: "Hái cây ăn quả 1 lần",
    event: "tree_harvest",
    target: 1,
    group: "farm",
    minLevel: 5,
    enabled: true,
  },
  {
    code: "d_city_walk",
    locations: [
      { label: "Tiệm Tiện Lợi Cô Mai", poi: "tiem_tien_loi" },
      { label: "Quán Trà Đá Bà Tư", poi: "tra_da_ba_tu" },
      { label: "Trạm Thu Mua", poi: "tram_thu_mua" },
    ],
    name: "Ghé 3 địa điểm ngoài phố",
    event: "poi_visit",
    target: 3,
    group: "street",
    minLevel: 6,
    enabled: false,
  },
  {
    code: "d_emote",
    locations: [{ label: "chỗ có người chơi khác" }],
    name: "Dùng 3 động tác cảm xúc gần người khác",
    event: "emote_near",
    target: 3,
    group: "social",
    minLevel: 6,
    enabled: false,
  },
  {
    code: "d_collect_animal",
    locations: HOME_GARDEN,
    name: "Thu 8 sản phẩm vật nuôi",
    event: "animal_collect",
    target: 8,
    group: "livestock",
    minLevel: 7,
  },
  {
    code: "d_feed",
    locations: HOME_GARDEN,
    name: "Đổ máng 2 lần",
    event: "barn_fill",
    target: 2,
    group: "livestock",
    minLevel: 7,
  },
  {
    code: "d_market",
    locations: [{ label: "Chợ Trời Hoa Sữa", poi: "cho_troi" }],
    name: "Mua hoặc bán 1 lần ở Chợ Trời",
    event: "market_buy",
    alsoEvents: ["market_sold"],
    target: 1,
    group: "economy",
    minLevel: 8,
    enabled: true,
  },
  {
    code: "d_minigame",
    locations: MINIGAME_QUEST_GUIDE.locations,
    name: "Chơi 1 ván mini-game",
    event: "minigame_play",
    target: 1,
    group: "street",
    minLevel: MINIGAME_QUEST_GUIDE.level,
    enabled: true,
  },
  {
    code: "d_cook",
    locations: HOME_GARDEN,
    name: "Nấu 2 món",
    event: "cook",
    target: 2,
    group: "kitchen",
    minLevel: 15,
  },
  {
    code: "d_eat_home",
    locations: HOME_GARDEN,
    name: "Ăn 1 món tự nấu",
    event: "eat_home",
    target: 1,
    group: "kitchen",
    minLevel: 15,
  },
  {
    code: "d_fish",
    locations: [
      { label: "Khu Câu Cá Bến Sen", poi: FISHING_CONFIG.poi },
      { label: "Chòi Câu Bờ Đông", poi: FISHING_CONFIG.eastPoi },
    ],
    name: "Câu 3 con cá",
    event: "fish_catch",
    target: 3,
    group: "fishing",
    minLevel: 17,
    enabled: true,
  },
];

export const DAILY_QUESTS_PER_DAY = 4;
export const DAILY_BONUS_CODE = "daily_bonus";

/** Nhiệm vụ tuần (PD-24): mỗi tuần 3 nhiệm vụ trong các nhiệm vụ đã mở; thưởng đồ, không Xu/XP. */
export const WEEKLY_QUESTS: QuestDefInput[] = [
  {
    code: "w_orders",
    name: "Hoàn thành 20 đơn hàng",
    event: "order_done",
    target: 20,
    minLevel: 3,
  },
  {
    code: "w_harvest",
    name: "Thu hoạch 300 lần",
    event: "harvest",
    target: 300,
    minLevel: 1,
  },
  {
    code: "w_help",
    name: "Giúp vườn bạn 30 lần",
    event: "farm_help",
    target: 30,
    minLevel: 4,
  },
  {
    code: "w_animals",
    name: "Thu 100 sản phẩm vật nuôi",
    event: "animal_collect",
    target: 100,
    minLevel: 7,
  },
  {
    code: "w_market",
    name: "Bán được 10 lô ở Chợ Trời",
    event: "market_sold",
    target: 10,
    minLevel: 8,
  },
  {
    code: "w_cook",
    name: "Nấu 15 món",
    event: "cook",
    target: 15,
    minLevel: 15,
  },
  {
    code: "w_fish",
    name: "Câu 20 con cá",
    event: "fish_catch",
    target: 20,
    minLevel: 17,
    // fish_catch phát khi kéo được cá (FishingService.reel)
    enabled: true,
  },
  {
    code: "w_plots",
    name: "Khai hoang 2 ô mới",
    event: "expand",
    target: 2,
    minLevel: 3,
  },
];

export const ATTENDANCE_FUN_TICKET_CODE = "fun_ticket";

/**
 * Thưởng tuần: Rương Tuần cho mỗi nhiệm vụ, mốc Chuyên Cần 3/5/7 điểm (1 điểm/ngày xong đủ nhiệm vụ ngày).
 * shortcut: Rương Tuần chưa có món trang trí (chờ DECOR-001), mốc 7 chưa có thời trang của tuần (chờ EQUIP-001).
 */
export const WEEKLY_REWARDS = {
  chest: [
    {
      code: "fert_premium",
      name: "Phân Bón Hảo Hạng",
      type: "MATERIAL" as const,
      quantity: 3,
    },
  ],
  attendance: [
    {
      points: 3,
      items: [
        {
          code: ATTENDANCE_FUN_TICKET_CODE,
          name: "Phiếu Giải Trí",
          type: "MATERIAL" as const,
          quantity: 10,
        },
      ],
    },
    {
      points: 5,
      items: [
        {
          code: "rest_ticket",
          name: "Phiếu Nghỉ",
          type: "MATERIAL" as const,
          quantity: 1,
        },
      ],
    },
    { points: 7, items: [] },
  ],
  // Phiếu Nghỉ tự dùng cho ngày không đủ nhiệm vụ ngày; giữ tối đa `max`
  restTicket: { code: "rest_ticket", max: 3 },
};
export const DAILY_FARM_GROUP = "farm";

/**
 * Cốt truyện 20 bước theo thứ tự chuỗi (28.2 mục 4). Mục tiêu có filter chỉ đếm sự kiện cùng mã.
 * house_upgrade đọc cấp nhà hiện tại (nhà xây xong theo thời gian, không phát sự kiện).
 */
export const FIRST_JOB_STORY = "S03";

export const STORY_QUESTS: StoryInput[] = [
  {
    code: "S01",
    name: "Ổ bánh mì cho Bà Tư",
    level: 2,
    npc: "ba_tu",
    objectives: [],
    // Dẫn người mới vào bếp củi mở ở Lv2 (đầu game 05/12/2026)
    deliver: [{ itemCode: "dish_banh_mi_nuong", quantity: 1 }],
    rewardXu: 40,
    rewardXp: 30,
  },
  {
    code: "S02",
    name: "Mở rộng bờ cõi",
    level: 3,
    npc: "chu_sau",
    objectives: [{ event: "expand", target: 1 }],
    rewardXu: 50,
    rewardXp: 40,
  },
  {
    code: FIRST_JOB_STORY,
    name: "Đơn hàng đầu tiên",
    level: 3,
    npc: "anh_tin",
    // Mục làm thêm thêm cuối mảng (đầu game 05/12/2026), tiến độ mục cũ không lệch chỉ số
    objectives: [
      { event: "order_done", target: 1 },
      { event: "job_done", target: 1 },
    ],
    rewardXu: 40,
    rewardXp: 40,
  },
  {
    code: "S04",
    name: "Tối lửa tắt đèn",
    level: 4,
    npc: "chu_sau",
    // Mục câu cá thêm cuối mảng để tiến độ mục cũ của người đang làm không lệch chỉ số
    objectives: [
      { event: "farm_help", target: 3, filter: "npc_ba_tu" },
      { event: "fish_catch", target: 1 },
    ],
    rewardXu: 50,
    rewardXp: 50,
  },
  {
    code: "S05",
    name: "Cây khế của ông",
    level: 5,
    npc: "ba_tu",
    objectives: [{ event: "tree_harvest", target: 1 }],
    deliver: [{ itemCode: "crop_starfruit", quantity: 2 }],
    rewardXu: 60,
    rewardXp: 60,
  },
  {
    code: "S06",
    name: "Áo mới ra phố",
    level: 6,
    npc: "chi_lan",
    // Mục giao đơn Shipper thêm cuối mảng (đầu game 05/12/2026)
    objectives: [
      { event: "fashion_buy", target: 1 },
      { event: "ship_done", target: 1 },
    ],
    rewardXu: 80,
    rewardXp: 70,
  },
  {
    code: "S07",
    name: "Ổ trứng đầu tiên",
    level: 7,
    npc: "bac_si_tam",
    objectives: [
      { event: "barn_build", target: 1, filter: "CHICKEN" },
      { event: "animal_collect", target: 4, filter: "prod_egg" },
    ],
    rewardXu: 100,
    rewardXp: 100,
  },
  {
    code: "S08",
    name: "Phiên chợ sớm",
    level: 8,
    npc: "bac_ba",
    objectives: [{ event: "market_list", target: 1 }],
    rewardXu: 100,
    rewardXp: 110,
  },
  {
    code: "S09",
    name: "Vệ sĩ bốn chân",
    level: 9,
    npc: "bac_si_tam",
    objectives: [
      { event: "dog_adopt", target: 1 },
      { event: "dog_feed", target: 1 },
    ],
    rewardXu: 120,
    rewardXp: 120,
  },
  {
    code: "S10",
    name: "Xây lại nếp nhà",
    level: 10,
    npc: "co_hoa",
    objectives: [{ event: "house_upgrade", target: 2 }],
    rewardXu: 200,
    rewardXp: 200,
  },
  {
    code: "S11",
    name: "Ai hái trộm khế?",
    level: 11,
    npc: "ba_tu",
    objectives: [
      { event: "journal_open", target: 1 },
      { event: "harvest", target: 20, filter: "crop_onion" },
    ],
    rewardXu: 150,
    rewardXp: 220,
  },
  {
    code: "S12",
    name: "Sữa tươi mỗi sáng",
    level: 12,
    npc: "co_mai",
    objectives: [
      { event: "barn_build", target: 1, filter: "COW" },
      { event: "animal_collect", target: 4, filter: "prod_milk" },
    ],
    rewardXu: 200,
    rewardXp: 250,
  },
  {
    code: "S13",
    name: "Chiều Bến Sen",
    level: 13,
    npc: "ong_nam",
    objectives: [
      { event: "seat_sit", target: 1 },
      { event: "npc_talk", target: 1, filter: "ong_nam" },
    ],
    rewardXu: 150,
    rewardXp: 250,
  },
  {
    code: "S14",
    name: "Heo đất, heo thật",
    level: 14,
    npc: "anh_tin",
    objectives: [{ event: "animal_sell", target: 2, filter: "PIG" }],
    rewardXu: 250,
    rewardXp: 280,
  },
  {
    code: "S15",
    name: "Bếp lửa nhà mình",
    level: 15,
    npc: "co_hoa",
    objectives: [
      { event: "house_upgrade", target: 3 },
      { event: "cook", target: 1 },
    ],
    rewardXu: 300,
    rewardXp: 300,
  },
  {
    code: "S16",
    name: "Mâm cơm mời xóm",
    level: 16,
    npc: "co_mai",
    objectives: [{ event: "cook", target: 3, distinct: true }],
    rewardXu: 300,
    rewardXp: 320,
  },
  // ponytail: Cần Câu Tre chưa là vật phẩm (câu cá chỉ chặn theo cấp); thêm khi có hệ dụng cụ
  {
    code: "S17",
    name: "Cần câu của ông Năm",
    level: 17,
    npc: "ong_nam",
    objectives: [{ event: "fish_catch", target: 5 }],
    rewardXu: 300,
    rewardXp: 300,
  },
  {
    code: "S18",
    name: "Khách quý",
    level: 18,
    npc: "anh_tin",
    objectives: [{ event: "order_done", target: 1, filter: "VIP" }],
    rewardXu: 350,
    rewardXp: 300,
  },
  {
    code: "S19",
    name: "Mùa hoa hồng",
    level: 19,
    npc: "chi_lan",
    objectives: [{ event: "harvest", target: 10, filter: "crop_rose" }],
    rewardXu: 400,
    rewardXp: 300,
  },
  // shortcut: +1 ô bộ đồ chờ EQUIP-001
  {
    code: "S20",
    name: "Cây Vàng",
    level: 20,
    npc: "co_hoa",
    objectives: [{ event: "npc_talk", target: 1, filter: "co_hoa" }],
    rewardXu: 1000,
    rewardXp: 0,
    title: "phu_nong",
    tree: "tree_golden",
  },
];

/** Lời thoại 28.2 — nội dung, không phải số gameplay nên không nằm trong config có version. */
export const STORY_DIALOG: Record<
  string,
  { open: string[]; remind: string[]; done: string[] }
> = {
  S01: {
    open: [
      "Bà Tư: Bếp củi sau nhà ông con còn tốt đó. Con nhóm lửa nướng giùm bà ổ bánh mì, ba bó lúa mì là đủ.",
    ],
    remind: ["Bấm vào bếp củi cạnh nhà, chọn Bánh Mì Nướng. Lò cháy chừng một phút là chín."],
    done: [
      "Bà Tư: Thơm quá! Y như bánh ông con nướng hồi đó. Rảnh thì nấu thêm mấy món, vừa ăn lại sức vừa bán được giá hơn đồ sống.",
    ],
  },
  S02: {
    open: [
      "Chú Sáu: Sáu ô thì trồng được mấy. Phía sau còn đất hoang đó, phát cỏ đi là thành ruộng.",
    ],
    remind: ["Khai hoang tốn chút Xu với sức. Mà đất thì đâu có ai cho không."],
    done: [
      "Chú Sáu: Được đó! Đất mới thì trồng bắp là hợp nhất. Chú có hạt giống, ghé tiệm nghen.",
    ],
  },
  [FIRST_JOB_STORY]: {
    open: [
      "Anh Tín: Mấy quán trong phố đặt hàng qua anh. Giao đúng đơn thì giá cao hơn bán lẻ một nửa lận.",
      "Chờ cây lớn thì ra Công viên Bến Sen làm một ca Dọn rác, phường trả công liền.",
    ],
    remind: ["Mỗi ngày có 6 đơn. Không ưng đơn nào thì đổi, được đổi 2 lần. Làm thêm thì bấm M mở Bản đồ tìm chỗ nhận việc."],
    done: [
      "Anh Tín: Nhanh gọn! Làm ăn với em được đó. Mai có đơn mới anh báo.",
    ],
  },
  S04: {
    open: [
      "Chú Sáu: Bà Tư bữa nay đau lưng, vườn bà khô queo. Cháu qua tưới giùm bà mấy luống, chú bận ruộng quá.",
      "Xong rồi ra hồ câu giùm bà một con cá nấu canh. Ông Năm ở chòi câu cho mượn cần tre đó.",
    ],
    remind: ["Vườn Bà Tư ở ngay bên cạnh. Mở điện thoại, mục Bạn Bè là thấy. Câu cá thì bấm M mở Bản đồ, tìm chòi câu."],
    done: [
      "Chú Sáu: Bà Tư khen cháu quá trời. Hàng xóm là vậy đó, tối lửa tắt đèn có nhau. Mai mốt kết bạn với ai thì cũng qua lại vậy nghen.",
    ],
  },
  S05: {
    open: [
      "Bà Tư: Cây khế ra trái lại rồi kìa! Ông con trồng năm con mới biết đi đó.",
    ],
    remind: ["Khế chín thì hái liền, để lâu nó không ra lứa mới đâu."],
    done: [
      "Bà Tư: Ngọt y như xưa. Hồi đó ai đi ngang ông con cũng dúi cho một trái. Mà nhớ nghen, sau này có đứa hái trộm thì nuôi con chó.",
    ],
  },
  S06: {
    open: [
      "Chị Lan: Em là cháu ông Hai hả? Về quê rồi mà mặc đồ thành phố hoài vậy. Vô đây chị coi.",
      "Mặc đẹp rồi thì đạp xe giao giùm phố một đơn. Đăng ký Shipper ở Văn phòng Phường đó em.",
    ],
    remind: [
      "Đồ chị may chỉ để đẹp thôi, không làm em cuốc đất giỏi hơn đâu. Mà đẹp là quan trọng rồi.",
    ],
    done: [
      "Chị Lan: Đó, ra dáng người phố Hoa Sữa rồi. Đạp xe giao hàng vừa đỡ mỏi chân vừa có thêm đồng ra đồng vô.",
    ],
  },
  S07: {
    open: [
      "Bác sĩ Tâm: Vườn rộng vậy mà không nuôi con gì thì phí. Bắt đầu bằng gà đi, dễ nuôi nhất.",
    ],
    remind: [
      "Nhớ đổ máng. Gà đói thì không đẻ, nhưng không sao hết, cho ăn lại là đẻ lại.",
    ],
    done: [
      "Bác sĩ Tâm: Trứng đẹp lắm. Gà của cháu khỏe, chứng tỏ chủ có tâm.",
      "Mà làm chuồng trại xong người lấm lem hết rồi kìa. Ra giếng góc sân tắm cái cho mát, sạch sẽ thì làm gì cũng vui hơn.",
    ],
  },
  S08: {
    open: [
      "Bác Ba: Chợ này bà con bán cho nhau. Giá có sàn có trần, bác không cho ai ép giá ai.",
    ],
    remind: [
      "Mỗi người 4 quầy. Hàng treo 2 ngày không ai mua thì bác gửi trả qua hộp thư.",
    ],
    done: [
      "Bác Ba: Được. Buôn bán đàng hoàng thì chợ này lúc nào cũng có chỗ cho cháu.",
    ],
  },
  S09: {
    open: [
      "Bác sĩ Tâm: Phòng khám mới cứu được một bé chó ta. Nó cần một cái sân để chạy. Vườn cháu thì cần người canh.",
    ],
    remind: [
      "Mỗi ngày một bát cơm là nó canh cả ngày. Bỏ đói thì nó ngủ, không giận cháu đâu.",
    ],
    done: ["Bác sĩ Tâm: Nó chịu cháu rồi đó. Đặt tên gì? … Mực à. Tên hay."],
  },
  S10: {
    open: [
      "Cô Hòa: Nhà ông Hai dột mấy mùa mưa rồi. Cháu sửa lại đi, phường có thợ, cô giới thiệu cho.",
    ],
    remind: [
      "Thợ làm 2 tiếng là xong. Trong lúc đó cháu cứ làm vườn bình thường.",
    ],
    done: [
      "Cô Hòa: Khang trang hẳn! Có cái rương ông cháu để lại trong buồng đó, giờ dùng cất đồ được rồi.",
    ],
  },
  S11: {
    open: [
      "Bà Tư: Sáng nay bà thấy có đứa lấp ló ngoài vườn con. Coi nhật ký vườn đi, con Mực có sủa không?",
    ],
    remind: [
      "Tụi nhỏ trong phố hay vặt trộm cho vui. Có chó thì tụi nó sợ, còn bị phạt nữa.",
    ],
    done: [
      "Bà Tư: Thôi, cũng là cái thú xóm giềng. Con cũng đi vặt lại được đó, mà coi chừng chó nhà người ta!",
    ],
  },
  S12: {
    open: [
      "Cô Mai: Tiệm cô toàn sữa hộp. Phải chi phố mình có người nuôi bò, cô lấy sữa tươi về bán.",
    ],
    remind: [
      "Bò ăn cỏ khô, là lúa với bắp trộn lại. Con trồng sẵn rồi còn gì.",
    ],
    done: [
      "Cô Mai: Thơm quá trời! Từ nay cô đặt sữa của con trên bảng đơn hàng nghen.",
    ],
  },
  S13: {
    open: [
      "Cô Hòa: Cháu làm suốt vậy, ra Bến Sen ngồi chút đi. Có ông Năm ngoài đó, bạn câu của ông cháu đó.",
    ],
    remind: [
      "Ngồi ghế đá công viên là sức hồi nhanh gấp đôi. Người phố này ai cũng biết mẹo đó.",
    ],
    done: [
      "Ông Năm: Cháu ông Hai… Giống quá. Hồi đó hai ông già ngồi đây câu tới tối. Khi nào cháu đủ kiên nhẫn, ông dạy câu.",
    ],
  },
  S14: {
    open: [
      "Anh Tín: Gần lễ rồi, mấy quán cần thịt. Em nuôi heo đi, anh bao tiêu.",
    ],
    remind: [
      "Heo ăn gấp đôi mấy con khác. Bán nguyên con thì gọn, xẻ thịt thì có đồ nấu.",
    ],
    done: [
      "Anh Tín: Heo chắc thịt dữ! Vậy là em có đủ trứng, sữa, thịt. Thiếu mỗi cái bếp.",
    ],
  },
  S15: {
    open: [
      "Cô Hòa: Nhà mà không có bếp thì chưa phải nhà. Nâng lên cấp ba, cô xây cho cái bếp hai lò, rồi nấu thử một món coi.",
    ],
    remind: [
      "Bếp có hai lò, nấu hai món một lượt. Ăn đồ nhà nấu khỏe hơn ăn tiệm.",
    ],
    done: ["Cô Hòa: Bếp đỏ lửa rồi đó. Hồi xưa ông Hai cũng đứng chỗ này nướng bắp, khói bay qua tới nhà cô."],
  },
  S16: {
    open: [
      "Cô Mai: Giỗ ông Hai sắp tới đó cháu. Năm nay cháu đứng bếp, nấu ba món mời cả xóm một bữa nghen, cô lo phần chén đũa.",
    ],
    remind: [
      "Ba món khác nhau là đủ mâm. Trứng chiên, salad, gì cũng được, miễn tay con nấu.",
    ],
    done: [
      "Cô Hòa: Cả xóm khen quá chừng. Cô nói thiệt, ông Hai mà thấy chắc vui lắm.",
    ],
  },
  S17: {
    open: [
      "Ông Năm: Cái cần này của ông cháu gửi ông giữ. Giờ ông trả lại cho đúng người.",
    ],
    remind: [
      "Đừng giật vội. Phao chìm hẳn rồi hãy kéo. Sáng sớm với chiều tối có cá lạ.",
    ],
    done: [
      "Ông Năm: Tay câu khá đó. Ông cháu câu được con Koi Gấm một lần duy nhất trong đời. Cháu thử coi.",
    ],
  },
  S18: {
    open: [
      "Anh Tín: Có nhà hàng trên trung tâm hỏi món nấu sẵn. Đơn khó hơn, mà trả đậm.",
    ],
    remind: ["Đơn VIP mỗi ngày 2 cái thôi, toàn hỏi món trong bếp."],
    done: ["Anh Tín: Người ta hỏi ai nấu. Anh nói: cháu ông Hai phố Hoa Sữa."],
  },
  S19: {
    open: [
      "Chị Lan: Phường sắp làm lễ vinh danh. Chị cần hoa hồng trang trí sân khấu. Vinh danh ai hả? Bí mật.",
    ],
    remind: [
      "Hoa hồng lâu ra hoa lắm, 4 tiếng lận. Trồng trước khi đi ngủ là vừa.",
    ],
    done: [
      "Chị Lan: Đẹp xuất sắc. Tối mai ra Quảng trường Bến Sen nha, mặc đẹp vô.",
    ],
  },
  S20: {
    open: [
      "Cô Hòa: Bà con ơi! Hôm nay phố Hoa Sữa có thêm một Phú Nông. Mời cháu ông Hai lên sân khấu!",
      "Bà Tư: Ông con dặn bà giữ cái này, chừng nào con trụ được ở đất này thì đưa. Hạt giống Cây Vàng đó con.",
    ],
    remind: ["Ra Quảng trường Bến Sen nói chuyện với Cô Hòa nha."],
    done: [
      "Ông Năm: Trồng nó cạnh cây khế. Hai cây đứng với nhau, như hai ông cháu.",
      "Hết phần 1. Phố Hoa Sữa còn nhiều chuyện: tiệm bánh, bến tàu, và một đám cưới sắp tới…",
    ],
  },
  // Người đã đào gốc khế (chương 2): hạt Cây Vàng chính là hạt trong hộp thiếc của ông
  S20_CH2: {
    open: [
      "Cô Hòa: Bà con ơi! Hôm nay phố Hoa Sữa có thêm một Phú Nông. Mời cháu ông Hai lên sân khấu!",
      "Bà Tư: Cái hạt trong hộp thiếc của ông đó con. Giờ con đủ sức giữ đất rồi, trồng nó đi.",
    ],
    remind: ["Ra Quảng trường Bến Sen nói chuyện với Cô Hòa nha."],
    done: [
      "Ông Năm: Trồng nó cạnh cây khế, đúng như ổng dặn trong sổ. Hai cây đứng với nhau, như hai ông cháu.",
      "Hết phần 1. Phố Hoa Sữa còn nhiều chuyện: tiệm bánh, bến tàu, và một đám cưới sắp tới…",
    ],
  },
};

/** Thưởng mỗi nhiệm vụ ngày và thưởng xong cả 4 (mỗi phần 10 + 2 × cấp, tổng giữ 50 + 10 × cấp). */
export function getDailyQuestXu(
  level: number,
  quest: Pick<QuestConfig, "dailyQuestBaseXu" | "dailyQuestPerLevelXu">,
): number {
  return quest.dailyQuestBaseXu + quest.dailyQuestPerLevelXu * level;
}

export function getDailyBonusXu(
  level: number,
  quest: Pick<QuestConfig, "dailyBonusBaseXu" | "dailyBonusPerLevelXu">,
): number {
  return quest.dailyBonusBaseXu + quest.dailyBonusPerLevelXu * level;
}

/**
 * Bổ sung bộ nhiệm vụ ngày tới đủ dailyPerDay, cố định theo (người chơi, ngày, salt).
 * Chỉ loại đã mở theo cấp; ít nhất 1 nhóm Trồng trọt; ưu tiên không trùng nhóm, hết nhóm thì cho trùng.
 */
export function pickDailyQuests(
  playerId: string,
  dayKey: string,
  quest: Pick<QuestConfig, "dailyPool" | "dailyPerDay">,
  level: number,
  keep: QuestDefinition[] = [],
  exclude: string[] = [],
): QuestDefinition[] {
  let seed = 0;
  for (const ch of playerId + dayKey + exclude.join(","))
    seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const pickFrom = (list: QuestDefinition[]) => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    return list[seed % list.length]!;
  };
  const picked = [...keep];
  const free = () =>
    quest.dailyPool.filter(
      (q) =>
        q.enabled &&
        q.minLevel <= level &&
        !exclude.includes(q.code) &&
        !picked.some((p) => p.code === q.code),
    );

  if (!picked.some((q) => q.group === DAILY_FARM_GROUP)) {
    const farm = free().filter((q) => q.group === DAILY_FARM_GROUP);
    if (farm.length) picked.push(pickFrom(farm));
  }
  while (picked.length < quest.dailyPerDay) {
    const all = free();
    if (!all.length) break;
    const fresh = all.filter((q) => !picked.some((p) => p.group === q.group));
    picked.push(pickFrom(fresh.length ? fresh : all));
  }
  return picked;
}

/**
 * Mục tiêu/đồ giao phải có thật và mở được ở cấp nhận nhiệm vụ (bài học Avatar: nhiệm vụ nấu món không có lò).
 * Trả danh sách lỗi; rỗng = hợp lệ. Chỉ kiểm filter là mã vật phẩm/chuồng/món.
 */
export function findQuestProblems(
  quest: Pick<QuestConfig, "dailyPool" | "story">,
  crops: Record<string, { productCode: string; unlockLevel: number }>,
  livestock: Record<
    string,
    | {
        unlockLevel: number;
        product?: { code: string };
        meat?: { cut: { code: string } };
        oldMeat?: { code: string };
      }
    | undefined
  >,
  cooking: { recipes: Record<string, { unlockLevel: number }> },
  trees: { trees: { productCode: string; unlockLevel: number }[] } = {
    trees: [],
  },
): string[] {
  const unlock = new Map<string, number>();
  for (const c of Object.values(crops))
    unlock.set(c.productCode, c.unlockLevel);
  for (const [key, l] of Object.entries(livestock)) {
    if (!l) continue;
    unlock.set(key, l.unlockLevel);
    if (l.product) unlock.set(l.product.code, l.unlockLevel);
    if (l.meat) unlock.set(l.meat.cut.code, l.unlockLevel);
    if (l.oldMeat) unlock.set(l.oldMeat.code, l.unlockLevel);
  }
  for (const [key, r] of Object.entries(cooking.recipes))
    unlock.set(key, r.unlockLevel);
  for (const t of trees.trees) unlock.set(t.productCode, t.unlockLevel);

  const ITEM_EVENTS = new Set([
    "harvest",
    "animal_collect",
    "animal_sell",
    "barn_build",
    "cook",
    "eat_home",
    "eat_raw",
    "tree_harvest",
  ]);
  const problems: string[] = [];
  const check = (code: string, owner: string, level: number) => {
    const need = unlock.get(code);
    if (need == null) problems.push(`${owner}: ${code} không có thật`);
    else if (need > level)
      problems.push(
        `${owner}: ${code} mở ở Lv ${need}, nhiệm vụ nhận ở Lv ${level}`,
      );
  };
  for (const q of quest.dailyPool)
    if (q.filter && ITEM_EVENTS.has(q.event))
      check(q.filter, q.code, q.minLevel);
  for (const s of quest.story) {
    for (const o of s.objectives)
      if (o.filter && ITEM_EVENTS.has(o.event))
        check(o.filter, s.code, s.level);
    for (const d of s.deliver) check(d.itemCode, s.code, s.level);
  }
  return problems;
}
