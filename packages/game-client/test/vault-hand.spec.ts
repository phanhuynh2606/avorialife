import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { AnimationMixer, Group, Vector3 } from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { findCityVault } from "@avoria/game-config";
import { VaultHand } from "../src/avatar/VaultHand";
import { sampleVaultMotion } from "../src/hooks/use-foot-animation";

const callbacks = vi.hoisted(() => [] as Array<() => void>);
vi.mock("@react-three/fiber", () => ({
  useFrame: (fn: () => void) => callbacks.push(fn),
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useRef: <T>(initial?: T) => ({ current: initial }),
  useMemo: <T>(create: () => T) => create(),
}));
vi.mock("../src/vehicles", () => ({
  vehicleGrip: vi.fn(),
  vehicleKindOf: vi.fn(),
}));

describe("tay chống rào", () => {
  it("đặt lòng bàn tay trái vào mặt trên mà giữ nguyên góc tay phải của clip gốc", async () => {
    const bytes = await readFile(
      new URL(
        "../../../apps/web/public/models/characters/anims.glb",
        import.meta.url,
      ),
    );
    const { scene, animations } = await new GLTFLoader().parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      "",
    );
    const clip = animations.find((a) => a.name === "vault")!.clone();
    clip.tracks = clip.tracks.filter(
      (track) => !/Hand(Thumb|Index|Middle|Ring|Pinky)/.test(track.name),
    );
    const hips = clip.tracks.find(
      (track) => track.name === "mixamorigHips.position",
    )!;
    for (let i = 0; i < hips.values.length; i += 3) {
      hips.values[i] = hips.values[0]!;
      hips.values[i + 2] = hips.values[2]!;
    }

    const start = { x: 144.985, y: 435.53 };
    const plan = findCityVault(start, { x: 0, y: -1 })!;
    const support = plan.support!;
    const phase = 0.34;
    const distance = start.y - plan.landing.y;
    expect(distance).toBeCloseTo(2.3);
    const { travel, lift } = sampleVaultMotion(
      phase,
      plan.crossing,
      plan.height,
      distance,
      support.height,
    );
    const root = new Group();
    root.position.set(start.x, lift + 0.008, start.y - distance * travel);
    root.rotation.y = Math.PI;
    scene.scale.setScalar(1.6 / 1.7);
    root.add(scene);
    const mixer = new AnimationMixer(scene);
    mixer.clipAction(clip).play();
    mixer.setTime(phase * clip.duration);

    const hand = scene.getObjectByName("mixamorigLeftHand")!;
    const middle = scene.getObjectByName("mixamorigLeftHandMiddle1")!;
    const right = scene.getObjectByName("mixamorigRightArm")!;
    const naturalRight = right.quaternion.clone();
    const target = new Vector3(support.x, support.height + 0.055, support.y);
    const palm = () =>
      hand
        .getWorldPosition(new Vector3())
        .lerp(middle.getWorldPosition(new Vector3()), 0.65);
    expect(palm().distanceTo(target)).toBeGreaterThan(0.1);

    const ref = new Group();
    root.add(ref);
    const element = VaultHand({
      support,
      yaw: Math.PI,
      progress: { current: phase },
    });
    (element.props as { ref: { current: Group | null } }).ref.current = ref;
    callbacks.at(-1)!();

    expect(palm().distanceTo(target)).toBeLessThan(0.02);
    expect(right.quaternion.angleTo(naturalRight)).toBeCloseTo(0);
  });
});
