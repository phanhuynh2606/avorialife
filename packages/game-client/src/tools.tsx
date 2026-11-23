// Bộ 7 dụng cụ & đạo cụ cầm tay dựng procedural bằng Three.js theo reference sheet (image-tool).
// Không cần file .glb ngoài: dùng chung CanvasTexture + geometry gọn, tương thích WebGPURenderer & WebGL2.
import { useDispose } from "./hooks/use-dispose";
import { useMemo } from "react";
import * as THREE from "three/webgpu";

export const TOOL_IDS = [
  "tool_hoe",
  "tool_watering_can",
  "tool_shovel",
  "item_harvest_basket",
  "item_fertilizer",
  "tool_can_cau",
  "tool_broom",
] as const;

export type ToolId = (typeof TOOL_IDS)[number];

type CanvasPainter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

function makeCanvasTex(size: number, paint: CanvasPainter, srgb = true): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  paint(ctx, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

function createWoodTex() {
  return makeCanvasTex(256, (ctx, w, h) => {
    ctx.fillStyle = "#d9822b";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(130, 58, 12, 0.28)";
    for (let i = 0; i < 28; i++) {
      const x = (i / 28) * w;
      ctx.lineWidth = 2 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      for (let y = 0; y <= h; y += 16) {
        ctx.lineTo(x + Math.sin(y * 0.04 + i) * 5, y);
      }
      ctx.stroke();
    }
  });
}

function createGalvanizedTex() {
  return makeCanvasTex(256, (ctx, w, h) => {
    ctx.fillStyle = "#9aa4b0";
    ctx.fillRect(0, 0, w, h);
    let s = 42;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 180; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = 8 + rnd() * 16;
      const v = Math.floor(135 + rnd() * 45);
      ctx.fillStyle = `rgba(${v},${v + 4},${v + 10},0.45)`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.65, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function createWeaveTex(base: string, dark: string, light: string, step = 32) {
  return makeCanvasTex(256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const even = ((x / step) + (y / step)) % 2 === 0;
        ctx.fillStyle = even ? light : dark;
        ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
        ctx.fillStyle = "rgba(90, 45, 10, 0.25)";
        ctx.fillRect(x, y, step, 2);
        ctx.fillRect(x, y, 2, step);
      }
    }
  });
}

function createBurlapTex() {
  return makeCanvasTex(256, (ctx, w, h) => {
    ctx.fillStyle = "#e3a955";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(140, 82, 22, 0.22)";
    for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 2);
    for (let x = 0; x < w; x += 6) ctx.fillRect(x, 0, 2, h);
  });
}

function createToolAssets() {
  const woodTex = createWoodTex();
  const galvTex = createGalvanizedTex();
  const weaveTex = createWeaveTex("#e6a444", "#c9832a", "#f2ba63", 16);
  const burlapTex = createBurlapTex();

  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.62, metalness: 0.04 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ map: woodTex, color: "#9c6234", roughness: 0.68, metalness: 0.04 });
  const bambooMat = new THREE.MeshStandardMaterial({ color: "#e6a742", roughness: 0.55, metalness: 0.04 });
  const bambooDarkMat = new THREE.MeshStandardMaterial({ color: "#c98324", roughness: 0.6 });
  const ironMat = new THREE.MeshStandardMaterial({ color: "#8e95a3", roughness: 0.48, metalness: 0.28 });
  const steelMat = new THREE.MeshStandardMaterial({ color: "#cfd5df", roughness: 0.38, metalness: 0.35 });
  const galvMat = new THREE.MeshStandardMaterial({ map: galvTex, roughness: 0.48, metalness: 0.25 });
  const brassMat = new THREE.MeshStandardMaterial({ color: "#e5b852", roughness: 0.38, metalness: 0.35 });
  const weaveMat = new THREE.MeshStandardMaterial({ map: weaveTex, roughness: 0.72 });
  const burlapMat = new THREE.MeshStandardMaterial({ map: burlapTex, roughness: 0.85 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: "#e8a848", roughness: 0.8 });
  const redTwineMat = new THREE.MeshStandardMaterial({ color: "#d63b2f", roughness: 0.68 });
  const leafMat = new THREE.MeshStandardMaterial({ color: "#68b836", roughness: 0.55 });
  const strawMat = new THREE.MeshStandardMaterial({ color: "#eab044", roughness: 0.78 });
  const lineMat = new THREE.MeshStandardMaterial({ color: "#f3efe4", roughness: 0.5 });
  const bobberRedMat = new THREE.MeshStandardMaterial({ color: "#d93829", roughness: 0.4 });
  const bobberWhiteMat = new THREE.MeshStandardMaterial({ color: "#f5f3ed", roughness: 0.4 });

  return {
    mats: {
      woodMat, darkWoodMat, bambooMat, bambooDarkMat, ironMat, steelMat, galvMat,
      brassMat, weaveMat, burlapMat, ropeMat, redTwineMat, leafMat, strawMat,
      lineMat, bobberRedMat, bobberWhiteMat,
    },
    textures: [woodTex, galvTex, weaveTex, burlapTex],
  };
}

