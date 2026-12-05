import { describe, it, expect } from "vitest";
import {
  base32Encode,
  generateTotpSecret,
  hashPassword,
  totp,
  verifyPassword,
  totpStep,
} from "../src/modules/admin/admin-crypto";

describe("Admin crypto", () => {
  it("TOTP khớp vector RFC 6238 (SHA1, T=59s, 8 chữ số)", () => {
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    expect(totp(secret, 59_000, 8)).toBe("94287082");
    expect(totp(secret, 1111111109_000, 8)).toBe("07081804");
  });

  it("chấp nhận lệch ±30 giây, từ chối mã cũ hơn", () => {
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    const now = 1_700_000_000_000;
    expect(totpStep(secret, totp(secret, now - 30_000), now)).not.toBeNull();
    expect(totpStep(secret, totp(secret, now - 90_000), now)).toBeNull();
  });

  it("Argon2id: đúng mật khẩu mới qua", async () => {
    const h = await hashPassword("mat-khau-dai");
    expect(h.startsWith("argon2id$")).toBe(true);
    expect(await verifyPassword("mat-khau-dai", h)).toBe(true);
    expect(await verifyPassword("sai", h)).toBe(false);
  });
});

describe("ADMIN_TOTP_REQUIRED", () => {
  it("mặc định bắt mã; đặt false thì bỏ qua kiểm mã", async () => {
    const { consumeTotp } = await import("../src/modules/admin/admin-auth.service");
    const secret = generateTotpSecret();
    expect(await consumeTotp(undefined, "a", secret, undefined)).toBe(false);
    expect(await consumeTotp(undefined, "a", secret, totp(secret))).toBe(true);
    process.env.ADMIN_TOTP_REQUIRED = "false";
    try {
      expect(await consumeTotp(undefined, "a", secret, undefined)).toBe(true);
    } finally {
      delete process.env.ADMIN_TOTP_REQUIRED;
    }
  });
});
