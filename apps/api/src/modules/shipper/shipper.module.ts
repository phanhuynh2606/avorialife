import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { ShipperController } from "./shipper.controller";
import { ShipperService } from "./shipper.service";

@Module({
  imports: [AuthModule],
  controllers: [ShipperController],
  providers: [
    ShipperService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class ShipperModule {}
