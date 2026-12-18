"use client";

import { useEffect, useRef } from "react";
import { setAmbience, setMusic, setRadioAvailable } from "@avoria/game-client/audio";
import type { GameBridge } from "@avoria/game-client/bridge";
import {
  fromHanoiWorld,
  getAudioGameHour,
  HOUR_MS,
  selectBackgroundAudio,
} from "@avoria/game-config";

type Position = { x: number; y: number };

export function useBackgroundAudio(
  bridge: GameBridge,
  place: Parameters<typeof selectBackgroundAudio>[2],
  raining: boolean,
  citySpawn?: Position,
) {
  const position = useRef<Position | undefined>(undefined);

  useEffect(() => {
    position.current = citySpawn;
  }, [citySpawn]);

  useEffect(() => {
    const update = () => {
      setRadioAvailable(place === "city");
      const audio = selectBackgroundAudio(
        getAudioGameHour(Date.now()),
        raining,
        place,
        position.current && fromHanoiWorld(position.current),
      );
      setMusic(audio.mood);
      setAmbience(audio.ambience, audio.lakeMix);
    };
    update();
    if (!place) return;

    const unsubscribeEvents = bridge.onEvent((event) => {
      if (place !== "city" || event.type !== "cityMove") return;
      position.current = event;
      update();
    });
    const unsubscribeCommands = bridge.onCommand((command) => {
      if (
        place !== "city" ||
        (command.type !== "citySync" && command.type !== "cityCorrection")
      )
        return;
      position.current = command;
      update();
    });
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      update();
      timer = setTimeout(tick, HOUR_MS - (Date.now() % HOUR_MS));
    };
    timer = setTimeout(tick, HOUR_MS - (Date.now() % HOUR_MS));
    document.addEventListener("visibilitychange", update);
    return () => {
      unsubscribeEvents();
      unsubscribeCommands();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [bridge, place, raining, citySpawn]);

  useEffect(
    () => () => {
      setMusic(null);
      setRadioAvailable(false);
      setAmbience([]);
    },
    [],
  );
}
