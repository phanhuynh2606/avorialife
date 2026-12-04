import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { SupportController } from "./support.controller";
import { SupportService } from "./support.service";

// Nạp qua AdminModule như FeedbackModule; export service cho controller Admin
@Module({
  imports: [AuthModule],
  controllers: [SupportController],
  providers: [SupportService, { provide: PrismaClient, useFactory: () => getDatabaseClient() }],
  exports: [SupportService],
})
export class SupportModule {}
