import { PET_ACCESSORY, PET_SPECIES } from "@avoria/game-config";
import type { ReactElement } from "react";
import { Bone, Group, Vector3, type BufferGeometry, type Matrix4 } from "three";
import { describe, expect, it, vi } from "vitest";

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useMemo: (create: () => unknown) => create(),
}));

vi.mock("@react-three/fiber", () => ({
  createPortal: (mesh: ReactElement, anchor: Group | Bone) => ({
    mesh,
    anchor,
  }),
}));

import { PetAccessoryMesh } from "../src/PetAccessoryMesh";

interface TestPortal {
  mesh: ReactElement<{ matrix: Matrix4; geometry: BufferGeometry }>;
  anchor: Group | Bone;
}

describe("phụ kiện thú cưng 3D", () => {
  it.each([
    [PET_ACCESSORY.COLLAR, "neck1"],
    [PET_ACCESSORY.BOW, "head"],
    [PET_ACCESSORY.COAT, "spine2"],
  ])("gắn %s vào xương %s và tái dùng mesh qua 4 loài", (code, name) => {
    const results = (
      Object.keys(PET_SPECIES) as (keyof typeof PET_SPECIES)[]
    ).map((species) => {
      const source = new Group();
      const bind = new Bone();
      bind.name =
        species === "tabby_cat" && code === PET_ACCESSORY.COAT
          ? "spine_03"
          : name;
      source.add(bind);
      const model = source.clone();
      const live = model.getObjectByName(bind.name)!;
      live.position.x = 0.5;
      live.updateMatrix();
      const props = { code, species, source, model };
      const attached = PetAccessoryMesh(props) as unknown as TestPortal;
      const fallback = PetAccessoryMesh({
        ...props,
        model: new Group(),
      }) as unknown as TestPortal;
      expect(attached.anchor).toBe(live);
      const at = new Vector3().setFromMatrixPosition(
        attached.mesh.props.matrix,
      );
      expect(at.toArray()).toEqual(
        new Vector3()
          .setFromMatrixPosition(fallback.mesh.props.matrix)
          .toArray(),
      );
      expect(at.applyMatrix4(live.matrix).x).toBeGreaterThan(0.45);
      return attached.mesh.props;
    });
    expect(new Set(results.map(({ geometry }) => geometry)).size).toBe(1);
    expect(
      new Set(results.map(({ matrix }) => matrix.elements.join(","))).size,
    ).toBe(4);
    const geometry = results[0]!.geometry;
    expect(geometry.groups).toHaveLength(0);
    expect(geometry.getAttribute("color").count).toBe(
      geometry.getAttribute("position").count,
    );
  });
});
