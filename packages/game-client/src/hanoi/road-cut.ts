import { createHanoiRoadCut, type HanoiPoint } from "@avoria/game-config";
import { BufferAttribute, type BufferGeometry } from "three/webgpu";

const CELL = 8;
const BATCH = 36;
const BLOCK = BATCH * 8;
const FACADE_DEPTH = 1.2;
const CLEARANCE_STEP = 0.01;

// Loại cả cụm tam giác nếu hộp bao nằm ngoài một cạnh của mỗi mảnh đường lồi.
function roadBounds(roads: HanoiPoint[][]) {
  const points = roads.flat();
  const west = points.reduce((x, p) => Math.min(x, p.x), Infinity);
  const north = points.reduce((y, p) => Math.min(y, p.y), Infinity);
  const col = (x: number) => Math.floor((x - west) / CELL);
  const row = (y: number) => Math.floor((y - north) / CELL);
  const width = col(points.reduce((x, p) => Math.max(x, p.x), -Infinity)) + 1;
  const height = row(points.reduce((y, p) => Math.max(y, p.y), -Infinity)) + 1;
  const cells: number[][][] = [];
  for (const road of roads) {
    const xs = road.map((p) => p.x),
      ys = road.map((p) => p.y);
    const side = Math.sign(
      road.reduce((s, p, i) => {
        const q = road[(i + 1) % road.length]!;
        return s + p.x * q.y - q.x * p.y;
      }, 0),
    );
    const edges: number[] = [];
    road.forEach((p, i) => {
      const q = road[(i + 1) % road.length]!;
      const x = (p.y - q.y) * side,
        y = (q.x - p.x) * side;
      if (x || y) edges.push(x, y, x * p.x + y * p.y);
    });
    for (let j = row(Math.min(...ys)); j <= row(Math.max(...ys)); j++)
      for (let i = col(Math.min(...xs)); i <= col(Math.max(...xs)); i++)
        (cells[j * width + i] ??= []).push(edges);
  }
  return (x0: number, y0: number, x1: number, y1: number) => {
    const right = Math.min(width - 1, col(x1)),
      bottom = Math.min(height - 1, row(y1));
    for (let j = Math.max(0, row(y0)); j <= bottom; j++) {
      for (let i = Math.max(0, col(x0)); i <= right; i++) {
        const cell = cells[j * width + i];
        if (!cell) continue;
        next: for (const edges of cell) {
          for (let k = 0; k < edges.length; k += 3) {
            const x = edges[k]!,
              y = edges[k + 1]!;
            if (x * (x > 0 ? x1 : x0) + y * (y > 0 ? y1 : y0) < edges[k + 2]!)
              continue next;
          }
          return true;
        }
      }
    }
    return false;
  };
}

interface Vertex extends HanoiPoint {
  u: number;
  v: number;
}

function interpolate(a: Vertex, b: Vertex, t: number): Vertex {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    u: a.u + (b.u - a.u) * t,
    v: a.v + (b.v - a.v) * t,
  };
}

// Đo trong hệ tọa độ tam giác gốc để cắt được cả vách đứng có hình chiếu là đoạn thẳng.
function measure(ring: Vertex[]) {
  return Math.abs(
    ring.reduce((sum, p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      return sum + p.u * q.v - q.u * p.v;
    }, 0),
  );
}

