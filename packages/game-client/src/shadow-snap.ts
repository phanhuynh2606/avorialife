import { Vector3 } from "three/webgpu";

// Same basis as DirectionalLightShadow.camera.lookAt for the daylight sun (z = 10).
export function shadowSnap(sun: Vector3, texel: number) {
  const right = new Vector3(sun.z, 0, -sun.x).normalize();
  const up = new Vector3().crossVectors(sun, right).normalize();
  const offset = (d: number) => Math.round(d / texel) * texel - d;
  return (center: Vector3) => {
    const dx = offset(center.dot(right));
    const dy = offset(center.dot(up));
    return center.addScaledVector(right, dx).addScaledVector(up, dy);
  };
}
