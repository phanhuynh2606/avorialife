# Nhà tắm sân vườn — thành phần theo analysis.md (m; gốc giữa chân mặt trước, +Z ra trước, +Y lên). Ảnh: 196 px/m.
import math

MATERIALS = [
    {"id": "bamboo", "name": "Woven bamboo mat", "cls": "fabric", "color": "#dba64c", "secondary": ["#c48d34", "#e8bf6a"], "roughness": 0.85},
    {"id": "batten", "name": "Bamboo batten", "cls": "wood", "color": "#d6a44e", "roughness": 0.7},
    {"id": "wood", "name": "Timber frame", "cls": "wood", "color": "#b8742f", "secondary": ["#9c5f24"], "roughness": 0.7,
     "overrides": [{"id": "wood-wear", "kind": "scratch", "region": "door edges and post corners", "color": "#d09454", "roughnessDelta": -0.1}]},
    {"id": "wood_dark", "name": "Dark timber", "cls": "wood", "color": "#8a5225", "roughness": 0.7},
    {"id": "brick", "name": "Red brick base", "cls": "stone", "color": "#c9653d", "secondary": ["#a94f2f", "#d88a63"], "roughness": 0.85,
     "overrides": [{"id": "brick-moss", "kind": "stain", "region": "lower brick course", "color": "#8a8a52", "roughnessDelta": 0.05}]},
    {"id": "tile", "name": "Terracotta roof tile", "cls": "ceramic", "color": "#d46a3a", "secondary": ["#b4532c", "#e48a58"], "roughness": 0.7},
    {"id": "floor", "name": "Stone floor slabs", "cls": "stone", "color": "#a3968a", "roughness": 0.9},
    {"id": "jar", "name": "Glazed clay jar", "cls": "ceramic", "color": "#8e3f22", "secondary": ["#6e2c16"], "roughness": 0.25},
    {"id": "ladle", "name": "Coconut-shell ladle", "cls": "wood", "color": "#6b4226", "roughness": 0.6},
    {"id": "bucket", "name": "Red plastic bucket", "cls": "plastic", "color": "#d8322e", "roughness": 0.35},
    {"id": "towel", "name": "Cream towel", "cls": "fabric", "color": "#eee4d2", "roughness": 0.95},
    {"id": "towel_stripe", "name": "Towel blue stripe", "cls": "fabric", "color": "#6f8fbf", "roughness": 0.95},
    {"id": "soap", "name": "Soap bar", "cls": "plastic", "color": "#f1d79c", "roughness": 0.6},
    {"id": "dish", "name": "Soap dish", "cls": "ceramic", "color": "#e9e9e6", "roughness": 0.3},
    {"id": "iron", "name": "Iron fittings", "cls": "metal", "color": "#5a5550", "roughness": 0.5, "metalness": 0.6},
    {"id": "pipe", "name": "Bamboo pipe", "cls": "wood", "color": "#d8b25a", "roughness": 0.6},
]

PARTS = []
def part(id, name, level, prim, size, pos, mat, parent="base", rot=(0, 0, 0), **kw):
    PARTS.append({"id": id, "name": name, "level": level, "prim": prim, "size": size, "pos": pos, "mat": mat, "parent": parent, "rot": rot, **kw})

W, D = 2.0, 2.0          # mặt bằng
HF, HB = 1.76, 2.2       # cao mép trước / mép sau (mái một dốc dốc ra trước)
Z0 = -D / 2              # tâm theo chiều sâu
SLOPE = math.atan2(HB - HF, D)

# ── Macro ──
part("base", "Red brick base", "macro", "box", (W, 0.24, D), (0, 0.12, Z0), "brick", parent=None, importance=1.0,
     features=[{"id": "brick-courses", "kind": "groove", "description": "two brick courses with mortar joints"}])
part("wall_l", "Left woven wall", "macro", "box", (0.04, 1.62, D - 0.12), (-W / 2 + 0.04, 1.05, Z0), "bamboo", importance=0.9,
     features=[{"id": "weave", "kind": "linework", "description": "herringbone bamboo weave"}])
part("wall_r", "Right woven wall", "macro", "box", (0.04, 1.62, D - 0.12), (W / 2 - 0.04, 1.05, Z0), "bamboo", importance=0.9)
# phên chéo bịt khe tam giác giữa tường hông (cao 1,86 m) và mái dốc (lên tới 2,2 m ở sau)
for i, x in enumerate((-W / 2 + 0.04, W / 2 - 0.04)):
    part(f"gable_fill_{i}", "Sloped woven gable fill", "meso", "box", (0.04, 0.5, D - 0.12), (x, (HF + HB) / 2 - 0.12, Z0), "bamboo", rot=(SLOPE, 0, 0))
