import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { FeedbackController } from "./feedback.controller";
import { FeedbackService } from "./feedback.service";

@Module({
  imports: [AuthModule],
  controllers: [FeedbackController],
  providers: [FeedbackService, { provide: PrismaClient, useFactory: () => getDatabaseClient() }],
  exports: [FeedbackService],
})
export class FeedbackModule {}
