import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { WalletController } from "./wallet.controller";
import { WalletService } from "./wallet.service";

@Module({
  imports: [AuthModule],
  controllers: [WalletController],
  providers: [
    WalletService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class WalletModule {}
