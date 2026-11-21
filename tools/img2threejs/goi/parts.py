# Tiệm Gội Đầu — thành phần theo analysis.md (m; gốc giữa chân mặt tiền, +Z ra phố, +Y lên)
import math

MATERIALS = [
    {"id": "stucco", "cls": "stone", "name": "Cream stucco", "color": "#f3dfb3", "secondary": ["#d9c08e", "#b8a46a"], "roughness": 0.9,
     "overrides": [{"id": "base-moss", "kind": "stain", "region": "wall base 0-0.4 m", "color": "#a3a067", "roughnessDelta": 0.05}]},
    {"id": "sage", "cls": "stone", "name": "Sage painted trim", "color": "#8fae86", "secondary": ["#7a9a72"], "roughness": 0.8},
    {"id": "tile", "cls": "ceramic", "name": "Terracotta tile", "color": "#c96a4a", "secondary": ["#b45a3c", "#d98a6a"], "roughness": 0.7},
    {"id": "tile_in", "cls": "ceramic", "name": "Interior floor tile", "color": "#df8f6c", "secondary": ["#c97a5a"], "roughness": 0.6},
    {"id": "roof", "cls": "stone", "name": "Roof slab plaster", "color": "#e3cfa2", "roughness": 0.9},
    {"id": "shutter", "cls": "metal", "name": "Mint painted steel shutter", "color": "#86b69c", "secondary": ["#6f9c84"], "roughness": 0.5, "metalness": 0.3},
    {"id": "canvas_pink", "cls": "fabric", "name": "Awning canvas pink", "color": "#e86b7a", "roughness": 0.85},
    {"id": "canvas_cream", "cls": "fabric", "name": "Awning canvas cream", "color": "#f6e8cf", "roughness": 0.85},
    {"id": "sign", "cls": "wood", "name": "Signboard panel", "color": "#f2e2c4", "roughness": 0.8},
    {"id": "wood", "cls": "wood", "name": "Varnished wood", "color": "#8a4e2b", "secondary": ["#6e3c20"], "roughness": 0.6},
    {"id": "iron", "cls": "metal", "name": "Dark iron", "color": "#4a4440", "roughness": 0.5, "metalness": 0.7},
    {"id": "leather", "cls": "fabric", "name": "Brown leather", "color": "#8a4e36", "secondary": ["#6a3a26"], "roughness": 0.45},
    {"id": "leather_dark", "cls": "fabric", "name": "Dark leather/base", "color": "#4e2c20", "roughness": 0.5},
    {"id": "ceramic", "cls": "ceramic", "name": "White ceramic", "color": "#f4f2ec", "roughness": 0.2},
    {"id": "chrome", "cls": "metal", "name": "Chrome", "color": "#c9ced2", "roughness": 0.3, "metalness": 0.55},
    {"id": "pedestal", "cls": "wood", "name": "Basin pedestal", "color": "#5a4436", "roughness": 0.5},
    {"id": "glass", "cls": "glass", "name": "Mirror glass", "color": "#cfe2e4", "roughness": 0.05, "metalness": 0.6},
    {"id": "clockface", "cls": "plastic", "name": "Clock face", "color": "#fbf8f0", "roughness": 0.4},
    {"id": "interior", "cls": "stone", "name": "Interior warm plaster", "color": "#e8cf9f", "roughness": 0.9},
    {"id": "plastic_blue", "cls": "plastic", "name": "Blue plastic", "color": "#6f8fd8", "roughness": 0.4},
    {"id": "clay", "cls": "ceramic", "name": "Terracotta pot", "color": "#b8613a", "roughness": 0.8},
    {"id": "leaf", "cls": "unknown", "name": "Foliage", "color": "#5f9a3c", "secondary": ["#7fb84e", "#3f7a2c"], "roughness": 0.7},
    {"id": "towel_pink", "cls": "fabric", "name": "Towel pink", "color": "#e7a6c1", "roughness": 0.95},
    {"id": "towel_lilac", "cls": "fabric", "name": "Towel lilac", "color": "#c7a6e0", "roughness": 0.95},
    {"id": "towel_cream", "cls": "fabric", "name": "Towel cream", "color": "#f3eadb", "roughness": 0.95},
    {"id": "bottle_pink", "cls": "plastic", "name": "Bottle pink", "color": "#e98fb0", "roughness": 0.3},
    {"id": "bottle_lilac", "cls": "plastic", "name": "Bottle lilac", "color": "#b48ad8", "roughness": 0.3},
    {"id": "bottle_yellow", "cls": "plastic", "name": "Bottle yellow", "color": "#f2c94c", "roughness": 0.3},
    {"id": "bottle_green", "cls": "plastic", "name": "Bottle green", "color": "#7cc47a", "roughness": 0.3},
    {"id": "bottle_teal", "cls": "plastic", "name": "Bottle teal", "color": "#5fb8c0", "roughness": 0.3},
]

