"""Xuất tủ đồ nữ cho /lab/wardrobe từ LatestFile/avoria-tu-do-nu.blend.
blender -b avoria-tu-do-nu.blend --python-exit-code 1 -P scripts/export-wardrobe-female.py [-- THƯ_MỤC_RA]
Ô nhuộm nằm trong extras của material; driver Blender (che da, tà váy, độ cao đế) được dịch sang wardrobe-female.generated.ts."""
import ast, json, re, sys
from pathlib import Path
import bmesh
import bpy

root = Path(__file__).resolve().parents[1]
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
out = Path(args[0]) if args else root / "apps/web/public/models/characters/wardrobe/nu"
O = bpy.data.objects
arm, body = O["SmartRigArmature"], O["Base_Female"]
TOP, BOTTOM, DRESS, SHOES = "04 Áo", "05 Quần", "04 Đầm · Ngân Hà", "06 Giày dép"
ITEMS = {  # tên file: (các mesh, ô chọn trong Blender)
    "tee": (["Tee"], TOP, 1), "polo": (["Polo"], TOP, 2), "tee-base": (["Tee_Base"], TOP, 3), "blazer": (["Blazer"], TOP, 4),
    "bomber": (["Bomber"], TOP, 5), "cardigan": (["Cardigan"], TOP, 6), "ao-dai-mai": (["AoDai_Mai"], TOP, 7),
    "sweatshirt": (["Sweatshirt"], TOP, 8), "hoodie": (["Hoodie"], TOP, 9), "dress-galaxy": (["Dress_Galaxy"], DRESS, 1),
    "shorts": (["Shorts"], BOTTOM, 1), "cargo": (["Cargo"], BOTTOM, 2), "skirt-pleated": (["Skirt_Pleated", "Skirt_Liner"], BOTTOM, 3),
    "trousers-silk": (["Trousers_Silk"], BOTTOM, 4), "joggers": (["Joggers"], BOTTOM, 5), "trousers": (["Trousers"], BOTTOM, 6),
    "shoes-stardust": (["Shoes_Stardust"], SHOES, 2), "shoes-celeste": (["Shoes_Celeste"], SHOES, 3), "runner": (["Sneaker_Runner"], SHOES, 1),
    "sandals": (["Sandals"], SHOES, 4), "flipflop": (["Sandals-flipflop"], SHOES, 5), "sneakers": (["Sneakers"], SHOES, 6), "oxford": (["Oxford"], SHOES, 7),
    **{o.name: ([o.name], None, 0) for o in O if o.name.startswith("hair-")},
}
assert bpy.app.background and all(n in O for parts, *_ in ITEMS.values() for n in parts)
for prop in {p for _, p, _ in ITEMS.values() if p}:
    assert prop in arm, prop


def js(expr, names):
    """Dịch biểu thức driver (Python) sang TypeScript; gặp cú pháp lạ thì dừng thay vì đoán."""
    ops = {ast.Add: "+", ast.Sub: "-", ast.Mult: "*", ast.Div: "/", ast.Lt: "<", ast.LtE: "<=", ast.Gt: ">", ast.GtE: ">=", ast.Eq: "===", ast.NotEq: "!=="}
    def go(n):
        if isinstance(n, ast.Constant): return repr(float(n.value)).removesuffix(".0")
        if isinstance(n, ast.Name): return names[n.id]
        if isinstance(n, ast.BinOp): return f"({go(n.left)} {ops[type(n.op)]} {go(n.right)})"
        if isinstance(n, ast.UnaryOp): return f"({'!' if isinstance(n.op, ast.Not) else '-'}{go(n.operand)})"
        if isinstance(n, ast.BoolOp): return "(" + (" && " if isinstance(n.op, ast.And) else " || ").join(map(go, n.values)) + ")"
        if isinstance(n, ast.IfExp): return f"({go(n.test)} ? {go(n.body)} : {go(n.orelse)})"
        if isinstance(n, ast.Compare):
            terms = [n.left, *n.comparators]
            return "(" + " && ".join(f"{go(a)} {ops[type(o)]} {go(b)}" for a, o, b in zip(terms, n.ops, terms[1:])) + ")"
        if isinstance(n, ast.Call) and n.func.id in ("min", "max", "abs", "atan2"): return f"Math.{n.func.id}({', '.join(map(go, n.args))})"
        raise SystemExit(f"Chưa dịch được driver: {expr}")
    return go(ast.parse(expr.strip(), mode="eval").body)


