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
  });
}

export function getDatabaseClient(): PrismaClient {
  if (!globalPrisma) {
    globalPrisma = createDatabaseClient();
  }
  return globalPrisma;
}

export interface DatabaseConfig {
  databaseUrl: string;
}

export class DatabaseModule {
  public static validateConfig(config: DatabaseConfig): boolean {
    return Boolean(
      config.databaseUrl && config.databaseUrl.startsWith("postgresql://"),
    );
  }
}
