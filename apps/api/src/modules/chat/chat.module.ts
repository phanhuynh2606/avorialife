import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AdminModule } from "../admin/admin.module";
import { AuthModule } from "../auth/auth.module";
import { ChatController } from "./chat.controller";
import { ChatService } from "./chat.service";

@Module({
  imports: [AuthModule, AdminModule],
  controllers: [ChatController],
  providers: [
    ChatService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class ChatModule {}
