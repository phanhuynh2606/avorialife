import { TakingPhoto } from "./PhotoMode";
import { useDispose } from "./hooks/use-dispose";
import { useContext, useMemo } from "react";
import * as THREE from "three/webgpu";
import { EMOTES, type EmoteCode } from "@avoria/game-config";

function fitWithEllipsis(
  measureWidth: (s: string) => number,
  line: string,
  maxWidth: number,
): string {
  let out = line;
  while (out.length > 0 && measureWidth(`${out}…`) > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

/**
 * Chia văn bản vừa độ rộng `maxWidth`, giữ cứng tối đa `maxLines` dòng (kể cả chuỗi 200 ký tự liền nhau)
 * và luôn gắn `…` ở cuối dòng cuối khi bị cắt.
 */
export function wrapBubbleLines(
  measureWidth: (s: string) => number,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [text.slice(0, 24)];

  const lines: string[] = [];
  let cur = "";
  let truncated = false;

  for (let wi = 0; wi < words.length; wi++) {
    const word = words[wi]!;
    const candidate = cur ? `${cur} ${word}` : word;
    if (measureWidth(candidate) <= maxWidth) {
      cur = candidate;
      continue;
    }

    if (cur) {
      if (lines.length + 1 >= maxLines) {
        lines.push(fitWithEllipsis(measureWidth, cur, maxWidth));
        cur = "";
        truncated = true;
        break;
      }
      lines.push(cur);
      cur = "";
    }

    if (measureWidth(word) <= maxWidth) {
      cur = word;
      continue;
    }

    // Từ đơn dài hơn 1 dòng: cắt từng đoạn vừa maxWidth, dừng ngay khi chạm maxLines
    let chunk = "";
    for (let ci = 0; ci < word.length; ci++) {
      const ch = word[ci]!;
      if (measureWidth(chunk + ch) > maxWidth && chunk) {
        if (lines.length + 1 >= maxLines) {
          lines.push(fitWithEllipsis(measureWidth, chunk, maxWidth));
          chunk = "";
          truncated = true;
          break;
        }
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    if (truncated) break;
    cur = chunk;
  }

  if (!truncated && cur) {
    if (lines.length >= maxLines) {
      lines[maxLines - 1] = fitWithEllipsis(
        measureWidth,
        lines[maxLines - 1]!,
        maxWidth,
      );
    } else {
      lines.push(cur);
    }
  }

  return lines.length
    ? lines
    : [fitWithEllipsis(measureWidth, words[0]!, maxWidth)];
}

function makeBubbleSprite(text: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "600 28px 'Be Vietnam Pro', sans-serif";
  const lines = wrapBubbleLines((s) => ctx.measureText(s).width, text, 420, 3);
  const lineH = 36;
  const padY = 18;
  const boxH = lines.length * lineH + padY * 2;
  canvas.height = boxH + 18;

  // Vẽ lại sau khi đổi height (canvas reset state khi gán height)
  ctx.font = "600 28px 'Be Vietnam Pro', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const maxLineW = Math.max(
    140,
    ...lines.map((l) => Math.ceil(ctx.measureText(l).width)),
  );
  const boxW = Math.min(480, maxLineW + 44);
  const x0 = (512 - boxW) / 2;

  ctx.fillStyle = "rgba(255, 252, 244, 0.96)";
  ctx.strokeStyle = "#3a2d1b";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(x0, 4, boxW, boxH, 22);
  ctx.fill();
  ctx.stroke();

  // Đuôi bong bóng nhỏ trỏ xuống đầu nhân vật
  ctx.beginPath();
  ctx.moveTo(244, boxH + 2);
  ctx.lineTo(256, boxH + 16);
  ctx.lineTo(268, boxH + 2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#1f1810";
  lines.forEach((line, i) => {
    ctx.fillText(line, 256, 4 + padY + lineH * (i + 0.5));
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    }),
  );
  sprite.renderOrder = 12;
  const worldW = 2.2;
  sprite.scale.set(worldW, (worldW * canvas.height) / canvas.width, 1);
  return sprite;
}

function makeEmoteSprite(code: EmoteCode): THREE.Sprite {
  const def = EMOTES.find((e) => e.code === code);
  const label = def ? `${def.icon} ${def.label}` : code;
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 88;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "700 34px 'Be Vietnam Pro', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = "rgba(31, 42, 28, 0.88)";
  ctx.strokeStyle = "rgba(255, 230, 160, 0.7)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(16, 8, 352, 72, 36);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#fff8e8";
  ctx.fillText(label, 192, 44);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    }),
  );
  sprite.renderOrder = 13;
  sprite.scale.set(1.5, (1.5 * canvas.height) / canvas.width, 1);
  return sprite;
}

function SingleSprite({ sprite, y }: { sprite: THREE.Sprite; y: number }) {
  useDispose(sprite, () => {
      sprite.material.map?.dispose();
      sprite.material.dispose();
    });
  return <primitive visible={!useContext(TakingPhoto)} object={sprite} position={[0, y, 0]} />;
}

/** Bong bóng chat & emote gắn trên đầu nhân vật; tự hủy texture/material khi thay hoặc unmount. */
export function OverheadBubble({
  chat,
  emote,
  baseY = 2.38,
}: {
  chat?: string | null;
  emote?: EmoteCode | null;
  baseY?: number;
}) {
  const chatSp = useMemo(() => (chat ? makeBubbleSprite(chat) : null), [chat]);
  const emoteSp = useMemo(
    () => (emote ? makeEmoteSprite(emote) : null),
    [emote],
  );

  return (
    <>
      {chatSp && <SingleSprite sprite={chatSp} y={baseY} />}
      {emoteSp && (
        <SingleSprite
          sprite={emoteSp}
          y={chatSp ? baseY + 0.56 : baseY - 0.05}
        />
      )}
    </>
  );
}
