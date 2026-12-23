import { bikeLaneQuads, paintBike, paintCar, paintCarCurbs } from "./driving-course-lines";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  type MeshBasicMaterial,
} from "three/webgpu";
import { DRIVING_GROUND_ASSETS } from "@avoria/assets-manifest";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  DRIVING_B_RAMP,
  DRIVING_B_ROADS,
  FACILITY_EXIT_ROAD,
  DRIVING_BUMPS,
  DRIVING_B_RULES,
  DRIVING_A1_ISLANDS,
  DRIVING_A1_PAINT,
  drivingA1Barriers,
  DRIVING_COURSE_LAYOUT,
  DRIVING_FORMER_B_COURSE,
  DRIVING_STATIONS,
  DRIVING_STAGE,
  DRIVING_BAY_OFFSET,
  drivingSignalLamp,
  drivingStageAxis,
  drivingStopLineOffset,
  drivingRampHeight,
  DRIVING_STAGE_NAMES,
  HANOI_VEHICLE_FOOTPRINTS,
  drivingCoursePrecinct,
  type DrivingCourse,
  type DrivingLicense,
  type Point,
} from "@avoria/game-config";
import type { GameBridge, GameCommand } from "../bridge";
import {
  DrivingGroundBatch,
  type DrivingGroundPart,
} from "./DrivingGroundBatch";
import { DrivingGroundIslands } from "./DrivingGroundIslands";
import { DrivingGroundRoads } from "./DrivingGroundRoads";
import {
  DrivingGroundSigns,
  type DrivingGroundSign,
} from "./DrivingGroundSigns";

interface DrivingCourseMarksProps {
  bridge: GameBridge;
  lowDetail: boolean;
  yard?: DrivingLicense;
  formerB?: boolean;
}

const DEFAULT_COURSES = DEFAULT_GAMEPLAY_CONFIG.shipper.drivingExam.courses;
const WHITE = "#f1eee1";
const YELLOW = "#f3c54b";
const S = DRIVING_STAGE;
const [hatchbackHalfWidth, hatchbackRear, hatchbackFront] =
  HANOI_VEHICLE_FOOTPRINTS.car!;
const HATCHBACK_WIDTH = hatchbackHalfWidth * 2;
const HATCHBACK_LENGTH = hatchbackRear + hatchbackFront;

export function DrivingCourseMarks({
  bridge,
  lowDetail,
  yard,
  formerB,
}: DrivingCourseMarksProps) {
  const [marks, setMarks] =
    useState<Extract<GameCommand, { type: "drivingCourse" }>>();
  useEffect(
    () =>
      bridge.onCommand((command) => {
        if (command.type === "drivingCourse") setMarks(command);
      }),
    [bridge],
  );
  const markedCourse = marks?.course;
  const active =
    markedCourse &&
    drivingCoursePrecinct(markedCourse.checkpoints[0]!) === yard &&
    (yard !== "B" || formerB === !markedCourse.layout);
  const course: DrivingCourse | undefined = active
    ? markedCourse
    : yard
      ? formerB
        ? DRIVING_FORMER_B_COURSE
        : DEFAULT_COURSES[yard]
      : undefined;
  const roads = useMemo(() => (course ? [course] : []), [course]);
  const revised = !!course?.layout;
  return (
    <>
      <DrivingGroundRoads
        yard={yard}
        courses={roads}
        lowDetail={lowDetail}
        revised={revised}
      />
      {(yard === "B" ||
        (yard === "A1" &&
          course?.layout === DRIVING_COURSE_LAYOUT.FACILITY)) && (
        <DrivingGroundIslands
          showFigureEight={yard === "A1"}
          formerB={formerB}
        />
      )}
      {course && (
        <CoursePaint
          course={course}
          checkpoint={active ? marks?.checkpoint : undefined}
          signalEpoch={active ? marks?.signalEpoch : undefined}
        />
      )}
    </>
  );
}

