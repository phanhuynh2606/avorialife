// Quầy một cửa của phường: soi đơn và căn cước của hàng xóm rồi đóng dấu Duyệt hoặc Trả lại.
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import type { WardDossier } from "@avoria/contracts";
import { WARD_RESIDENTS } from "@avoria/game-config";
import { npcModelPath } from "@avoria/assets-manifest";
import { useDispose } from "../hooks/use-dispose";
import { Customer, ModelPart, Prop, WorkStage, type Mood } from "./WorkStage";

for (const { npc } of WARD_RESIDENTS) useGLTF.preload(npcModelPath(npc));

export type WardAction = "approve" | "return";
interface WardDeskProps {
  round: string;
  low: boolean;
  dossier: WardDossier;
  /** Con dấu vừa đóng; có thì khoá hai con dấu tới hồ sơ sau. */
  stamped?: WardAction;
  correct?: boolean;
  today: string;
  onStamp(action: WardAction): void;
  onFailed(): void;
}

const VIEW = { target: [0, 1.17, 0], from: [0, 0.62, 1], width: 1.28, distance: 3 } as const;
const COUNTER_Y = 0.92;
const OFFICE = "/models/props/phuong/ward.glb";
const INK = { approve: "#c0392b", return: "#2c5aa0" };
const INK_TEXT = { approve: "ĐÃ DUYỆT", return: "TRẢ LẠI" };

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

function useCanvasTexture(w: number, h: number, draw: Draw, deps: unknown[]) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d")!;
    draw(g, w, h);
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    result.anisotropy = 4;
    return result;
    // draw đổi theo deps
  }, deps);
  useDispose(texture, (map) => map.dispose());
  return texture;
}

const font = (size: number, weight = 600) =>
  `${weight} ${size}px ${getComputedStyle(document.body).fontFamily || "sans-serif"}`;

function field(g: CanvasRenderingContext2D, label: string, value: string, x: number, y: number, size = 50) {
  g.fillStyle = "#7a6a55";
  g.font = font(30, 500);
  g.fillText(label, x, y);
  g.fillStyle = "#2b2118";
  g.font = font(size, 800);
  g.fillText(value, x, y + size + 6, 500);
}

function ink(g: CanvasRenderingContext2D, action: WardAction, x: number, y: number) {
  g.save();
  g.translate(x, y);
  g.rotate(-0.22);
  g.globalAlpha = 0.86;
  g.strokeStyle = g.fillStyle = INK[action];
  g.lineWidth = 9;
  g.strokeRect(-150, -48, 300, 96);
  g.font = font(54, 800);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(INK_TEXT[action], 0, 4, 280);
  g.restore();
}

function paper(g: CanvasRenderingContext2D, w: number, h: number, color: string) {
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "#d8c7a4";
  g.lineWidth = 6;
  g.strokeRect(12, 12, w - 24, h - 24);
}

function FormSheet({ form, purpose, stamped }: { form: WardDossier["form"]; purpose: string; stamped?: WardAction }) {
  const map = useCanvasTexture(560, 700, (g, w, h) => {
    if (!form) {
      g.fillStyle = "#c9b792";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#6d5a3c";
      g.font = font(44, 700);
      g.textAlign = "center";
      g.fillText("Không có đơn", w / 2, h / 2);
    } else {
      paper(g, w, h, "#fffaf0");
      g.fillStyle = "#a33327";
      g.font = font(48, 800);
      g.fillText("ĐƠN ĐỀ NGHỊ", 40, 82);
      field(g, "Việc cần làm", purpose, 40, 140, 42);
      field(g, "Họ tên", form.name, 40, 252);
      field(g, "Năm sinh", String(form.born), 40, 368);
      field(g, "Người làm đơn ký", "", 40, 490);
      g.strokeStyle = "#b9a888";
      g.setLineDash([10, 8]);
      g.lineWidth = 3;
      g.strokeRect(40, 510, 480, 130);
      g.setLineDash([]);
      if (form.signed) {
        g.fillStyle = "#1f3f8f";
        g.font = `italic 700 74px "Segoe Script", "Brush Script MT", cursive`;
        g.fillText(form.name.split(" ").at(-1)!, 90, 600);
      }
    }
    if (stamped) ink(g, stamped, 350, 575);
  }, [form, purpose, stamped]);
  return (
    <mesh>
      <planeGeometry args={[0.52, 0.65]} />
      <meshBasicMaterial map={map} toneMapped={false} />
    </mesh>
  );
}