function buildHoe(m: ReturnType<typeof createToolAssets>["mats"]): THREE.Group {
  const g = new THREE.Group();
  // Cán gỗ tiện tròn bo đáy mượt, chạm Y = 0
  const handlePts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.015, 0.004),
    new THREE.Vector2(0.027, 0.016),
    new THREE.Vector2(0.032, 0.045),
    new THREE.Vector2(0.027, 0.25),
    new THREE.Vector2(0.023, 0.52),
    new THREE.Vector2(0.023, 0.58),
  ];
  const handle = new THREE.Mesh(new THREE.LatheGeometry(handlePts, 20), m.woodMat);
  handle.castShadow = true;
  g.add(handle);

  // Vòng sắt bọc đầu cán + 2 đinh tán
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, 0.065, 18), m.ironMat);
  collar.position.y = 0.59;
  collar.castShadow = true;
  g.add(collar);
  for (const sx of [-1, 1]) {
    const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 10), m.steelMat);
    rivet.position.set(sx * 0.028, 0.59, 0);
    g.add(rivet);
  }

  // Cổ sắt uốn cong cắm sâu vào kẹp lưỡi (tránh hở khe)
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.615, 0),
    new THREE.Vector3(0, 0.675, 0.022),
    new THREE.Vector3(0, 0.672, 0.072),
    new THREE.Vector3(0, 0.612, 0.112),
  ]);
  const neck = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 18, 0.018, 12, false), m.ironMat);
  neck.castShadow = true;
  g.add(neck);

  // Cụm lưỡi cuốc nghiêng vào trong về phía cán (góc âm quanh X)
  const bladeGroup = new THREE.Group();
  bladeGroup.position.set(0, 0.612, 0.112);
  bladeGroup.rotation.x = -0.36;

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.085, -0.13);
  bladeShape.quadraticCurveTo(0, -0.142, 0.085, -0.13);
  bladeShape.quadraticCurveTo(0.088, -0.04, 0.056, 0.005);
  bladeShape.quadraticCurveTo(0, 0.022, -0.056, 0.005);
  bladeShape.quadraticCurveTo(-0.088, -0.04, -0.085, -0.13);

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  bladeGeo.translate(0, 0, -0.007);
  const blade = new THREE.Mesh(bladeGeo, m.ironMat);
  blade.castShadow = true;
  bladeGroup.add(blade);

  // Mép lưỡi mài sáng ôm sát cạnh dưới trong local space của bladeGroup
  const edge = new THREE.Mesh(new THREE.BoxGeometry(0.164, 0.022, 0.021), m.steelMat);
  edge.position.set(0, -0.125, 0);
  bladeGroup.add(edge);

  // Miếng kẹp + đinh tán nối cổ sắt với lưng lưỡi
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.046, 0.028), m.ironMat);
  cap.position.set(0, -0.002, 0);
  bladeGroup.add(cap);
  const capRivet = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 10), m.steelMat);
  capRivet.position.set(0, -0.002, 0.015);
  bladeGroup.add(capRivet);

  g.add(bladeGroup);
  return g;
}