def names_of(driver):
    r = {}
    for v in driver.variables:
        t = v.targets[0]
        bone = re.fullmatch(r'pose\.bones\["(.+?)"\]\.head\[(\d)\]', t.data_path)
        prop = re.fullmatch(r'\["(.+?)"\]', t.data_path)
        if bone:
            r[v.name] = f'p.head("{bone[1].replace(":", "")}", {bone[2]})'
        elif v.type == "TRANSFORMS":
            assert (t.transform_type, t.transform_space, t.rotation_mode) == ("ROT_X", "LOCAL_SPACE", "XYZ")
            r[v.name] = f'p.rotX("{t.bone_target.replace(":", "")}")'
        elif prop and prop[1] in (TOP, BOTTOM, DRESS, SHOES):
            r[v.name] = f's["{prop[1]}"]'
        elif prop:  # hằng số đã chốt trong Blender (độ cao đế)
            r[v.name] = repr(round(float(t.id[prop[1]]), 4))
        else:
            raise SystemExit(f"Chưa dịch được biến driver: {t.data_path}")
    return r


ts = lambda d: js(d.expression, names_of(d))
morphs = {}
for file, (parts, *_) in {"base-female": (["Base_Female"],), **ITEMS}.items():
    for n in parts:
        keys = O[n].data.shape_keys
        for f in keys.animation_data.drivers if keys and keys.animation_data else []:
            morphs.setdefault(file, {})[f.data_path.split('"')[1]] = ts(f.driver)
masks = [m for m in body.modifiers if m.type == "MASK"]
drivers = {f.data_path: f.driver for f in body.animation_data.drivers}
hide = [(m.name, ts(drivers[f'modifiers["{m.name}"].show_viewport'])) for m in masks]
lift = ts(next(f.driver for f in arm.animation_data.drivers if f.data_path == "delta_location"))

# Ô nhuộm: đọc giá trị sau driver trước khi gỡ, web chỉ cần mã màu và hệ số bù của vải.
deps = bpy.context.evaluated_depsgraph_get()
def dyes(mat):
    """{tên node: (ô nhuộm, hệ số)} của các node màu có driver."""
    r, tree = {}, mat.node_tree
    for f in tree.animation_data.drivers if tree.animation_data else []:
        paths = [v.targets[0].data_path for v in f.driver.variables]
        slot = next((p.split('"')[1] for p in paths if p.endswith("]") and re.fullmatch(r'\["\d\d .+"\]\[\d\]', p)), None)
        if slot and f.data_path.startswith("nodes["):
            k = re.search(r"\)\*([\d.]+)$", f.driver.expression) if f.driver.type == "SCRIPTED" else None
            r[f.data_path.split('"')[1]] = (slot, float(k[1]) if k else 1.0)
    return r


def flat(socket):
    """Màu nền của material không có ảnh: bỏ nhiễu hạt quá nhỏ, giữ độ sáng trung bình của nó."""
    if not socket.is_linked: return list(socket.default_value)[:3], None
    n = socket.links[0].from_node
    if n.type == "RGB": return list(n.outputs[0].default_value)[:3], n.name
    if n.type == "MIX_RGB":
        c, inner = flat(n.inputs[1]); src = n.inputs[2].links[0].from_node if n.inputs[2].is_linked else None
        k = (src.inputs["To Min"].default_value + src.inputs["To Max"].default_value) / 2 if src and src.type == "MAP_RANGE" else 1
        assert src is None or src.type in ("MAP_RANGE", "VERTEX_COLOR", "TEX_IMAGE"), (n.name, src.type)
        return [x * k for x in c], inner or n.name
    if n.type == "MIX":
        return flat(next(s for s in n.inputs if s.type == "RGBA"))
    raise SystemExit(f"Chưa đọc được màu từ {n.type}")