function IdCard({ card }: { card: WardDossier["card"] }) {
  const [photo, setPhoto] = useState<HTMLImageElement>();
  const face = card?.photo;
  useEffect(() => {
    setPhoto(undefined);
    if (!face) return;
    const img = new Image();
    img.onload = () => setPhoto(img);
    img.src = `/icons/npc/${face}.webp`;
    return () => {
      img.onload = null;
    };
  }, [face]);
  const map = useCanvasTexture(620, 480, (g, w, h) => {
    if (!card) {
      g.fillStyle = "#c9b792";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#6d5a3c";
      g.font = font(44, 700);
      g.textAlign = "center";
      g.fillText("Không có căn cước", w / 2, h / 2);
      return;
    }
    paper(g, w, h, "#dcefe9");
    g.fillStyle = "#1c6b5b";
    g.font = font(46, 800);
    g.fillText("CĂN CƯỚC", 36, 76);
    g.fillStyle = "#ffffff";
    g.fillRect(36, 104, 200, 240);
    if (photo) g.drawImage(photo, 36, 124, 200, 200);
    field(g, "Họ tên", card.name, 262, 136, 40);
    field(g, "Năm sinh", String(card.born), 262, 238);
    field(g, "Có giá trị đến hết năm", String(card.expires), 262, 352);
  }, [card, photo]);
  return (
    <mesh>
      <planeGeometry args={[0.52, 0.4]} />
      <meshBasicMaterial map={map} toneMapped={false} />
    </mesh>
  );
}

/** Con dấu bay lên đơn rồi nhấc ra, để thấy tay mình vừa đóng. */
function StampStroke({ action }: { action: WardAction }) {
  const group = useRef<THREE.Group>(null);
  const time = useRef(0);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    time.current += dt;
    const t = Math.min(1, time.current / 0.42);
    g.position.y = COUNTER_Y + 0.16 + Math.abs(1 - t * 2) * 0.24;
    g.visible = t < 1;
  });
  return (
    <group ref={group} position={[-0.2, COUNTER_Y + 0.4, 0.5]} rotation-x={0.57}>
      <ModelPart src={OFFICE} name={action} />
    </group>
  );
}

function Office({ today }: { today: string }) {
  const sign = useCanvasTexture(1024, 150, (g, w, h) => {
    g.fillStyle = "#a33327";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#ffe9a8";
    g.font = font(72, 800);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("BỘ PHẬN MỘT CỬA", w / 2, h / 2 + 4);
  }, []);
  const calendar = useCanvasTexture(256, 256, (g, w, h) => {
    paper(g, w, h, "#ffffff");
    g.fillStyle = "#c0392b";
    g.fillRect(0, 0, w, 98);
    g.textAlign = "center";
    g.fillStyle = "#fff";
    g.font = font(40, 800);
    g.fillText("HÔM NAY", w / 2, 86);
    g.fillStyle = "#2b2118";
    const [day, month, year] = today.split("/");
    g.font = font(70, 800);
    g.fillText(`${day}/${month}`, w / 2, 164);
    g.font = font(58, 800);
    g.fillText(year!, w / 2, 228);
  }, [today]);
  return (
    <>
      <ModelPart src={OFFICE} name="office" />
      <ModelPart src={OFFICE} name="shade" />
      <mesh position={[0, 1.584, -1.62]}>
        <planeGeometry args={[1.62, 0.238]} />
        <meshBasicMaterial map={sign} toneMapped={false} />
      </mesh>
      <group position={[0.405, COUNTER_Y + 0.13, 0.543]} rotation-x={-0.35}>
        <mesh>
          <planeGeometry args={[0.22, 0.22]} />
          <meshBasicMaterial map={calendar} toneMapped={false} />
        </mesh>
      </group>
    </>
  );
}

export default function WardDesk({ low, round, dossier, stamped, correct, today, onStamp, onFailed }: WardDeskProps) {
  const mood: Mood | undefined = stamped && correct !== undefined ? (correct ? "happy" : "sad") : undefined;
  return (
    <WorkStage view={VIEW as unknown as Parameters<typeof WorkStage>[0]["view"]} background="#f2e2b8" onFailed={onFailed}>
      <Office today={today} />
      {!low && <ModelPart src={OFFICE} name="detail" />}
      <Customer key={round} code={dossier.person} position={[0, 0.12, -0.75]} mood={mood} />
      <group position={[0, COUNTER_Y + 0.05, 0.62]} rotation-x={-1}>
        <group position={[-0.29, 0.335, 0]}>
          <FormSheet form={dossier.form} purpose={dossier.purpose} stamped={stamped} />
        </group>
        <group position={[0.29, 0.46, 0]}>
          <IdCard card={dossier.card} />
        </group>
      </group>
      <Prop position={[-0.2, COUNTER_Y + 0.03, 0.82]} labelAt={[0, -0.03, 0.12]} label="Trả lại" hotkey="1" tone="bad" disabled={!!stamped} onPress={() => onStamp("return")}>
        <ModelPart src={OFFICE} name="return" />
      </Prop>
      <Prop position={[0.2, COUNTER_Y + 0.03, 0.82]} labelAt={[0, -0.03, 0.12]} label="Duyệt" hotkey="2" tone="good" disabled={!!stamped} onPress={() => onStamp("approve")}>
        <ModelPart src={OFFICE} name="approve" />
      </Prop>
      {stamped && <StampStroke key={`stamp-${round}`} action={stamped} />}
    </WorkStage>
  );
}