function buildWateringCan(m: ReturnType<typeof createToolAssets>["mats"]): THREE.Group {
  const g = new THREE.Group();
  // Thân bình tôn kẽm rỗng ruột + vành miệng cuộn tròn
  const bodyPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.135, 0),
    new THREE.Vector2(0.14, 0.015),
    new THREE.Vector2(0.132, 0.04),
    new THREE.Vector2(0.108, 0.22),
    new THREE.Vector2(0.115, 0.232),
    new THREE.Vector2(0.102, 0.235),
    new THREE.Vector2(0.098, 0.215),
    new THREE.Vector2(0.118, 0.025),
    new THREE.Vector2(0, 0.025),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(bodyPts, 28), m.galvMat);
  body.castShadow = true;
  g.add(body);

  // Đai gân giữa thân + đinh tán vòng đáy
  const midRing = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.007, 10, 28), m.galvMat);
  midRing.rotation.x = Math.PI / 2;
  midRing.position.y = 0.165;
  g.add(midRing);

  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 8), m.steelMat);
    rivet.position.set(Math.cos(a) * 0.138, 0.022, Math.sin(a) * 0.138);
    g.add(rivet);
  }

  // Vòi tưới hướng +Z + đầu hoa sen đồng
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.038, 0.22, 16), m.galvMat);
  spout.position.set(0, 0.145, 0.165);
  spout.rotation.x = Math.PI / 3.4;
  spout.castShadow = true;
  g.add(spout);

  const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.025, 0.032, 20), m.brassMat);
  rose.position.set(0, 0.215, 0.255);
  rose.rotation.x = Math.PI / 3.4;
  rose.castShadow = true;
  g.add(rose);

  // Lỗ trên mặt vòi hoa sen
  const holeMat = new THREE.MeshStandardMaterial({ color: "#3d2c14", roughness: 0.9 });
  for (let i = 0; i < 7; i++) {
    const r = i === 0 ? 0 : 0.026;
    const a = (i / 6) * Math.PI * 2;
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.006, 8), holeMat);
    hole.position.set(Math.cos(a) * r, 0.224 + Math.sin(a) * r * 0.6, 0.268 + Math.sin(a) * r * 0.8);
    hole.rotation.x = Math.PI / 3.4;
    g.add(hole);
  }

  // Quai xách vòm trên (trái-phải) + 2 đinh tán gắn thành bình
  const topHandleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.115, 0.205, 0),
    new THREE.Vector3(-0.112, 0.345, 0),
    new THREE.Vector3(0, 0.39, 0),
    new THREE.Vector3(0.112, 0.345, 0),
    new THREE.Vector3(0.115, 0.205, 0),
  ]);
  const topHandle = new THREE.Mesh(new THREE.TubeGeometry(topHandleCurve, 22, 0.014, 10, false), m.galvMat);
  topHandle.castShadow = true;
  g.add(topHandle);
  for (const sx of [-1, 1]) {
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 10), m.steelMat);
    pin.position.set(sx * 0.12, 0.205, 0);
    g.add(pin);
  }

  // Tay cầm chữ D phía sau (-Z)
  const rearCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.205, -0.105),
    new THREE.Vector3(0, 0.22, -0.185),
    new THREE.Vector3(0, 0.135, -0.195),
    new THREE.Vector3(0, 0.065, -0.125),
  ]);
  const rearHandle = new THREE.Mesh(new THREE.TubeGeometry(rearCurve, 18, 0.014, 10, false), m.galvMat);
  rearHandle.castShadow = true;
  g.add(rearHandle);

  return g;
}

