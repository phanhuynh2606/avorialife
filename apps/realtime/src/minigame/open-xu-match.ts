import type { MinigameConfig } from "@avoria/game-config";
import { HubError, isHuman, type Table, type TableSeat } from "./table";
import {
  WAGER_BLOCK_MESSAGE,
  WagerBlockedError,
  type MinigameWalletStore,
  type XuEconomy,
} from "./wallet-store";

export async function openXuMatch(
  table: Table,
  seats: NonNullable<TableSeat>[],
  config: MinigameConfig,
  economy: XuEconomy,
  stake: number,
  wallet: MinigameWalletStore | undefined,
): Promise<string> {
  if (!wallet)
    throw new HubError("WALLET_UNAVAILABLE", "Chế độ Xu chưa sẵn sàng");
  const players = seats.flatMap((seat, index) =>
    isHuman(seat)
      ? [{ playerId: seat.playerId, ip: seat.ip, seat: index }]
      : [],
  );
  table.starting = true;
  try {
    if (economy === "xu_wager") {
      if (!config.economy.xu_wager.stakes.includes(stake)) {
        throw new HubError("BAD_STAKE", "Mức cược không hợp lệ");
      }
      const check = await wallet.checkWager(
        players,
        stake,
        config.economy.xu_wager,
      );
      if (!check.ok) {
        const who = seats.find(
          (x) => isHuman(x) && x.playerId === check.playerId,
        );
        throw new HubError(
          check.reason,
          `${who && isHuman(who) ? who.name + ": " : ""}${WAGER_BLOCK_MESSAGE[check.reason]}`,
        );
      }
    }
    if (
      economy === "xu_reward" &&
      players.length < config.economy.xu_reward.minPlayers
    ) {
      throw new HubError(
        "NOT_ENOUGH_PLAYERS",
        "Bàn chưa đủ người để nhận thưởng Xu",
      );
    }
    if (
      players.some(({ seat }) => {
        const player = seats[seat];
        return isHuman(player) && !player.connected;
      })
    ) {
      throw new HubError("PLAYER_AWAY", "Có người vừa mất kết nối");
    }
    // Xu có thể vừa bị tiêu ở nơi khác giữa lúc kiểm và lúc trừ cược: ví từ chối thì báo đúng lý do
    const { matchId } = await wallet
      .openMatch({
        tableId: table.id,
        game: table.game,
        venue: table.venue,
        economy,
        stake,
        players,
        wagerRules:
          economy === "xu_wager" ? config.economy.xu_wager : undefined,
      })
      .catch((e: unknown) => {
        if (e instanceof WagerBlockedError)
          throw new HubError(e.reason, e.message);
        throw e;
      });
    return matchId;
  } finally {
    table.starting = false;
  }
}