interface CoursePaintProps {
  course: DrivingCourse;
  checkpoint?: number;
  signalEpoch?: number;
}

function CoursePaint({ course, checkpoint, signalEpoch }: CoursePaintProps) {
  const layout = useMemo(() => buildCoursePaint(course), [course]);
  const target =
    checkpoint === undefined ? undefined : course.checkpoints[checkpoint];
  const bikeLane =
    course.layout === DRIVING_COURSE_LAYOUT.QCVN &&
    course.stages?.[0]?.kind !== S.START;
  return (
    <>
      {bikeLane && <BikeLane />}
      {bikeLane && target && (
        <RouteArrows course={course} checkpoint={checkpoint!} />
      )}
      <DrivingGroundBatch parts={layout.paint} paint />
      <DrivingGroundBatch parts={layout.props} />
      <DrivingGroundBatch parts={layout.cones} shape="cone" />
      <DrivingGroundBatch parts={layout.stripes} shape="stripe" />
      <DrivingGroundSigns signs={layout.signs} />
      {layout.signals.map(({ at, yaw }, i) => (
        <Signal key={i} at={at} yaw={yaw} epoch={signalEpoch} />
      ))}
      <Suspense fallback={null}>
        {layout.barriers.map(({ at, yaw }, i) => (
          <Barrier key={i} at={at} yaw={yaw} />
        ))}
      </Suspense>
      {target && (
        <mesh
          rotation-x={-Math.PI / 2}
          position={[
            target.x,
            drivingRampHeight(target.x, target.y) + 0.069,
            target.y,
          ]}
        >
          <ringGeometry
            args={[
              Math.max(0, course.checkpointRadiusM - 0.14),
              course.checkpointRadiusM,
              48,
            ]}
          />
          <meshBasicMaterial color="#ffdc49" />
        </mesh>
      )}
    </>
  );
}

/** Mặt đường nhựa A1, tách làn khỏi nền bê tông để người lái thấy rõ đường chạy. */
function BikeLane() {
  const geometry = useMemo(() => {
    const at: number[] = [];
    for (const [a, b, c, d] of bikeLaneQuads())
      for (const p of [a, b, c, b, d, c]) at.push(p.x, 0, p.y);
    const lane = new BufferGeometry();
    lane.setAttribute("position", new Float32BufferAttribute(at, 3));
    lane.setAttribute(
      "normal",
      new Float32BufferAttribute(at.map((_, i) => Number(i % 3 === 1)), 3),
    );
    return lane;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} position-y={0.012}>
      <meshStandardMaterial color="#565d61" roughness={0.94} side={DoubleSide} />
    </mesh>
  );
}

const ARROWS_AHEAD = 4;
/** Mũi tên chỉ các đoạn sắp tới; vòng số 8 tự cắt nhau nên chỉ một vòng đích là chưa đủ. */
function RouteArrows({ course, checkpoint }: { course: DrivingCourse; checkpoint: number }) {
  const from = Math.max(1, checkpoint);
  return course.checkpoints.slice(from, from + ARROWS_AHEAD).map((to, i) => {
    const start = course.checkpoints[from + i - 1]!;
    return (
      <mesh
        key={from + i}
        position={[(start.x + to.x) / 2, 0.05, (start.y + to.y) / 2]}
        rotation={[-Math.PI / 2, 0, Math.atan2(start.y - to.y, to.x - start.x)]}
        scale={[0.62, 0.4, 1]}
      >
        <circleGeometry args={[1, 3]} />
        <meshBasicMaterial color="#ffdc49" />
      </mesh>
    );
  });
}

interface Fixture {
  at: [number, number, number];
  yaw: number;
}

