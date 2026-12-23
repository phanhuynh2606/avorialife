import { context, useStore, type RootState } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { Group } from "three/webgpu";
import { HANG_HANH, INTERIORS, isDrivingInterior } from "@avoria/game-config";
import { setDynamicGroup } from "./dynamic-colliders";

// Outdoor districts own fog and lights. Their return still needs the full shader warmup.
export function canKeepStreet(code: string | null | undefined, coarse: boolean, memory?: number) {
  return !coarse && (memory ?? 0) >= 8 && !!code && !!INTERIORS[code] &&
    code !== HANG_HANH && !isDrivingInterior(code);
}

// A room compiles even invisible meshes. Detach the street from the scene as well.
export function CityRoot({ active, children }: { active: boolean; children: ReactNode }) {
  const store = useStore();
  const [root] = useState(() => new Group());
  const scoped = useMemo(() => {
    // R3F useFrame subscribes through getState. Preserve priority and the shared camera.
    const subscribe: RootState["internal"]["subscribe"] = (ref, priority) =>
      store.getState().internal.subscribe({
        current: (...args) => {
          if (root.visible) ref.current(...args);
        },
      }, priority, store);
    const getState = () => {
      const state = store.getState();
      return { ...state, internal: { ...state.internal, subscribe } };
    };
    return Object.assign(store.bind(null), store, { getState });
  }, [store, root]);
  useLayoutEffect(() => {
    root.visible = active;
    if (!active) setDynamicGroup("ambient", []);
    return () => { root.visible = false; };
  }, [active, root]);
  return (
    <context.Provider value={scoped}>
      {active && <primitive object={root} />}
      <group attach={(_parent: unknown, group: Group) => {
        root.add(group);
        return () => group.removeFromParent();
      }}>
        {children}
      </group>
    </context.Provider>
  );
}
