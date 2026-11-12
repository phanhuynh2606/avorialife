import * as crypto from "node:crypto";
import { promisify } from "node:util";

// =============================================================
// Mật khẩu Argon2id + TOTP (RFC 6238) cho Admin, chỉ dùng node:crypto (Node ≥ 24.7)
// =============================================================

// Tham số theo khuyến nghị OWASP cho Argon2id (19 MiB, 2 lượt)
const ARGON = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 };
// @types/node chưa có kiểu cho crypto.argon2
const argon2 = promisify(
  (crypto as unknown as { argon2: (...a: unknown[]) => void }).argon2,
) as (alg: string, p: Record<string, unknown>) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const nonce = crypto.randomBytes(16);
  const hash = await argon2("argon2id", { message: password, nonce, ...ARGON });
  return `argon2id$${ARGON.memory}$${ARGON.passes}$${nonce.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const [alg, memory, passes, nonce, hash] = stored.split("$");
  if (alg !== "argon2id" || !nonce || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = await argon2("argon2id", {
    message: password,
    nonce: Buffer.from(nonce, "base64"),
    memory: Number(memory),
    passes: Number(passes),
    parallelism: ARGON.parallelism,
    tagLength: expected.length,
  });
  return crypto.timingSafeEqual(actual, expected);
}

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = "";
  for (const b of buf) bits += b.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? [])
    .map((c) => B32[parseInt(c.padEnd(5, "0"), 2)])
    .join("");
}

function base32Decode(s: string): Buffer {
  const bits = s
    .replace(/=+$/, "")
    .toUpperCase()
    .split("")
    .map((c) => B32.indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}

export const generateTotpSecret = () => base32Encode(crypto.randomBytes(20));

/** Mã TOTP 6 số, bước 30 giây, HMAC-SHA1 (tương thích Google Authenticator). */
export function totp(secret: string, at = Date.now(), digits = 6): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = crypto
    .createHmac("sha1", base32Decode(secret))
    .update(counter)
    .digest();
  const o = h[h.length - 1]! & 0xf;
  const code = (h.readUInt32BE(o) & 0x7fffffff) % 10 ** digits;
  return code.toString().padStart(digits, "0");
}

/** Bước 30 giây khớp với mã (cho lệch ±1 bước vì đồng hồ điện thoại lệch), null nếu sai. */
export function totpStep(
  secret: string,
  code: string,
  at = Date.now(),
): number | null {
  const got = Buffer.from(code.padStart(6, "0").slice(-6));
  for (const w of [-1, 0, 1]) {
    const want = Buffer.from(totp(secret, at + w * 30_000));
    if (want.length === got.length && crypto.timingSafeEqual(want, got))
      return Math.floor(at / 30_000) + w;
  }
  return null;
}