function buildCoursePaint(course: DrivingCourse) {
  const { checkpoints, laneRadiusM, stages, layout } = course;
  const paint: DrivingGroundPart[] = [];
  const props: DrivingGroundPart[] = [];
  const cones: DrivingGroundPart[] = [];
  const stripes: DrivingGroundPart[] = [];
  const signs: DrivingGroundSign[] = [];
  const signals: Fixture[] = [];
  const barriers: Fixture[] = [];
  const segments = new Set<string>();
  const coneAt = new Set<string>();
  const carCourse = stages?.[0]?.kind === S.START;
  const revised = !!layout;
  const qcvn = layout === DRIVING_COURSE_LAYOUT.QCVN;
  const a1 = revised && !carCourse;
  // Vạch ngang chỉ kéo tới vạch mép làn; laneRadiusM là giới hạn chấm, rộng hơn làn sơn.
  const lineWidth = qcvn ? (carCourse ? 3.5 : 1.5) : laneRadiusM * 2;
  const wideLine = qcvn ? 4.4 : laneRadiusM * 2;
  const edge = (from: Point, to: Point, color = a1 && !qcvn ? "#435d67" : WHITE) => {
    paint.push({
      at: [(from.x + to.x) / 2, 0.022, (from.y + to.y) / 2],
      size: [
        qcvn ? 0.1 : 0.13,
        0.012,
        Math.hypot(to.x - from.x, to.y - from.y) + 0.04,
      ],
      yaw: Math.atan2(to.x - from.x, to.y - from.y),
      color,
    });
  };
  if (a1 && !qcvn) {
    const end = checkpoints.at(-1)!;
    const parking = DRIVING_STATIONS.A1.return;
    const way = [
      end,
      { x: end.x + 2.4, y: end.y + 0.6 },
      { x: end.x + 4.5, y: end.y + 2.7 },
      { x: end.x + 4.6, y: end.y + 5.2 },
      parking,
    ];
    for (const [i, from] of way.slice(0, -1).entries()) {
      const to = way[i + 1]!;
      edge(
        {
          x: from.x + (to.x - from.x) * 0.24,
          y: from.y + (to.y - from.y) * 0.24,
        },
        {
          x: from.x + (to.x - from.x) * 0.67,
          y: from.y + (to.y - from.y) * 0.67,
        },
      );
    }
  }
  const narrow = stages?.find(({ kind }) => kind === S.NARROW);
  const slalom = stages?.find(({ kind }) => kind === S.SLALOM);
  const bumps = stages?.find(({ kind }) => kind === S.BUMPS);
  if (a1 && narrow && slalom && bumps) {
    if (qcvn) paintBike(edge);
    else paintA1(checkpoints, narrow.at, slalom.at, bumps.at, edge);
  }
  if (qcvn && carCourse) {
    paintCar(edge);
    paintCarCurbs(props);
  } else if (revised && carCourse) {
    const [mergeX, mergeY] = FACILITY_EXIT_ROAD.at(-2)!;
    for (const road of [...DRIVING_B_ROADS, FACILITY_EXIT_ROAD]) {
      for (const [[x, y], [tx, ty]] of road
        .slice(1)
        .map((point, i) => [road[i]!, point] as const)) {
        const count = Math.ceil(Math.hypot(tx - x, ty - y) / 4);
        for (let n = 0; n < count; n++) {
          const from = n / count;
          const to = (n + 0.42) / count;
          const middle = (from + to) / 2;
          // Leave the junction clear where the finish branch meets the ring road.
          if (
            Math.hypot(
              x + (tx - x) * middle - mergeX,
              y + (ty - y) * middle - mergeY,
            ) < 4
          )
            continue;
          edge(
            { x: x + (tx - x) * from, y: y + (ty - y) * from },
            { x: x + (tx - x) * to, y: y + (ty - y) * to },
          );
        }
      }
    }
  }
  const joins = (a1 || (revised && carCourse) ? [] : [-1, 1]).map((side) =>
    checkpoints.map((point, i) => {
      const before = checkpoints[i - 1];
      const next = checkpoints[i + 1];
      if (!before || !next) return;
      const a =
        Math.atan2(point.y - before.y, point.x - before.x) - Math.PI / 2;
      const b = Math.atan2(next.y - point.y, next.x - point.x) - Math.PI / 2;
      const angle = Math.atan2(Math.sin(b - a), Math.cos(b - a));
      if (Math.abs(angle) > Math.PI * 0.78) return;
      const around = (theta: number, radius = laneRadiusM): Point => ({
        x: point.x + radius * side * Math.cos(theta),
        y: point.y + radius * side * Math.sin(theta),
      });
      if (angle * side <= 0) {
        const corner = around(a + angle / 2, laneRadiusM / Math.cos(angle / 2));
        return { in: corner, out: corner };
      }
      const steps = Math.ceil(Math.abs(angle) / 0.2);
      for (let k = 0; k < steps; k++)
        edge(
          around(a + (angle * k) / steps),
          around(a + (angle * (k + 1)) / steps),
        );
      return { in: around(a), out: around(b) };
    }),
  );
  let stageIndex = 0;
  for (let i = 1; !a1 && !qcvn && i < checkpoints.length; i++) {
    if (stages?.[stageIndex + 1]?.at === i - 1) stageIndex++;
    const from = checkpoints[i - 1]!;
    const to = checkpoints[i]!;
    const id = [`${from.x},${from.y}`, `${to.x},${to.y}`].sort().join("|");
    if (segments.has(id)) continue;
    segments.add(id);
    const dx = to.x - from.x;
    const dz = to.y - from.y;
    const length = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const x = (from.x + to.x) / 2;
    const z = (from.y + to.y) / 2;
    const kind = stages?.[stageIndex]?.kind;
    if (revised && kind !== S.WHEEL_TRACK && kind !== S.S_BEND) {
      continue;
    }
    if (kind === S.FIGURE_EIGHT || !stages) {
      paint.push({
        at: [x, 0.025, z],
        size: [0.12, 0.012, length],
        yaw,
        color: YELLOW,
      });
    } else {
      const dashes = Math.ceil(length / 4);
      for (let k = 0; k < dashes; k++) {
        const t = (k + 0.5) / dashes;
        paint.push({
          at: [from.x + dx * t, 0.025, from.y + dz * t],
          size: [0.1, 0.012, Math.min(1.7, length / dashes / 2)],
          yaw,
          color:
            carCourse &&
            (kind === S.SLOPE || kind === S.S_BEND || kind === S.ACCELERATION)
              ? YELLOW
              : WHITE,
        });
      }
    }
    for (const [sideIndex, side] of [-1, 1].entries()) {
      const nx = (side * laneRadiusM * dz) / length;
      const nz = (-side * laneRadiusM * dx) / length;
      if (!revised)
        edge(
          joins[sideIndex]?.[i - 1]?.out ?? { x: from.x + nx, y: from.y + nz },
          joins[sideIndex]?.[i]?.in ?? { x: to.x + nx, y: to.y + nz },
        );
      if (carCourse && !stages?.some(({ at }) => at === i)) continue;
      const cx = to.x + nx * 1.08;
      const cz = to.y + nz * 1.08;
      const cone = `${cx.toFixed(2)},${cz.toFixed(2)}`;
      if (coneAt.has(cone)) continue;
      coneAt.add(cone);
      const red = "#e54427";
      props.push({
        at: [cx, 0.027, cz],
        size: [0.36, 0.052, 0.36],
        color: red,
      });
      cones.push({
        at: [cx, 0.244, cz],
        size: [0.31, 0.45, 0.31],
        color: red,
      });
      stripes.push({
        at: [cx, 0.23, cz],
        size: [0.315, 0.1, 0.315],
        color: WHITE,
      });
    }
  }

  for (const [index, stage] of (stages ?? []).entries()) {
    const title = DRIVING_STAGE_NAMES[stage.kind];
    if (!title) continue;
    const p = checkpoints[stage.at]!;
    const after = checkpoints[stage.at + 1];
    const axis = drivingStageAxis(course, stage.at, stage.kind);
    const yaw = Math.atan2(axis.x, axis.y);
    const stopLine =
      drivingStopLineOffset(stage.kind, laneRadiusM, layout) ?? 0;
    const adjustedYaw = a1 && stage.kind === S.SLALOM ? -Math.PI / 2 : yaw;
    const sin = Math.sin(adjustedYaw);
    const cos = Math.cos(adjustedYaw);
    const at = (
      side: number,
      height: number,
      along = 0,
    ): [number, number, number] => [
      p.x + side * cos + along * sin,
      height,
      p.y - side * sin + along * cos,
    ];
    const slab = (
      side: number,
      along: number,
      w: number,
      d: number,
      color = WHITE,
    ) =>
      paint.push({
        at: at(
          side,
          0.046 + drivingRampHeight(p.x + along * sin, p.y + along * cos),
          along,
        ),
        size: [w, 0.018, d],
        yaw: adjustedYaw,
        color,
      });
    const signSide = laneRadiusM + 2.1;
    signs.push({
      title,
      label: `BÀI ${index + 1}`,
      at: at(signSide, 1.65, -1.5),
      yaw: yaw + Math.PI,
    });
    for (const offset of [-1.08, 1.08]) {
      props.push({
        // Cột dừng ở mép dưới biển vì biển có chữ cả hai mặt
        at: at(signSide + offset, 0.59, -1.5),
        size: [0.09, 1.18, 0.09],
        color: "#52646a",
      });
    }
    if (carCourse && stage.kind !== S.PARKING && stage.kind !== S.FINISH) {
      const arrow = (
        side: number,
        along: number,
        length: number,
        angle: number,
      ) =>
        paint.push({
          at: at(side, 0.041, along),
          size: [0.17, 0.014, length],
          yaw: yaw + angle,
          color: WHITE,
        });
      arrow(0.91, -4.2, 1.2, 0);
      arrow(0.75, -3.62, 0.58, Math.PI / 4);
      arrow(1.07, -3.62, 0.58, -Math.PI / 4);
    }
    if (stage.kind === S.CROSSWALK) {
      slab(0, stopLine, lineWidth, 0.2);
      if (qcvn)
        for (let i = 0; i < 6; i++) slab((i - 2.5) * 0.8, 0, 0.4, 2.25);
      else
        for (let i = 0; i < 8; i++)
          slab(((i - 3.5) * laneRadiusM) / 4.2, 0, 0.37, 2.25);
    }
    if (stage.kind === S.SLOPE) {
      slab(0, stopLine, lineWidth, 0.2, qcvn ? WHITE : YELLOW);
      slab(
        0,
        qcvn ? DRIVING_B_RAMP.x - DRIVING_B_RAMP.length / 2 - p.x : -13.5,
        lineWidth,
        0.24,
      );
    }
    if (stage.kind === S.WHEEL_TRACK) {
      if (qcvn) {
        const { trackToleranceM: t, trackLengthM: l } = DRIVING_B_RULES;
        for (const side of [-t, t]) slab(-0.72 + side, l / 2, 0.1, l);
      } else
        for (const side of [-0.72, 0.72]) slab(side, 3.3, 0.22, 8, "#d3ccaf");
    }
    if (stage.kind === S.ACCELERATION) {
      for (const [i, title] of ["TĂNG SỐ", "GIỮ TỐC ĐỘ", "VỀ SỐ"].entries())
        signs.push({
          title,
          label: "",
          at: at(signSide, 1.32, qcvn ? i * 10 : i * 8),
          yaw: yaw + Math.PI,
          width: 2.4,
        });
    }
    if (stage.kind === S.SIGNAL) {
      if (qcvn) {
        slab(0, -stopLine, wideLine, 0.2);
        for (const side of [-1, 1])
          slab(side * stopLine, 0, 0.2, wideLine);
      }
      slab(0, revised ? stopLine : -2.4, wideLine, 0.2);
      for (const along of [-2, 2]) {
        for (const side of [-1, 1])
          slab(side * (laneRadiusM + 2), along, 4.5, 0.12);
      }
      for (const side of [-1, 1]) {
        for (let i = 0; i < 7; i++)
          slab(side * (laneRadiusM + 1.1), (i - 3) * 0.47, 1.2, 0.29);
      }
      for (const side of [-1, 1]) {
        for (const approach of [-1, 1]) {
          signals.push({
            at: at(
              side * (laneRadiusM + 0.72),
              0,
              approach * (laneRadiusM + 0.72),
            ),
            yaw: yaw + (approach < 0 ? 0 : Math.PI),
          });
          for (let i = 0; i < 4; i++)
            slab(
              side * (i + 0.5) * 0.58,
              approach * (laneRadiusM + 0.35),
              0.29,
              1.65,
            );
        }
      }
    }
    if (stage.kind === S.PARKING && after) {
      const long = revised
        ? DRIVING_BAY_OFFSET[S.PARKING]!
        : -Math.hypot(after.x - p.x, after.y - p.y);
      const width = HATCHBACK_WIDTH + 0.6;
      const length = HATCHBACK_LENGTH + 1;
      for (const side of [-1, 1]) slab((side * width) / 2, long, 0.13, length);
      slab(0, long + ((revised ? 1 : -1) * length) / 2, width, 0.13);
    }
    if (stage.kind === S.PARALLEL_PARKING && revised) {
      const width = HATCHBACK_WIDTH * 1.25;
      const length = qcvn ? HATCHBACK_LENGTH * 1.5 : (HATCHBACK_LENGTH * 5) / 3;
      const long = DRIVING_BAY_OFFSET[S.PARALLEL_PARKING]!;
      for (const side of [-1, 1]) slab((side * width) / 2, long, 0.13, length);
      slab(0, long + length / 2, width, 0.13);
    }
    if (stage.kind === S.PARALLEL_PARKING && !revised) {
      const width = HATCHBACK_WIDTH * 1.25;
      const length = qcvn ? HATCHBACK_LENGTH * 1.5 : (HATCHBACK_LENGTH * 5) / 3;
      for (const side of [0, width]) slab(side, 2.7, 0.13, length);
      for (const end of [-1, 1])
        slab(width / 2, 2.7 + (end * length) / 2, width, 0.13);
    }
    if (stage.kind === S.RAILWAY) {
      slab(0, stopLine, wideLine, 0.2);
      for (let i = -8; i <= 8; i++) {
        props.push({
          at: at(i * 0.41, 0.013, 0.12),
          size: [0.19, 0.032, 1.8],
          yaw,
          color: "#6b5544",
        });
      }
      for (const track of [-0.54, 0.62])
        props.push({
          at: at(0, 0.051, track),
          size: [laneRadiusM * 2 + 1.68, 0.044, 0.11],
          yaw,
          color: "#aaadac",
        });
      signs.push({
        title: "DỪNG",
        label: "ĐƯỜNG SẮT",
        at: at(signSide, 1.65, stopLine),
        yaw: yaw + Math.PI,
        width: 1.55,
      });
      barriers.push({ at: at(-laneRadiusM - 0.65, 0, -1.05), yaw });
    }
    if (a1 && stage.kind === S.SLALOM) {
      const { barrierOverCenter, barrierDepth } = DRIVING_A1_PAINT;
      for (const barrier of drivingA1Barriers(course, stage.at))
        slab(
          (barrier.side * (laneRadiusM - barrierOverCenter)) / 2,
          p.x - barrier.x,
          laneRadiusM + barrierOverCenter,
          barrierDepth,
          qcvn ? YELLOW : "#435d67",
        );
    }
    if (stage.kind === S.SLALOM && !a1) {
      for (let i = 0; i < 4; i++) {
        const edge = checkpoints[stage.at + i];
        const following = checkpoints[stage.at + i + 1];
        if (!edge || !following) break;
        const vx = following.x - edge.x;
        const vz = following.y - edge.y;
        const angle = Math.atan2(vx, vz);
        const side = i % 2 ? -1 : 1;
        paint.push({
          at: [
            edge.x + Math.cos(angle) * side * (laneRadiusM - 0.74),
            0.035,
            edge.y - Math.sin(angle) * side * (laneRadiusM - 0.74),
          ],
          size: [1.45, 0.02, 0.21],
          yaw: angle,
          color: WHITE,
        });
      }
    }
    if (stage.kind === S.BUMPS) {
      if (qcvn)
        for (const x of DRIVING_BUMPS)
          props.push({
            at: [x, 0.025, p.y],
            size: [0.36, 0.05, 1.5],
            color: "#795d43",
          });
      else
        for (let row = 0; row < (a1 ? 10 : 5); row++) {
          props.push({
            at: at(0, 0.028, row * 1.3),
            size: [laneRadiusM * 1.8, 0.056, 0.33],
            yaw,
            color: "#7c6952",
          });
          slab(0, row * 1.3 - 0.23, laneRadiusM * 1.8, 0.1, YELLOW);
        }
    }
    if (
      stage.kind === S.FINISH ||
      stage.kind === S.START ||
      stage.kind === S.FIGURE_EIGHT
    )
      slab(0, 0, lineWidth, 0.2, a1 ? "#d9a52e" : WHITE);
    if (
      stage.kind === S.START ||
      stage.kind === S.FIGURE_EIGHT ||
      stage.kind === S.FINISH
    ) {
      signs.push({
        title: stage.kind === S.FINISH ? "KẾT THÚC" : "XUẤT PHÁT",
        label: "",
        ground: true,
        groundColor: a1 ? "#435d67" : undefined,
        at: at(0, 0.058, stage.kind === S.FINISH ? 1.1 : -2.0),
        yaw: yaw + Math.PI,
        width: laneRadiusM * 1.86,
        height: 1.11,
      });
    }
    if (
      stage.kind === S.BUMPS ||
      (!qcvn && revised && stage.kind === S.FINISH)
    ) {
      const last = checkpoints.at(-1)!;
      const endAlong = (last.x - p.x) * sin + (last.y - p.y) * cos;
      for (let row = 0; row < 2; row++)
        for (let i = 0; i < 12; i++)
          slab(
            ((i - 5.5) * laneRadiusM) / 6,
            endAlong + row * 0.24,
            laneRadiusM / 6,
            0.24,
            (i + row) % 2 ? WHITE : "#202023",
          );
      signs.push({
        title: "KẾT THÚC",
        label: "",
        ground: true,
        groundColor: a1 ? "#435d67" : undefined,
        at: at(0, 0.058, endAlong + 0.9),
        yaw: yaw + Math.PI,
        width: laneRadiusM * 1.86,
        height: 1.05,
      });
    }
  }
  return { paint, props, cones, stripes, signs, signals, barriers };
}

