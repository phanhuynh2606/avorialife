import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { QuestModule } from "../quest/quest.module";
import { CityController } from "./city.controller";
import { CityService } from "./city.service";
import { VehicleService } from "./vehicle.service";
import { FishingService } from "./fishing.service";
import { MoleService } from "./mole.service";
import { TicketService } from "./ticket.service";

@Module({
  imports: [AuthModule, QuestModule],
  controllers: [CityController],
  providers: [
    CityService,
    VehicleService,
    FishingService,
    MoleService,
    TicketService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class CityModule {}
