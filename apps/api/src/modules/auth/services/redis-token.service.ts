import { Injectable, OnModuleDestroy } from "@nestjs/common";
import Redis from "ioredis";
import { REDIS_REPLACE_CACHE_VALUE } from "@avoria/shared";
import { REFRESH_TOKEN_TTL_SECONDS } from "../../../common/constants";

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
   * Lưu Refresh Token vào Redis với thời hạn TTL (mặc định 7 ngày).
   */
  public async storeRefreshToken(
    accountId: string,
    refreshToken: string,
    ttlSeconds = REFRESH_TOKEN_TTL_SECONDS,
  ): Promise<void> {
    await this.ensureConnection();
    await this.redis.set(
      `auth:refresh:${accountId}`,
      refreshToken,
      "EX",
      ttlSeconds,
    );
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

  /**
   * Thu hồi phiên đăng nhập (Logout hoặc Admin Ban)
   */
  public async revokeRefreshToken(accountId: string): Promise<void> {
    await this.ensureConnection();
    await this.redis.del(`auth:refresh:${accountId}`);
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

  public async del(key: string): Promise<void> {
    await this.ensureConnection();
    await this.redis.del(key);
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
