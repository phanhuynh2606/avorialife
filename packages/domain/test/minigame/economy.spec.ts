import { describe, expect, it } from "vitest";
import { MINIGAME_CONFIG } from "@avoria/game-config";
import { resolveEconomy, rewardFor, ticketRewardFor, wagerPayout } from "../../src";

const reward = MINIGAME_CONFIG.economy.xu_reward;
const ticket = MINIGAME_CONFIG.economy.ticket;

describe("Kinh tế Khu Trò Chơi", () => {
  it("bàn có bot luôn về free_chips", () => {
    expect(resolveEconomy("xu_wager", true)).toBe("free_chips");
    expect(resolveEconomy("xu_reward", true)).toBe("free_chips");
    expect(resolveEconomy("xu_wager", false)).toBe("xu_wager");
  });

  it("người thắng lấy pot trừ phí sàn", () => {
    // Pot 400, phí 5% = 20; người thắng nhận 380 nhưng đã góp 100 nên ròng +280
    expect(wagerPayout(100, 4, { winners: [2], draw: false }, 5)).toEqual({
      net: [-100, -100, 280, -100],
      rake: 20,
    });
  });

  it("hoà hoặc không ai thắng thì hoàn đủ, không thu phí", () => {
    expect(wagerPayout(100, 2, { winners: [], draw: true }, 5)).toEqual({
      net: [0, 0],
      rake: 0,
    });
  });

  it("nhiều người thắng chia đều, phần lẻ vào phí sàn để tổng luôn bằng 0", () => {
    const { net, rake } = wagerPayout(50, 3, { winners: [0, 1], draw: false }, 5);
    expect(net.reduce((a, b) => a + b, 0) + rake).toBe(0);
    expect(net[0]).toBe(net[1]);
    expect(net[2]).toBe(-50);
    expect(rake).toBeGreaterThanOrEqual(7);
  });

  it("thưởng theo kết quả và không vượt trần ngày", () => {
    const win = { winners: [0], draw: false };
    expect(rewardFor(reward, win, 0, 0)).toBe(reward.win);
    expect(rewardFor(reward, win, 1, 0)).toBe(reward.lose);
    expect(rewardFor(reward, { winners: [], draw: true }, 1, 0)).toBe(reward.draw);
    expect(rewardFor(reward, win, 0, reward.dailyCap - 7)).toBe(7);
    expect(rewardFor(reward, win, 0, reward.dailyCap + 5)).toBe(0);
  });

  it("thưởng Phiếu Giải Trí theo game (Ô Ăn Quan 6/3, game khác 5/2) và không vượt trần 30/ngày", () => {
    const win = { winners: [0], draw: false };
    expect(ticketRewardFor(ticket, "oanquan", win, 0, 0)).toBe(6);
    expect(ticketRewardFor(ticket, "oanquan", win, 1, 0)).toBe(3);
    expect(ticketRewardFor(ticket, "caro", win, 0, 0)).toBe(5);
    expect(ticketRewardFor(ticket, "caro", win, 1, 0)).toBe(2);
    expect(ticketRewardFor(ticket, "caro", { winners: [], draw: true }, 0, 0)).toBe(3);
    expect(ticketRewardFor(ticket, "oanquan", win, 0, ticket.dailyCap - 4)).toBe(4);
    expect(ticketRewardFor(ticket, "caro", win, 0, ticket.dailyCap)).toBe(0);
  });
});
