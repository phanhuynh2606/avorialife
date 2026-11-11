import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { CharacterController } from "./character.controller";
import { CharacterService } from "./character.service";

@Module({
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
