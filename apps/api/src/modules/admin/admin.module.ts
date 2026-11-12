import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { GiftcodeModule } from "../giftcode/giftcode.module";
import { AdminAuthController, AdminController } from "./admin.controller";
import { AdminAuthService } from "./admin-auth.service";
import { AdminService } from "./admin.service";
import { AdminGuard } from "./admin-rbac";

@Module({
  imports: [AuthModule, GiftcodeModule],
  controllers: [AdminAuthController, AdminController],
  providers: [
    AdminAuthService,
    AdminService,
    AdminGuard,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class AdminModule {}
