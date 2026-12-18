import { VEHICLE_IMPACT_AUDIO } from "@avoria/assets-manifest";

import { getAudioVolumes } from "../audio/sfx";

let impactAudio: HTMLAudioElement | undefined;

export function playVehicleImpact() {
  const volume = getAudioVolumes().sfx ** 2 * 0.24;
  if (!volume) return;
  impactAudio ??= new Audio(VEHICLE_IMPACT_AUDIO);
  if (!impactAudio.paused) return;

  impactAudio.volume = volume;
  impactAudio.currentTime = 0;
  // Autoplay restrictions and media errors must not interrupt the game loop.
  void impactAudio.play().catch(() => {});
}
