import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { RetentionController } from "./retention.controller";
import { RetentionService } from "./retention.service";

@Module({
  imports: [AuthModule],
  controllers: [RetentionController],
  providers: [
    RetentionService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class RetentionModule {}