function paintA1(
  checkpoints: Point[],
  narrowAt: number,
  slalomAt: number,
  bumpsAt: number,
  edge: (from: Point, to: Point) => void,
) {
  const centers = DRIVING_A1_ISLANDS.map(({ x, y, radius }) => ({
    x: x + radius,
    y: y + radius,
  }));
  const outer = 10.05;
  const { narrowHalfWidth } = DRIVING_A1_PAINT;
  for (const [i, center] of centers.entries()) {
    const other = centers[1 - i]!;
    const rim = (step: number) => {
      const theta = (step * Math.PI) / 48;
      return {
        x: center.x + outer * Math.cos(theta),
        y: center.y + outer * Math.sin(theta),
      };
    };
    for (let step = 0; step < 96; step++) {
      const middle = rim(step + 0.5);
      if (Math.hypot(middle.x - other.x, middle.y - other.y) < outer) continue;
      if (i === 1 && middle.x > 120.5 && middle.y >= 49 && middle.y <= 57)
        continue;
      edge(rim(step), rim(step + 1));
    }
  }
  const narrow = checkpoints[narrowAt]!;
  const slalom = checkpoints[slalomAt]!;
  const bumps = checkpoints[bumpsAt]!;
  for (const [point, width] of [
    [narrow, narrowHalfWidth],
    [slalom, 2.05],
    [bumps, 2.05],
  ] as const) {
    for (const side of [-1, 1]) {
      const y = point.y + side * width;
      edge({ x: narrow.x, y }, { x: slalom.x, y });
    }
  }
  edge({ x: 124.9, y: 48.9 }, { x: narrow.x, y: narrow.y - narrowHalfWidth });
  edge({ x: 122.8, y: 57.1 }, { x: narrow.x, y: narrow.y + narrowHalfWidth });
  for (const [x, from, to, side] of [
    [slalom.x, narrow.y, slalom.y, 1],
    [narrow.x, slalom.y, bumps.y, -1],
  ] as const) {
    const centerY = (from + to) / 2;
    for (const border of [-1, 1]) {
      const arc = (step: number) => {
        const angle = (Math.PI * step) / 24;
        const radius = (to - from) / 2;
        const startWidth = from === narrow.y ? narrowHalfWidth : 2.05;
        const width = startWidth + (2.05 - startWidth) * (step / 24);
        return {
          x: x + side * (radius + border * width) * Math.sin(angle),
          y: centerY - (radius + border * width) * Math.cos(angle),
        };
      };
      for (let step = 0; step < 24; step++) edge(arc(step), arc(step + 1));
    }
  }
}

