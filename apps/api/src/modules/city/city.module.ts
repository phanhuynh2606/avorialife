import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { CityController } from "./city.controller";
import { CityService } from "./city.service";

@Module({
  imports: [AuthModule],
  controllers: [CityController],
  providers: [
    CityService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class CityModule {}
