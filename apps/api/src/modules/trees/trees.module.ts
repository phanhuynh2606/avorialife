import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { QuestModule } from "../quest/quest.module";
import { TreesController } from "./trees.controller";
import { TreesService } from "./trees.service";

@Module({
  imports: [AuthModule, QuestModule],
  controllers: [TreesController],
  providers: [
    TreesService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
  exports: [TreesService],
})
export class TreesModule {}
