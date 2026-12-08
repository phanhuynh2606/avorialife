"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  ACESFilmicToneMapping,
  WebGPURenderer,
  type PerspectiveCamera,
} from "three/webgpu";
import { createGameBridge, DrivingGround } from "@avoria/game-client";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  DRIVING_STAGE_NAMES,
  DRIVING_GROUND,
  DRIVING_YARDS,
  type DrivingCourse,
} from "@avoria/game-config";

const COURSES = DEFAULT_GAMEPLAY_CONFIG.shipper.drivingExam.courses;

export default function DrivingGroundLab() {
  const [query, setQuery] = useState<URLSearchParams>();
  const [fade, setFade] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const readLocation = () => setQuery(new URLSearchParams(location.search));
    readLocation();
    addEventListener("popstate", readLocation);
    return () => {
      removeEventListener("popstate", readLocation);
      clearTimeout(timer.current);
    };
  }, []);
  if (!query) return null;
  const license = query.get("license") === "B" ? "B" : "A1";
  const course = COURSES[license];
  const selected = Number(query.get("stage")) || 0;
  const stage = selected > 0 ? course.stages?.[selected - 1] : undefined;
  const view = query.get("view") ?? "overview";
  const previewDoor = query.has("door");
  const lobby =
    view === "reception" ||
    view === "gate" ||
    view === "lobby-driver" ||
    view === "theory";
  const switchRoom = () => {
    if (fade) return;
    const next = new URLSearchParams(query);
    next.set("view", lobby ? "driver" : "lobby-driver");
    setFade(
      lobby ? `Đang vào ${DRIVING_YARDS[license].name}…` : "Đang về sảnh…",
    );
    timer.current = setTimeout(() => {
      setQuery(next);
      timer.current = setTimeout(() => setFade(""), 650);
    }, 240);
  };
  const title = stage
    ? DRIVING_STAGE_NAMES[stage.kind]
    : "Bãi sát hạch Hoa Sữa";
  return (
    <main style={{ height: "100dvh", background: "#8da79e" }}>
      <Canvas
        key={`${query.get("gpu") ?? "webgl"}:${query.get("low") ?? "normal"}`}
        dpr={1}
        camera={{ fov: 48, near: 0.1, far: 300 }}
        gl={async ({ canvas }) => {
          const renderer = new WebGPURenderer({
            canvas: canvas as HTMLCanvasElement,
            antialias: true,
            forceWebGL: query.get("gpu") !== "1",
          });
          await renderer.init();
          renderer.toneMapping = ACESFilmicToneMapping;
          return renderer;
        }}
      >
        <Preview
          course={course}
          checkpoint={stage?.at ?? 0}
          view={view}
          lowDetail={query.get("low") === "1"}
        />
      </Canvas>
      <output
        id="driving-lab-stats"
        data-query={query.toString()}
        style={{
          position: "fixed",
          top: 18,
          left: 18,
          padding: "10px 16px",
          background: "#263534",
          color: "#fff4d7",
          borderRadius: 6,
        }}
      >
        {title}
        {stage && ` · ${license} · Bài ${selected}`}
      </output>
      {previewDoor && (
        <>
          <button
            className="gpn-btn"
            style={{ position: "fixed", bottom: 24, right: 24 }}
            onClick={switchRoom}
          >
            {lobby ? `Xem lối ra sân ${license}` : "Về sảnh"}
          </button>
          <div
            className={`scene-fade${fade ? " is-on" : ""}`}
            aria-hidden={!fade}
          >
            <span>{fade}</span>
          </div>
        </>
      )}
    </main>
  );
}

interface PreviewProps {
  course: DrivingCourse;
  checkpoint: number;
  view: string;
  lowDetail: boolean;
}

function Preview({ course, checkpoint, view, lowDetail }: PreviewProps) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const bridge = useMemo(createGameBridge, []);
  useEffect(() => {
    bridge.send({ type: "drivingCourse", course, checkpoint });
  }, [bridge, course, checkpoint]);
  useEffect(() => {
    const point = course.checkpoints[checkpoint]!;
    const next = course.checkpoints[checkpoint + 1];
    const previous = course.checkpoints[checkpoint - 1];
    const dx = next ? next.x - point.x : point.x - previous!.x;
    const dz = next ? next.y - point.y : point.y - previous!.y;
    const length = Math.hypot(dx, dz);
    const fx = dx / length;
    const fz = dz / length;
    camera.fov = view === "theory" ? 62 : 48;
    camera.updateProjectionMatrix();
    if (view === "gate") {
      camera.position.set(162, 2.7, 149.5);
      camera.lookAt(162, 2.25, 129);
    } else if (view === "reception") {
      camera.position.set(162, 59, 125.51);
      camera.lookAt(162, 0, 125.5);
    } else if (view === "lobby-driver") {
      camera.position.set(161.5, 1.65, 131.2);
      camera.lookAt(156.8, 1.55, 124);
    } else if (view === "theory") {
      camera.position.set(153, 1.65, 125.25);
      camera.lookAt(153, 1.72, 118.7);
    } else if (view === "stage" && !next && course.stages?.length === 11) {
      camera.position.set(182, 31, 114);
      camera.lookAt(195, 0, 93);
    } else if (view === "stage") {
      camera.position.set(
        point.x - 10 * fx - 9 * fz,
        14,
        point.y - 10 * fz + 9 * fx,
      );
      camera.lookAt(point.x + 4 * fx, 0, point.y + 4 * fz);
    } else if (view === "driver") {
      camera.position.set(point.x - 3.4 * fx, 1.55, point.y - 3.4 * fz);
      camera.lookAt(point.x + 13 * fx, 0.7, point.y + 13 * fz);
    } else if (view === "course") {
      const xs = course.checkpoints.map(({ x }) => x);
      const zs = course.checkpoints.map(({ y }) => y);
      const x0 = Math.min(...xs),
        x1 = Math.max(...xs);
      const z0 = Math.min(...zs),
        z1 = Math.max(...zs);
      const centerX = (x0 + x1) / 2;
      const centerZ = (z0 + z1) / 2;
      const height = 15 + 1.28 * Math.max((x1 - x0) / 1.3, z1 - z0);
      camera.position.set(centerX, height, centerZ + 0.01);
      camera.lookAt(centerX, 0, centerZ);
    } else {
      camera.position.set(point.x + 14, 58, point.y + 28);
      camera.lookAt(point.x + 14, 0, point.y - 16);
    }
  }, [camera, course, checkpoint, view]);
  useFrame(({ gl, scene, camera: currentCamera }) => {
    gl.render(scene, currentCamera);
    const output = document.getElementById("driving-lab-stats");
    if (!output) return;
    const render = gl.info.render;
    output.dataset.draws = String(
      "drawCalls" in render ? render.drawCalls : render.calls,
    );
    output.dataset.triangles = String(render.triangles);
    const backend = "backend" in gl ? gl.backend : null;
    output.dataset.backend =
      backend && typeof backend === "object" && "isWebGPUBackend" in backend
        ? "WebGPU"
        : "WebGL2";
  }, 1);
  const code =
    view === "gate" ||
    view === "reception" ||
    view === "lobby-driver" ||
    view === "theory"
      ? DRIVING_GROUND.code
      : DRIVING_YARDS[course.stages?.length === 4 ? "A1" : "B"].code;
  return (
    <DrivingGround
      key={code}
      code={code}
      bridge={bridge}
      lowDetail={lowDetail}
      cutaway={view === "reception"}
    />
  );
}