part("wall_back", "Back woven wall", "macro", "box", (W - 0.12, 1.9, 0.04), (0, 1.2, -D + 0.04), "bamboo", importance=0.8)
part("roof", "Pent terracotta roof", "macro", "box", (W + 0.28, 0.06, D + 0.3), (0, (HF + HB) / 2 + 0.05, Z0 + 0.05), "tile", rot=(SLOPE, 0, 0), importance=0.95,
     features=[{"id": "barrel-tiles", "kind": "ridge", "description": "rows of barrel tiles running front-to-back"}])
part("door", "Open plank door", "macro", "box", (0.56, 1.5, 0.05), (0.73, 1.0, 0.16), "wood", rot=(0, -0.45, 0), importance=0.85,
     features=[{"id": "door-planks", "kind": "groove", "description": "4 vertical planks"}])
# ── Meso: khung + mặt trước ──
for i, (x, z, h) in enumerate(((-W / 2, 0, HF), (W / 2, 0, HF), (-W / 2, -D, HB), (W / 2, -D, HB))):
    part(f"post_{i}", "Corner timber post", "meso", "box", (0.12, h - 0.24, 0.12), (x + (0.06 if x < 0 else -0.06), 0.24 + (h - 0.24) / 2, z + (-0.06 if z == 0 else 0.06)), "wood")
part("front_panel", "Front woven panel (left of door)", "meso", "box", (0.42, 1.36, 0.04), (-0.72, 0.96, -0.04), "bamboo")
part("door_post", "Door-side post", "meso", "box", (0.09, 1.36, 0.1), (-0.48, 0.96, -0.04), "wood")
part("lintel", "Front lintel beam", "meso", "box", (W, 0.12, 0.12), (0, 1.66, -0.04), "wood")
part("top_rail", "Upper front rail", "meso", "box", (W - 0.2, 0.06, 0.06), (0, 1.47, -0.02), "wood_dark")
part("floor_in", "Stone floor slabs", "meso", "box", (W - 0.2, 0.02, D - 0.2), (0, 0.25, Z0), "floor")
part("threshold", "Brick threshold", "meso", "box", (0.95, 0.06, 0.18), (-0.02, 0.27, 0.0), "brick")
for i, x in enumerate((-0.85, -0.42, 0.42, 0.85)):
    part(f"joist_{i}", "Roof joist end block", "micro", "box", (0.12, 0.08, 0.14), (x, HF - 0.02, 0.04), "batten", parent="lintel")
for i, y in enumerate((0.45, 1.15)):
    part(f"rail_l_{i}", "Left wall bamboo rail", "micro", "box", (0.05, 0.05, D - 0.2), (-W / 2 - 0.005, y, Z0), "batten", parent="wall_l")
    part(f"rail_f_{i}", "Front panel bamboo rail", "micro", "box", (0.42, 0.05, 0.05), (-0.72, y, 0.0), "batten", parent="front_panel")
# ngói ống: 8 hàng chạy dọc mái + nóc sau
for i in range(10):
    part(f"tile_row_{i}", "Barrel tile row", "meso", "cylinder", (0.14, D + 0.28, 0.14), (-W / 2 - 0.12 + (i + 0.5) * (W + 0.24) / 10, (HF + HB) / 2 + 0.09, Z0 + 0.05), "tile", parent="roof",
         rot=(SLOPE + math.pi / 2, 0, 0))
part("ridge", "Back ridge cap", "meso", "cylinder", (0.14, W + 0.28, 0.14), (0, HB + 0.18, -D - 0.12), "tile", parent="roof", rot=(0, 0, math.pi / 2))
# cửa: ván dọc + nẹp ngang + vòng sắt (gắn theo cánh cửa đã mở)
for i, y in enumerate((0.45, 1.0, 1.55)):
    part(f"door_brace_{i}", "Door batten", "micro", "box", (0.56, 0.08, 0.04), (0.73 + 0.0, y, 0.16 + 0.04), "wood_dark", parent="door", rot=(0, -0.45, 0))
part("door_ring", "Iron door ring", "micro", "torus", (0.14, 0.14, 0.03), (0.9, 1.0, 0.33), "iron", parent="door", rot=(0, -0.45, 0))
# ── Meso: đồ trong nhà tắm ──
part("jar", "Big glazed water jar (chum)", "meso", "ellipsoid", (0.62, 0.78, 0.62), (0.18, 0.66, -1.35), "jar", topo="continuous-sculpt", why="lathed glazed jar", importance=0.9,
     features=[{"id": "glaze-drip", "kind": "gloss", "description": "darker glaze drips from the shoulder"}])
