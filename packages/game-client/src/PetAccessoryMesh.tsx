import { PET_ACCESSORY, type PetSpecies } from "@avoria/game-config";
import { createPortal } from "@react-three/fiber";
import { useMemo } from "react";
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

interface AccessoryFit {
  position: [number, number, number];
  size: [number, number, number];
  tilt?: [number, number, number];
  bone?: string;
}

// Model-space measurements in metres, before growth scaling and animation.
const FIT: Record<
  PetSpecies,
  Record<keyof typeof PET_ACCESSORY, AccessoryFit>
> = {
  shiba: {
    COLLAR: {
      position: [0.003, 0.317, 0.119],
      size: [0.067, 0.068, 0.082],
      tilt: [0.52, 0, 0],
    },
    BOW: {
      position: [0.062, 0.449, 0.159],
      size: [0.057, 0.057, 0.057],
      tilt: [0, 0.39, 0.3],
    },
    COAT: { position: [0.003, 0.244, -0.043], size: [0.084, 0.094, 0.143] },
  },
  tabby_cat: {
    COLLAR: {
      position: [0.001, 0.359, 0.25],
      size: [0.075, 0.072, 0.093],
      tilt: [0.69, 0, 0],
    },
    BOW: {
      position: [0.084, 0.527, 0.371],
      size: [0.068, 0.068, 0.068],
      tilt: [0, 0.36, 0.26],
    },
    COAT: {
      position: [0, 0.281, 0.07],
      size: [0.112, 0.125, 0.143],
      bone: "spine_03",
    },
  },
  corgi: {
    COLLAR: {
      position: [0.002, 0.259, 0.162],
      size: [0.123, 0.101, 0.147],
      tilt: [0.66, 0, 0],
    },
    BOW: {
      position: [0.119, 0.466, 0.257],
      size: [0.078, 0.078, 0.078],
      tilt: [0, 0.45, 0.28],
    },
    COAT: { position: [0.002, 0.215, -0.104], size: [0.142, 0.108, 0.204] },
  },
  white_rabbit: {
    COLLAR: {
      position: [0.008, 0.303, 0.145],
      size: [0.107, 0.091, 0.112],
      tilt: [0.36, 0.14, 0],
    },
    BOW: {
      position: [0.065, 0.479, 0.147],
      size: [0.065, 0.065, 0.065],
      tilt: [0, 0.24, 0.4],
    },
    COAT: { position: [0.011, 0.247, -0.059], size: [0.178, 0.121, 0.184] },
  },
};

const MATERIAL = new MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.68,
  side: DoubleSide,
});
const GEOMETRIES = new Map<string, BufferGeometry>();

function painted(geometry: BufferGeometry, hex: string) {
  const mesh = geometry.index ? geometry.toNonIndexed() : geometry;
  if (mesh !== geometry) geometry.dispose();
  const color = new Color(hex);
  const values = new Float32Array(mesh.getAttribute("position").count * 3);
  for (let i = 0; i < values.length; i += 3) color.toArray(values, i);
  mesh.setAttribute("color", new Float32BufferAttribute(values, 3));
  mesh.deleteAttribute("uv");
  return mesh;
}

function combine(...pieces: BufferGeometry[]) {
  const result = mergeGeometries(pieces);
  pieces.forEach((piece) => piece.dispose());
  if (!result) throw new Error("Cannot merge pet accessory geometry");
  return result;
}

function collar() {
  const strap = new LatheGeometry(
    [
      [0.88, -0.16],
      [0.97, -0.17],
      [1, -0.12],
      [1, 0.12],
      [0.97, 0.17],
      [0.88, 0.16],
      [0.88, -0.16],
    ].map(([r, y]) => new Vector2(r, y)),
    24,
  );
  const buckle = new BoxGeometry(0.47, 0.34, 0.13).translate(0.13, 0.01, 0.99);
  const leather = new BoxGeometry(0.3, 0.19, 0.08).translate(0.13, 0.01, 1.05);
  const loop = new BoxGeometry(0.07, 0.21, 0.1).translate(0.13, -0.16, 1.04);
  const tag = new SphereGeometry(1, 12, 8)
    .scale(0.18, 0.2, 0.055)
    .translate(0.13, -0.35, 1.05);
  return combine(
    painted(strap, "#ba2727"),
    painted(buckle, "#ffbe45"),
    painted(leather, "#a82025"),
    painted(loop, "#d59124"),
    painted(tag, "#ffd36d"),
  );
}

