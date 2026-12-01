import { Controller, Get, Inject } from "@nestjs/common";
import { ApiRoutes, WorldWeatherSchema } from "@avoria/contracts";
import { GetWorldWeatherUseCase } from "@avoria/domain";
import { GameConfigService } from "../game-config/game-config.service";

@Controller(ApiRoutes.WORLD.BASE)
export class WorldWeatherController {
  private readonly weather: GetWorldWeatherUseCase;

  constructor(@Inject(GameConfigService) config: GameConfigService) {
    this.weather = new GetWorldWeatherUseCase(config);
  }

  @Get(ApiRoutes.WORLD.WEATHER)
  async getWeather() {
    return WorldWeatherSchema.parse(await this.weather.execute());
  }
}
