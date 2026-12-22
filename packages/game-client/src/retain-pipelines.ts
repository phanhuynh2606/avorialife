import type * as THREE from "three/webgpu";

type NodeUniform = { id: number; name: string };
type NodeBuilder = { getUniformFromNode(...args: unknown[]): NodeUniform };
type Internals = {
  backend: { isWebGPUBackend?: boolean; createNodeBuilder(...args: unknown[]): NodeBuilder };
  _pipelines: { _releasePipeline(pipeline: unknown): void; _releaseProgram(program: unknown): void };
};

/**
 * Giữ pipeline WebGPU khi gỡ cảnh để lần sau vào lại vườn hoặc phố không phải biên dịch lại shader.
 * shortcut: không giới hạn số pipeline (khoảng 400 cho cả vườn và phố), cần thêm trần nếu shader sinh theo từng người chơi.
 */
export function retainPipelines(renderer: THREE.WebGPURenderer) {
  const { backend, _pipelines: pipelines } = renderer as unknown as Internals;
  // WebGL2 đặt tên buffer trên node dùng chung giữa các shader đang dựng song song nên không đổi tên ở đây được.
  if (!backend.isWebGPUBackend) return;
  const createNodeBuilder = backend.createNodeBuilder;
  backend.createNodeBuilder = function (...args) {
    const builder = createNodeBuilder.apply(this, args);
    const getUniform = builder.getUniformFromNode;
    let buffers = 0;
    builder.getUniformFromNode = function (...params) {
      const uniform = getUniform.apply(this, params);
      // Three r186 đặt tên theo bộ đếm toàn cục, nên cùng một shader lần dựng sau lại ra mã khác và trượt cache.
      if (uniform.name === `NodeBuffer_${uniform.id}`)
        uniform.name = `SceneBuffer_${buffers++}`;
      return uniform;
    };
    return builder;
  };
  pipelines._releasePipeline = () => {};
  pipelines._releaseProgram = () => {};
}
