import { describe, expect, it } from "vitest";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  MINIGAME_CODES,
  MINIGAME_CONFIG,
  minigameAvailable,
  parseConfigPayload,
} from "../src";

describe("Config Khu Trò Chơi", () => {
  it("seed đủ game hợp lệ", () => {
    expect(parseConfigPayload("minigame", MINIGAME_CONFIG)).toEqual(
      DEFAULT_GAMEPLAY_CONFIG.minigame,
    );
    expect(Object.keys(MINIGAME_CONFIG.games)).toEqual(MINIGAME_CODES);
    for (const game of Object.values(MINIGAME_CONFIG.games)) {
      expect(game.players[0]).toBeLessThanOrEqual(game.players[1]);
    }
  });

  it("từ chối rake vượt trần, venue lạ và khoảng ghế đảo ngược", () => {
    const config = structuredClone(MINIGAME_CONFIG);
    config.economy.xu_wager.rakePercent = 50;
    config.games.caro.players = [4, 2];
    Object.assign(config.games.bantau, { venues: ["venue_la"] });
    expect(() => parseConfigPayload("minigame", config)).toThrow(
      /rakePercent.*players.*venues/,
    );
  });

  it("giữ config cũ và từ chối lịch solo vượt sức chứa lưới", () => {
    const { mole, ...legacy } = MINIGAME_CONFIG;
    expect(parseConfigPayload("minigame", legacy).mole).toEqual(mole);
    expect(() => parseConfigPayload("minigame", {
      ...legacy,
      mole: { ...mole, spawnEveryMs: 250, visibleMs: 3000 },
    })).toThrow(/sức chứa lưới/);
  });

  it("dùng mặc định lời mời cho config đã publish trước khi có tính năng", () => {
    const legacy: Record<string, unknown> = { ...MINIGAME_CONFIG.runtime };
    delete legacy.inviteTtlSeconds;
    delete legacy.inviteMaxPending;
    delete legacy.invitePairCooldownSeconds;
    expect(parseConfigPayload("minigame", { ...MINIGAME_CONFIG, runtime: legacy }).runtime)
      .toMatchObject({ inviteTtlSeconds: 30, inviteMaxPending: 3, invitePairCooldownSeconds: 60 });
  });

  it("chỉ mở game khi game và tier bật, đúng venue", () => {
    const config = structuredClone(MINIGAME_CONFIG);
    config.games.bantau.enabled = false;
    expect(minigameAvailable(config, "bantau", "khu_tro_choi")).toBe(false);
    config.games.bantau.enabled = true;
    config.games.tienlen.enabled = true;
    expect(minigameAvailable(config, "bantau", "khu_tro_choi")).toBe(true);
    expect(minigameAvailable(config, "bantau", "cong_vien")).toBe(false);
    expect(minigameAvailable(config, "tienlen", "khu_tro_choi")).toBe(true);
    config.tiers.card_wager = false;
    expect(minigameAvailable(config, "tienlen", "khu_tro_choi")).toBe(false);
  });
});