function buildShovel(m: ReturnType<typeof createToolAssets>["mats"]): THREE.Group {
  const g = new THREE.Group();
  // Lưỡi xẻng bản rộng mũi nhọn chạm Y = 0, vai ngang phía trên
  const scoopShape = new THREE.Shape();
  scoopShape.moveTo(0, 0);
  scoopShape.quadraticCurveTo(0.115, 0.08, 0.105, 0.28);
  scoopShape.lineTo(0.028, 0.295);
  scoopShape.lineTo(-0.028, 0.295);
  scoopShape.lineTo(-0.105, 0.28);
  scoopShape.quadraticCurveTo(-0.115, 0.08, 0, 0);

  const scoopGeo = new THREE.ExtrudeGeometry(scoopShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 16,
  });
  const pos = scoopGeo.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Uốn cong lòng máng để có độ sâu xúc đất
    pos.setZ(i, z + x * x * 3.2 * Math.min(1, y / 0.12));
  }
  scoopGeo.computeVertexNormals();
  const scoop = new THREE.Mesh(scoopGeo, m.steelMat);
  scoop.castShadow = true;
  g.add(scoop);

  // Sống gân giữa + cổ khâu sắt ôm cán + đinh tán
  const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.005, 0.19, 10), m.ironMat);
  rib.position.set(0, 0.20, 0.01);
  g.add(rib);

  const botCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.021, 0.085, 16), m.ironMat);
  botCollar.position.set(0, 0.33, 0.012);
  botCollar.castShadow = true;
  g.add(botCollar);

  const botRivet = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 8), m.steelMat);
  botRivet.position.set(0, 0.345, 0.036);
  g.add(botRivet);

  // Cán gỗ dài
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.42, 16), m.woodMat);
  shaft.position.set(0, 0.58, 0.012);
  shaft.castShadow = true;
  g.add(shaft);

  // Cổ nối tay cầm chữ D phía trên
  const topCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.022, 0.06, 16), m.ironMat);
  topCollar.position.set(0, 0.80, 0.012);
  topCollar.castShadow = true;
  g.add(topCollar);

  const topRivet = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 8), m.steelMat);
  topRivet.position.set(0, 0.805, 0.035);
  g.add(topRivet);

  for (const sx of [-1, 1]) {
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.82, 0.012),
      new THREE.Vector3(sx * 0.055, 0.86, 0.012),
      new THREE.Vector3(sx * 0.062, 0.925, 0.012),
      new THREE.Vector3(sx * 0.048, 0.93, 0.012),
    ]);
    const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 12, 0.011, 10, false), m.ironMat);
    arm.castShadow = true;
    g.add(arm);
  }

  // Thanh nắm gỗ ngang trên chữ D
  const dGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.098, 16), m.woodMat);
  dGrip.rotation.z = Math.PI / 2;
  dGrip.position.set(0, 0.93, 0.012);
  dGrip.castShadow = true;
  g.add(dGrip);

  return g;
}

function buildBasket(m: ReturnType<typeof createToolAssets>["mats"]): THREE.Group {
  const g = new THREE.Group();
  // Thân giỏ rỗng lòng, đáy tròn chạm Y = 0
  const basketPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.11, 0),
    new THREE.Vector2(0.118, 0.018),
    new THREE.Vector2(0.11, 0.028),
    new THREE.Vector2(0.165, 0.11),
    new THREE.Vector2(0.185, 0.195),
    new THREE.Vector2(0.195, 0.215),
    new THREE.Vector2(0.175, 0.228),
    new THREE.Vector2(0.158, 0.205),
    new THREE.Vector2(0.142, 0.11),
    new THREE.Vector2(0.095, 0.025),
    new THREE.Vector2(0, 0.025),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(basketPts, 28), m.weaveMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Vành miệng tre tròn + dây nẹp quanh vành
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.178, 0.016, 12, 28), m.bambooMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.216;
  g.add(rim);

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.004, 6, 12), m.bambooDarkMat);
    strap.position.set(Math.cos(a) * 0.178, 0.216, Math.sin(a) * 0.178);
    strap.rotation.y = -a;
    g.add(strap);
  }

  // Quai xách vòm cong
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.176, 0.215, 0),
    new THREE.Vector3(-0.17, 0.365, 0),
    new THREE.Vector3(0, 0.425, 0),
    new THREE.Vector3(0.17, 0.365, 0),
    new THREE.Vector3(0.176, 0.215, 0),
  ]);
  const handle = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 24, 0.016, 10, false), m.bambooMat);
  handle.castShadow = true;
  g.add(handle);

  const gripWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.055, 12), m.bambooDarkMat);
  gripWrap.position.y = 0.424;
  gripWrap.rotation.z = Math.PI / 2;
  g.add(gripWrap);

  return g;
}

