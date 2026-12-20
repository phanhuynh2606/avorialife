import { PrismaClient, type Prisma } from "@prisma/client";

// Re-export Prisma Client and all generated types/enums
export * from "@prisma/client";
export { recordHanoiDiscovery } from "./hanoi-discovery";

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

interface AnalyticsInsert {
  playerId: string;
  eventName: string;
  payload: Prisma.InputJsonObject;
  occurredAt: Date;
}

export function insertAnalyticsEvent(
  db: PrismaClient,
  data: AnalyticsInsert,
): void {
  // Use the root client after commit so a missing table or a failed insert cannot roll back gameplay.
  void Promise.resolve()
    .then(() => db.analyticsEvent.create({ data, select: { id: true } }))
    .catch(() => undefined);
}

export * from "./ledger";
export * from "./job-today";
export * from "./events";
export * from "./story-quest";

export { readPetsConfig } from "./pets";

export * from "./shipper";
export * from "./npc-ride";
export * from "./shipper-leaderboard";
export * from "./weekly-leaderboard";
export * from "./shipper-parcel";