LAYERED = ("Đầm · Satin", "Đầm · Tà phủ", "Áo dài · Thân")
slots_used = {}
def bake(mat):
    tree, N = mat.node_tree, mat.node_tree.nodes
    bs = next(n for n in N if n.type == "BSDF_PRINCIPLED"); base = bs.inputs["Base Color"]
    dye = dyes(mat); live = mat.evaluated_get(deps).node_tree
    for name in dye:  # chốt giá trị sau driver vào node gốc
        a, b = (s[name] for s in (N, live.nodes)); a, b = (x.outputs[0] if x.type == "RGB" else x.inputs[1] for x in (a, b)); a.default_value = b.default_value
    tree.animation_data_clear()
    link = tree.links.new
    bs.inputs["Sheen Weight"].default_value = 0  # Three.js cộng sheen IBL làm bạc màu đậm
    if mat.name in LAYERED:
        mask = next(n for n in N if n.type == "TEX_IMAGE" and n.image.size[0] == 1024)
        rough = bs.inputs["Roughness"].links[0].from_node
        ends = [flat(rough.inputs[i])[0][0] if not rough.inputs[i].is_linked else sum(rough.inputs[i].links[0].from_node.inputs[k].default_value for k in ("To Min", "To Max")) / 2 for i in (1, 2)]
        metal = bs.inputs["Metallic"].links[0].from_node.inputs[2].default_value[0]
        glow = next(s.default_value for s in bs.inputs["Emission Strength"].links[0].from_node.inputs if not s.is_linked)
        slot = [dye[n][0] if n in dye else None for n in ("Color", "Color.001", "Color.002", "Color.003")]
        first = list(N["Color"].outputs[0].default_value)[:3]
        cloth = next((n for n in N if n.type == "TEX_IMAGE" and n.image.colorspace_settings.name == "sRGB"), None)
        colors = [[round(x, 4) for x in N[n].outputs[0].default_value[:3]] if n in N else [1, 1, 1] for n in ("Color", "Color.001", "Color.002", "Color.003")]
        mat["dye"] = json.dumps({"layers": slot, "colors": colors, "rough": [round(x, 3) for x in ends], "metal": round(metal, 3), "glow": round(glow, 3)}, ensure_ascii=False)
        sep = N.new("ShaderNodeSeparateColor"); link(mask.outputs[0], sep.inputs[0])  # ảnh phân vùng đi nhờ ô metallicRoughness vì đó là ảnh tuyến tính
        for s in ("Emission Strength", "Metallic", "Roughness"): tree.links.remove(bs.inputs[s].links[0])
        bs.inputs["Emission Strength"].default_value = 0
        link(sep.outputs[1], bs.inputs["Roughness"]); link(sep.outputs[2], bs.inputs["Metallic"])
        if not cloth: tree.links.remove(bs.inputs["Normal"].links[0])
        tint, tex = first, cloth
    elif any(n.type == "TEX_IMAGE" and n.image.size[0] > 1024 for n in N):  # Tee, Sweatshirt, Hoodie: màu nằm sẵn trong ảnh, chưa có ô nhuộm trên web
        photo = next(n for n in N if n.type == "TEX_IMAGE" and n.image.size[0] > 1024 and n.image.colorspace_settings.name == "sRGB")
        for l in list(base.links): tree.links.remove(l)
        link(photo.outputs[0], base); return
    else:
        tint, owner = flat(base)
        tex = next((n for n in N if n.type == "TEX_IMAGE" and n.image.colorspace_settings.name == "sRGB"), None)
        if owner in dye:
            slot, k = dye[owner]; raw = list(arm[slot]); i = max(range(3), key=lambda q: raw[q])
            mat["dye"] = json.dumps({"slot": slot, "gain": round(tint[i] / raw[i], 4)}, ensure_ascii=False)
        for s in ("Normal",):  # bump từ nhiễu không có trong glTF
            if bs.inputs[s].is_linked and bs.inputs[s].links[0].from_node.type == "BUMP": tree.links.remove(bs.inputs[s].links[0])
        r = bs.inputs["Roughness"]
        if r.is_linked:
            tree.links.remove(r.links[0]); r.default_value = .42
    for l in list(base.links): tree.links.remove(l)
    if tex and "dye" not in mat and "Đường may" not in N:
        link(tex.outputs[0], base)
    elif tex:
        mx = N.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.blend_type = "MULTIPLY"; c = [s for s in mx.inputs if s.type == "RGBA"]
        next(s for s in mx.inputs if s.type == "VALUE" and s.enabled).default_value = 1
        link(tex.outputs[0], c[0]); c[1].default_value = tint + [1]; link(next(s for s in mx.outputs if s.type == "RGBA"), base)
    else:
        base.default_value = tint + [1]


