import { useMemo } from "react";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { useDispose } from "../hooks/use-dispose";
import { VehicleMesh } from "../vehicles";
import { buildI2tGeometry, type I2tPart } from "./i2t-parts";

const FLOOR = 0.585;
const LINTEL = 4.65;
const SIDE_DEPTH = 10.4;
const ENTRY_HALF = 1.8;
const OUTER = 11.6;
const RECESS = -0.85;
const GRAPHITE = "#363134";
const BRONZE = "#9b7049";
const WINE = "#692f39";
const STONE = "#85786b";
const DISPLAY_CARS = ["coupe", "sedan_ev"] as const;

function box(
  id: string,
  c: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
): I2tPart {
  return {
    id,
    kind: "box",
    c,
    m: [w, 0, 0, 0, 0, h, 0, 0, 0, 0, d, 0, x, y, z, 1],
  };
}

export function makeShowroomFrontage() {
  const height = LINTEL - FLOOR;
  const middle = (LINTEL + FLOOR) / 2;
  const parts: I2tPart[] = [
    box("fascia", GRAPHITE, 0, 5.73, -0.02, 23.9, 2.16, 1.02),
    box("cornice", BRONZE, 0, 6.69, 0.54, 24.05, 0.105, 0.16),
    box("sign_mount", "#252225", 0, 5.63, 0.52, 13.3, 1.43, 0.14),
    box("threshold", STONE, 0, 0.4125, 0.77, 3.84, 0.345, 1.8),
    box("lower_step", STONE, 0, 0.3375, 2.0, 3.84, 0.175, 0.66),
    box("entry_lintel", GRAPHITE, 0, LINTEL - 0.17, RECESS, 3.86, 0.34, 0.3),
  ];
  const glazing: THREE.PlaneGeometry[] = [];
  for (const side of [-1, 1]) {
    const windowCenter = (ENTRY_HALF + OUTER) / 2;
    const glass = new THREE.PlaneGeometry(
      OUTER - ENTRY_HALF - 0.27,
      height - 0.16,
    );
    glass.translate(side * windowCenter, middle, 0.1);
    glazing.push(glass);
    const sideGlass = new THREE.PlaneGeometry(SIDE_DEPTH - 0.22, LINTEL - 1.27);
    sideGlass.rotateY(Math.PI / 2);
    sideGlass.translate(side * 11.54, (LINTEL + 1.27) / 2, -SIDE_DEPTH / 2);
    glazing.push(sideGlass);
    parts.push(
      box("pier", STONE, side * OUTER, middle, -0.04, 0.72, height, 0.85),
      box(
        "entry_jamb",
        WINE,
        side * (ENTRY_HALF + 0.16),
        middle,
        RECESS / 2,
        0.32,
        height,
        1.1,
      ),
      box(
        "entry_trim",
        BRONZE,
        side * (ENTRY_HALF + 0.17),
        middle,
        0.16,
        0.09,
        height,
        0.14,
      ),
      box(
        "sill",
        GRAPHITE,
        side * windowCenter,
        FLOOR + 0.08,
        0.08,
        OUTER - ENTRY_HALF,
        0.16,
        0.38,
      ),
      box(
        "transom",
        BRONZE,
        side * windowCenter,
        3.97,
        0.144,
        OUTER - ENTRY_HALF,
        0.075,
        0.14,
      ),
      box(
        "side_cornice",
        GRAPHITE,
        side * OUTER,
        5.5,
        -SIDE_DEPTH / 2,
        0.65,
        1.7,
        SIDE_DEPTH,
      ),
      box(
        "side_curbstone",
        STONE,
        side * OUTER,
        0.91,
        -SIDE_DEPTH / 2,
        0.72,
        0.72,
        SIDE_DEPTH,
      ),
      box(
        "side_trim",
        BRONZE,
        side * (OUTER + 0.35),
        6.26,
        -SIDE_DEPTH / 2,
        0.12,
        0.09,
        SIDE_DEPTH,
      ),
      box(
        "display_plinth",
        GRAPHITE,
        side * windowCenter,
        FLOOR + 0.075,
        -3.4,
        4.6,
        0.15,
        5.8,
      ),
      box(
        "plinth_trim",
        BRONZE,
        side * windowCenter,
        FLOOR + 0.08,
        -0.49,
        4.6,
        0.056,
        0.035,
      ),
      box(
        "display_back",
        "#5a4745",
        side * windowCenter,
        2.43,
        -7.17,
        8.9,
        3.7,
        0.17,
      ),
      box(
        "display_frieze",
        BRONZE,
        side * windowCenter,
        3.96,
        -7.074,
        8.2,
        0.052,
        0.04,
      ),
    );
    for (let i = 0; i < 5; i++) {
      parts.push(
        box(
          "display_batten",
          "#805640",
          side * (9.64 + i * 0.25),
          2.43,
          -7.05,
          0.11,
          3.7,
          0.12,
        ),
      );
    }
    for (const z of [-2.6, -5.2, -7.8, -10.32]) {
      parts.push(
        box(
          "side_mullion",
          GRAPHITE,
          side * OUTER,
          middle + 0.29,
          z,
          0.15,
          height - 0.63,
          0.13,
        ),
      );
    }
  }
  const stone = buildI2tGeometry(parts);
  const glass = mergeGeometries(glazing);
  glazing.forEach((geometry) => geometry.dispose());
  return { stone, glass };
}

