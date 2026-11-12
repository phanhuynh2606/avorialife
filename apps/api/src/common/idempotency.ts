import { BadRequestException, ConflictException } from "@nestjs/common";
import type { RedisTokenService } from "../modules/auth/services/redis-token.service";
import { IDEMPOTENCY_TTL_SECONDS } from "./constants";

const MAX_KEY_LENGTH = 128;

/** Mọi endpoint động đến tiền bắt buộc client gửi header Idempotency-Key (sinh 1 lần cho mỗi thao tác). */
export function requireIdempotencyKey(key: string | undefined): string {
  if (!key || key.length > MAX_KEY_LENGTH) {
    throw new BadRequestException(
      `Thiếu header Idempotency-Key (tối đa ${MAX_KEY_LENGTH} ký tự)`,
    );
  }
  return key;
}

const PENDING = "__pending__";

/**
 * Retry cùng key trả lại đúng kết quả lần đầu (Redis). Key được giữ chỗ trước khi chạy nên
 * 2 request cùng key song song chỉ 1 cái chạy, cái kia nhận 409. Hết hạn cache thì ledger vẫn chặn
 * trừ tiền lần 2 bằng UNIQUE(player_id, idempotency_key) → 409.
 */
export async function withIdempotency<T>(
  redis: RedisTokenService | undefined,
  scope: string,
  playerId: string,
  key: string,
  run: (ledgerKey: string) => Promise<T>,
): Promise<T> {
  const cacheKey = `idempotency:${scope}:${playerId}:${key}`;
  if (!redis) return run(`${scope}:${key}`);

  if (!(await redis.set(cacheKey, PENDING, IDEMPOTENCY_TTL_SECONDS, true))) {
    const cached = await redis.get(cacheKey);
    if (cached && cached !== PENDING) return JSON.parse(cached) as T;
    throw new ConflictException("Thao tác này đang được xử lý");
  }
  try {
    const result = await run(`${scope}:${key}`);
    await redis.set(cacheKey, JSON.stringify(result), IDEMPOTENCY_TTL_SECONDS);
    return result;
  } catch (error) {
    // Lỗi thì nhả chỗ để người chơi thử lại được với cùng key
    await redis.del(cacheKey);
    throw error;
  }
}
