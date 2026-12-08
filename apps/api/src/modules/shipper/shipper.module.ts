import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { ShipperController } from "./shipper.controller";
import { ShipperService } from "./shipper.service";
import { ShipperParcelController } from "./shipper-parcel.controller";
import { ShipperParcelService } from "./shipper-parcel.service";

@Module({
  imports: [AuthModule],
  controllers: [ShipperParcelController, ShipperController],
  providers: [
    ShipperService,
    ShipperParcelService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class ShipperModule {}
