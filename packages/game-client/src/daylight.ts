import type { SeasonCode, WeatherCode } from "@avoria/game-config";
import * as THREE from "three/webgpu";

export interface Light {
  sun: [number, number, number];
  color: string;
  intensity: number;
  hemi: number;
  hemiSky: string;
  night: number;
  /** Màu đỉnh trời; chân trời dùng luôn màu `fog` để nhà và cây ở xa tan vào trời. */
  skyTop: string;
  fog: string;
}

const SEASON_TINT: Record<SeasonCode, string> = {
  SPRING: "#fff0dc",
  SUMMER: "#ffda91",
  AUTUMN: "#efb97b",
  WINTER: "#c0d8f6",
};
export const WEATHER_LOOK: Record<
  WeatherCode,
  { cloud: number; density: number; light: number; haze: string }
> = {
  SUNNY: { cloud: 0.34, density: 0.2, light: 1, haze: "#b4d8f2" },
  CLOUDY: { cloud: 0.67, density: 0.59, light: 0.72, haze: "#bdcbd6" },
  RAINY: { cloud: 0.85, density: 0.82, light: 0.52, haze: "#8fa9c1" },
  HEATWAVE: { cloud: 0.08, density: 0.23, light: 1.08, haze: "#f5d8b2" },
};

const NIGHT_FOG = new THREE.Color("#141c2c");
export const UP = new THREE.Vector3(0, 1, 0);

/**
 * Ánh sáng theo giờ thật VN, đủ 24h: mặt trời mọc 6h hướng đông (+x), lặn 18h; sát chân trời nắng cam, sương ấm.
 * Mặt trời xuống dưới chân trời thì chuyển dần sang đêm: đèn chính thành ánh trăng xanh lạnh từ phía đối diện, trời và
 * sương xanh than (trước đây kẹp độ cao mặt trời nên 20h vẫn sáng như hoàng hôn, dải phố xa trắng toát).
 */
export function lightAt(hour: number, season?: SeasonCode, weather?: WeatherCode): Light {
  const a = ((hour - 6) / 12) * Math.PI;
  const el = Math.sin(a); // độ cao mặt trời: < 0 là dưới chân trời
  const up = Math.max(el, 0.05);
  // 0 = ngày, 1 = đêm hẳn; chạng vạng khi mặt trời ở 0 đến -0,25
  const night = Math.min(1, Math.max(0, -el / 0.25));
  const warm = new THREE.Color("#ffb070").lerp(new THREE.Color("#ffeccb"), Math.min(up * 1.6, 1));
  const fogNight = THREE.MathUtils.smoothstep(night, 0, 1);
  const fog = new THREE.Color("#ffb884")
    .lerp(new THREE.Color("#b4d8f2"), Math.min(up * 1.8, 1))
    .lerp(NIGHT_FOG, fogNight);
  const top = new THREE.Color("#3a7ad8")
    .lerp(new THREE.Color("#0f66dc"), Math.min(up * 1.8, 1))
    .lerp(NIGHT_FOG, fogNight);
  // Màu nguồn sáng trời phải sáng hơn màu nền trời đêm; dùng màu nền tối làm light color sẽ nhân tối lần nữa.
  const sky = new THREE.Color("#e4cdc6").lerp(new THREE.Color("#b4d0f6"), Math.min(up * 1.8, 1)).lerp(new THREE.Color("#a6b9dc"), night);
  if (season) {
    const tone = new THREE.Color(SEASON_TINT[season]);
    warm.lerp(tone, 0.36 * (1 - night));
    sky.lerp(tone, 0.24 * (1 - night));
    fog.lerp(tone, 0.16 * (1 - fogNight));
  }
  const profile = weather ? WEATHER_LOOK[weather] : undefined;
  if (profile) {
    const haze = new THREE.Color(profile.haze);
    fog.lerp(haze, 0.44 * (1 - fogNight));
    top.lerp(haze, Math.max(0, 1 - profile.light) * 1.5 * (1 - fogNight));
    sky.lerp(haze, 0.32 * (1 - night));
  }
  // Quay nửa vòng quanh trục đứng để hướng bóng không lật khi đi qua chạng vạng.
  const sun = new THREE.Vector3(Math.cos(a) * 30, up * 30, 10);
  sun.y = THREE.MathUtils.lerp(sun.y, Math.max(-el, 0.3) * 30, night);
  sun.applyAxisAngle(UP, Math.PI * night);
  warm.lerp(new THREE.Color("#9fb4e0"), night);
  return {
    sun: sun.toArray(),
    color: `#${warm.getHexString()}`,
    intensity: THREE.MathUtils.lerp(0.75 + up ** 0.7 * 2.75, 0.85, night) * (profile?.light ?? 1),
    // Nắng sát chân trời bị nhà che hết nên ánh trời phải bù lên, nếu không 6h và 18h tối hơn cả nửa đêm.
    hemi: THREE.MathUtils.lerp(Math.max(1.23 - up * 0.3, 0.35 + up * 0.95), 0.8, night),
    hemiSky: `#${sky.getHexString()}`,
    night,
    skyTop: `#${top.getHexString()}`,
    fog: `#${fog.getHexString()}`,
  };
}
