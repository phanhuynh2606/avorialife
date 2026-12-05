import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { LicenseController } from "./license.controller";
import { LicenseService } from "./license.service";

@Module({
  imports: [AuthModule],
  controllers: [LicenseController],
  providers: [
    LicenseService,
    { provide: PrismaClient, useFactory: getDatabaseClient },
  ],
})
export class LicenseModule {}