function buildFertilizer(m: ReturnType<typeof createToolAssets>["mats"]): THREE.Group {
  const g = new THREE.Group();
  // Thân bao tải phình tròn + cổ thắt + miệng xòe nhún
  const sackPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.14, 0.005),
    new THREE.Vector2(0.175, 0.06),
    new THREE.Vector2(0.168, 0.16),
    new THREE.Vector2(0.115, 0.25),
    new THREE.Vector2(0.072, 0.295),
    new THREE.Vector2(0.115, 0.365),
    new THREE.Vector2(0.095, 0.375),
    new THREE.Vector2(0.055, 0.305),
    new THREE.Vector2(0, 0.295),
  ];
  const sackGeo = new THREE.LatheGeometry(sackPts, 28);
  // Tạo nếp nhăn tự nhiên ở miệng bao & 2 góc đáy
  const pos = sackGeo.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    if (y > 0.29) {
      const k = 1 + Math.sin(a * 6) * 0.14;
      pos.setX(i, x * k);
      pos.setZ(i, z * k);
    } else if (y < 0.12) {
      // Hơi dẹt theo chiều trước-sau (Z)
      pos.setZ(i, z * 0.72);
    }
  }
  sackGeo.computeVertexNormals();
  const sack = new THREE.Mesh(sackGeo, m.burlapMat);
  sack.castShadow = true;
  g.add(sack);

  // 2 tai góc đáy bao
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.06, 12), m.burlapMat);
    ear.position.set(sx * 0.165, 0.025, 0);
    ear.rotation.z = -sx * 1.15;
    g.add(ear);
  }

  // Dây thừng buộc cổ bao + 2 đầu dây rủ
  const tie = new THREE.Mesh(new THREE.TorusGeometry(0.076, 0.012, 10, 24), m.ropeMat);
  tie.rotation.x = Math.PI / 2;
  tie.position.y = 0.295;
  g.add(tie);

  for (const [dx, rz] of [[-0.02, -0.25], [0.025, 0.32]] as const) {
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.085, 8), m.ropeMat);
    tail.position.set(0.035 + dx, 0.245, 0.072);
    tail.rotation.z = rz;
    tail.rotation.x = -0.25;
    g.add(tail);
  }

  // Biểu tượng 3 lá xanh ở mặt trước (+Z)
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.024, 0.025, 0, 0.065);
  leafShape.quadraticCurveTo(-0.024, 0.025, 0, 0);
  const leafGeo = new THREE.ExtrudeGeometry(leafShape, { depth: 0.005, bevelEnabled: false });

  for (const [lx, ly, rz, sc] of [
    [-0.01, 0.10, 0.6, 0.9],
    [0.01, 0.10, -0.6, 0.95],
    [0, 0.145, 0.1, 0.65],
  ] as const) {
    const lf = new THREE.Mesh(leafGeo, m.leafMat);
    lf.position.set(lx, ly, 0.145);
    lf.rotation.z = rz;
    lf.rotation.x = -0.18;
    lf.scale.setScalar(sc);
    g.add(lf);
  }

  return g;
}

function buildFishingRod(m: ReturnType<typeof createToolAssets>["mats"]): THREE.Group {
  const g = new THREE.Group();
  // Tay cầm gỗ đáy Y = 0
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.16, 14), m.darkWoodMat);
  grip.position.y = 0.08;
  grip.castShadow = true;
  g.add(grip);

  // Thân cần tre uốn cong thanh thoát
  const rodCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.16, 0),
    new THREE.Vector3(0, 0.42, 0.01),
    new THREE.Vector3(0, 0.68, 0.055),
    new THREE.Vector3(0, 0.88, 0.145),
    new THREE.Vector3(0, 0.99, 0.255),
  ]);
  const rod = new THREE.Mesh(new THREE.TubeGeometry(rodCurve, 28, 0.013, 10, false), m.bambooMat);
  rod.castShadow = true;
  g.add(rod);

  // Đốt tre dọc thân cần
  for (const t of [0.22, 0.45, 0.68, 0.88]) {
    const p = rodCurve.getPoint(t);
    const tangent = rodCurve.getTangent(t);
    const node = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.004, 6, 12), m.bambooDarkMat);
    node.position.copy(p);
    node.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent);
    g.add(node);
  }

  // Cuộn máy câu gỗ + tay quay bên hông
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.036, 18), m.darkWoodMat);
  reel.rotation.z = Math.PI / 2;
  reel.position.set(0.02, 0.24, 0.035);
  reel.castShadow = true;
  g.add(reel);

  const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.024, 16), m.lineMat);
  spool.rotation.z = Math.PI / 2;
  spool.position.set(0.02, 0.24, 0.035);
  g.add(spool);

  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.038, 10), m.darkWoodMat);
  knob.rotation.z = Math.PI / 2;
  knob.position.set(0.065, 0.225, 0.055);
  g.add(knob);

  // Dây cước + phao đỏ-trắng + lưỡi câu rủ xuống từ đầu cần
  const tip = rodCurve.getPoint(1);
  const lineLen = 0.48;
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, lineLen, 6), m.lineMat);
  line.position.set(tip.x, tip.y - lineLen / 2, tip.z);
  g.add(line);

  const bobberY = tip.y - 0.36;
  const bobTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.024, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    m.bobberRedMat,
  );
  bobTop.position.set(tip.x, bobberY, tip.z);
  g.add(bobTop);

  const bobBot = new THREE.Mesh(
    new THREE.SphereGeometry(0.024, 14, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    m.bobberWhiteMat,
  );
  bobBot.position.set(tip.x, bobberY, tip.z);
  g.add(bobBot);

  const hookCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(tip.x, tip.y - lineLen, tip.z),
    new THREE.Vector3(tip.x, tip.y - lineLen - 0.03, tip.z),
    new THREE.Vector3(tip.x, tip.y - lineLen - 0.035, tip.z + 0.018),
    new THREE.Vector3(tip.x, tip.y - lineLen - 0.015, tip.z + 0.022),
  ]);
  const hook = new THREE.Mesh(new THREE.TubeGeometry(hookCurve, 12, 0.004, 8, false), m.steelMat);
  g.add(hook);

  return g;
}

