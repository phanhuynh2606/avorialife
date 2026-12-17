import * as T from "three/webgpu";

// Half widths and door seams in the showroom's +Z forward frame (metres).
const profiles = {
  muscle: {
    sill: 0.28,
    belt: 0.8,
    roof: 1.19,
    width: 0.78,
    front: 0.64,
    rear: -0.56,
    cut: [
      [0.64, 0.28],
      [-0.56, 0.28],
      [-0.58, 0.87],
      [-0.448, 1.19],
      [0.1648, 1.19],
      [0.64, 0.83],
    ] as const,
  },
  falco: {
    sill: 0.28,
    belt: 0.79,
    roof: 1.14,
    width: 0.84,
    front: 0.7,
    rear: -0.535,
    cut: [
      [0.7, 0.28],
      [-0.535, 0.28],
      [-0.535, 0.87],
      [-0.18572, 1.166],
      [0.15904, 1.166],
      [0.7, 0.83],
    ] as const,
  },
  car_hatchback: {
    sill: 0.285,
    belt: 0.889,
    roof: 1.51,
    width: 0.91,
    front: 0.83,
    rear: -0.394,
    cut: [
      [0.845, 0.281],
      [-0.376, 0.281],
      [-0.409, 0.889],
      [-0.42, 0.889],
      [-0.719, 1.527],
      [-0.358, 1.527],
      [0.943, 0.889],
      [0.815, 0.889],
    ] as const,
  },
  sedan_ev: {
    sill: 0.32,
    belt: 0.985,
    roof: 1.36,
    width: 0.915,
    front: 0.99,
    rear: -0.14,
    cut: [
      [0.97, 0.32],
      [-0.08, 0.32],
      [-0.21, 1.02],
      [-0.2, 1.36],
      [0.36, 1.37],
      [1.02, 1.01],
    ] as const,
  },
  // From the door_driver bounds; the body is hollow, so the cabin must close it off.
  "fullsize-suv": {
    sill: 0.4,
    belt: 1.16,
    roof: 1.6,
    width: 0.84,
    front: 0.935,
    rear: -0.2,
    rearDoor: [-0.2, -1.095] as const,
    cut: [
      [0.885, 0.4],
      [-0.2, 0.4],
      [-0.2, 1.2],
      [-0.18, 1.65],
      [0.3, 1.625],
      [0.415, 1.6],
      [0.88, 1.22],
      [0.905, 1.1],
      [0.935, 0.885],
      [0.925, 0.69],
    ] as const,
  },
  suv: {
    sill: 0.543,
    belt: 1.24,
    roof: 1.835,
    width: 0.79,
    front: 0.905,
    rear: -0.075,
    rearDoor: [-0.13, -0.985] as const,
    // Same contour as split-car-driver-doors.py after tracing the painted shut lines.
    cut: [
      [0.88, 0.543],
      [-0.05, 0.543],
      [-0.075, 0.79],
      [-0.075, 1.835],
      [0.575, 1.835],
      [0.905, 1.27],
      [0.905, 0.81],
    ] as const,
  },
};

type Point = [number, number, number];
type Ring = Point[];
const charcoal = 0x27262a,
  rubber = 0x14171b,
  leather = 0x775446,
  pillar = 0x403e43,
  carpet = 0x2b2927;

