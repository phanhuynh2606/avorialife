import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { AccountController } from "./account.controller";
import { AccountService } from "./account.service";

@Module({
  imports: [AuthModule],
  controllers: [AccountController],
  providers: [
    AccountService,
    { provide: PrismaClient, useFactory: getDatabaseClient },
  ],
})
export class AccountModule {}
