import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { MINIGAME_PLAYED_QUEUE, MINIGAME_PLAYED_TIMED_QUEUE, MinigamePlayedEventSchema } from "@avoria/contracts";
import type Redis from "ioredis";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { QuestService } from "./quest.service";

/** Nhận ván mini-game đã xong từ realtime (hàng đợi Redis) để tính nhiệm vụ d_minigame và Tâm trạng. */
@Injectable()
export class MinigamePlayedWorker implements OnModuleInit, OnModuleDestroy {
  private client?: Redis;
  private stopped = false;

  constructor(
    private readonly redis: RedisTokenService,
    private readonly quest: QuestService,
  ) {}

  public onModuleInit() {
    if (process.env.NODE_ENV === "test") return;
    this.client = this.redis.blockingClient();
    void this.loop();
  }

  private async loop() {
    while (!this.stopped) {
      try {
        const item = await this.client!.brpop(MINIGAME_PLAYED_QUEUE, MINIGAME_PLAYED_TIMED_QUEUE, 5);
        if (!item) continue;
        const [queue, payload] = item;
        if (queue === MINIGAME_PLAYED_QUEUE) {
          await this.quest.track(payload, "minigame_play");
        } else {
          const { playerId, playedAt } = MinigamePlayedEventSchema.parse(JSON.parse(payload));
          await this.quest.track(playerId, "minigame_play", 1, undefined, undefined, new Date(playedAt));
        }
      } catch (error) {
        if (this.stopped) return;
        console.error("[Quest] Hàng đợi minigame lỗi:", error);
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  }

  public async onModuleDestroy() {
    this.stopped = true;
    this.client?.disconnect();
  }
}