function makeSign() {
  const canvas = document.createElement("canvas");
  canvas.width = 4096;
  canvas.height = 640;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(4, 4);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#e0b884";
  ctx.font = "650 29px 'Be Vietnam Pro', sans-serif";
  ctx.fillText("SHOWROOM Ô TÔ", 512, 36);
  ctx.fillStyle = "#fff0d7";
  ctx.font = "700 79px Georgia, serif";
  ctx.fillText("ANH KHOA", 512, 106);
  ctx.fillStyle = "#a8784c";
  ctx.fillRect(85, 86, 155, 3);
  ctx.fillRect(784, 86, 155, 3);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  return texture;
}

export function ShowroomFacade() {
  const frontage = useMemo(makeShowroomFrontage, []);
  const sign = useMemo(makeSign, []);
  useDispose(frontage, ({ stone, glass }) => {
    stone.dispose();
    glass.dispose();
  });
  useDispose(sign, (texture) => texture.dispose());
  return (
    <>
      <mesh geometry={frontage.stone} castShadow receiveShadow userData={{ camBlock: true }}>
        <meshStandardMaterial vertexColors roughness={0.66} />
      </mesh>
      <mesh geometry={frontage.glass} userData={{ camBlock: true }}>
        <meshStandardMaterial
          color="#b7c9cc"
          metalness={0.12}
          roughness={0.16}
          transparent
          opacity={0.1}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 5.63, 0.596]}>
        <planeGeometry args={[12, 1.28]} />
        <meshBasicMaterial
          map={sign}
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, LINTEL - 0.342, RECESS]} rotation-x={Math.PI / 2}>
        <planeGeometry args={[3.42, 0.13]} />
        <meshBasicMaterial color="#ffe3b7" toneMapped={false} />
      </mesh>
      {DISPLAY_CARS.map((car, index) => {
        const side = index === 0 ? -1 : 1;
        const x = (side * (ENTRY_HALF + OUTER)) / 2;
        return (
          <group key={car} position-x={x}>
            <group position={[0, FLOOR + 0.15, -3.4]} rotation-y={-side * 0.37}>
              <VehicleMesh kind={car} showroom />
            </group>
            <mesh position={[0, LINTEL, -2.6]} rotation-x={Math.PI / 2}>
              <planeGeometry args={[5.2, 0.24]} />
              <meshBasicMaterial color="#ffe3b7" toneMapped={false} />
            </mesh>
            <pointLight
              position={[0, LINTEL - 0.12, -2.6]}
              color="#ffe3bd"
              intensity={95}
              distance={10}
            />
          </group>
        );
      })}
    </>
  );
}
