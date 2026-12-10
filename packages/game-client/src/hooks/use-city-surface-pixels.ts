import { useEffect, useState } from "react";
import {
  cacheSurfacePixels,
  missingSurfacePixels,
} from "../hanoi/hanoi-surfaces";
import { cacheDistrictSurfacePixels } from "../hanoi/district-surfaces";
import { cacheNhaOngWeatherPixels } from "../hanoi/nha-ong-weather";
import type {
  CityExtraSurfaceResponse,
  HanoiSurfaceResponse,
} from "../scene-geometry.worker";

let ready = false;
let pending: Promise<void> | undefined;

function prepare() {
  if (pending) return pending;
  pending = new Promise<void>((resolve) => {
    let worker: Worker | undefined;
    const finish = () => {
      ready = true;
      worker?.terminate();
      resolve();
    };
    try {
      worker = new Worker(
        new URL("../scene-geometry.worker.js", import.meta.url),
        { type: "module" },
      );
      worker.onmessage = ({
        data,
      }: MessageEvent<HanoiSurfaceResponse | CityExtraSurfaceResponse>) => {
        if ("texture" in data) cacheSurfacePixels(data.texture, data.pixels);
        else if ("district" in data) {
          cacheDistrictSurfacePixels(data.district);
          cacheNhaOngWeatherPixels(data.weather);
          finish();
        }
      };
      worker.onerror = (event) => {
        event.preventDefault();
        finish();
      };
      worker.onmessageerror = finish;
      worker.postMessage({
        kind: "surfaces",
        textures: missingSurfacePixels(),
      });
    } catch {
      finish();
    }
  });
  return pending;
}

export function useCitySurfacePixels() {
  const [available, setAvailable] = useState(ready);
  useEffect(() => {
    let active = true;
    if (!available)
      void prepare().then(() => {
        if (active) setAvailable(true);
      });
    return () => {
      active = false;
    };
  }, [available]);
  return available;
}