// One lit vertex-coloured mesh for the open pose. No textures or per-frame updates.
export function openCabin(scene: T.Group, id: string) {
  if (!Object.hasOwn(profiles, id)) return;
  const profile = profiles[id as keyof typeof profiles];
  const { sill, belt, roof, width, front, rear, cut } = profile;
  const fourDoors = !!scene.getObjectByName("door_rear_driver");
  const sedan = id === "sedan_ev" && fourDoors;
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const tint = new T.Color();
  function strip(rings: Ring[], tone: number, light: number[], caps = false) {
    const start = positions.length / 3;
    const n = rings[0]!.length;
    rings.forEach((ring, i) => {
      tint.setHex(tone).multiplyScalar(light[i]!);
      ring.forEach((p, j) => {
        positions.push(...p);
        colors.push(tint.r, tint.g, tint.b);
        const k = start + i * n + j,
          next = start + i * n + ((j + 1) % n);
        if (i) indices.push(k - n, next - n, k, k, next - n, next);
      });
    });
    if (caps)
      for (const base of [start, start + n * (rings.length - 1)]) {
        for (let j = 1; j < n - 1; j++)
          indices.push(base, base + j, base + j + 1);
      }
  }
  // Chamfered padded sections, with a lighter shoulder and a shaded lower edge.
  function pad(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tone: number,
    rake = 0,
  ) {
    const ring = (t: number, f: number): Ring => {
      const u = (w * f) / 2,
        v = (d * f) / 2,
        c = Math.min(u, v) * 0.42;
      return [
        [-u + c, -v],
        [u - c, -v],
        [u, -v + c],
        [u, v - c],
        [u - c, v],
        [-u + c, v],
        [-u, v - c],
        [-u, -v + c],
      ].map(([dx, dz]) => [x + dx!, y + t * h, z + dz! - t * rake]);
    };
    strip(
      [ring(0, 0.92), ring(0.83, 1), ring(1, 0.86)],
      tone,
      // Mild baked shading only: the lit material now supplies the real form.
      [0.6, 0.95, 1.1],
      true,
    );
  }
  const mid = (front + rear) / 2,
    span = front - rear;
  const seatY = sill + (belt - sill) * 0.24;
  const back = rear + 0.19;
  const dash = front - 0.12;
  if (sedan) {
    pad(0, 0.205, -0.14, 1.81, 0.095, 2.38, carpet);
    pad(0, 0.27, -1.28, 1.72, 0.65, 0.25, charcoal);
    pad(0, 0.29, -0.92, 1.48, 0.165, 0.55, leather);
    pad(0, 0.415, -1.095, 1.41, 0.51, 0.17, leather, 0.09);
  } else if (fourDoors && "rearDoor" in profile) {
    const [hinge, end] = profile.rearDoor;
    const cushion = seatY + 0.04;
    const height = (roof - cushion) * 0.62;
    const bench = width - 0.15;
    // Narrow the carpet behind the sill to clear the rear wheel wells.
    const edge = id === "suv" ? 0.77 : 0.745;
    const floor = [sill - 0.035, sill].map((y): Ring => [
      [-bench, y, end - 0.15],
      [bench, y, end - 0.15],
      [edge, y, end + 0.3],
      [edge, y, front - 0.05],
      [-edge, y, front - 0.05],
      [-edge, y, end + 0.3],
    ]);
    strip(floor, carpet, [0.6, 1.1], true);
    pad(0, sill, end - 0.13, bench * 2, belt - sill, 0.2, charcoal);
    pad(0, sill, end + 0.23, bench * 2, cushion - sill, 0.54, leather);
    pad(0, cushion - 0.04, end + 0.045, bench * 2, height, 0.17, leather, 0.09);
    for (const s of [1, -1]) {
      const x = s * bench * 0.55;
      pad(x, cushion + height - 0.05, end - 0.045, 0.26, 0.15, 0.15, leather);
      pad(x, cushion, end + 0.12, 0.37, height * 0.82, 0.05, 0x986f57, 0.075);
      pad(
        s * (bench - 0.045),
        cushion - 0.06,
        end + 0.24,
        0.09,
        0.09,
        0.43,
        leather,
      );
      // Follow the sloping wheel arch so the cushion stays inside the cabin.
      const arch = [bench, bench + 0.035].map((u): Ring => [
        [s * u, sill, end - 0.16],
        [s * u, sill, end + 0.38],
        [s * u, belt - 0.07, end + 0.02],
        [s * u, belt - 0.07, end - 0.16],
      ]);
      strip(arch, pillar, [0.85, 0.35], true);
      const door = scene.getObjectByName(
        s === 1 ? "door_rear_driver" : "door_rear_passenger",
      );
      if (!door?.rotation.y)
        pad(
          s * bench,
          sill,
          (hinge + end) / 2,
          0.055,
          belt - sill,
          hinge - end,
          charcoal,
        );
    }
  } else {
    pad(0, sill - 0.085, mid, width * 2, 0.1, span + 0.38, rubber);
    pad(0, sill, rear - 0.18, width * 1.83, belt - sill, 0.34, charcoal);
  }
  pad(0, sill - 0.04, dash, width * 1.88, belt - sill, 0.41, charcoal);
  pad(0, belt - 0.105, dash - 0.075, width * 1.84, 0.1, 0.37, 0x454147);
  pad(0, belt - 0.14, dash - 0.225, width * 1.56, 0.042, 0.08, leather);
  pad(0, sill, mid, 0.18, seatY - sill + 0.06, span * 0.9, charcoal);
  for (const s of [1, -1]) {
    const x = s * width * 0.45;
    pad(x, sill, back + 0.21, 0.475, seatY - sill, 0.49, leather);
    const height = (roof - seatY) * 0.67;
    pad(x, seatY - 0.035, back, 0.465, height, 0.145, leather, 0.105);
    pad(
      x,
      seatY + 0.025,
      back + 0.07,
      0.31,
      height * 0.76,
      0.05,
      0x986f57,
      0.083,
    );
    pad(
      x,
      seatY + height - 0.045,
      back - 0.112,
      0.26,
      0.145,
      0.155,
      leather,
      0.02,
    );
    if (sedan) {
      // Side bolsters break the flat slab silhouette seen through the rear doorway.
      for (const b of [-1, 1]) {
        const bx = x + b * 0.2;
        pad(
          bx,
          seatY - 0.02,
          back + 0.03,
          0.07,
          height * 0.8,
          0.16,
          leather,
          0.105,
        );
        pad(bx, seatY - 0.07, back + 0.25, 0.07, 0.1, 0.42, leather);
      }
      pad(x, 0.28, back + 0.21, 0.39, 0.065, 0.39, charcoal);
      pad(x, 0.91, -1.17, 0.26, 0.14, 0.14, leather);
      pad(x, 0.49, -0.993, 0.39, 0.36, 0.05, 0x986f57, 0.06);
      // B-pillar in interior trim grey: pure black read as a hole in the cabin.
      pad(s * 0.792, 0.28, -0.24, 0.092, 0.64, 0.105, pillar);
      strip(
        [
          [
            [s * 0.85, 0.9, -0.18],
            [s * 0.85, 0.9, -0.29],
            [s * 0.77, 0.9, -0.29],
            [s * 0.77, 0.9, -0.18],
          ],
          [
            [s * 0.651, 1.325, -0.265],
            [s * 0.651, 1.325, -0.365],
            [s * 0.589, 1.325, -0.365],
            [s * 0.589, 1.325, -0.265],
          ],
          // Flare into the roof header instead of ending in a square stub.
          [
            [s * 0.64, 1.352, -0.22],
            [s * 0.64, 1.352, -0.42],
            [s * 0.55, 1.352, -0.42],
            [s * 0.55, 1.352, -0.22],
          ],
        ],
        pillar,
        [0.75, 1.05, 1.2],
        true,
      );
      continue;
    }
    const door = scene.getObjectByName(
      s === 1 ? "door_driver" : "door_passenger",
    );
    const isOpen = door && door.rotation.y !== 0;
    // Closed side stays dark behind the seats. The fixed pillars stay with the roof.
    if (!isOpen)
      pad(s * (width - 0.105), sill, mid, 0.09, belt - sill, span, charcoal);
    if (!isOpen) continue;
    const pivot = door.getWorldPosition(new T.Vector3());
    const point = new T.Vector3();
    const turned = (u: number, y: number, z: number): Point =>
      point
        .set(s * u, y, z)
        .sub(pivot)
        .applyQuaternion(door.quaternion)
        .add(pivot)
        .toArray();
    // Follow actual cut edges. Projecting a flat polygon across the window
    // leaves daylight between the seal and the curved roof.
    const edges = cut.map(([z, y], i) => {
      const [nz, ny] = cut[(i + 1) % cut.length]!;
      const dz = nz - z,
        dy = ny - y,
        len = Math.hypot(dy, dz);
      return (p: T.Vector3) => {
        const along = ((p.z - z) * dz + (p.y - y) * dy) / len;
        return (
          along >= -0.006 &&
          along <= len + 0.006 &&
          Math.abs((p.z - z) * dy - (p.y - y) * dz) < len * 0.0055
        );
      };
    });
    const inverse = door.quaternion.clone().invert();
    const seen = new Set<string>();
    door.traverse((child) => {
      if (!(child instanceof T.Mesh)) return;
      if (
        child.material.name === "Interior" ||
        child.material.name === "Cabin trim" ||
        child.material.name === "Car_Trim_Dark"
      )
        return;
      const geo = child.geometry;
      const finish = geo.getAttribute("_finish");
      const pos = geo.getAttribute("position");
      const vertices = Array.from({ length: pos.count }, (_, i) => {
        const p = new T.Vector3().fromBufferAttribute(pos, i);
        child.localToWorld(p);
        return p.sub(pivot).applyQuaternion(inverse).add(pivot);
      });
      const index = geo.index;
      const at = (i: number) => (index ? index.getX(i) : i);
      for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
        // Falco's painted skin and glass already have inset trim and edge caps.
        if (finish && finish.getX(at(i)) > 1) continue;
        for (let j = 0; j < 3; j++) {
          const p = vertices[at(i + j)]!,
            q = vertices[at(i + ((j + 1) % 3))]!;
          if (
            (p.y - q.y) ** 2 + (p.z - q.z) ** 2 < 0.000009 ||
            !edges.some((on) => on(p) && on(q))
          )
            continue;
          // Quantize the silhouette to millimetres across material/UV splits.
          const u = Math.round(p.y * 1000) * 4096 + Math.round(p.z * 1000);
          const v = Math.round(q.y * 1000) * 4096 + Math.round(q.z * 1000);
          const key = u < v ? u + "," + v : v + "," + u;
          if (seen.has(key)) continue;
          seen.add(key);
          // The lower panel already has a solid inner face in the GLB.
          const glass = Math.max(p.y, q.y) > belt;
          const start = positions.length / 3;
          for (const v of [p, q]) {
            const { x, y, z } = v;
            positions.push(x, y, z, x - s * (y > belt ? 0.065 : 0.125), y, z);
            colors.push(
              ...tint.setHex(0x39383c).toArray(),
              ...tint.setHex(0x111216).toArray(),
            );
            if (glass) {
              positions.push(
                ...turned(s * x, y, z),
                ...turned(s * x - 0.018, y, z),
              );
              colors.push(
                ...tint.setHex(0x25262b).toArray(),
                ...tint.setHex(0x16161a).toArray(),
              );
            }
          }
          const stride = glass ? 4 : 2;
          for (let k = start; k < start + stride; k += 2)
            indices.push(
              k,
              k + 1,
              k + stride,
              k + 1,
              k + stride + 1,
              k + stride,
            );
        }
      }
    });
    const panel = (
      depth: number,
      lo: number,
      hi: number,
      padZ: number,
    ): Ring => {
      const l = rear + padZ,
        r = front - padZ,
        c = Math.min(0.045, (hi - lo) * 0.3);
      return [
        [lo, l + c],
        [lo, r - c],
        [lo + c, r],
        [hi - c, r],
        [hi, r - c],
        [hi, l + c],
        [hi - c, l],
        [lo + c, l],
      ].map(([y, z]) => turned(width - depth, y!, z!));
    };
    const outer = panel(0.065, sill + 0.015, belt - 0.03, 0.035);
    strip(
      [
        panel(0.024, sill + 0.015, belt - 0.03, 0.035),
        outer,
        panel(0.098, sill + 0.045, belt - 0.055, 0.055),
      ],
      0x39363a,
      [0.36, 1.22, 0.85],
      true,
    );
    const arm = sill + (belt - sill) * 0.56;
    strip(
      [
        panel(0.097, arm - 0.055, arm + 0.045, 0.16),
        panel(0.155, arm - 0.022, arm + 0.031, 0.185),
      ],
      leather,
      [0.6, 1.25],
      true,
    );
  }
  const stock = scene.getObjectByName("driver_cabin");
  if (stock) stock.visible = false;
  if (id === "fullsize-suv")
    // Kick panels hide the front wheel well seen below the dash through the opening.
    for (const s of [1, -1])
      pad(
        s * (width - 0.09),
        sill - 0.02,
        front - 0.06,
        0.14,
        belt - sill - 0.08,
        0.16,
        charcoal,
      );
  if (id === "car_hatchback") {
    // The hatchback has a square steering column baked into the body.
    pad(0.33, 0.875, 0.37, 0.21, 0.175, 0.58, charcoal);
  } else {
    const loop = (r: number): Ring =>
      Array.from({ length: 16 }, (_, i) => {
        const t = (i * Math.PI) / 8;
        return [
          0.35 + r * Math.cos(t),
          belt - 0.052 + r * Math.sin(t),
          dash - 0.36 + Math.sin(t) * 0.035,
        ];
      });
    strip([loop(0.154), loop(0.142), loop(0.126)], 0x454047, [0.4, 1.65, 0.6]);
    pad(0.35, belt - 0.095, dash - 0.3, 0.27, 0.075, 0.155, 0x454047);
    pad(0.35, belt - 0.123, dash - 0.255, 0.12, 0.112, 0.22, charcoal);
    pad(0.35, belt - 0.112, dash - 0.37, 0.115, 0.112, 0.061, charcoal);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  // Lit so seats and floor take light and shadow; flat basic colour read as cut-out card.
  geo.computeVertexNormals();
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    // The roof casts no shadow in the Lab, so dim the cabin as if it were occluded.
    color: 0x8a8a8a,
    roughness: 0.85,
    side: T.DoubleSide,
  });
  const mesh = new T.Mesh(geo, material);
  mesh.name = "open_cabin";
  scene.add(mesh);
  return () => {
    if (stock) stock.visible = true;
    scene.remove(mesh);
    geo.dispose();
    material.dispose();
  };
}