for mat in {m for parts, *_ in ITEMS.values() for n in parts for m in O[n].data.materials}:
    bake(mat)
for img in bpy.data.images:
    if max(img.size) > 1024 and any(img == n.image for m in bpy.data.materials if m.node_tree for n in m.node_tree.nodes if n.type == "TEX_IMAGE"): img.scale(1024, 1024)

arm.animation_data_clear(); arm.data.pose_position = "REST"; arm.delta_location = (0, 0, 0)
arm.hide_set(False); arm.hide_viewport = False
for o in [arm, *arm.children]:
    for k in list(o.keys()): del o[k]
for o in arm.children:
    if o.type != "MESH": continue
    o.animation_data_clear(); o.hide_set(False); o.hide_viewport = o.hide_render = False
    if o.data.shape_keys:
        o.data.shape_keys.animation_data_clear()
        for k in o.data.shape_keys.key_blocks: k.value = 0
    for m in list(o.modifiers):
        if m.type == "SUBSURF" and not o.data.shape_keys:
            with bpy.context.temp_override(object=o): bpy.ops.object.modifier_apply(modifier=m.name)

# Mask của Blender cắt mượt ngang tam giác theo đường trọng số ngưỡng. Cắt sẵn lưới da theo các đường đó,
# nếu không web chỉ bỏ được nguyên tam giác và mép da thành răng cưa.
bm = bmesh.new(); bm.from_mesh(body.data); weights = bm.verts.layers.deform.active
for m in masks:
    if not m.use_smooth: continue  # loại này Blender cũng bỏ nguyên tam giác
    cut = m.threshold
    g = body.vertex_groups[m.vertex_group].index
    w = {v: v[weights].get(g, 0) for v in bm.verts}
    rim = [v for v, x in w.items() if abs(x - cut) < 1e-4]
    for e in [e for e in bm.edges if (w[e.verts[0]] - cut) * (w[e.verts[1]] - cut) < 0 and not any(v in rim for v in e.verts)]:
        v0, v1 = e.verts
        _, v = bmesh.utils.edge_split(e, v0, (cut - w[v0]) / (w[v1] - w[v0]))
        rim.append(v)
    for v in rim: v[weights][g] = cut
    bmesh.ops.connect_verts(bm, verts=rim)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
bm.to_mesh(body.data); bm.free()

# Mỗi mask là một bit; web bỏ tam giác có đỉnh bị che, đúng cách modifier Mask làm.
bits = [0] * len(body.data.vertices)
for i, m in enumerate(masks):
    assert m.invert_vertex_group and m.mode == "VERTEX_GROUP"
    g = body.vertex_groups[m.vertex_group].index
    for v in body.data.vertices:
        if any(x.group == g and x.weight > m.threshold + 1e-3 for x in v.groups): bits[v.index] |= 1 << i
