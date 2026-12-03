import { VEHICLE_IMPACT_AUDIO } from "@avoria/assets-manifest";

let impactAudio: HTMLAudioElement | undefined;

export function playVehicleImpact() {
  impactAudio ??= new Audio(VEHICLE_IMPACT_AUDIO);
  if (!impactAudio.paused) return;

  impactAudio.currentTime = 0;
  // Autoplay restrictions and media errors must not interrupt the game loop.
  void impactAudio.play().catch(() => {});
}