function bow() {
  const loop = new Shape()
    .moveTo(0.04, 0)
    .bezierCurveTo(0.31, 0.2, 0.89, 0.59, 0.94, 0.33)
    .bezierCurveTo(1.04, 0.12, 1.01, -0.28, 0.8, -0.29)
    .bezierCurveTo(0.49, -0.27, 0.21, -0.1, 0.04, 0);
  const tail = new Shape()
    .moveTo(0.06, 0)
    .lineTo(0.37, 0.05)
    .lineTo(0.76, -0.73)
    .lineTo(0.5, -0.61)
    .lineTo(0.36, -0.8)
    .closePath();
  const bevel = {
    depth: 0.055,
    bevelSize: 0.045,
    bevelThickness: 0.06,
    bevelSegments: 2,
    curveSegments: 6,
  };
  const rightLoop = new ExtrudeGeometry(loop, bevel).translate(0, 0, 0.08);
  const rightTail = new ExtrudeGeometry(tail, bevel);
  const knot = new SphereGeometry(1, 12, 8)
    .scale(0.23, 0.25, 0.17)
    .translate(0, 0, 0.21);
  return combine(
    painted(
      rightLoop.clone().rotateY(Math.PI).translate(0, 0, 0.215),
      "#ff9ac0",
    ),
    painted(rightLoop, "#ff9ac0"),
    painted(
      rightTail.clone().rotateY(Math.PI).translate(0, 0, 0.055),
      "#d95c8d",
    ),
    painted(rightTail, "#d95c8d"),
    painted(knot, "#a42457"),
  );
}

function coat() {
  const rings = [
    [-1, 0.78, 0.58],
    [-0.93, 0.84, 0.64],
    [-0.77, 0.94, 0.82],
    [-0.46, 1, 0.92],
    [0, 1, 0.93],
    [0.46, 0.94, 0.94],
    [0.68, 0.85, 0.98],
    [0.81, 0.76, 1],
    [0.98, 0.69, 1.06],
  ] as const;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const steps = 20;
  rings.forEach(([z, width, height], row) => {
    for (let column = 0; column <= steps; column++) {
      const angle = (column / steps - 0.5) * Math.PI * 1.17;
      const rib = column % 2 === 0 ? 1.017 : 1;
      positions.push(
        Math.sin(angle) * width * rib,
        Math.cos(angle) * height * rib,
        z + 0.13 * Math.cos(angle),
      );
      const hex =
        row >= 7
          ? "#ffe2ae"
          : row === 0 || column === 0 || column === steps
            ? "#207a72"
            : "#4ac4a8";
      const tint = new Color(hex).multiplyScalar(column % 2 === 0 ? 1 : 0.85);
      colors.push(tint.r, tint.g, tint.b);
      if (row && column) {
        const vertex = row * (steps + 1) + column;
        const previous = vertex - steps - 1;
        indices.push(
          previous - 1,
          vertex,
          vertex - 1,
          previous - 1,
          previous,
          vertex,
        );
      }
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const DESIGNS = new Map<
  string,
  {
    fit: keyof typeof PET_ACCESSORY;
    bone: string;
    create: () => BufferGeometry;
  }
>([
  [PET_ACCESSORY.COLLAR, { fit: "COLLAR", bone: "neck1", create: collar }],
  [PET_ACCESSORY.BOW, { fit: "BOW", bone: "head", create: bow }],
  [PET_ACCESSORY.COAT, { fit: "COAT", bone: "spine2", create: coat }],
]);

interface PetAccessoryMeshProps {
  code?: string | null;
  species: PetSpecies;
  source: Object3D;
  model: Object3D;
  modelScale?: number;
  modelOffset?: Vector3;
}

export function PetAccessoryMesh({
  code,
  species,
  source,
  model,
  modelScale = 1,
  modelOffset,
}: PetAccessoryMeshProps) {
  const attachment = useMemo(() => {
    if (!code) return null;
    const design = DESIGNS.get(code);
    if (!design) return null;
    const fit = FIT[species][design.fit];
    const bone = fit.bone ?? design.bone;
    const bindBone = source.getObjectByName(bone);
    const liveBone = model.getObjectByName(bone);
    const parent = bindBone && liveBone ? liveBone : model;
    const bind = (liveBone && bindBone) || source;
    bind.updateWorldMatrix(true, false);

    const position = new Vector3(...fit.position);
    if (modelOffset) position.sub(modelOffset);
    const restPose = new Matrix4().compose(
      position.divideScalar(modelScale),
      new Quaternion().setFromEuler(new Euler(...(fit.tilt ?? [0, 0, 0]))),
      new Vector3(...fit.size).divideScalar(modelScale),
    );
    // Use the original GLB pose so equipping mid-animation doesn't bake the current joint angle.
    const matrix = bind.matrixWorld.clone().invert().multiply(restPose);
    let geometry = GEOMETRIES.get(code);
    if (!geometry) {
      geometry = design.create();
      GEOMETRIES.set(code, geometry);
    }
    return { parent, matrix, geometry };
  }, [code, species, source, model, modelScale, modelOffset]);

  if (!attachment) return null;
  return createPortal(
    <mesh
      geometry={attachment.geometry}
      material={MATERIAL}
      matrix={attachment.matrix}
      matrixAutoUpdate={false}
      dispose={null}
    />,
    attachment.parent,
  );
}
