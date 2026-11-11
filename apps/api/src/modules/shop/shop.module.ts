import { Module } from "@nestjs/common";
import { getDatabaseClient, PrismaClient } from "@avoria/database";
import { ShopController } from "./shop.controller";
import { ShopService } from "./shop.service";

@Module({
  controllers: [ShopController],
  providers: [
    ShopService,
    {
      provide: PrismaClient,
      useFactory: () => getDatabaseClient(),
    },
  ],
  exports: [ShopService],
})
export class ShopModule {}
