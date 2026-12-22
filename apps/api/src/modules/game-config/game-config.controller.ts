import { LEGACY_BUNDLES } from "@avoria/game-config";
import { Controller, Get } from "@nestjs/common";
import { ApiRoutes } from "@avoria/contracts";
import { GameConfigService } from "./game-config.service";

// Số gameplay công khai cho client hiển thị (giá, thời gian, phần thưởng); server vẫn tự tính lại mọi thứ
@Controller(ApiRoutes.CONFIG.BASE)
export class GameConfigController {
  constructor(private readonly config: GameConfigService) {}

  @Get()
  public async getConfig() {
    const snapshot = await this.config.snapshot();
    const { questions: _questions, ...drivingExam } =
      snapshot.config.shipper.drivingExam;
    const { characters, wardrobe } = snapshot.config;
    const presets = { ...characters.presets };
    for (const [old, code] of Object.entries(LEGACY_BUNDLES)) {
      const bundle = wardrobe.presets[code];
      const original = presets[old];
      if (original && bundle)
        presets[old] = {
          ...original,
          priceXu: bundle.priceXu,
          unlockLevel: bundle.unlockLevel,
          enabled: bundle.enabled && original.enabled,
        };
    }
    return {
      ...snapshot,
      config: {
        ...snapshot.config,
        characters: { ...characters, presets },
        shipper: { ...snapshot.config.shipper, drivingExam },
      },
    };
  }
}
