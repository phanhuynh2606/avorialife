import { describe, it, expect } from "vitest";
import {
  CHAT_CONFIG,
  CHAT_PROTOCOL_MAX_LENGTH,
  DEFAULT_GAMEPLAY_CONFIG,
  EMOTES,
  parseConfigPayload,
} from "../src";

describe("Chat config (Task 54 / R4)", () => {
  it("có đủ emote 12+ (kể cả triumph mở khoá) và default chat hợp lệ theo schema", () => {
    expect(EMOTES).toHaveLength(9);
    expect(EMOTES.map((e) => e.code)).toEqual([
      "heart",
      "wave",
      "hug",
      "blow_kiss",
      "cheer",
      "sit",
      "laugh",
      "sad",
      "triumph",
    ]);
    expect(DEFAULT_GAMEPLAY_CONFIG.chat).toEqual(CHAT_CONFIG);
    expect(DEFAULT_GAMEPLAY_CONFIG.chat.maxLength).toBe(
      CHAT_PROTOCOL_MAX_LENGTH,
    );
  });

  it("từ chối đổi maxLength khác giới hạn protocol 200 hoặc tham số vô lý", () => {
    expect(() =>
      parseConfigPayload("chat", { ...CHAT_CONFIG, maxLength: 500 }),
    ).toThrow(/maxLength/);

    expect(() =>
      parseConfigPayload("chat", {
        ...CHAT_CONFIG,
        minIntervalMs: 5000,
        windowMs: 3000,
      }),
    ).toThrow(/windowMs/);

    expect(() =>
      parseConfigPayload("chat", {
        ...CHAT_CONFIG,
        logRetentionDays: 60,
        reportRetentionDays: 30,
      }),
    ).toThrow(/reportRetentionDays/);
  });
});
