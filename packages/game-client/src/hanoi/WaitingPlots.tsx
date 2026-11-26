import { useMemo } from "react";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { HanoiPlot } from "@avoria/game-config";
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
      const rgb = new THREE.Color(color);
      const colors = new Float32Array(geometry.getAttribute("position").count * 3);
      for (let i = 0; i < uv.count; i++) {
        if (sign) uv.setX(i, 0.5 + uv.getX(i) * 0.5);
        else uv.setXY(i, 0.25, 0.5);
        rgb.toArray(colors, i * 3);
      }
      geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      parts.push(geometry);
    };
    for (const plot of plots) {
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
          add(new THREE.BoxGeometry(end - start, 1, 0.16).rotateY(rotation).translate(x, 0.5, z), "#887257");
        }
        if (i === plot.front) {
          const x = a.x + ux * (length / 2 + 1.8), z = a.y + uy * (length / 2 + 1.8);
          add(new THREE.BoxGeometry(0.1, 1.6, 0.1).translate(x, 0.8, z), "#674a31");
          add(new THREE.PlaneGeometry(2.7, 0.7).rotateY(rotation).translate(x, 1.4, z), "#ffffff", true);
        }
      }
    }
    const geometry = parts.length ? mergeGeometries(parts) : new THREE.BufferGeometry();
    parts.forEach((part) => part.dispose());
    return { geometry, texture };
  }, [plots]);
  useDispose(assets, ({ geometry, texture }) => { geometry.dispose(); texture.dispose(); });
  if (!plots.length) return null;
  return <mesh geometry={assets.geometry} receiveShadow><meshStandardMaterial map={assets.texture} vertexColors roughness={0.9} side={THREE.DoubleSide} /></mesh>;
}
