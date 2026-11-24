// Phông nền Phố Avoria low-poly bao sát quanh bàn Tỷ Phú 3D: sân gạch, đường nhựa vạch trắng, kênh nước có cầu
// và thuyền, dãy nhà ống / nhà Pháp vàng / Khuê Văn Các / Chợ Hoa Sữa / Tháp Rùa, cây tán và cây cọ.
// Toàn bộ procedural, mặt tiền dùng chung 1 texture cửa sổ làm emissiveMap để sáng đèn ban đêm.
import * as THREE from "three";

/** [vật liệu, emissiveIntensity ban ngày, ban đêm] — theme chỉ đổi số, không thêm/bớt mesh. */
export type NightEntry = [THREE.MeshStandardMaterial, number, number];

function windowTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, 64, 128);
  // Cửa sổ sáng/tắt theo seed cố định để không đổi giữa các lần dựng
  let s = 7;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let y = 8; y < 128; y += 20) for (let x = 8; x < 64; x += 18) {
    g.fillStyle = rnd() > 0.35 ? "#ffd68a" : "#1a1a1a";
    g.fillRect(x, y, 10, 12);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const ROAD_Y = -0.39;

/** `full = false` (mức Thấp) ẩn lớp nhà/cây ở xa, giữ sân, đường và dãy nhà sát đường. */
export function buildCity(full = true) {
  const group = new THREE.Group();
  const farGroup = new THREE.Group();
  farGroup.visible = full;
  group.add(farGroup);
  const night: NightEntry[] = [];
  const win = windowTexture();
  const std = (color: string, p: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true, ...p });
  const lit = (color: string, nightI = 1.1) => {
    const m = std(color, { emissive: "#ffcf80", emissiveMap: win, emissiveIntensity: 0 });
    night.push([m, 0, nightI]);
    return m;
  };
  const mk = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, ry = 0, shadow = true) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // ── Nền: đảo cỏ, sân gạch kem quanh đế bàn ──
  mk(group, new THREE.CylinderGeometry(30, 27, 2.2, 56, 1), std("#7cc47a"), 0, -1.6, 0, 0, false);
  mk(group, new THREE.BoxGeometry(17, 0.1, 17), std("#efe6d6", { flatShading: false }), 0, -0.47, 0, 0, false);

  // ── Đường nhựa vòng quanh sân + vạch trắng đứt quãng, 3 tuyến tỏa ra ngoài ──
  const asphalt = std("#5b6170", { roughness: 0.95 });
  const paint = std("#f4f1e8");
  const roadGeo = new THREE.BoxGeometry(21, 0.06, 1.6);
  const dashGeo = new THREE.BoxGeometry(0.8, 0.065, 0.08);
  for (let side = 0; side < 4; side++) {
    const ry = (side * Math.PI) / 2;
    const dir = new THREE.Vector3(0, 0, 9.7).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    mk(group, roadGeo, asphalt, dir.x, ROAD_Y, dir.z, ry, false);
    for (let k = -4; k <= 4; k++) {
      const p = new THREE.Vector3(k * 2.2, 0, 9.7).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
      mk(group, dashGeo, paint, p.x, ROAD_Y + 0.003, p.z, ry, false);
    }
  }
  // Tuyến tỏa ra: trước (+z), sau (-z), phải (+x, băng qua cầu)
  const spokeGeo = new THREE.BoxGeometry(2.2, 0.06, 30);
  for (const ry of [0, Math.PI, Math.PI / 2]) {
    const c = new THREE.Vector3(0, 0, 10.5 + 15).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    const road = mk(group, spokeGeo, asphalt, c.x, ROAD_Y - 0.004, c.z, ry, false);
    // Đường vươn ra mép đảo thì cắt bớt phần thò ra ngoài
    road.scale.z = 0.62;
    road.position.multiplyScalar((10.5 + 9.3) / (10.5 + 15));
    for (let k = 0; k < 7; k++) {
      const p = new THREE.Vector3(0, 0, 11.8 + k * 2.4).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
      mk(group, dashGeo, paint, p.x, ROAD_Y + 0.003, p.z, ry + Math.PI / 2, false);
    }
  }

  // ── Kênh nước bên phải (x = 17.2): mặt nước, 2 bờ kè, cầu đỏ/trắng, thuyền trôi, Tháp Rùa trên gò ──
  const water = mk(group, new THREE.BoxGeometry(4.2, 0.05, 36), std("#4aa8d8", { roughness: 0.25, metalness: 0.1, flatShading: false }), 17.2, -0.5, 0, 0, false);
  const quay = std("#c9c2b2");
  for (const dx of [-2.35, 2.35]) mk(group, new THREE.BoxGeometry(0.5, 0.35, 36), quay, 17.2 + dx, -0.38, 0);
  const red = std("#d63a2f"), white = std("#f7f3ea");
  for (let k = 0; k <= 10; k++) {
    const t = k / 10;
    const y = -0.3 + Math.sin(t * Math.PI) * 0.7;
    mk(group, new THREE.BoxGeometry(0.5, 0.12, 2.4), red, 14.7 + t * 5, y, 0, 0);
    if (k % 2 === 0) for (const dz of [-1.15, 1.15]) mk(group, new THREE.BoxGeometry(0.08, 0.35, 0.08), white, 14.7 + t * 5, y + 0.22, dz);
  }
  for (const dz of [-1.15, 1.15]) {
    const rail = mk(group, new THREE.TorusGeometry(2.6, 0.05, 6, 24, Math.PI), white, 17.2, -0.1, dz);
    rail.scale.y = 0.32;
  }
  const boat = new THREE.Group();
  mk(boat, new THREE.BoxGeometry(0.7, 0.22, 1.6), std("#8a5a30"), 0, 0, 0);
  mk(boat, new THREE.ConeGeometry(0.35, 0.3, 4), std("#f1d48a"), 0, 0.25, 0.1, Math.PI / 4);
  boat.position.set(17.2, -0.38, -8);
  group.add(boat);
  // Tháp Rùa trên gò giữa kênh
  mk(group, new THREE.CylinderGeometry(1.1, 1.3, 0.3, 12), std("#7a9a55"), 17.2, -0.4, -10);
  const stone = std("#d8cdb4");
  [[1, 0.6], [0.8, 0.5], [0.6, 0.4]].forEach(([w, h], k) => mk(group, new THREE.BoxGeometry(w!, h!, w!), stone, 17.2, -0.05 + k * 0.5, -10));
  mk(group, new THREE.ConeGeometry(0.45, 0.45, 4), std("#8a3b2a"), 17.2, 1.3, -10, Math.PI / 4);

  // ── Kiến trúc biểu tượng Hà Nội (gọn thoáng, không dùng mái lăng trụ 3 cạnh dễ lộn ngược) ──
  const tileRoof = std("#9c3d2a"), darkWood = std("#4a2f22"), creamTrim = std("#f5ecd6");
  /** Nhà Pháp vàng cửa chớp xanh, mái ngói 4 mái, gờ trắng. */
  const french = (p: THREE.Object3D, x: number, z: number, ry: number) => {
    const g = new THREE.Group();
    mk(g, new THREE.BoxGeometry(2.6, 2.2, 2), lit("#f2c94c", 1.2), 0, 1.1, 0);
    mk(g, new THREE.BoxGeometry(2.8, 0.12, 2.2), creamTrim, 0, 2.25, 0);
    mk(g, new THREE.BoxGeometry(2.8, 0.1, 2.2), creamTrim, 0, 1.1, 0);
    mk(g, new THREE.ConeGeometry(1.95, 0.9, 4), tileRoof, 0, 2.75, 0, Math.PI / 4).scale.set(1, 1, 0.78);
    const shutter = std("#2f8f5a");
    for (const fy of [0.55, 1.65]) for (const fx of [-0.8, 0, 0.8]) {
      mk(g, new THREE.BoxGeometry(0.42, 0.6, 0.05), shutter, fx, fy, 1.02);
      mk(g, new THREE.BoxGeometry(0.5, 0.06, 0.12), creamTrim, fx, fy - 0.34, 1.04);
    }
    g.position.set(x, -0.42, z);
    g.rotation.y = ry;
    p.add(g);
  };
  /** Khuê Văn Các: bệ gạch 4 cổng vòm, gác đỏ, 2 tầng mái cong, cửa sổ tròn. */
  const khueVanCac = (p: THREE.Object3D, x: number, z: number, ry: number) => {
    const g = new THREE.Group();
    mk(g, new THREE.BoxGeometry(2.4, 1.3, 2.4), std("#c9a77c"), 0, 0.65, 0);
    for (let k = 0; k < 4; k++) mk(g, new THREE.BoxGeometry(0.6, 0.8, 2.5), darkWood, 0, 0.4, 0, (k * Math.PI) / 2).scale.set(1, 1, k % 2 ? 1 : 0.99);
    mk(g, new THREE.BoxGeometry(2.8, 0.1, 2.8), creamTrim, 0, 1.35, 0);
    for (const [cx, cz] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) mk(g, new THREE.CylinderGeometry(0.07, 0.07, 1, 6), std("#a33a2a"), cx!, 1.9, cz!);
    mk(g, new THREE.BoxGeometry(1.4, 0.9, 1.4), std("#a33a2a"), 0, 1.85, 0);
    const kvc = std("#ffe9a8", { emissive: "#ffd27a", emissiveIntensity: 0 });
    night.push([kvc, 0, 1.4]);
    mk(g, new THREE.CircleGeometry(0.28, 16), kvc, 0, 1.9, 0.71);
    mk(g, new THREE.ConeGeometry(1.7, 0.5, 4), std("#3d2a22"), 0, 2.45, 0, Math.PI / 4);
    mk(g, new THREE.ConeGeometry(1.2, 0.5, 4), std("#3d2a22"), 0, 2.85, 0, Math.PI / 4);
    mk(g, new THREE.SphereGeometry(0.1, 8, 6), std("#e8b23a"), 0, 3.15, 0);
    g.position.set(x, -0.42, z);
    g.rotation.y = ry;
    p.add(g);
  };
  /** Chợ Hoa Sữa: nhà lồng dài, hàng cột, mái ngói 4 mái 2 tầng, sạp hoa phía trước. */
  const market = (p: THREE.Object3D, x: number, z: number, ry: number) => {
    const g = new THREE.Group();
    mk(g, new THREE.BoxGeometry(4.8, 0.15, 2.6), std("#d9cfbd"), 0, 0.08, 0);
    for (let k = -2; k <= 2; k++) for (const cz of [-1.1, 1.1]) mk(g, new THREE.CylinderGeometry(0.08, 0.08, 1.35, 6), creamTrim, k * 1.1, 0.78, cz);
    mk(g, new THREE.BoxGeometry(4.4, 1.15, 1.6), lit("#efe3c8"), 0, 0.72, 0);
    mk(g, new THREE.ConeGeometry(3.4, 0.85, 4), std("#b5432f"), 0, 1.72, 0, Math.PI / 4).scale.set(1, 1, 0.52);
    mk(g, new THREE.ConeGeometry(1.9, 0.65, 4), std("#b5432f"), 0, 2.35, 0, Math.PI / 4).scale.set(1, 1, 0.52);
    const flowers = ["#f06a8a", "#ffd34d", "#f5f5f5", "#b06aff"].map((c) => std(c));
    for (let k = 0; k < 6; k++) {
      mk(g, new THREE.BoxGeometry(0.5, 0.25, 0.5), darkWood, -1.75 + k * 0.7, 0.12, 1.6);
      mk(g, new THREE.IcosahedronGeometry(0.2, 0), flowers[k % 4]!, -1.75 + k * 0.7, 0.38, 1.6);
    }
    g.position.set(x, -0.42, z);
    g.rotation.y = ry;
    p.add(g);
  };
  /** Chùa/đình nhỏ 3 tầng mái. */
  const pagoda = (p: THREE.Object3D, x: number, z: number) => {
    const g = new THREE.Group();
    [1.6, 1.2, 0.85].forEach((w, k) => {
      mk(g, new THREE.BoxGeometry(w * 0.7, 0.7, w * 0.7), std("#e8d8b0"), 0, 0.35 + k * 0.85, 0);
      mk(g, new THREE.ConeGeometry(w * 0.75, 0.35, 4), std("#5a2e22"), 0, 0.85 + k * 0.85, 0, Math.PI / 4);
    });
    g.position.set(x, -0.42, z);
    p.add(g);
  };

  // Đặt ít công trình biểu tượng, cách thoáng nhau để không che bàn và không đâm vào cây
  let seed = 3;
  const r = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  french(group, -4.4, -12.8, 0);
  french(group, 4.4, -12.8, 0);
  khueVanCac(group, -12.8, -4.8, Math.PI / 2);
  market(group, -13.0, 4.4, Math.PI / 2);
  pagoda(group, 7.6, 12.8);
  // 2 nhà Pháp xa bên kia kênh (chỉ hiện ở mức Vừa/Cao)
  french(farGroup, 22.0, -5.5, -Math.PI / 2);
  french(farGroup, 22.0, 5.5, -Math.PI / 2);

  // ── Cây: đặt ở 4 góc giao lộ và rải thoáng xa bàn, tránh đụng công trình ──
  const spots: [number, number, number][] = [
    [-11.4, -11.4, 0], [11.4, -11.4, 1], [-11.4, 11.4, 1], [11.4, 11.4, 0],
    [-8.5, -12.0, 0], [8.5, -12.0, 0], [-8.5, 12.0, 1], [-3.8, 12.0, 0],
    [12.0, -6.5, 1], [12.0, 6.5, 1],
  ];
  for (let k = 0; k < 18; k++) {
    const a = r() * Math.PI * 2, d = 19 + r() * 8;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (Math.abs(x - 17.2) > 3.5 && Math.hypot(x - 22, z + 5.5) > 3.5 && Math.hypot(x - 22, z - 5.5) > 3.5) {
      spots.push([x, z, k % 3 ? 0 : 1]);
    }
  }
  const trunkGeo = new THREE.CylinderGeometry(0.08, 0.12, 1, 6);
  const crownGeo = new THREE.IcosahedronGeometry(0.6, 0);
  const frondGeo = new THREE.ConeGeometry(0.16, 0.9, 4);
  frondGeo.translate(0, 0.45, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, std("#6b4a2a"), spots.length);
  const crowns = new THREE.InstancedMesh(crownGeo, std("#3f9a45"), spots.length);
  const fronds = new THREE.InstancedMesh(frondGeo, std("#4caf50"), spots.length * 6);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  let nc = 0, nf = 0;
  spots.forEach(([x, z, palm], k) => {
    const h = palm ? 1.6 : 0.8;
    m4.compose(new THREE.Vector3(x, -0.42 + h / 2, z), q, new THREE.Vector3(1, h, 1));
    trunks.setMatrixAt(k, m4);
    if (palm) {
      for (let f = 0; f < 6; f++) {
        q.setFromEuler(new THREE.Euler(1.1, (f / 6) * Math.PI * 2, 0, "YXZ"));
        m4.compose(new THREE.Vector3(x, -0.42 + h, z), q, one);
        fronds.setMatrixAt(nf++, m4);
      }
      q.identity();
    } else {
      const s = 0.85 + r() * 0.5;
      m4.compose(new THREE.Vector3(x, -0.42 + h + 0.35 * s, z), q, new THREE.Vector3(s, s, s));
      crowns.setMatrixAt(nc++, m4);
    }
  });
  crowns.count = nc;
  fronds.count = nf;
  for (const im of [trunks, crowns, fronds]) {
    im.castShadow = true;
    group.add(im);
  }

  // Đèn đường dọc đường vòng (sáng ban đêm)
  const bulb = std("#fff1c0", { emissive: "#ffcf7a", emissiveIntensity: 0 });
  night.push([bulb, 0, 2]);
  const pole = std("#3a3f4a");
  for (let side = 0; side < 4; side++) for (const t of [-6, 6]) {
    const p = new THREE.Vector3(t, 0, 10.75).applyAxisAngle(new THREE.Vector3(0, 1, 0), (side * Math.PI) / 2);
    mk(group, new THREE.CylinderGeometry(0.04, 0.05, 1.4, 6), pole, p.x, 0.28, p.z);
    mk(group, new THREE.SphereGeometry(0.12, 8, 6), bulb, p.x, 1.02, p.z, 0, false);
  }

  return {
    group,
    night,
    // Mặt nước gợn nhẹ, thuyền trôi dọc kênh rồi quay lại
    tick(el: number) {
      water.position.y = -0.5 + Math.sin(el / 900) * 0.015;
      boat.position.z = -8 + ((el / 400) % 24);
      boat.position.y = -0.38 + Math.sin(el / 300) * 0.03;
    },
  };
}
