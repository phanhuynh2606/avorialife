import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as T from "three/webgpu";
import { precompile } from "../hooks/use-precompiled";
import { roomMaterials } from "./home-room";

/** Cảnh thu nhỏ có đúng loại đèn, vật liệu của phòng cấp nhà đó; đèn khác loại là card đồ họa phải biên dịch lại. */
export function roomWarmupScene(level: number, avatar?: T.Object3D) {
  const scene = new T.Scene();
  // Three xếp đèn theo thứ tự tạo: phải tạo đúng thứ tự như HomeInterior thì shader mới trùng mã để dùng lại.
  const sky = new T.HemisphereLight();
  const sun = new T.DirectionalLight();
  sun.position.set(0, 9, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sky, sun);
  if (level === 3) scene.add(new T.PointLight("#ff8434", 4, 3));
  // Đồ trong phòng gộp thành một khối không chỉ mục, có màu theo đỉnh; trần và cột thì là hình thường.
  const plain = new T.PlaneGeometry();
  const colored = new T.BoxGeometry().toNonIndexed();
  colored.setAttribute("color", new T.Float32BufferAttribute(new Float32Array(colored.getAttribute("position").count * 3), 3));
  const materials: T.Material[] = [new T.MeshStandardMaterial(), ...roomMaterials()];
  if (level === 2) materials.push(new T.MeshStandardMaterial({ transparent: true }));
  for (const material of materials) {
    const mesh = new T.Mesh(material.vertexColors ? colored : plain, material);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
  avatar?.traverse((node) => {
    if ((node as T.Mesh).isMesh) scene.add(node.clone(false));
  });
  return {
    scene,
    dispose() {
      plain.dispose();
      colored.dispose();
      for (const material of materials) material.dispose();
      sun.dispose();
    },
  };
}

/** Lúc còn ngoài vườn, biên dịch sẵn shader của phòng để lần đầu bước vào nhà không đứng hình. */
export function RoomWarmup({ level }: { level: number }) {
  const get = useThree((s) => s.get);
  useEffect(() => {
    // Chờ vườn chạy êm vài giây rồi mới làm, kẻo tranh máy với những khung hình đầu.
    // Không dùng ưu tiên "background": vườn vẽ liên tục nên việc nền bị bỏ đói, nửa phút vẫn chưa xong.
    const timer = setTimeout(async () => {
      const { gl, camera, scene: garden } = get();
      const { scene, dispose } = roomWarmupScene(level, garden.getObjectByName("local-player"));
      performance.mark("home-room-warming");
      await precompile(gl as never, scene, camera, scene);
      dispose();
      performance.mark("home-room-warmed");
    }, 2500);
    return () => clearTimeout(timer);
  }, [get, level]);
  return null;
}
