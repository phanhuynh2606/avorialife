import { BadRequestException } from "@nestjs/common";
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

/**
 * Retry cùng key trả lại đúng kết quả lần đầu (Redis). Hết hạn cache thì ledger vẫn chặn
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
  const cached = redis ? await redis.get(cacheKey) : null;
  if (cached) return JSON.parse(cached) as T;

  const result = await run(`${scope}:${key}`);
  if (redis) {
    await redis.set(cacheKey, JSON.stringify(result), IDEMPOTENCY_TTL_SECONDS);
  }
  return result;
}
