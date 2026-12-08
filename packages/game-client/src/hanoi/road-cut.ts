import { createHanoiRoadCut, type HanoiPoint } from "@avoria/game-config";
import { BufferAttribute, type BufferGeometry } from "three/webgpu";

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
  return (geometry: BufferGeometry) => {
    const position = geometry.getAttribute("position");
    const index = geometry.getIndex();
    const at = (i: number) => index?.getX(i) ?? i;
    const vertex = (i: number, u: number, v: number) => ({
      x: position.getX(i),
      y: position.getZ(i),
      u,
      v,
    });
    const kept: number[] = [];
    const inserted: { source: [number, number, number]; point: Vertex }[] = [];
    let changed = false;

    for (let i = 0, count = index?.count ?? position.count; i < count; i += 3) {
      const source: [number, number, number] = [at(i), at(i + 1), at(i + 2)];
      const [a, b, c] = source;
      const triangle = [vertex(a, 0, 0), vertex(b, 1, 0), vertex(c, 0, 1)];
      const fragments = cut(triangle, interpolate, measure);
      if (fragments[0] === triangle && fragments.length === 1) {
        kept.push(a, b, c);
        continue;
      }
      changed = true;
      for (const fragment of fragments) {
        const start = position.count + inserted.length;
        for (const point of fragment) inserted.push({ source, point });
        for (let j = 1; j + 1 < fragment.length; j++)
          kept.push(start, start + j, start + j + 1);
      }
    }
    if (!changed) return geometry;

    if (inserted.length) {
      for (const [name, attr] of Object.entries(geometry.attributes)) {
        const array = new Float32Array(
          (attr.count + inserted.length) * attr.itemSize,
        );
        array.set(attr.array);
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
  };
}
