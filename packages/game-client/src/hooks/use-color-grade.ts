import { useLayoutEffect, useMemo } from "react";
import {
  dot,
  float,
  length,
  mix,
  rand,
  saturation,
  screenCoordinate,
  screenUV,
  smoothstep,
  time,
  uniform,
  vec3,
} from "three/tsl";
import type { Node } from "three/webgpu";
import type { ColorPreset } from "../bridge";

export const DITHER_STEP = 1 / 255;

export function useColorGrade(preset: ColorPreset, alreadyGraded = false) {
  // Giữ nguyên graph khi đổi màu để không biên dịch lại shader.
  const params = useMemo(
    () => ({
      sat: uniform(1),
      sunny: uniform(0),
      film: uniform(0),
      vignette: uniform(0),
    }),
    [],
  );
  useLayoutEffect(() => {
    const sunny = preset === "sunny";
    const film = preset === "film";
    params.sunny.value = Number(sunny);
    params.film.value = Number(film);
    params.sat.value = sunny ? 1.05 : film ? 0.8 : alreadyGraded ? 1 : 0.94;
    params.vignette.value = alreadyGraded
      ? film
        ? 0.25
        : 0
      : film
        ? 0.5
        : 0.35;
  }, [params, preset, alreadyGraded]);

  return useMemo(
    () => (source: Node<"vec3">) => {
      const { sat, sunny, film, vignette } = params;
      const color = saturation(source, sat);
      const lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
      const lift = float(1)
        .sub(smoothstep(0, 0.35, lum))
        .mul(0.012);
      const warm = color.mul(vec3(1.04, 1, 0.94)).add(lift);
      const sepia = lum.mul(vec3(1.35, 1.08, 0.68));
      const tint = mix(mix(color, warm, sunny), sepia, film.mul(0.25));
      const edge = smoothstep(0.35, 0.9, length(screenUV.sub(0.5)));
      const grain = rand(screenUV.add(time.fract()))
        .sub(0.5)
        .mul(0.03)
        .mul(film);
      const balance = smoothstep(0.04, 0.75, lum).sub(0.5).mul(0.024);
      const split = balance.mul(float(1).sub(sunny).sub(film));
      const toned = tint.mul(vec3(split.add(1), 1, float(1).sub(split)));
      // Static interleaved gradient noise in pixel space, independent of film grain.
      const noise = screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715))
        .fract().mul(52.9829189).fract().sub(0.5).mul(DITHER_STEP);
      return toned.mul(float(1).sub(edge.mul(vignette))).add(grain).add(noise).max(0);
    },
    [params],
  );
}
