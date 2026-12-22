---
name: avoria-meshy-3d
description: Use when generating 3D characters, outfits, NPCs, props, buildings, plants, or vehicles for Avoria Life in Meshy App or Meshy Image-to-3D and Text-to-3D workflows.
---

# Avoria Life — Meshy 3D Asset Guide

## Overview

Generate stylized Vietnamese 3D game assets matching Avoria Life's Art Bible (soft rounded toy-like / Cozy Farm stylized PBR, warm Hanoi old-quarter & countryside palette) ready for Three.js WebGPU/WebGL2 runtime.

## Style Rules (All Assets)

- **Look:** Soft rounded stylized PBR, matte/soft fabric and wood (never photorealistic, never sharp blocky Minecraft, never glossy plastic).
- **Scale & Transform:** `1 unit = 1 m` (player `1.6 m`, door `2.1 m`, farm plot `1×1 m`), `+Y Up`, origin centered at bottom (`0, 0, 0`).
- **Naming:** `loai_ten_bien-the.glb` (lowercase ASCII + underscore, e.g. `male_01_aodai.glb`, `female_01_aodai.glb`, `npc_anh_khoa.glb`, `prop_tra_da_stool.glb`).

| Category | Target Triangles | Runtime Folder |
|---|---|---|
| Small props / crops | ≤ 500 | `apps/web/public/models/city/` |
| Trees / vehicles | ≤ 3,000 | `apps/web/public/models/city/` |
| Buildings / houses | ≤ 8,000 | `apps/web/public/models/city/` |
| Characters (base) / NPCs | ≤ 10,000 (1 mesh) | `apps/web/public/models/characters/` or `npcs/` |
| Tailor Outfits (per base) | ≤ 10,000 (1 mesh) | `apps/web/public/models/outfits/` |

---

## Mode 1 — Character Outfits (Keep Exact Original Face)

Với đồ rời trong `/lab/wardrobe`, dùng [avoria-meshy-wardrobe](../avoria-meshy-wardrobe/SKILL.md) để giữ rig của base. Mode 1 áp dụng cho preset nguyên người.

**Mandatory:** Always attach the base character's reference image from `design/presets/` before generating an outfit image or 3D model. Never generate a face from text alone.

| Base Character | Reference Image (attach this) | Style Notes |
|---|---|---|
| `male_01` (Nam 1) | `design/presets/male_01_ref.png` | Default male face, short messy black hair |
| `male_02` (Nam 2) | `design/presets/male_02_ref.png` | Neat parted hair |
| `female_01` (Nữ 1) | `design/presets/female_01_ref.png` | Default female face, high black ponytail |
| `female_02` (Nữ 2) | `design/presets/female_02_ref.png` | Shoulder-length bob hair |

### Step 1 — Concept Image Rules (Image-to-Image with Attached Reference)

Use the attached reference image as the exact source for face, hairstyle, skin tone, and ~5-head proportions — change **ONLY** the outfit:

- **Top:** Clean silhouette; for Ao Dai, hem ends **just above the knees** with **clear side slits** so legs stay separated.
- **Bottom:** Distinct trouser legs with a **clear white gap between thighs and shoes**; avoid pure-white shoes on white background.
- **Pose:** Strict symmetrical front-facing **A-pose** (arms straight at ~45°, relaxed open fingers, straight legs slightly apart).
- **Background:** Solid `#FFFFFF`, full head-to-toe with ~10% white margin, even soft studio light, **NO pedestal, NO floor shadow, NO props in hands, NO floating cloth, NO text**.

### Step 2 — Meshy 3D & Rigging Settings

| Setting | Required Value | Why |
|---|---|---|
| Mode / Texture | High Detail · Standard · Texture 2K | Crisp stylized fabric without heavy mesh |
| **Segmentation (Tách)** | **OFF** | Game requires `1 mesh + 1 material` |
| **Pose** | **ON → A-Pose** | Symmetrical topology for Mixamo rig |
| **Enhance Image** | **OFF** | Prevents altering the reference face |
| **Rigging** | **Humanoid (Mixamo)** | Must output 65 `mixamorig:*` bones for shared `anims.glb` |

### Step 3 — Packaging Into Repo

Keep original Meshy download in `D:\Project\game\Assest\` (outside repo), then run the repo pipeline (**REQUIRED SUB-SKILL:** `avoria-avatar-pipeline`):

```powershell
# 1. Strip animation tracks (keeps shared anims.glb untouched)
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup --python scripts/build-anim-library.py -- "<rigged.glb>" "<temp_dir>" <code> body

# 2. Compress to WebP 1024px + Draco (~1.3–1.6 MB) — base chars in models/characters/, tailor outfits in models/outfits/
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup --python scripts/compress-character.py -- "<temp_dir>\<code>.glb" "apps/web/public/models/outfits/<code>.glb" 1024
```

Register `<code>` in `packages/game-config/src/characters.ts` (set `basePreset: "<base_code>"` for tailor outfits so runtime loads `/models/outfits/<code>.glb` and locks it to that base character) and verify `idle`, `walk`, `digging`, `driving` at `/lab/preset?p=<code>`.

---

## Mode 2 — Vietnamese Props, NPCs & Buildings

- **Prompt format:** `"Stylized cozy Vietnamese 3D game asset, [object], soft rounded edges, matte hand-painted PBR texture, warm natural colors, clean silhouette, solid white background, no pedestal, no text."`
- **Before exporting to repo:** Check real-world scale (`1 unit = 1 m`), set origin to bottom center `(0, 0, 0)`, apply transforms, compress textures to WebP (`1024 px` default, `2048 px` only for large hero buildings) + Draco.

---

## Common Mistakes

| Mistake | Result | Fix |
|---|---|---|
| Generating outfit without attaching `design/presets/*_ref.png` | Random face that doesn't match player character | Always attach the matching `*_ref.png` |
| Turning Segmentation ON | Multiple meshes/materials break `PresetAvatar` | Always keep Segmentation **OFF** |
| Turning Enhance Image ON | AI redraws face & hairstyle | Keep Enhance Image **OFF** when using ref image |
| Floor-length Ao Dai / touching legs | Mixamo auto-rig fuses both legs together | Hem above knees + clear white gap between legs |
| Exporting unrigged mesh (`Skins: 0`) | Character stuck in A-pose in game | Run **Humanoid (Mixamo)** Auto-Rig before export |
