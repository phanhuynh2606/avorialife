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
