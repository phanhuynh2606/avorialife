import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { CityController } from "./city.controller";
import { CityService } from "./city.service";
import { VehicleService } from "./vehicle.service";

@Module({
  imports: [AuthModule],
  controllers: [CityController],
  providers: [
    CityService,
    VehicleService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class CityModule {}
