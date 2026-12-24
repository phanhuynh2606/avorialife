import { Injectable, OnModuleDestroy } from "@nestjs/common";
import Redis from "ioredis";
import { REDIS_REPLACE_CACHE_VALUE } from "@avoria/shared";
import { REFRESH_TOKEN_TTL_SECONDS } from "../../../common/constants";

export const sessionKey = (accountId: string) => `auth:sid:${accountId}`;

export async function revokeSessions(redis: Pick<RedisTokenService, "revokeRefreshToken" | "del">, accountId: string) {
  await Promise.all([redis.revokeRefreshToken(accountId), redis.del(sessionKey(accountId))]);
}

@Injectable()
export class RedisTokenService implements OnModuleDestroy {
  private readonly redis: Redis;

  constructor() {
    if (process.env.REDIS_URL) {
      this.redis = new Redis(process.env.REDIS_URL, {
        lazyConnect: true,
        maxRetriesPerRequest: 3,
      });
    } else {
      const host = process.env.REDIS_HOST || "localhost";
      const port = Number(process.env.REDIS_PORT) || 6379;
      const password = process.env.REDIS_PASSWORD || undefined;
      const username = process.env.REDIS_USERNAME || undefined;

      this.redis = new Redis({
        host,
        port,
        password,
        username,
        lazyConnect: true,
        maxRetriesPerRequest: 3,
      });
    }
  }

  private async ensureConnection(): Promise<void> {
    if (this.redis.status === "wait" || this.redis.status === "close") {
      await this.redis.connect();
    }
  }

  /**
   * Ghi refresh token và sid của phiên mới trong cùng một transaction Redis.
   */
  public async storeRefreshToken(
    accountId: string,
    refreshToken: string,
    sid: string,
  ): Promise<void> {
    await this.ensureConnection();
    const results = await this.redis.multi()
      .set(`auth:refresh:${accountId}`, refreshToken, "EX", REFRESH_TOKEN_TTL_SECONDS)
      .set(sessionKey(accountId), sid, "EX", REFRESH_TOKEN_TTL_SECONDS)
      .exec();
    if (!results || results.some(([error]) => error)) {
      throw new Error("Không lưu được phiên đăng nhập");
    }
  }

  /**
   * Xác thực Refresh Token có khớp với phiên đăng nhập trong Redis hay không.
   */
  public async validateRefreshToken(
    accountId: string,
    refreshToken: string,
  ): Promise<boolean> {
    await this.ensureConnection();
    const storedToken = await this.redis.get(`auth:refresh:${accountId}`);
    return storedToken === refreshToken;
  }

  public async rotateRefreshToken(
    accountId: string,
    sid: string,
    previousToken: string,
    nextToken: string,
  ): Promise<boolean> {
    await this.ensureConnection();
    // Refresh đang chạy không được khôi phục phiên vừa bị thu hồi.
    const updated = await this.redis.eval(
      `if redis.call("GET", KEYS[1]) ~= ARGV[1]
          or redis.call("GET", KEYS[2]) ~= ARGV[2] then return 0 end
        redis.call("SET", KEYS[2], ARGV[3], "EX", ARGV[4])
        redis.call("EXPIRE", KEYS[1], ARGV[4])
        return 1`,
      2,
      sessionKey(accountId),
      `auth:refresh:${accountId}`,
      sid,
      previousToken,
      nextToken,
      REFRESH_TOKEN_TTL_SECONDS,
    );
    return updated === 1;
  }

  /**
   * Thu hồi phiên đăng nhập (Logout hoặc Admin Ban)
   */
  public async revokeRefreshToken(accountId: string): Promise<void> {
    await this.ensureConnection();
    await this.redis.del(`auth:refresh:${accountId}`);
  }

  public async revokeSession(accountId: string, sid: string): Promise<void> {
    await this.ensureConnection();
    await this.redis.eval(
      `if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1], KEYS[2]) end`,
      2,
      sessionKey(accountId),
      "auth:refresh:" + accountId,
      sid,
    );
  }

  public async readList(key: string): Promise<string[]> {
    await this.ensureConnection();
    return this.redis.lrange(key, 0, -1);
  }

  public async readHash(key: string): Promise<Record<string, string>> {
    await this.ensureConnection();
    return this.redis.hgetall(key);
  }

  public async get(key: string): Promise<string | null> {
    await this.ensureConnection();
    return this.redis.get(key);
  }

  public async set(
    key: string,
    value: string,
    ttlSeconds: number,
    onlyIfAbsent = false,
  ): Promise<boolean> {
    await this.ensureConnection();
    // NX: trả false khi key đã có (người khác giữ chỗ trước)
    const res = onlyIfAbsent
      ? await this.redis.set(key, value, "EX", ttlSeconds, "NX")
      : await this.redis.set(key, value, "EX", ttlSeconds);
    return res === "OK";
  }

  /** Tăng bộ đếm; lần đầu đặt TTL để cửa sổ đếm tự hết hạn. */
  public async incr(key: string, ttlSeconds: number): Promise<number> {
    await this.ensureConnection();
    const n = await this.redis.incr(key);
    if (n === 1) await this.redis.expire(key, ttlSeconds);
    return n;
  }

  /** Thời gian phản hồi PING (ms) cho trang giám sát Admin. */
  public async ping(): Promise<number> {
    await this.ensureConnection();
    const start = performance.now();
    await this.redis.ping();
    return Math.round(performance.now() - start);
  }

  public async getMany(keys: string[]): Promise<(string | null)[]> {
    await this.ensureConnection();
    return this.redis.mget(keys);
  }

  /** SCAN có thể lặp khóa và khóa có thể hết hạn trước khi MGET. */
  public async scanEntries(pattern: string): Promise<Map<string, string>> {
    await this.ensureConnection();
    const entries = new Map<string, string>();
    for await (const keys of this.redis.scanStream({ match: pattern, count: 500 }) as AsyncIterable<string[]>) {
      if (!keys.length) continue;
      const values = await this.redis.mget(keys);
      keys.forEach((key, i) => {
        const value = values[i];
        if (value != null) entries.set(key, value);
      });
    }
    return entries;
  }

  public async del(key: string): Promise<void> {
    await this.ensureConnection();
    await this.redis.del(key);
  }

  public async deleteIfEqual(key: string, expected: string): Promise<void> {
    await this.ensureConnection();
    await this.redis.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end return 0",
      1, key, expected,
    );
  }

  public async replaceCacheValue(
    key: string,
    expected: string,
    value: string,
    ttlSeconds: number,
  ): Promise<void> {
    await this.ensureConnection();
    await this.redis.eval(
      REDIS_REPLACE_CACHE_VALUE,
      1,
      key,
      expected,
      value,
      ttlSeconds,
    );
  }

  public async publish(channel: string, message: string): Promise<number> {
    await this.ensureConnection();
    return this.redis.publish(channel, message);
  }

  /** Kết nối riêng cho lệnh chặn (BRPOP) để không treo các lệnh thường. */
  public blockingClient(): Redis {
    return this.redis.duplicate({ lazyConnect: false, maxRetriesPerRequest: null });
  }

  public async onModuleDestroy(): Promise<void> {
    if (this.redis.status !== "end") {
      await this.redis.quit();
    }
  }
}