part("jar_rim", "Jar mouth rim", "micro", "cylinder", (0.4, 0.06, 0.4), (0.18, 1.04, -1.35), "jar", parent="jar")
part("ladle_bowl", "Coconut ladle bowl", "micro", "ellipsoid", (0.2, 0.12, 0.2), (0.12, 1.12, -1.3), "ladle", parent="jar_rim", topo="continuous-sculpt", why="shell bowl")
part("ladle_handle", "Ladle bamboo handle", "micro", "cylinder", (0.03, 0.5, 0.03), (0.36, 1.12, -1.2), "pipe", parent="ladle_bowl", rot=(0, 0, math.pi / 2 - 0.25))
part("bucket", "Red plastic bucket", "meso", "cylinder", (0.32, 0.3, 0.32), (0.42, 0.41, -0.75), "bucket", parent="floor_in")
part("stool_top", "Small wooden stool top", "meso", "box", (0.42, 0.05, 0.3), (-0.42, 0.62, -1.25), "wood", parent="floor_in")
for i, (dx, dz) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
    part(f"stool_leg_{i}", "Stool leg", "micro", "cylinder", (0.05, 0.36, 0.05), (-0.42 + dx * 0.16, 0.44, -1.25 + dz * 0.1), "wood_dark", parent="stool_top")
part("dish", "Soap dish", "micro", "cylinder", (0.18, 0.02, 0.18), (-0.46, 0.66, -1.25), "dish", parent="stool_top")
part("soap", "Soap bar", "micro", "box", (0.1, 0.05, 0.06), (-0.46, 0.69, -1.25), "soap", parent="dish")
part("towel", "Hanging towel", "meso", "box", (0.2, 0.6, 0.02), (-0.3, 1.12, -1.9), "towel", parent="wall_back")
for i, y in enumerate((0.92, 0.97)):
    part(f"towel_stripe_{i}", "Towel stripe", "micro", "box", (0.205, 0.02, 0.022), (-0.3, y, -1.9), "towel_stripe", parent="towel")
part("peg", "Towel peg", "micro", "cylinder", (0.03, 0.12, 0.03), (-0.3, 1.43, -1.92), "iron", parent="wall_back", rot=(math.pi / 2, 0, 0))
# ống tre dẫn nước xuyên tường trái
part("pipe", "Bamboo water pipe", "meso", "cylinder", (0.09, 0.5, 0.09), (-1.2, 1.02, -0.55), "pipe", parent="wall_l", rot=(0, 0, math.pi / 2))
part("pipe_band", "Pipe binding", "micro", "cylinder", (0.1, 0.03, 0.1), (-1.32, 1.02, -0.55), "wood_dark", parent="pipe", rot=(0, 0, math.pi / 2))

SILHOUETTE = {"boundingShape": "2 x 2 m hut, pent roof 1.76 m front to 2.2 m back, door swung out on right",
              "aspectRatios": [{"name": "width:height", "value": 0.95}], "symmetry": "asymmetric (door right, panel left)",
              "dominantCurves": ["barrel tile rows", "glazed jar"], "negativeSpaces": ["door opening 0.95 x 1.35 m"],
              "landmarks": ["roof eave", "open door", "jar", "bamboo pipe left"]}
VIEWS = [{"id": "full-object", "view": "front", "imageRegion": {"x": 0, "y": 0, "width": 1, "height": 1, "units": "normalized"}, "observations": ["front with open door"], "confidence": 0.9},
         {"id": "side", "view": "left side", "imageRegion": {"x": 0, "y": 0, "width": 1, "height": 1, "units": "normalized"}, "observations": ["pent roof profile, pipe"], "confidence": 0.85}]
REPEAT = [{"id": "barrel-tiles", "componentRefs": [f"tile_row_{i}" for i in range(10)], "pattern": "linear", "count": 10, "axis": "x"},
          {"id": "posts", "componentRefs": [f"post_{i}" for i in range(4)], "pattern": "grid", "count": 4}]
