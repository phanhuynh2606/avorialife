import { STREET_NPC_TALK } from "@avoria/game-config";
import { useEffect, useRef, useState } from "react";
import type { GameBridge } from "../bridge";
import { usePlayerPos } from "./use-player-pos";

interface StreetSpeaker {
  id: string;
  x: number;
  z: number;
}

interface StreetBubble {
  id: string;
  text: string;
  until: number;
}

export function useStreetNpcDialogue(
  bridge: GameBridge,
  rain: boolean,
  speakers: readonly StreetSpeaker[],
) {
  const player = usePlayerPos();
  const bubbles = useRef<StreetBubble[]>([]);
  const cooldowns = useRef(new Map<string, number>());
  const [visible, setVisible] = useState<StreetBubble[]>([]);

  useEffect(() => {
    const radiusSq = STREET_NPC_TALK.radius ** 2;
    function update(trigger?: keyof typeof STREET_NPC_TALK.lines) {
      const now = performance.now();
      const previous = bubbles.current;
      if (!trigger && previous.length === 0) return;
      const nearby = speakers
        .map(({ id, x, z }) => ({
          id,
          distanceSq: (player.x - x) ** 2 + (player.z - z) ** 2,
        }))
        .filter((entry) => entry.distanceSq <= radiusSq);
      const next = previous.filter(
        (bubble) =>
          bubble.until > now && nearby.some(({ id }) => id === bubble.id),
      );
      if (
        trigger &&
        !document.hidden &&
        next.length < STREET_NPC_TALK.maxBubbles
      ) {
        const lines = STREET_NPC_TALK.lines[trigger];
        nearby.sort((a, b) => a.distanceSq - b.distanceSq);
        for (const { id } of nearby) {
          if (
            (cooldowns.current.get(id) ?? 0) > now ||
            next.some((bubble) => bubble.id === id)
          )
            continue;
          next.push({
            id,
            text: lines[Math.floor(Math.random() * lines.length)]!,
            until: now + STREET_NPC_TALK.durationMs,
          });
          cooldowns.current.set(
            id,
            now +
              STREET_NPC_TALK.cooldownMinMs +
              Math.random() *
                (STREET_NPC_TALK.cooldownMaxMs - STREET_NPC_TALK.cooldownMinMs),
          );
          if (next.length >= STREET_NPC_TALK.maxBubbles) break;
        }
      }
      // Đồng hồ gom cả phố, chỉ render lại khi có bong bóng mới hoặc hết hạn.
      if (
        next.length !== previous.length ||
        next.some((bubble, i) => bubble !== previous[i])
      ) {
        bubbles.current = next;
        setVisible(next);
      }
    }

    const off = bridge.onEvent((event) => {
      if (event.type === "horn") update("horn");
    });
    const timer = window.setInterval(
      () => update(rain ? "rain" : undefined),
      250,
    );
    return () => {
      off();
      window.clearInterval(timer);
    };
  }, [bridge, player, rain, speakers]);

  return visible;
}
