import { z } from "zod";

export const LEDGER_LABELS = {
  OPENING_BALANCE: "Số dư ban đầu",
  MARRIAGE_FEE: "Phí lễ cưới",
  MARRIAGE_REWARD: "Quà lễ cưới",
  SHOP_RENT: "Thuê mặt bằng tuần",
  SHOP_DEPOSIT: "Ký quỹ ca bán hàng",
  SHOP_SETTLEMENT: "Hoàn ký quỹ và lãi quán",
  SHOP_WAGE: "Lương ca tại quán cư dân",
  SHOP_BUY: "Mua ở cửa hàng",
  MEAL_BUY: "Mua món ăn",
  HARVEST_SELL: "Bán nông sản",
  PLOT_EXPAND: "Mở rộng vườn",
  QUEST_REWARD: "Thưởng nhiệm vụ",
  ORDER_REWARD: "Giao đơn hàng",
  GIFTCODE: "Đổi mã quà",
  FEED_BUY: "Mua thức ăn chăn nuôi",
  ANIMAL_BUY: "Mua vật nuôi",
  ANIMAL_SELL: "Bán vật nuôi",
  BUILD: "Xây dựng",
  BAG_UPGRADE: "Nâng cấp túi đồ",
  MARKET_SELL: "Bán ở Chợ Trời",
  MARKET_BUY: "Mua ở Chợ Trời",
  ADMIN_ADJUST: "Điều chỉnh số dư",
  MAIL_CLAIM: "Nhận quà trong thư",
  LUCKY_SPIN: "Vòng quay may mắn",
  LOGIN_REWARD: "Thưởng điểm danh",
  COMEBACK: "Quà trở lại",
  THIEF_FINE_IN: "Tiền bồi hoàn",
  THIEF_FINE_BURN: "Tiền phạt",
  DOG_BUY: "Nhận nuôi chó",
  DOG_FOOD: "Mua thức ăn cho chó",
  PET_BUY: "Nhận nuôi thú cưng",
  PET_FOOD: "Mua thức ăn cho thú cưng",
  PET_TICKET: "Chi phí cho thú cưng",
  TREE_BUY: "Mua cây giống",
  MARKET_FEE: "Phí Chợ Trời",
  REST_BUY: "Nghỉ ngơi",
  SALON_WASH: "Gội đầu",
  BAIT_BUY: "Mua mồi câu",
  MINIGAME_STAKE: "Đặt cọc trò chơi",
  MINIGAME_WIN: "Thắng trò chơi",
  MINIGAME_REFUND: "Hoàn tiền cọc trò chơi",
  MINIGAME_REWARD: "Thưởng trò chơi",
  JOB_REWARD: "Thưởng làm việc",
  TICKET_REWARD: "Thưởng Phiếu",
  TICKET_REDEEM: "Đổi quà bằng Phiếu",
  CLEAN_STREET_REWARD: "Thưởng Phố Sạch",
  EVENT_CONVERT: "Quy đổi vé sự kiện",
  SHIPPER_REWARD: "Cước giao hàng Crab",
  NPC_RIDE_FARE: "Cước gọi xe Crab",
  NPC_RIDE_REFUND: "Hoàn cước gọi xe Crab",
  SHIPPER_PARCEL_CHARGE: "Cước và phí gửi quà Crab",
  SHIPPER_PARCEL_REFUND: "Hoàn cước gửi quà Crab",
  SHIPPER_TIP: "Tiền boa Crab",
  SHIPPER_BONUS: "Tiền thưởng Crab",
  SHIPPER_COMPENSATION: "Bồi hoàn Crab",
  SHIPPER_PLATFORM_FEE: "Phí dịch vụ Crab",
  SHIPPER_REGISTRATION: "Đăng ký giao hàng Crab",
  DRIVING_EXAM_FEE: "Phí sát hạch lái xe",
  GUILD_CREATE: "Lập Hợp tác xã",
  GUILD_DONATE: "Góp quỹ Hợp tác xã",
  GUILD_REWARD: "Thưởng Hợp tác xã",
  REFERRAL_REWARD: "Thưởng mời bạn",
} as const;

export const WalletRoutes = { BASE: "v1/wallet", LEDGER: "ledger" } as const;
export const WALLET_LEDGER_DIRECTION = { ALL: "all", IN: "in", OUT: "out" } as const;
export type WalletLedgerDirection = (typeof WALLET_LEDGER_DIRECTION)[keyof typeof WALLET_LEDGER_DIRECTION];

export const WalletLedgerQuerySchema = z
  .object({
    cursor: z.string().uuid().optional(),
    direction: z.nativeEnum(WALLET_LEDGER_DIRECTION).optional(),
    limit: z
      .string()
      .regex(/^[1-9]\d*$/)
      .transform(Number)
      .pipe(z.number().int().safe().positive())
      .optional(),
  })
  .strict();

export const WalletLedgerPageSchema = z
  .object({
    items: z.array(
      z
        .object({
          id: z.string().uuid(),
          createdAt: z.string().datetime(),
          reason: z.string().min(1),
          changes: z
            .object({
              gold: z.string().regex(/^-?\d+$/),
              gems: z.string().regex(/^-?\d+$/),
              tickets: z.string().regex(/^-?\d+$/),
            })
            .strict(),
        })
        .strict(),
    ),
    nextCursor: z.string().uuid().nullable(),
  })
  .strict();

export type WalletLedgerQuery = z.infer<typeof WalletLedgerQuerySchema>;
export type WalletLedgerPage = z.infer<typeof WalletLedgerPageSchema>;
