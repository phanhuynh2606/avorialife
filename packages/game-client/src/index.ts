import { AssetKeys } from "@avoria/assets-manifest";
import type { PlayerMoveIntent } from "@avoria/contracts";

export interface GameClientConfig {
  canvasElementId: string;
  apiUrl: string;
  realtimeUrl: string;
}

export class AvoriaGameMount {
  constructor(private readonly config: GameClientConfig) {}

  public getConfig(): GameClientConfig {
    return this.config;
  }

  public initialize(): { status: string; defaultSprite: string } {
    return {
      status: "ready",
      defaultSprite: AssetKeys.SPRITES.PLAYER_DEFAULT,
    };
  }

  public createMovementIntent(
    zoneId: string,
    x: number,
    y: number,
  ): PlayerMoveIntent {
    return {
      zoneId,
      targetX: x,
      targetY: y,
      clientTimestamp: Date.now(),
    };
  }
}
