import { BadRequestException, Injectable } from "@nestjs/common";
import { WALLET_LEDGER_DIRECTION, type WalletLedgerPage, type WalletLedgerQuery } from "@avoria/contracts";
import {
  Currency,
  LedgerDirection,
  type LedgerReason,
  PrismaClient,
} from "@avoria/database";
import { WALLET_LEDGER_PAGINATION } from "@avoria/game-config";

const REASON_LABELS: Record<LedgerReason, string> = {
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
};

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaClient) {}

  async ledger(
    playerId: string,
    query: WalletLedgerQuery,
  ): Promise<WalletLedgerPage> {
    const limit = Math.min(
      query.limit ?? WALLET_LEDGER_PAGINATION.defaultLimit,
      WALLET_LEDGER_PAGINATION.maxLimit,
    );
    const cursor = query.cursor
      ? await this.prisma.ledgerTransaction.findFirst({
          where: { playerId, id: query.cursor },
          select: { id: true, createdAt: true },
        })
      : null;
    if (query.cursor && !cursor)
      throw new BadRequestException("Trang giao dịch không còn hợp lệ.");

    const direction = query.direction === WALLET_LEDGER_DIRECTION.IN
      ? LedgerDirection.CREDIT
      : query.direction === WALLET_LEDGER_DIRECTION.OUT ? LedgerDirection.DEBIT : undefined;
    const rows = await this.prisma.ledgerTransaction.findMany({
      where: {
        playerId,
        entries: { some: direction ? { direction } : {} },
        ...(cursor && {
          createdAt: { lte: cursor.createdAt },
          OR: [
            { createdAt: { lt: cursor.createdAt } },
            { createdAt: cursor.createdAt, id: { lt: cursor.id } },
          ],
        }),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      select: {
        id: true,
        createdAt: true,
        reason: true,
        entries: { select: { currency: true, amount: true, direction: true } },
      },
    });
    const items = rows.slice(0, limit).map((row) => {
      const amounts: Record<Currency, bigint> = {
        GOLD: 0n,
        GEMS: 0n,
        TICKET: 0n,
      };
      for (const entry of row.entries) {
        amounts[entry.currency] +=
          entry.direction === LedgerDirection.DEBIT
            ? -entry.amount
            : entry.amount;
      }
      return {
        id: row.id,
        createdAt: row.createdAt.toISOString(),
        reason: REASON_LABELS[row.reason],
        changes: {
          gold: amounts.GOLD.toString(),
          gems: amounts.GEMS.toString(),
          tickets: amounts.TICKET.toString(),
        },
      };
    });
    return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
  }
}
