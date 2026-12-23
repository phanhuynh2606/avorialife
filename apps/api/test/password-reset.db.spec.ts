import { randomUUID } from "node:crypto";
import { createServer, type AddressInfo } from "node:net";
import { once } from "node:events";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@avoria/database";
import { expect, it, vi } from "vitest";
import { AuthService } from "../src/modules/auth/auth.service";
import { PrismaPlayerOnboardingRepository } from "../src/modules/auth/repositories/prisma-player-onboarding.repository";
import { BcryptPasswordHasher } from "../src/modules/auth/services/bcrypt-password.hasher";
import {
  RedisTokenService,
  sessionKey,
} from "../src/modules/auth/services/redis-token.service";

it.skipIf(process.env.RUN_DB_TESTS !== "1")(
  "recovery via local SMTP, PostgreSQL and Redis",
  async () => {
    for (const url of [process.env.DATABASE_URL, process.env.REDIS_URL])
      if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname))
        throw new Error("Local services only");
    const inbox: string[] = [];
    const smtp = createServer((socket) => {
      socket.write("220 localhost\r\n");
      let buffer = "";
      let data = false;
      socket.on("data", (chunk) => {
        buffer += chunk.toString();
        if (data) {
          if (!buffer.endsWith("\r\n.\r\n")) return;
          inbox.push(buffer.replace(/=\r\n/g, ""));
          data = false;
          socket.write("250 OK\r\n");
        } else if (buffer.startsWith("DATA")) {
          data = true;
          socket.write("354 Send\r\n");
        } else if (buffer.startsWith("QUIT")) socket.end("221 Bye\r\n");
        else socket.write("250 OK\r\n");
        buffer = "";
      });
    });
    smtp.listen(0, "127.0.0.1");
    await once(smtp, "listening");
    const db = new PrismaClient();
    const redis = new RedisTokenService();
    const hasher = new BcryptPasswordHasher();
    const service = () =>
      new AuthService(
        db,
        new JwtService(),
        new PrismaPlayerOnboardingRepository(db),
        hasher,
        redis,
        { assertLoginAllowed: async () => {} },
      );
    const ip = randomUUID();
    const email = ip + "@example.test";
    try {
      vi.stubEnv("SMTP_HOST", "");
      expect(service().recoveryEnabled().enabled).toBe(false);
      await expect(service().forgotPassword(email, ip)).rejects.toMatchObject({
        status: 503,
      });
      vi.stubEnv("SMTP_HOST", "127.0.0.1");
      vi.stubEnv("SMTP_USER", "");
      vi.stubEnv("SMTP_PASS", "");
      vi.stubEnv("SMTP_PORT", String((smtp.address() as AddressInfo).port));
      vi.stubEnv("SMTP_FROM", "test@example.test");
      vi.stubEnv("PASSWORD_RESET_WEB_ORIGIN", "https://example.test");
      const auth = service();
      const { id } = await db.account.create({
        data: {
          email,
          status: "BANNED",
          passwordHash: await hasher.hash(randomUUID()),
        },
      });
      await redis.storeRefreshToken(id, ip, ip);
      const unknown = await auth.forgotPassword("other" + email, ip);
      const links: string[] = [];
      for (let n = 1; n <= 3; n++) {
        expect(await auth.forgotPassword(email.toUpperCase(), ip)).toEqual(
          unknown,
        );
        await vi.waitFor(() => expect(inbox.length).toBe(n), { timeout: 5000 });
        const match = inbox[n - 1]!.match(
          /https:\/\/example\.test\/reset-password#([a-f0-9]{64})/,
        );
        expect(!!match).toBe(true);
        links.push(match![1]!);
        if (n === 2) {
          await db.account.update({
            where: { id },
            data: { resetExpiresAt: new Date(0) },
          });
          await expect(
            auth.resetPassword(
              { token: links[1]!, newPassword: randomUUID() },
              ip,
            ),
          ).rejects.toMatchObject({ status: 400 });
        }
      }
      await expect(
        auth.forgotPassword(email, randomUUID()),
      ).rejects.toMatchObject({ status: 429 });
      for (let i = 0; i < 6; i++) await auth.forgotPassword(i + email, ip);
      await expect(
        auth.forgotPassword("last" + email, ip),
      ).rejects.toMatchObject({ status: 429 });
      const newPassword = randomUUID();
      const dto = { token: links[2]!, newPassword };
      await expect(
        auth.resetPassword({ ...dto, token: links[0]! }, ip),
      ).rejects.toMatchObject({ status: 400 });
      const results = await Promise.allSettled([
        auth.resetPassword(dto, ip),
        auth.resetPassword(dto, ip),
      ]);
      expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
      await expect(auth.resetPassword(dto, ip)).rejects.toMatchObject({
        status: 400,
      });
      const saved = await db.account.findUniqueOrThrow({ where: { id } });
      expect(saved.status).toBe("BANNED");
      expect(await hasher.compare(newPassword, saved.passwordHash)).toBe(true);
      expect(await redis.validateRefreshToken(id, ip)).toBe(false);
      expect(await redis.get(sessionKey(id))).toBeNull();
      expect(inbox.length).toBe(3);
    } finally {
      vi.unstubAllEnvs();
      smtp.close();
      await redis.onModuleDestroy();
      await db.$disconnect();
    }
  },
  30000,
);
