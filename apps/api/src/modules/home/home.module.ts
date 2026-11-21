import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { AuthModule } from "../auth/auth.module";
import { HomeController } from "./home.controller";
import { HomeService } from "./home.service";
import { DecorService } from "./decor.service";

@Module({
  imports: [AuthModule],
  controllers: [HomeController],
  providers: [
    HomeService,
    DecorService,
    { provide: PrismaClient, useFactory: () => getDatabaseClient() },
  ],
})
export class HomeModule {}
