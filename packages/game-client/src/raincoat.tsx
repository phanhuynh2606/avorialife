import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { useDispose } from "./hooks/use-dispose";

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _parentQuat = new THREE.Quaternion();

/**
 * Áo mưa hai tà khi lái xe 2 bánh dưới mưa: một vạt nón cụt bám theo xương Spine2 (đặt cùng cấp avatar).
 * ponytail: khối cứng không skin nên tà áo không bay theo gió; cần đẹp hơn thì làm GLB skin chung skeleton.
 */
export function Raincoat({ visible }: { visible: boolean }) {
  const anchor = useRef<THREE.Group>(null);
  const bone = useRef<THREE.Object3D | null>(null);
  const mesh = useMemo(() => {
    // Áo phủ từ vai (bán kính nhỏ) xuống quá đùi, mở đáy để không thấy mặt cắt
    const geometry = new THREE.CylinderGeometry(0.17, 0.5, 0.8, 18, 1, true);
    geometry.translate(0, -0.22, 0.02);
    const material = new THREE.MeshStandardNodeMaterial({
      color: "#3b82c4",
      roughness: 0.35,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
    });
    return new THREE.Mesh(geometry, material);
  }, []);
  useDispose(mesh, (m) => {
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
  });
  useFrame(() => {
    const g = anchor.current;
    const rig = g?.parent;
    if (!g || !rig) return;
    g.visible = visible;
    if (!visible) return;
    if (!bone.current?.parent) bone.current = rig.getObjectByName("mixamorigSpine2") ?? null;
    if (!bone.current) {
      g.visible = false;
      return;
    }
    // Lấy vị trí/hướng thế giới của xương rồi đổi về hệ của nhóm cha để khỏi kế thừa scale của xương
    bone.current.getWorldPosition(_pos);
    bone.current.getWorldQuaternion(_quat);
    rig.worldToLocal(g.position.copy(_pos));
    rig.getWorldQuaternion(_parentQuat).invert();
    g.quaternion.copy(_parentQuat.multiply(_quat));
  });
  return (
    <group ref={anchor} visible={false}>
      <primitive object={mesh} />
    </group>
  );
}