PARTS = []
def part(id, name, level, prim, size, pos, mat, parent="plinth", rot=(0, 0, 0), **kw):
    PARTS.append({"id": id, "name": name, "level": level, "prim": prim, "size": size, "pos": pos, "mat": mat, "parent": parent, "rot": rot, **kw})

# ── Macro: vỏ nhà ──
part("plinth", "Tiled floor plinth", "macro", "box", (3.1, 0.2, 3.1), (0, 0.1, -1.5), "tile", parent=None, importance=1.0,
     features=[{"id": "tile-joints", "kind": "groove", "description": "grout lines on plinth course"}])
part("wall_l", "Left side wall", "macro", "box", (0.25, 2.6, 3.0), (-1.375, 1.5, -1.5), "stucco", importance=0.9,
     features=[{"id": "base-moss", "kind": "stain", "description": "mossy stain band at wall base"}, {"id": "breeze-vent", "kind": "hole", "description": "3 breeze blocks near top"}])
part("wall_r", "Right side wall", "macro", "box", (0.25, 2.6, 3.0), (1.375, 1.5, -1.5), "stucco", importance=0.9)
part("wall_back", "Back wall", "macro", "box", (2.5, 2.6, 0.2), (0, 1.5, -2.9), "stucco", importance=0.8)
part("roof", "Flat roof slab", "macro", "box", (3.22, 0.1, 3.22), (0, 3.17, -1.5), "roof", importance=0.8)
part("awning", "Striped canvas awning", "macro", "box", (3.1, 0.04, 0.75), (0, 2.6, 0.35), "canvas_pink", rot=(0.45, 0, 0), importance=0.9,
     features=[{"id": "stripe-pattern", "kind": "decal", "description": "5 cream stripes over pink base"}, {"id": "scallop-valance", "kind": "contour", "description": "10 half-disc scallops on front edge"}])
# ── Meso: mặt tiền ──
part("pilaster_l", "Left front pilaster", "meso", "box", (0.35, 2.6, 0.3), (-1.35, 1.5, -0.1), "stucco")
part("pilaster_r", "Right front pilaster", "meso", "box", (0.35, 2.6, 0.3), (1.35, 1.5, -0.1), "stucco")
part("lintel", "Front lintel", "meso", "box", (3.0, 0.45, 0.3), (0, 2.575, -0.1), "stucco")
part("cornice_low", "Lower sage cornice band", "meso", "box", (3.25, 0.12, 3.25), (0, 2.82, -1.5), "sage")
part("cornice_top", "Upper sage cornice band", "meso", "box", (3.3, 0.1, 3.3), (0, 3.07, -1.5), "sage")
part("sign_frame", "Signboard wood frame", "meso", "box", (2.05, 0.6, 0.06), (0, 3.12, 0.08), "wood", parent="roof")
part("sign_panel", "Blank signboard panel", "meso", "box", (1.91, 0.48, 0.04), (0, 3.12, 0.12), "sign", parent="sign_frame",
     features=[{"id": "sign-blank", "kind": "decal", "description": "blank panel reserved for in-game shop name"}])
part("shutter", "Half-raised roll shutter", "meso", "box", (2.3, 0.5, 0.06), (0, 2.1, -0.14), "shutter", parent="lintel",
     features=[{"id": "shutter-slats", "kind": "groove", "description": "horizontal slat grooves every 9 cm"}])