FEATURES = [
    {"id": "overall-silhouette", "name": "Hut + pent tiled roof + open door", "tier": "critical", "passIds": ["blockout"], "minimumScore": 0.75, "mustPass": True, "componentRefs": ["base", "roof", "door"], "evidenceRefs": ["full-object"]},
    {"id": "woven-walls-roof", "name": "Woven bamboo walls with timber frame and barrel-tile roof", "tier": "critical", "passIds": ["structural-pass", "form-refinement", "material-pass"], "minimumScore": 0.72, "mustPass": True, "componentRefs": ["wall_l", "roof"], "evidenceRefs": ["full-object"]},
    {"id": "bath-props", "name": "Glazed jar with ladle, red bucket, stool with soap, towel", "tier": "important", "passIds": ["form-refinement", "material-pass"], "minimumScore": 0.68, "mustPass": False, "componentRefs": ["jar", "bucket", "stool_top", "towel"], "evidenceRefs": ["full-object"]},
]
DETAILS = [
    {"id": "d-roof", "kind": "ridge", "description": "barrel tile rows on pent roof", "region": {"x": 0.14, "y": 0.04, "width": 0.72, "height": 0.2, "units": "normalized"}, "scale": "meso", "affects": "silhouette", "mapsTo": {"type": "component", "ref": "roof"}, "evidenceRef": "views/front.png", "confidence": 0.9},
    {"id": "d-weave", "kind": "linework", "description": "herringbone bamboo weave walls", "region": {"x": 0.3, "y": 0.3, "width": 0.08, "height": 0.5, "units": "normalized"}, "scale": "micro", "affects": "material", "mapsTo": {"type": "component", "ref": "wall_l"}, "evidenceRef": "views/front.png", "confidence": 0.85},
    {"id": "d-door", "kind": "contour", "description": "plank door swung open with iron ring", "region": {"x": 0.65, "y": 0.28, "width": 0.15, "height": 0.6, "units": "normalized"}, "scale": "meso", "affects": "silhouette", "mapsTo": {"type": "component", "ref": "door"}, "evidenceRef": "views/front.png", "confidence": 0.85},
    {"id": "d-jar", "kind": "gloss", "description": "glossy glazed brown jar", "region": {"x": 0.47, "y": 0.5, "width": 0.15, "height": 0.3, "units": "normalized"}, "scale": "meso", "affects": "identity", "mapsTo": {"type": "component", "ref": "jar"}, "evidenceRef": "views/front.png", "confidence": 0.85},
    {"id": "d-bucket", "kind": "contour", "description": "red plastic bucket", "region": {"x": 0.55, "y": 0.7, "width": 0.09, "height": 0.12, "units": "normalized"}, "scale": "micro", "affects": "identity", "mapsTo": {"type": "component", "ref": "bucket"}, "evidenceRef": "views/front.png", "confidence": 0.85},
    {"id": "d-towel", "kind": "stitch", "description": "cream towel with two blue stripes", "region": {"x": 0.32, "y": 0.35, "width": 0.06, "height": 0.25, "units": "normalized"}, "scale": "micro", "affects": "identity", "mapsTo": {"type": "component", "ref": "towel"}, "evidenceRef": "views/front.png", "confidence": 0.8},
    {"id": "d-stool", "kind": "contour", "description": "wooden stool with soap dish", "region": {"x": 0.3, "y": 0.68, "width": 0.12, "height": 0.15, "units": "normalized"}, "scale": "micro", "affects": "identity", "mapsTo": {"type": "component", "ref": "stool_top"}, "evidenceRef": "views/front.png", "confidence": 0.8},
    {"id": "d-pipe", "kind": "contour", "description": "bamboo water pipe through left wall", "region": {"x": 0.1, "y": 0.46, "width": 0.08, "height": 0.05, "units": "normalized"}, "scale": "micro", "affects": "identity", "mapsTo": {"type": "component", "ref": "pipe"}, "evidenceRef": "views/front.png", "confidence": 0.8},
    {"id": "d-brick", "kind": "groove", "description": "brick base courses", "region": {"x": 0.14, "y": 0.8, "width": 0.72, "height": 0.08, "units": "normalized"}, "scale": "micro", "affects": "material", "mapsTo": {"type": "component", "ref": "base"}, "evidenceRef": "views/front.png", "confidence": 0.85},
]
TRIS = 20000
OBJECT_CLASS = {"primaryType": "rustic countryside bathhouse hut", "primaryDomain": "object",
                "formLanguage": ["geometric timber frame", "woven panels", "rounded jar"], "structureKind": ["frame+infill hut", "pent roof", "hinged door"],
                "motionPotential": ["door swing"], "materialFamilies": ["bamboo weave", "timber", "brick", "terracotta tile", "glazed clay", "plastic", "fabric"],
                "notes": "From analysis of nha_tam 4-view sheet"}

