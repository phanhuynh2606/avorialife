import { useMemo } from "react";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { PLOT_FENCE_HEIGHT, PLOT_FENCE_SIGN, type HanoiPlot } from "@avoria/game-config";
import { useDispose } from "../hooks/use-dispose";

/** Nền, rào và biển của tất cả lô dùng chung một mesh và một atlas. */
export function WaitingPlots({ plots }: { plots: readonly HanoiPlot[] }) {
  const assets = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = "#533722";
    ctx.font = "bold 24px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Đất cho thuê", 384, 64, 240);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const parts: THREE.BufferGeometry[] = [];
    const add = (input: THREE.BufferGeometry, color: string, sign = false) => {
      const geometry = input.index ? input.toNonIndexed() : input;
      if (geometry !== input) input.dispose();
      const uv = geometry.getAttribute("uv");
      const signFace = sign ? geometry.groups[4] : undefined; // +Z cục bộ của mặt biển
      const rgb = new THREE.Color(color);
      const colors = new Float32Array(geometry.getAttribute("position").count * 3);
      for (let i = 0; i < uv.count; i++) {
        if (signFace && i >= signFace.start && i < signFace.start + signFace.count)
          uv.setX(i, 0.5 + uv.getX(i) * 0.5);
        else uv.setXY(i, 0.25, 0.5);
        rgb.toArray(colors, i * 3);
      }
      geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      parts.push(geometry);
    };
    for (const plot of plots) {
      const area = plot.outline.slice(1).reduce((sum, p, i) => {
        const a = plot.outline[i]!;
        return sum + a.x * p.y - p.x * a.y;
      }, 0);
      const shape = new THREE.Shape();
      plot.outline.forEach((p, i) => i ? shape.lineTo(p.x, -p.y) : shape.moveTo(p.x, -p.y));
      add(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, 0.06, 0), "#ad9574");
      for (let i = 0; i + 1 < plot.outline.length; i++) {
        const a = plot.outline[i]!, b = plot.outline[i + 1]!;
        const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
        if (!length) continue;
        const ux = dx / length, uy = dy / length, rotation = -Math.atan2(uy, ux);
        const spans = i === plot.front ? [[0, (length - 2.4) / 2], [(length + 2.4) / 2, length]] : [[0, length]];
        for (const [start = 0, end = 0] of spans) {
          if (end <= start) continue;
          const x = a.x + ux * (start + end) / 2, z = a.y + uy * (start + end) / 2;
          add(new THREE.BoxGeometry(end - start, PLOT_FENCE_HEIGHT, 0.16).rotateY(rotation).translate(x, PLOT_FENCE_HEIGHT / 2, z), "#887257");
        }
        if (i === plot.front) {
          const x = a.x + ux * (length / 2 + PLOT_FENCE_SIGN.offset), z = a.y + uy * (length / 2 + PLOT_FENCE_SIGN.offset);
          const yaw = rotation + (area > 0 ? Math.PI : 0);
          add(new THREE.BoxGeometry(0.1, 1.6, 0.1).translate(x, 0.8, z), "#674a31");
          add(new THREE.BoxGeometry(PLOT_FENCE_SIGN.width, PLOT_FENCE_SIGN.height, 0.04).rotateY(yaw).translate(x, PLOT_FENCE_SIGN.centerY, z), "#ffffff", true);
        }
      }
    }
    const geometry = parts.length ? mergeGeometries(parts) : new THREE.BufferGeometry();
    parts.forEach((part) => part.dispose());
    return { geometry, texture };
  }, [plots]);
  useDispose(assets, ({ geometry, texture }) => { geometry.dispose(); texture.dispose(); });
  if (!plots.length) return null;
  return <mesh geometry={assets.geometry} receiveShadow><meshStandardMaterial map={assets.texture} vertexColors roughness={0.9} /></mesh>;
}