part("shutter_roll", "Shutter roll drum", "meso", "cylinder", (0.22, 2.4, 0.22), (0, 2.38, -0.2), "shutter", parent="lintel", rot=(0, 0, math.pi / 2))
part("step", "Front tiled step", "meso", "box", (3.2, 0.2, 0.5), (0, 0.1, 0.25), "tile")
part("floor_in", "Interior floor tile", "meso", "box", (2.5, 0.02, 2.7), (0, 0.21, -1.5), "tile_in")
part("wall_in_back", "Interior back wall plaster", "meso", "box", (2.5, 2.4, 0.02), (0, 1.4, -2.79), "interior", parent="wall_back")
part("vent", "Breeze-block vent (left wall)", "meso", "box", (0.04, 0.35, 0.8), (-1.51, 2.05, -1.3), "interior", parent="wall_l")
for i, s in enumerate((-1, 1)):
    part(f"bracket_{i}", "Awning iron bracket", "micro", "box", (0.04, 0.04, 0.55), (s * 1.42, 2.35, 0.22), "iron", parent="awning", rot=(-0.75, 0, 0))
for i in range(5):
    part(f"stripe_{i}", "Awning cream stripe", "meso", "box", (0.31, 0.045, 0.75), (-1.24 + i * 0.62, 2.605, 0.35), "canvas_cream", parent="awning", rot=(0.45, 0, 0))
for i in range(10):
    part(f"scallop_{i}", "Awning scalloped valance", "meso", "ellipsoid", (0.31, 0.2, 0.03), (-1.395 + i * 0.31, 2.44, 0.69), "canvas_cream" if i % 2 else "canvas_pink", parent="awning")
# ── Meso: trạm gội ──
part("basin_ped", "Basin pedestal", "meso", "box", (0.4, 0.75, 0.4), (-0.55, 0.575, -2.55), "pedestal", parent="wall_back")
part("basin", "Ceramic wash basin", "meso", "ellipsoid", (0.62, 0.26, 0.52), (-0.55, 1.05, -2.55), "ceramic", parent="basin_ped", topo="continuous-sculpt", why="smooth ceramic bowl", prim_note="ellipsoid")
part("faucet", "Chrome faucet", "micro", "cylinder", (0.04, 0.32, 0.04), (-0.55, 1.28, -2.76), "chrome", parent="basin")
part("chair_base", "Chair base", "meso", "box", (0.6, 0.2, 0.42), (0.25, 0.3, -2.35), "leather_dark")
part("chair_seat", "Chair padded seat", "meso", "ellipsoid", (0.95, 0.3, 0.62), (0.28, 0.52, -2.35), "leather", parent="chair_base", topo="continuous-sculpt", why="padded cushion")
part("chair_back", "Chair reclined backrest", "meso", "ellipsoid", (0.75, 0.26, 0.58), (-0.2, 0.78, -2.38), "leather", parent="chair_base", rot=(0, 0, -0.55), topo="continuous-sculpt", why="padded cushion, head end rests on basin rim")
part("chair_foot", "Chair footrest", "meso", "ellipsoid", (0.62, 0.22, 0.52), (0.92, 0.42, -2.35), "leather", parent="chair_base", rot=(0, 0, -0.3), topo="continuous-sculpt", why="padded cushion")
for i, z in enumerate((-2.05, -2.65)):
    part(f"arm_{i}", "Chair armrest", "micro", "box", (0.5, 0.1, 0.1), (0.28, 0.7, z), "leather_dark", parent="chair_base")
part("mirror_frame", "Wall mirror frame", "meso", "box", (0.56, 0.66, 0.04), (-0.38, 1.42, -2.76), "wood", parent="wall_in_back")
part("mirror", "Mirror glass", "micro", "box", (0.46, 0.56, 0.02), (-0.38, 1.42, -2.735), "glass", parent="mirror_frame")
part("clock_rim", "Wall clock rim", "micro", "cylinder", (0.3, 0.04, 0.3), (0.47, 1.6, -2.76), "wood", parent="wall_in_back", rot=(math.pi / 2, 0, 0))
part("clock_face", "Clock face", "micro", "cylinder", (0.25, 0.02, 0.25), (0.47, 1.6, -2.735), "clockface", parent="clock_rim", rot=(math.pi / 2, 0, 0))
for i, y in enumerate((0.92, 1.2)):
    part(f"shelf_{i}", "Wall shelf board", "micro", "box", (0.78, 0.04, 0.25), (0.67, y, -2.66), "wood", parent="wall_in_back")