assert len(masks) <= 16  # nén Draco 16 bit vẫn làm tròn đúng
body.data.attributes.new("_HIDE", "FLOAT", "POINT").data.foreach_set("value", bits)
for m in masks: body.modifiers.remove(m)
for g in [g for g in body.vertex_groups if g.name not in arm.data.bones]: body.vertex_groups.remove(g)


def export(name, parts):
    bpy.ops.object.select_all(action="DESELECT"); bpy.context.view_layer.objects.active = arm; arm.select_set(True)
    for n in parts: O[n].select_set(True)
    colored = any("Đường may" in O[n].data.color_attributes or name.startswith("hair-") for n in parts)
    path = out / (name + ".glb")
    layered = any(m.name in LAYERED for n in parts for m in O[n].data.materials)
    bpy.ops.export_scene.gltf(
        filepath=str(path), use_selection=True, export_skins=True, export_animations=False, export_apply=False, export_extras=True,
        export_attributes=name == "base-female", export_vertex_color="ACTIVE" if colored else "NONE",
        export_image_format="AUTO" if name == "base-female" else "WEBP", export_image_quality=100 if layered else 85,  # 100 = không mất, vùng màu không lem
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=10, export_draco_position_quantization=16,
        export_draco_normal_quantization=12, export_draco_texcoord_quantization=14, export_draco_generic_quantization=16)
    data = path.read_bytes(); g = json.loads(data[20:20 + int.from_bytes(data[12:16], "little")])
    order = [g["nodes"][i]["name"] for i in g["skins"][0]["joints"]]
    assert len(order) == len(arm.data.bones) and len(g["meshes"]) == len(parts)
    for mesh in g["meshes"]:
        assert set(mesh.get("extras", {}).get("targetNames", [])) <= set(morphs.get(name, {})), (name, mesh.get("extras"))
        assert all(sum(a.startswith("COLOR") for a in p["attributes"]) <= 1 for p in mesh["primitives"])
    for m in g.get("materials", []):
        for s in json.loads(m.get("extras", {}).get("dye", "{}")).get("layers") or [json.loads(m.get("extras", {}).get("dye", "{}")).get("slot")]:
            if s: slots_used.setdefault(name, []).append(s)
    print("WARDROBE", name, len(data) // 1024, "KB", sorted(set(slots_used.get(name, []))))
    return order


out.mkdir(parents=True, exist_ok=True)
order = export("base-female", ["Base_Female"])
for name, (parts, *_) in ITEMS.items(): assert export(name, parts) == order, name

q = lambda v: json.dumps(v, ensure_ascii=False)
lines = ["// Sinh bởi scripts/export-wardrobe-female.py, không sửa tay.", "export interface Pose {", "  head(bone: string, axis: number): number;", "  rotX(bone: string): number;", "}",
         "export type Slots = Record<" + " | ".join(map(q, (TOP, BOTTOM, DRESS, SHOES))) + ", number>;", "type Driver = (p: Pose, s: Slots) => number | boolean;", "",
         "export const FEMALE_SLOTS: Record<string, Partial<Slots>> = {", *[f"  {q(n)}: {{ {q(p)}: {v} }}," for n, (_, p, v) in ITEMS.items() if p], "};", "",
         "// Thứ tự trùng số bit trong thuộc tính _hide của base-female.glb", "export const FEMALE_HIDE: ((s: Slots) => unknown)[] = [", *[f"  (s) => {e}, // {n}" for n, e in hide], "];", "",
         f"export const femaleLift = (s: Slots) => {lift};", "", "export const FEMALE_MORPHS: Record<string, Record<string, Driver>> = {"]
for f, d in morphs.items(): lines += [f"  {q(f)}: {{", *[f"    {q(k)}: ({'p' if 'p.' in e else '_'}{', s' if 's[' in e else ''}) => {e}," for k, e in d.items()], "  },"]
(out.parent if args else root / "apps/web/src/app/lab/wardrobe").joinpath("wardrobe-female.generated.ts").write_text("\n".join(lines + ["};", ""]), encoding="utf-8", newline="\n")
