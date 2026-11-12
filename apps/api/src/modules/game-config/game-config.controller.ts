import { Controller, Get } from "@nestjs/common";
import { ApiRoutes } from "@avoria/contracts";
import { GameConfigService } from "./game-config.service";

// Số gameplay công khai cho client hiển thị (giá, thời gian, phần thưởng); server vẫn tự tính lại mọi thứ
@Controller(ApiRoutes.CONFIG.BASE)
export class GameConfigController {
  constructor(private readonly config: GameConfigService) {}

  @Get()
  public async getConfig() {
    return this.config.snapshot();
  }
}
