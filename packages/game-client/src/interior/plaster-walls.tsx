// Vữa tường dùng chung cho Nhà điều hành và tường bao khu sát hạch: nền vữa ngả xám be với mảng cũ tự nhiên,
// chân tường sẫm dần và có vệt ẩm leo lên không đều. Mỗi nhóm tường gộp thành một lưới (PlasterMesh).
import { useEffect, useMemo } from "react";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BLOCK } from "./shell";

/** Một ô texture phủ 4 m theo phương ngang và dọc tường. */
const TILE_METRES = 4;
/** Dấu ẩm leo cao nhất 1,6 m, đậm nhất ở mặt đất (tối hơn 36%). */
const DAMP_TOP = 1.6;
const DAMP_DEPTH = 0.36;
/** Sắc độ loang to tính theo đỉnh (±7%) để vỡ nhịp lặp của ô texture. */
const TONE = 0.07;
/** Nền vữa xám be: bớt vàng kem của tường cũ. */
const PLASTER = [214, 203, 181] as const;

const fract = (n: number) => n - Math.floor(n);
const hash = (x: number, y: number) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);

/** Nhiễu giá trị mượt, lặp liền mạch theo chu kỳ: dùng được cho cả texture lặp và mảng loang theo đỉnh. */
function smooth(x: number, y: number, period: number) {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  const fx = x - xi,
    fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx),
    sy = fy * fy * (3 - 2 * fy);
  const corner = (a: number, b: number) => hash(((a % period) + period) % period, ((b % period) + period) % period);
  const top = corner(xi, yi) + (corner(xi + 1, yi) - corner(xi, yi)) * sx;
  const bottom = corner(xi, yi + 1) + (corner(xi + 1, yi + 1) - corner(xi, yi + 1)) * sx;
  return top + (bottom - top) * sy;
}

// Texture giữ cho cả phiên; mỗi lần vào sảnh không vẽ lại và không nạp lại lên GPU
let plaster: THREE.CanvasTexture | undefined;

/**
 * Vữa đã qua sử dụng: mảng loang lớn sáng tối lệch nhau, vài mảng ngả xám xanh như vữa cũ,
// hạt mịn nhẹ. Không có vệt dọc hay chi tiết theo chiều cao để ô lặp được cả hai chiều.
 */
function agedPlasterTexture() {
  if (plaster) return plaster;
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt không mở được canvas cho vữa tường");
  const image = ctx.createImageData(size, size);
  const data = image.data;
  const cells = TILE_METRES;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x / size) * cells,
        v = (y / size) * cells;
      const wash = smooth(u * 0.75, v * 0.75, 3) * 0.62 + smooth(u * 1.75 + 4.3, v * 1.75 + 2.1, 7) * 0.38;
      const patch = smooth(u * 3.25 + 1.7, v * 3.25 + 6.4, 13);
      const grain = hash(x, y) - 0.5;
      // nơi vữa cũ (wash thấp) ngả xám xanh và tối hơn một chút
      const aged = Math.min(1, Math.max(0, (0.46 - wash) * 4));
      const k = 0.9 + wash * 0.17 + (patch - 0.5) * 0.07 + grain * 0.03;
      const i = (y * size + x) * 4;
      data[i] = Math.min(255, PLASTER[0] * k * (1 - aged * 0.025));
      data[i + 1] = Math.min(255, PLASTER[1] * k * (1 - aged * 0.004));
      data[i + 2] = Math.min(255, PLASTER[2] * k * (1 + aged * 0.045));
      data[i + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return (plaster = texture);
}

/** Hộp tường: UV theo mét thế giới để vân liền mạch giữa các đoạn; màu đỉnh gồm vệt ẩm ở chân và mảng loang. */
export function plasterBox(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
) {
  // chia nhỏ hai chiều để vệt ẩm có mép trên không đều và mảng loang có chỗ biến thiên
  const box = new THREE.BoxGeometry(width, height, depth, Math.max(1, Math.ceil(width)), Math.max(6, Math.ceil(height / 0.3)), Math.max(1, Math.ceil(depth)));
  box.translate(x, y, z);
  const position = box.getAttribute("position");
  const normal = box.getAttribute("normal");
  const uv = box.getAttribute("uv");
  const shade = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const px = position.getX(i),
      py = position.getY(i),
      pz = position.getZ(i);
    const flat = Math.abs(normal.getY(i)) > 0.5;
    const side = Math.abs(normal.getZ(i)) > 0.5;
    const along = flat ? pz : side ? px : pz;
    uv.setXY(i, (flat || side ? px : pz) / TILE_METRES, (flat ? pz : py) / TILE_METRES);
    // mép trên của vệt ẩm gợn theo chiều dài tường
    const damp = Math.min(1, Math.max(0, DAMP_TOP + (smooth(along * 1.1, 0.5, 997) - 0.5) * 0.9 - Math.max(0, py)));
    const tone = 1 + (smooth(along * 0.3 + 3.3, py * 0.45 + 1.9, 997) - 0.5) * 2 * TONE;
    const k = (1 - Math.min(1, damp) * DAMP_DEPTH) * tone;
    shade.set([k, k, k], i * 3);
  }
  box.setAttribute("color", new THREE.BufferAttribute(shade, 3));
  return box;
}

/** Gộp các hộp đã có màu đỉnh thành một lưới; hộp gốc được huỷ ngay. */
export function mergeBoxes(boxes: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(boxes, false);
  boxes.forEach((box) => box.dispose());
  if (!merged) throw new Error("Không gộp được các đoạn tường");
  return merged;
}

export function PlasterMesh({ geometry }: { geometry: THREE.BufferGeometry }) {
  const texture = useMemo(agedPlasterTexture, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} userData={BLOCK}>
      <meshStandardMaterial map={texture} vertexColors roughness={0.96} />
    </mesh>
  );
}
