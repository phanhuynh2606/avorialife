"use client";

// Trang chụp kiểm img2threejs: /lab/i2t?n=goi&v=front|q34|side|back — nền xám như bảng 4 góc mẫu, khung hình tự vừa mô hình
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
// mỗi công trình là 1 file factory sinh bởi img2threejs cùng thư mục (./goi, ./tam…); nạp động theo ?n=
async function loadModel(n: string): Promise<THREE.Group> {
  const mod = (await import(`./${n}`)) as Record<string, unknown>;
  const create = Object.entries(mod).find(([k, v]) => /^create\w+Model$/.test(k) && typeof v === "function")?.[1] as () => THREE.Group;
  return create();
}
// Hướng nhìn (từ tâm ra máy) khớp 4 ô ảnh mẫu: chính diện, chéo trước-trái, cạnh trái, chéo sau-trái
const VIEWS: Record<string, [number, number, number]> = {
  front: [0, 0.12, 1],
  q34: [-0.75, 0.35, 0.85],
  side: [-1, 0.1, 0],
  back: [-0.7, 0.4, -0.8],
};

export default function I2tLab() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let stop = () => {};
    void (async () => {
    const q = new URLSearchParams(window.location.search);
    const model = await loadModel(q.get("n") ?? "goi");
    const view = VIEWS[q.get("v") ?? "front"] ?? VIEWS.front!;
    // ey= độ cao hướng nhìn riêng cho ảnh mẫu chụp từ trên cao hơn (vd. cầu tàu nhìn dọc)
    const dir = new THREE.Vector3(view[0], Number(q.get("ey") ?? view[1]), view[2]).normalize();
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(768, 512);
    renderer.shadowMap.enabled = true;
    // tm=none: ảnh mẫu là tranh vẽ phẳng màu, ACES làm nhạt màu so với tranh
    renderer.toneMapping = q.get("tm") === "none" ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    host.current!.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    // bg: màu nền trùng ảnh mẫu đã tách nền (matte.py) để bộ kiểm tách vật đúng
    scene.background = new THREE.Color(`#${q.get("bg") ?? "e8e8e8"}`);
    scene.add(new THREE.HemisphereLight("#ffffff", "#c9c4b8", 1.0));
    // môi trường phòng mờ cho kim loại (inox, vòi) có gì để phản chiếu, không thì ra đen
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.18;
    const key = new THREE.DirectionalLight("#fff4e0", 2.2);
    // bảng mẫu đổ bóng sang trái-sau → nắng chiếu từ phải-trước
    key.position.set(...((q.get("L") ?? "4,12,5").split(",").map(Number) as [number, number, number]));
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 });
    scene.add(key);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.12 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    // sh=0: bỏ bóng nền khi chấm bóng dáng (bộ kiểm tính cả bóng đổ vào khung vật)
    if (q.get("sh") !== "0") scene.add(ground);
    scene.add(model);
    model.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
    // mat=plain: bỏ texture thủ tục để khoanh lỗi vật liệu (chỉ dùng khi chẩn đoán)
    if (q.get("mat") === "plain")
      model.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
        if (!m || !(o as THREE.Mesh).isMesh) return;
        const c = (o.userData.sculptComponent as { colorMaterialRecipe?: { dominantAlbedo?: string } } | undefined)?.colorMaterialRecipe?.dominantAlbedo;
        Object.assign(m, { map: null, roughnessMap: null, normalMap: null, aoMap: null, bumpMap: null, displacementMap: null });
        if (c) m.color.set(c.replace(/rgba\((\d+), (\d+), (\d+).*/, "rgb($1,$2,$3)"));
        m.needsUpdate = true;
      });
    // strip=ao,normal,...: bỏ từng loại map để chẩn đoán vật liệu đen
    const strip = (q.get("strip") ?? "").split(",").filter(Boolean);
    if (strip.length)
      model.traverse((o) => {
        const m = (o as THREE.Mesh).material as unknown as Record<string, unknown> | undefined;
        if (!m || !(o as THREE.Mesh).isMesh) return;
        for (const k of strip) m[`${k}Map`] = null;
        (m as unknown as THREE.Material).needsUpdate = true;
      });
    // dump=1: bản kê cây thành phần đã dựng (manifest cho check_part_coverage.py của img2threejs)
    if (q.get("dump") === "1") {
      model.updateMatrixWorld(true);
      const parts: { name: string; kind: string; triangles: number }[] = [];
      let unnamedMeshes = 0;
      model.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const id = (mesh.userData.sculptComponent as { id?: string } | undefined)?.id;
        if (!id) { unnamedMeshes++; return; }
        const g = mesh.geometry;
        const c = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3());
        parts.push({ name: id, kind: "part", triangles: (g.index ? g.index.count : g.attributes.position!.count) / 3, center: c.toArray().map((v) => +v.toFixed(2)) } as never);
      });
      const pre = document.createElement("pre");
      pre.id = "dump";
      pre.textContent = JSON.stringify({ model: q.get("n"), parts, unnamedMeshes });
      document.body.appendChild(pre);
    }
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2;
    // fov= nhỏ cho ảnh mẫu gần như chiếu thẳng (vật sâu như cầu câu bị phối cảnh 20° thu nhỏ phần sau)
    const fov = Number(q.get("fov") ?? 20);
    const camera = new THREE.PerspectiveCamera(fov, 768 / 512, 0.1, 400);
    // khung sát như bảng mẫu (vật chiếm ~90% chiều cao); f= chỉnh tay khi cần
    camera.position.copy(center).addScaledVector(dir, (radius / Math.sin((fov * Math.PI) / 360)) * Number(q.get("f") ?? 0.74));
    camera.lookAt(center);
    // dời máy song song mặt chiếu cho khung hộp của vật nằm giữa ảnh (tâm khối cầu bao lệch vì biển/mái hiên)
    camera.updateMatrixWorld();
    const pts = [0, 1].flatMap((i) => [0, 1].flatMap((j) => [0, 1].map((k) => new THREE.Vector3(i ? box.max.x : box.min.x, j ? box.max.y : box.min.y, k ? box.max.z : box.min.z).project(camera))));
    const cx = (Math.min(...pts.map((p) => p.x)) + Math.max(...pts.map((p) => p.x))) / 2;
    const cy = (Math.min(...pts.map((p) => p.y)) + Math.max(...pts.map((p) => p.y))) / 2;
    const halfH = camera.position.distanceTo(center) * Math.tan((camera.fov * Math.PI) / 360);
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    camera.position.addScaledVector(right, cx * halfH * camera.aspect).addScaledVector(up, cy * halfH);
    // cam=x,y,z&at=x,y,z: đặt máy cố định theo camera ước từ ảnh mẫu (ảnh chụp gần, khung tự động không khớp)
    const xyz = (k: string) => q.get(k)?.split(",").map(Number) as [number, number, number] | undefined;
    const cam = xyz("cam");
    if (cam) {
      camera.position.set(...cam);
      camera.lookAt(...(xyz("at") ?? [center.x, center.y, center.z]));
    }
    // ghi camera đang dùng (đọc qua --dump-dom) để khoá khung khi chỉnh hình tiếp
    const camInfo = document.createElement("pre");
    camInfo.id = "cam";
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position);
    camInfo.textContent = [camera.position, look].map((v) => v.toArray().map((n) => n.toFixed(4)).join(",")).join(" ");
    camInfo.style.display = "none";
    document.body.appendChild(camInfo);
    // texture thủ tục của factory nạp bất đồng bộ: vẽ lặp ~3 s cho kịp có dữ liệu ảnh rồi mới báo sẵn sàng
    let frames = 0, raf = 0;
    const tick = () => {
      renderer.render(scene, camera);
      if (++frames === 180) document.title = "ready";
      else raf = requestAnimationFrame(tick);
    };
    tick();
    stop = () => { cancelAnimationFrame(raf); renderer.dispose(); };
    })();
    return () => stop();
  }, []);
  // ẩn nút "N" của Next dev để ảnh chụp chỉ có mô hình (bộ kiểm tách nền theo màu)
  return <><style>{"nextjs-portal{display:none!important}body{margin:0;overflow:hidden}"}</style><div ref={host} style={{ width: 768, height: 512 }} /></>;
}
