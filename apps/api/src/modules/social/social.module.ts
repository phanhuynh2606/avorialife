import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { QuestModule } from "../quest/quest.module";
import { FarmingModule } from "../farming/farming.module";
import { LivestockModule } from "../livestock/livestock.module";
import { TreesModule } from "../trees/trees.module";
import { SocialController } from "./social.controller";
import { SocialService } from "./social.service";
import { StealService } from "./steal.service";

@Module({
  imports: [AuthModule, QuestModule, FarmingModule, LivestockModule, TreesModule],
  controllers: [SocialController],
  providers: [
    SocialService,
    StealService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class SocialModule {}
