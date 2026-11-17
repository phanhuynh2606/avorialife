import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { CityController } from "./city.controller";
import { CityService } from "./city.service";

@Module({
  imports: [AuthModule],
  controllers: [CityController],
  providers: [CityService],
})
export class CityModule {}
