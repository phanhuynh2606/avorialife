import { describe, expect, it, vi } from "vitest";
import type * as THREE from "three/webgpu";
// @ts-expect-error three không có kiểu cho module nội bộ
import Pipelines from "three/src/renderers/common/Pipelines.js";
// @ts-expect-error three không có kiểu cho module nội bộ
import WGSLNodeBuilder from "three/src/renderers/webgpu/nodes/WGSLNodeBuilder.js";
import { retainPipelines } from "../src/retain-pipelines";

let nextId = 0;
function setup(isWebGPUBackend: boolean) {
  const info = { createProgram: vi.fn(), destroyProgram: vi.fn() };
  const backend = {
    isWebGPUBackend,
    get: () => ({ pipeline: {} }),
    createProgram: vi.fn(),
    createRenderPipeline: vi.fn(),
    getRenderCacheKey: () => "state",
    needsRenderUpdate: () => false,
    createNodeBuilder: () => ({
      getUniformFromNode: (node: object & { uniform?: { id: number; name: string } }) => {
        if (!node.uniform) {
          const id = nextId++;
          node.uniform = { id, name: `NodeBuffer_${id}` };
        }
        return node.uniform;
      },
    }),
  };
  const pipelines = new Pipelines(backend, {}, info);
  const renderer = { backend, _pipelines: pipelines };
  retainPipelines(renderer as unknown as THREE.WebGPURenderer);
  /** Dựng một vật có hai buffer, vẽ rồi gỡ như khi rời khu. */
  const visit = () => {
    const builder = backend.createNodeBuilder();
    const nodes = [{}, {}];
    const names = [...nodes, nodes[0]!].map((node) => builder.getUniformFromNode(node).name);
    const object = {
      getNodeBuilderState: () => ({ vertexShader: names.join(), fragmentShader: "f" }),
      material: { name: "" },
    };
    pipelines.getForRender(object);
    pipelines.delete(object);
    return names;
  };
  return { backend, visit };
}

describe("retainPipelines", () => {
  it("reuses the compiled pipeline when a scene is rebuilt", () => {
    const { backend, visit } = setup(true);
    const first = visit();
    expect(first[0]).toBe(first[2]);
    expect(first[0]).not.toBe(first[1]);
    expect(visit()).toEqual(first);
    expect(backend.createProgram).toHaveBeenCalledTimes(2);
    expect(backend.createRenderPipeline).toHaveBeenCalledTimes(1);
  });

  it("leaves the WebGL2 lifecycle unchanged", () => {
    const { backend, visit } = setup(false);
    expect(visit()).not.toEqual(visit());
    expect(backend.createRenderPipeline).toHaveBeenCalledTimes(2);
  });

  it("still matches the Three.js internals it hooks", () => {
    expect(Pipelines.prototype._releasePipeline).toBeTypeOf("function");
    expect(Pipelines.prototype._releaseProgram).toBeTypeOf("function");
    expect(WGSLNodeBuilder.prototype.getUniformFromNode.toString()).toContain("'NodeBuffer_' + uniformNode.id");
  });
});
