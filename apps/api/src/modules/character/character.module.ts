import { AuthModule } from "../auth/auth.module";
import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { CharacterController } from "./character.controller";
import { CharacterService } from "./character.service";
import { QuestModule } from "../quest/quest.module";

@Module({
  imports: [AuthModule, QuestModule],
  controllers: [CharacterController],
  providers: [
    CharacterService,
    {
      provide: PrismaClient,
      useFactory: () => getDatabaseClient(),
    },
  ],
  exports: [CharacterService],
})
export class CharacterModule {}