const COLORS = ["#ff544f", "#ffbb3d", "#4de57d"];
function Signal({ at, yaw, epoch }: Fixture & { epoch?: number }) {
  const lamps = useRef<(MeshBasicMaterial | null)[]>([]);
  const phase = useRef(-1);
  useFrame(({ clock }) => {
    // Khi đang thi, màu đèn theo cùng mốc giờ server dùng để chấm vượt đèn đỏ.
    const active = drivingSignalLamp(
      epoch === undefined ? clock.elapsedTime * 1000 : Date.now() - epoch,
    );
    if (active === phase.current) return;
    phase.current = active;
    lamps.current.forEach((lamp, i) =>
      lamp?.color.set(i === active ? COLORS[i]! : "#423b33"),
    );
  });
  return (
    <group position={at} rotation-y={yaw}>
      <mesh position-y={1.6}>
        <cylinderGeometry args={[0.08, 0.12, 3.2, 8]} />
        <meshStandardMaterial color="#556267" />
      </mesh>
      <mesh position-y={2.85}>
        <boxGeometry args={[0.55, 1.04, 0.35]} />
        <meshStandardMaterial color="#273032" />
      </mesh>
      {COLORS.map((color, i) => (
        <mesh
          key={color}
          position={[0, 3.17 - i * 0.32, -0.181]}
          rotation-y={Math.PI}
        >
          <circleGeometry args={[0.125, 12]} />
          <meshBasicMaterial
            ref={(material) => {
              lamps.current[i] = material;
            }}
            color="#423b33"
          />
        </mesh>
      ))}
    </group>
  );
}

function Barrier({ at, yaw }: Fixture) {
  const { scene } = useGLTF(DRIVING_GROUND_ASSETS.barrier, false, true);
  const object = useMemo(() => scene.clone(), [scene]);
  return <primitive object={object} position={at} rotation-y={yaw} />;
}
