import { PrismaClient } from "@prisma/client";

// Re-export Prisma Client and all generated types/enums
export * from "@prisma/client";

let globalPrisma: PrismaClient | undefined;

export interface DatabaseClientOptions {
  logQueries?: boolean;
}

export function createDatabaseClient(
  options?: DatabaseClientOptions,
): PrismaClient {
  return new PrismaClient({
    log: options?.logQueries ? ["query", "error", "warn"] : ["error"],
    // Thao tác cùng người chơi xếp hàng chờ khóa dòng player; mặc định 5 giây cắt mất request cuối hàng
    transactionOptions: { maxWait: 5_000, timeout: 15_000 },
  });
}

export function getDatabaseClient(): PrismaClient {
  if (!globalPrisma) {
    globalPrisma = createDatabaseClient();
  }
  return globalPrisma;
}
export * from "./ledger";
export * from "./events";
export { insertAnalyticsEvent } from "./analytics";
