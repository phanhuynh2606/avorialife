import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { CharacterController } from "./character.controller";

@Module({
  controllers: [CharacterController],
  providers: [
    {
      provide: PrismaClient,
      useFactory: () => getDatabaseClient(),
    },
  ],
})
export class CharacterModule {}
