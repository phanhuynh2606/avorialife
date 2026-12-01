import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { GuildController } from "./guild.controller";
import { GuildService } from "./guild.service";

@Module({
  imports: [AuthModule],
  controllers: [GuildController],
  providers: [
    GuildService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class GuildModule {}
