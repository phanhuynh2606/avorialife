---
name: export-pipeline
description: Use when exporting Avoria Life production assets from Blender to GLB or diagnosing scale, pivot, material, rig, or animation problems that appear after export into Three.js.
license: MIT
metadata:
  author: https://github.com/arjun988
  upstream-version: "1.0.0"
  domain: blender
---

# Export Pipeline

Adapted from [blender-skills](https://github.com/arjun988/blender-skills/blob/904f095d8f36a6e72adaebb08d07f884a074743d/.claude/skills/export-pipeline/SKILL.md).

## Pre-export

1. Run the [asset-optimization](../asset-optimization/SKILL.md) checks against the asset brief. Compare dimensions, origin, forward direction, hierarchy, and naming with the asset's existing loader and a working asset of the same kind.
2. Export the intended objects as GLB with glTF +Y up. Exclude reference geometry, cameras, and lights unless the consuming scene needs them. Keep world scale and pivots consistent across modular parts and LODs. For rigid meshes, resolve unintended object scale before export. For rigged assets, check that transform changes preserve skinning and clips.
3. When replacing a GLB, keep the node, bone, clip, and material names the loader uses. Follow [avoria-avatar-pipeline](../../../.agents/skills/avoria-avatar-pipeline/SKILL.md) for player avatars and their shared animation library. Use collision data in the form the game already consumes.

## Verify the exported GLB

1. Inspect the file with the [threejs-asset-pipeline](../threejs-asset-pipeline/SKILL.md). If optimizing, use compression supported by the target loader and inspect the optimized file again.
2. Load the final file through the game scene that consumes it or the matching `/lab/asset` preview if available. Check known dimensions, ground or grip contact, facing, textures, and shading. For animated assets, play the clips the game uses and check for missing tracks or skinning errors. For assets with collision, compare the rendered footprint with the collision data in the game scene.
3. Record the GLB path, relevant export or compression settings, and the checks you actually ran. Use [qa-review](../qa-review/SKILL.md) for visual sign-off.