for i, m in enumerate(("bottle_pink", "bottle_lilac", "bottle_yellow", "bottle_green", "bottle_teal")):
    part(f"bottle_{i}", "Shampoo bottle", "micro", "cylinder", (0.1, 0.28, 0.1), (0.36 + i * 0.155, 1.36, -2.66), m, parent="shelf_1")
for i, m in enumerate(("towel_cream", "towel_cream", "towel_lilac")):
    part(f"towel_{i}", "Folded towel", "micro", "box", (0.62, 0.065, 0.2), (0.67, 0.975 + i * 0.07, -2.66), m, parent="shelf_0")
part("fern_pot", "Hanging fern basket", "meso", "cylinder", (0.3, 0.2, 0.3), (-1.05, 1.75, -0.75), "clay", parent="lintel")
for i in range(6):
    a = i / 6 * math.tau
    part(f"frond_{i}", "Fern frond (drooping)", "micro", "ellipsoid", (0.12, 0.05, 0.42), (-1.05 + math.sin(a) * 0.2, 1.62, -0.75 + math.cos(a) * 0.2), "leaf", parent="fern_pot", rot=(1.0, a, 0), topo="continuous-sculpt", why="leaf blade")
part("trolley_top", "Trolley top tray", "meso", "box", (0.4, 0.03, 0.34), (-1.0, 0.98, -2.3), "chrome")
part("trolley_low", "Trolley lower tray", "micro", "box", (0.4, 0.03, 0.34), (-1.0, 0.6, -2.3), "chrome", parent="trolley_top")
for i, (dx, dz) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
    part(f"trolley_post_{i}", "Trolley post", "micro", "cylinder", (0.025, 0.78, 0.025), (-1.0 + dx * 0.18, 0.6, -2.3 + dz * 0.15), "chrome", parent="trolley_top")
part("trolley_bottle", "Spray bottle", "micro", "cylinder", (0.08, 0.2, 0.08), (-1.05, 1.1, -2.3), "towel_cream", parent="trolley_top")
part("trolley_towel", "Hanging lilac towel", "micro", "box", (0.04, 0.4, 0.22), (-0.78, 0.8, -2.3), "towel_lilac", parent="trolley_top")
# ── Meso: đồ ngoài bậc ──
part("stool_seat", "Blue plastic stool seat", "meso", "box", (0.34, 0.04, 0.34), (0.65, 0.57, 0.4), "plastic_blue", parent="step")
for i, (dx, dz) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
    part(f"stool_leg_{i}", "Stool leg", "micro", "cylinder", (0.045, 0.36, 0.045), (0.65 + dx * 0.13, 0.38, 0.4 + dz * 0.13), "plastic_blue", parent="stool_seat")
part("pot", "Terracotta plant pot", "meso", "cylinder", (0.4, 0.38, 0.4), (1.2, 0.39, 0.45), "clay", parent="step")
for i in range(7):
    a = i / 7 * math.tau
    part(f"leaf_{i}", "Broad plant leaf", "micro", "ellipsoid", (0.24, 0.06, 0.62), (1.2 + math.sin(a) * 0.16, 0.58 + 0.27 + (i % 2) * 0.08, 0.45 + math.cos(a) * 0.16), "leaf", parent="pot", rot=(-1.05, a, 0), topo="continuous-sculpt", why="leaf blade")

