import * as THREE from "three/webgpu";

export const WELCOME_BANNER_MATERIAL = "Civic banner";
const HEADLINE = "THỦ ĐÔ HÀ NỘI · VĂN HIẾN · VĂN MINH · HIỆN ĐẠI";
const GOLD = "#ffcf57";
const INK = "#781e22";

// Same banner layout as the standalone GLB, with a location-specific subtitle.
export function createWelcomeBanner(subtitle: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f8e9c8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, 2048, 128);
  ctx.fillStyle = GOLD;
  ctx.fillRect(5, 5, 2038, 118);
  ctx.fillStyle = "#f4e0ad";
  ctx.fillRect(10, 10, 2028, 108);
  for (const x of [10, 1825]) {
    ctx.fillStyle = "#aa202a";
    ctx.fillRect(x, 10, 213, 108);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#e9aa46";
    ctx.strokeRect(x + 7, 16, 199, 95);
  }

  ctx.fillStyle = GOLD;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    const r = i % 2 === 0 ? 34 : 13.6;
    ctx.lineTo(1931 + r * Math.sin(a), 64 - r * Math.cos(a));
  }
  ctx.fill();
  ctx.save();
  ctx.translate(116.5, 64);
  ctx.scale(0.62, 0.62);
  ctx.fill(
    new Path2D(
      "M -21 -37 C 24 -44 55 -9 40 20 C 28 45 -7 44 -24 21 L -39 36 L -47 27 L -24 7 C -10 27 14 33 26 13 C 40 -7 19 -34 -21 -37 Z M -44 -16 L -24 -35 L -10 -35 L -25 -20 L 34 28 L 25 37 L -31 -14 L -37 -8 Z",
    ),
  );
  ctx.restore();

  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 56px Arial, sans-serif";
  ctx.fillText(HEADLINE, 1024, 47, 1490);
  ctx.font = "bold 35px Arial, sans-serif";
  ctx.fillText(subtitle, 1024, 94, 1490);

  // Crest and warm trim share the lit material with the lettering.
  ctx.fillStyle = "#aa202a";
  ctx.fillRect(8, 248, 248, 248);
  ctx.fillStyle = INK;
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(132, 372, 110, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "#f0ac46";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(132, 372, 99, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.fill(
    new Path2D(
      "M52 350 81 337 132 305 184 337 212 350 167 344 132 326 96 344 Z",
    ),
  );
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 8;
  ctx.strokeRect(94, 348, 76, 36);
  ctx.stroke(new Path2D("M75 389 H187 M100 391 V426 M163 391 V426"));
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(132, 363, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.stroke(new Path2D("M80 428 H184 M90 440 H174 M103 451 H161"));
  ctx.fillStyle = "#ffca7c";
  ctx.fillRect(352, 272, 97, 97);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // The banner is replacing a glTF texture, so its UV origin stays at the top.
  texture.flipY = false;
  texture.anisotropy = 4;
  return texture;
}