export function createRoadMeshCut(roads: HanoiPoint[][]) {
  const cut = createHanoiRoadCut(roads);
  const nearby = roadBounds(roads);
  // Thu cả lan can và sàn theo cùng tỉ lệ để mép cắt không mở mặt trước ban công.
  function facadeScale(a: HanoiPoint, b: HanoiPoint, nx: number, ny: number) {
    const depth = FACADE_DEPTH;
    if (
      !nearby(
        Math.min(a.x, b.x) - depth,
        Math.min(a.y, b.y) - depth,
        Math.max(a.x, b.x) + depth,
        Math.max(a.y, b.y) + depth,
      )
    )
      return 1;
    let low = 0,
      high = depth;
    for (let d = depth; high - low > CLEARANCE_STEP; d = (low + high) / 2) {
      const ring = [
        { ...a, u: 0, v: 0 },
        { ...b, u: 1, v: 0 },
        { x: b.x + nx * d, y: b.y + ny * d, u: 1, v: 1 },
        { x: a.x + nx * d, y: a.y + ny * d, u: 0, v: 1 },
      ];
      const pieces = cut(ring, interpolate, measure);
      if (pieces.length === 1 && pieces[0] === ring) low = d;
      else high = d;
    }
    return low > 0 ? low / depth : 1;
  }
  function cutRoad(geometry: BufferGeometry) {
    const position = geometry.getAttribute("position");
    const index = geometry.getIndex();
    const indices = index?.array;
    const at = (i: number) => indices ? indices[i]! : i;
    const vertex = (i: number, u: number, v: number) => ({
      x: position.getX(i),
      y: position.getZ(i),
      u,
      v,
    });
    const kept: number[] = [];
    const inserted: { source: [number, number, number]; point: Vertex }[] = [];
    let changed = false;

    // Mesh phố lưu XYZ liên tiếp. Đọc thẳng mảng để tránh hàng triệu lần gọi getter.
    const xyz = position.itemSize === 3 && !("isInterleavedBufferAttribute" in position) && !position.normalized ? position.array : undefined;
    const overlaps = (start: number, end: number) => {
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;
      for (let j = start; j < end; j++) {
        const id = indices ? indices[j]! : j,
          x = xyz ? xyz[id * 3]! : position.getX(id),
          y = xyz ? xyz[id * 3 + 2]! : position.getZ(id);
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      return nearby(x0, y0, x1, y1);
    };
    let copied = 0;
    const count = index?.count ?? position.count;
    for (let i = 0; i < count; i += 3) {
      if (i % BLOCK === 0 && !overlaps(i, Math.min(count, i + BLOCK))) {
        i += BLOCK - 3;
        continue;
      }
      if (i % BATCH === 0 && !overlaps(i, Math.min(count, i + BATCH))) {
        i += BATCH - 3;
        continue;
      }
      if (!overlaps(i, i + 3)) continue;
      const source: [number, number, number] = [at(i), at(i + 1), at(i + 2)];
      const [a, b, c] = source;
      const triangle = [vertex(a, 0, 0), vertex(b, 1, 0), vertex(c, 0, 1)];
      const fragments = cut(triangle, interpolate, measure);
      if (fragments[0] === triangle && fragments.length === 1) {
        continue;
      }
      changed = true;
      for (let j = copied; j < i; j++) kept.push(at(j));
      copied = i + 3;
      for (const fragment of fragments) {
        const start = position.count + inserted.length;
        for (const point of fragment) inserted.push({ source, point });
        for (let j = 1; j + 1 < fragment.length; j++)
          kept.push(start, start + j, start + j + 1);
      }
    }
    if (!changed) return geometry;
    for (let j = copied; j < count; j++) kept.push(at(j));

    if (inserted.length) {
      for (const [name, attr] of Object.entries(geometry.attributes)) {
        const array = new Float32Array(
          (attr.count + inserted.length) * attr.itemSize,
        );
        if ("isInterleavedBufferAttribute" in attr || attr.normalized) {
          for (let i = 0; i < attr.count; i++)
            for (let j = 0; j < attr.itemSize; j++)
              array[i * attr.itemSize + j] = attr.getComponent(i, j);
        } else array.set(attr.array);
        let offset = attr.count * attr.itemSize;
        for (const {
          source: [a, b, c],
          point: { u, v },
        } of inserted) {
          for (let component = 0; component < attr.itemSize; component++) {
            const base = attr.getComponent(a, component);
            array[offset++] =
              base +
              (attr.getComponent(b, component) - base) * u +
              (attr.getComponent(c, component) - base) * v;
          }
        }
        geometry.setAttribute(name, new BufferAttribute(array, attr.itemSize));
      }
    }
    geometry.clearGroups();
    geometry.setIndex(kept);
    return geometry;
  }
  return Object.assign(cutRoad, { facadeScale });
}
