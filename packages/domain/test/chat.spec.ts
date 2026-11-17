import { describe, it, expect } from "vitest";
import {
  containsLink,
  escapeHtml,
  maskBannedWords,
  prepareChatMessage,
  sanitizeChatText,
} from "../src";

describe("Chat domain helpers (Task 54 / R6)", () => {
  it("loại control characters và giữ nguyên <, >, &", () => {
    expect(
      sanitizeChatText("  \u0000Chào\u200B  <b>bạn</b> & mọi người\n"),
    ).toBe("Chào <b>bạn</b> & mọi người");
    expect(sanitizeChatText("\u0000\u0007\u001F\u007F   ")).toBe("");
    expect(escapeHtml("<script>alert(1)</script>")).toBe(
      "&lt;script&gt;alert(1)&lt;/script&gt;",
    );
  });

  it("bắt URL kể cả khi xen control characters, không bắt nhầm số thập phân", () => {
    expect(containsLink("vào https://evil.com nhận xu")).toBe(true);
    expect(containsLink("discord.gg/avoria")).toBe(true);
    expect(containsLink("www.test.vn")).toBe(true);
    expect(containsLink("tốc độ 1.5 m/s hoặc 3.2 m...")).toBe(false);

    const bypass = prepareChatMessage("htt\u0000ps://evil.\u200Bcom", []);
    expect(bypass).toMatchObject({ ok: false, code: "LINK_BLOCKED" });
  });

  it("từ chối chuỗi chỉ có control chars hoặc vượt 200 ký tự", () => {
    expect(prepareChatMessage("\u0001\u0002  \t\n", [])).toMatchObject({
      ok: false,
      code: "BAD_CHAT",
    });
    expect(prepareChatMessage("a".repeat(201), [])).toMatchObject({
      ok: false,
      code: "BAD_CHAT",
    });
  });

  it("che từ cấm thành *** theo ranh giới từ và giữ nguyên tiếng Việt bình thường", () => {
    const words = ["óc chó", "scam", "địt"];
    expect(maskBannedWords("đồ óc chó kia", words)).toBe("đồ *** kia");
    expect(maskBannedWords("đừng SCAM nữa", words)).toBe("đừng *** nữa");
    // Không match nhầm từ bình thường
    expect(
      maskBannedWords("hôm nay trồng lúa mì, cà chua, đi chợ vui quá", words),
    ).toBe("hôm nay trồng lúa mì, cà chua, đi chợ vui quá");

    const res = prepareChatMessage("  <script>đồ scam</script>  ", words);
    expect(res).toEqual({ ok: true, message: "<script>đồ ***</script>" });
  });
});
