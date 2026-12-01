import { Module } from "@nestjs/common";
import { PrismaClient, getDatabaseClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { QuestModule } from "../quest/quest.module";
import { PetsController } from "./pets.controller";
import { PetsService } from "./pets.service";

@Module({
  imports: [AuthModule, QuestModule],
  controllers: [PetsController],
  providers: [
    PetsService,
    { provide: PrismaClient, useFactory: getDatabaseClient },
  ],
})
export class PetsModule {}
