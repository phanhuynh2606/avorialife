import type { StallIngredientCode } from "@avoria/game-config";

type Vec = [number, number, number];
function Piece({ at, size, color, turn = 0 }: { at: Vec; size: Vec; color: string; turn?: number }) {
  return (
    <mesh position={at} scale={size} rotation-y={turn}>
      <sphereGeometry args={[1, 16, 10]} />
      <meshStandardMaterial color={color} roughness={0.75} />
    </mesh>
  );
}

export function Ingredient({ code }: { code: StallIngredientCode }) {
  switch (code) {
    case "banh_mi":
      return (
        <group rotation-y={0.4}>
          <Piece at={[0, 0.11, 0]} size={[0.26, 0.1, 0.103]} color="#e98b2a" />
          {[-1, 0, 1].map((i) => (
            <Piece
              key={i}
              at={[i * 0.108, i === 0 ? 0.203 : 0.193, 0]}
              size={[0.025, 0.014, 0.081]}
              turn={-0.53}
              color="#ffe1a1"
            />
          ))}
        </group>
      );
    case "pate":
      return (
        <group rotation-y={-0.35}>
          <mesh position={[0, 0.091, 0]}>
            <boxGeometry args={[0.29, 0.14, 0.21]} />
            <meshStandardMaterial color="#995640" />
          </mesh>
          <Piece at={[0, 0.16, 0]} size={[0.155, 0.03, 0.115]} color="#cc8565" />
          <Piece at={[0.04, 0.19, 0.02]} size={[0.052, 0.013, 0.023]} color="#538438" />
        </group>
      );
    case "bun":
      return (
        <>
          <Piece at={[0, 0.082, 0]} size={[0.198, 0.072, 0.176]} color="#fff5cd" />
          {[-1, 0, 1].map((i) => (
            <mesh key={i} position={[0.045 * i, 0.135, -0.026 * i]} rotation={[-1.1, 0.25 * i, 0.3 * i]}>
              <torusGeometry args={[0.11, 0.022, 8, 24]} />
              <meshStandardMaterial color="#fffdf3" />
            </mesh>
          ))}
        </>
      );
    case "cha":
      return (
        <group rotation-y={0.3}>
          {[-1, 0, 1].map((i) => (
            <group key={i} position={[i * 0.115, i === 0 ? 0.12 : 0.08, 0]}>
              <Piece at={[0, 0, 0]} size={[0.1, 0.064, 0.14]} color="#bc5929" />
              <Piece at={[0, 0.06, 0]} size={[0.018, 0.008, 0.087]} color="#6c2815" turn={-0.4} />
            </group>
          ))}
        </group>
      );
    case "rau":
      return (
        <>
          {[0, 1, 2, 3, 4].map((i) => (
            <group key={i} rotation-y={i * 1.26}>
              <Piece
                at={[0.095, 0.081 + i * 0.012, 0]}
                size={[0.128, 0.044, 0.072]}
                color={i % 2 ? "#53a338" : "#8ac63c"}
              />
            </group>
          ))}
        </>
      );
    case "nuoc_cham":
      return (
        <>
          <mesh position={[0, 0.077, 0]}>
            <cylinderGeometry args={[0.192, 0.128, 0.13, 24]} />
            <meshStandardMaterial color="#45948a" />
          </mesh>
          <Piece at={[0, 0.14, 0]} size={[0.168, 0.009, 0.168]} color="#e87523" />
          {[-1, 1].map((i) => (
            <Piece key={i} at={[i * 0.065, 0.151, 0.035 * i]} size={[0.04, 0.012, 0.024]} color="#c72b18" />
          ))}
        </>
      );
  }
}