function buildBroom(m: ReturnType<typeof createToolAssets>["mats"]): THREE.Group {
  const g = new THREE.Group();
  // Bó rơm xòe chạm Y = 0
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.135, 0.34, 16), m.strawMat);
  core.position.y = 0.175;
  core.scale.z = 0.65;
  core.castShadow = true;
  g.add(core);

  // Các tép rơm nổi bên ngoài tạo dáng xòe tự nhiên
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.33, 0.016), m.strawMat);
    strip.position.set(Math.cos(a) * 0.075, 0.165, Math.sin(a) * 0.048);
    strip.rotation.z = -Math.cos(a) * 0.24;
    strip.rotation.x = Math.sin(a) * 0.16;
    strip.castShadow = true;
    g.add(strip);
  }

  // Dây buộc đỏ quanh cổ chổi
  for (const [ry, rx, rz] of [
    [0.275, 0, 0],
    [0.34, 0.12, 0.25],
    [0.37, -0.12, -0.25],
    [0.40, 0.1, 0.2],
  ] as const) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.009, 8, 18), m.redTwineMat);
    ring.rotation.set(Math.PI / 2 + rx, 0, rz);
    ring.position.y = ry;
    g.add(ring);
  }

  // Cán tre có 3 đốt nổi
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.021, 0.56, 14), m.bambooMat);
  handle.position.y = 0.62;
  handle.castShadow = true;
  g.add(handle);

  for (const ny of [0.54, 0.69, 0.83]) {
    const node = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.004, 6, 14), m.bambooDarkMat);
    node.rotation.x = Math.PI / 2;
    node.position.y = ny;
    g.add(node);
  }

  return g;
}

const BUILDERS: Record<ToolId, (m: ReturnType<typeof createToolAssets>["mats"]) => THREE.Group> = {
  tool_hoe: buildHoe,
  tool_watering_can: buildWateringCan,
  tool_shovel: buildShovel,
  item_harvest_basket: buildBasket,
  item_fertilizer: buildFertilizer,
  tool_can_cau: buildFishingRod,
  tool_broom: buildBroom,
};

/** Tạo Three.js Group cho 1 dụng cụ/đạo cụ theo mã (`ToolId`), đáy chạm Y = 0. */
export function buildToolGroup(id: ToolId) {
  const assets = createToolAssets();
  const group = BUILDERS[id](assets.mats);
  return { group, textures: assets.textures, mats: Object.values(assets.mats) };
}

/**
 * Hiển thị 1 dụng cụ/đạo cụ procedural theo mã (`ToolId`), đáy chạm Y = 0.
 * Dùng được cả khi gắn vào tay nhân vật lẫn bày trên sạp/phòng thử đồ.
 */
export function ToolProp({
  id,
  scale = 1,
  position,
  rotation,
}: {
  id: ToolId;
  scale?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
}) {
  const { group, textures, mats } = useMemo(() => buildToolGroup(id), [id]);

  useDispose(textures, () => {
      textures.forEach((t) => t.dispose());
      mats.forEach((m) => m.dispose());
    });

  return <primitive object={group} scale={scale} position={position} rotation={rotation} />;
}