SILHOUETTE = {
    "boundingShape": "cuboid shell 3.1 x 3.0 x 3.1 m with signboard rising to 3.75 m and awning projecting 0.9 m forward",
    "aspectRatios": [{"name": "width:height(incl sign)", "value": 0.83}],
    "symmetry": "bilateral shell about x=0; interior asymmetric",
    "dominantCurves": ["awning scalloped valance", "basin bowl", "padded chair"],
    "negativeSpaces": ["front opening 2.3 x 2.0 m below shutter", "gap between awning and lintel"],
    "landmarks": ["signboard centre", "awning valance", "basin+chair at back wall", "stool+pot outside right"],
}
VIEWS = [
    {"id": "full-object", "view": "front", "imageRegion": {"x": 0, "y": 0, "width": 1, "height": 1, "units": "normalized"}, "observations": ["front orthographic; interior visible"], "confidence": 0.9},
    {"id": "three-quarter", "view": "front-left 3/4", "imageRegion": {"x": 0, "y": 0, "width": 1, "height": 1, "units": "normalized"}, "observations": ["side wall vent, depth ~3 m"], "confidence": 0.85},
    {"id": "side", "view": "left side", "imageRegion": {"x": 0, "y": 0, "width": 1, "height": 1, "units": "normalized"}, "observations": ["solid side wall, awning profile"], "confidence": 0.85},
    {"id": "back", "view": "back 3/4", "imageRegion": {"x": 0, "y": 0, "width": 1, "height": 1, "units": "normalized"}, "observations": ["solid back wall, flat roof top"], "confidence": 0.8},
]
REPEAT = [
    {"id": "awning-stripes", "componentRefs": [f"stripe_{i}" for i in range(5)], "pattern": "linear", "count": 5, "spacing": 0.62, "axis": "x"},
    {"id": "awning-scallops", "componentRefs": [f"scallop_{i}" for i in range(10)], "pattern": "linear", "count": 10, "spacing": 0.31, "axis": "x"},
    {"id": "shampoo-bottles", "componentRefs": [f"bottle_{i}" for i in range(5)], "pattern": "linear", "count": 5, "spacing": 0.17, "axis": "x"},
    {"id": "plant-leaves", "componentRefs": [f"leaf_{i}" for i in range(7)], "pattern": "radial", "count": 7, "axis": "y"},
]
FEATURES = [
    {"id": "overall-silhouette", "name": "Cuboid kiosk + signboard + projecting awning silhouette", "tier": "critical", "passIds": ["blockout"], "minimumScore": 0.75, "mustPass": True, "componentRefs": ["plinth", "roof", "awning"], "evidenceRefs": ["full-object"]},
    {"id": "striped-awning", "name": "Pink/cream striped scalloped awning", "tier": "critical", "passIds": ["structural-pass", "form-refinement", "material-pass"], "minimumScore": 0.75, "mustPass": True, "componentRefs": ["awning"], "evidenceRefs": ["full-object"]},
    {"id": "wash-station", "name": "Reclining chair with head into white basin", "tier": "critical", "passIds": ["structural-pass", "form-refinement"], "minimumScore": 0.7, "mustPass": True, "componentRefs": ["chair_base", "basin"], "evidenceRefs": ["full-object"]},
    {"id": "back-wall-props", "name": "Mirror, clock, shelf with bottles and towels", "tier": "important", "passIds": ["form-refinement", "material-pass"], "minimumScore": 0.7, "mustPass": False, "componentRefs": ["mirror_frame", "clock_rim", "shelf_1"], "evidenceRefs": ["full-object"]},
    {"id": "exterior-props", "name": "Blue stool and potted plant on the step", "tier": "important", "passIds": ["form-refinement"], "minimumScore": 0.65, "mustPass": False, "componentRefs": ["stool_seat", "pot"], "evidenceRefs": ["full-object"]},
]
DETAILS = [
    {"id": "d-awning", "kind": "decal", "description": "alternating pink/cream stripes with scalloped valance", "region": {"x": 0.14, "y": 0.26, "width": 0.72, "height": 0.16, "units": "normalized"}, "scale": "meso", "affects": "silhouette+color", "mapsTo": {"type": "component", "ref": "awning"}, "evidenceRef": "views/front.png", "confidence": 0.9},
    {"id": "d-shutter", "kind": "contour", "description": "half-raised mint roll shutter with horizontal slats", "region": {"x": 0.18, "y": 0.4, "width": 0.6, "height": 0.1, "units": "normalized"}, "scale": "meso", "affects": "silhouette", "mapsTo": {"type": "component", "ref": "shutter"}, "evidenceRef": "views/front.png", "confidence": 0.9},
    {"id": "d-sign", "kind": "contour", "description": "blank cream signboard with wood frame on roof", "region": {"x": 0.32, "y": 0.02, "width": 0.36, "height": 0.13, "units": "normalized"}, "scale": "meso", "affects": "silhouette", "mapsTo": {"type": "component", "ref": "sign_panel"}, "evidenceRef": "views/front.png", "confidence": 0.9},
    {"id": "d-basin", "kind": "contour", "description": "white ceramic basin on dark pedestal with chrome faucet", "region": {"x": 0.38, "y": 0.6, "width": 0.14, "height": 0.2, "units": "normalized"}, "scale": "meso", "affects": "identity", "mapsTo": {"type": "component", "ref": "basin"}, "evidenceRef": "views/front.png", "confidence": 0.85},
    {"id": "d-chair", "kind": "contour", "description": "brown leather reclining shampoo chair", "region": {"x": 0.44, "y": 0.68, "width": 0.2, "height": 0.16, "units": "normalized"}, "scale": "meso", "affects": "identity", "mapsTo": {"type": "component", "ref": "chair_seat"}, "evidenceRef": "views/front.png", "confidence": 0.85},
    {"id": "d-mirror", "kind": "contour", "description": "wood-framed wall mirror", "region": {"x": 0.5, "y": 0.56, "width": 0.1, "height": 0.16, "units": "normalized"}, "scale": "micro", "affects": "identity", "mapsTo": {"type": "component", "ref": "mirror_frame"}, "evidenceRef": "views/front.png", "confidence": 0.8},
    {"id": "d-clock", "kind": "contour", "description": "round wall clock", "region": {"x": 0.68, "y": 0.52, "width": 0.06, "height": 0.08, "units": "normalized"}, "scale": "micro", "affects": "identity", "mapsTo": {"type": "component", "ref": "clock_face"}, "evidenceRef": "views/front.png", "confidence": 0.8},
    {"id": "d-bottles", "kind": "decal", "description": "row of pink/lilac/yellow/green/teal shampoo bottles", "region": {"x": 0.58, "y": 0.6, "width": 0.12, "height": 0.08, "units": "normalized"}, "scale": "micro", "affects": "color", "mapsTo": {"type": "component", "ref": "bottle_0"}, "evidenceRef": "views/front.png", "confidence": 0.8},
    {"id": "d-towels", "kind": "decal", "description": "stacked folded towels cream/lilac", "region": {"x": 0.58, "y": 0.68, "width": 0.12, "height": 0.05, "units": "normalized"}, "scale": "micro", "affects": "color", "mapsTo": {"type": "component", "ref": "towel_0"}, "evidenceRef": "views/front.png", "confidence": 0.8},
    {"id": "d-fern", "kind": "contour", "description": "hanging fern basket front-left", "region": {"x": 0.17, "y": 0.47, "width": 0.1, "height": 0.13, "units": "normalized"}, "scale": "micro", "affects": "identity", "mapsTo": {"type": "component", "ref": "fern_pot"}, "evidenceRef": "views/front.png", "confidence": 0.75},
    {"id": "d-stool", "kind": "contour", "description": "blue plastic stool on step", "region": {"x": 0.62, "y": 0.78, "width": 0.08, "height": 0.1, "units": "normalized"}, "scale": "micro", "affects": "identity", "mapsTo": {"type": "component", "ref": "stool_seat"}, "evidenceRef": "views/front.png", "confidence": 0.85},
    {"id": "d-plant", "kind": "contour", "description": "broad-leaf potted plant outside right", "region": {"x": 0.7, "y": 0.63, "width": 0.12, "height": 0.25, "units": "normalized"}, "scale": "meso", "affects": "silhouette", "mapsTo": {"type": "component", "ref": "pot"}, "evidenceRef": "views/front.png", "confidence": 0.8},
    {"id": "d-moss", "kind": "stain", "description": "mossy stain at wall base", "region": {"x": 0.12, "y": 0.8, "width": 0.76, "height": 0.08, "units": "normalized"}, "scale": "micro", "affects": "material", "mapsTo": {"type": "material", "ref": "stucco"}, "evidenceRef": "views/front.png", "confidence": 0.7},
]
TRIS = 40000
