"""Xuất tủ đồ cho /lab/wardrobe từ LatestFile, chạy một lần cho mỗi file nam và nữ.
blender -b avoria-tu-do-<nam|nu>.blend --python-exit-code 1 -P scripts/export-wardrobe.py [-- THƯ_MỤC_RA]
Ô nhuộm nằm trong extras của material; driver Blender (che da, tà váy, độ cao đế) được dịch sang wardrobe-<nam|nu>.generated.ts."""
import ast, json, re, sys
from pathlib import Path
import bmesh
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

root = Path(__file__).resolve().parents[1]
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
O = bpy.data.objects
arm = O["SmartRigArmature"]
who = "nu" if "Base_Female" in O else "nam"
out = Path(args[0]) / who if args else root / "apps/web/public/models/characters/wardrobe" / who
TOP, BOTTOM, DRESS, SHOES = "04 Áo", "05 Quần", "04 Đầm · Ngân Hà", "06 Giày dép"
assert bpy.app.background
bodies = [o for o in arm.children if o.type == "MESH" and o.name.startswith(("Body_", "Base_"))]
driver_of = lambda o, path: next((f.driver for f in (o.animation_data.drivers if o.animation_data else []) if f.data_path == path), None)

# Món và số ô chọn đọc thẳng từ driver ẩn/hiện, nên thêm món trong Blender là tự có trên web.
ITEMS = {}
for o in sorted((o for o in arm.children if o.type == "MESH" and o not in bodies), key=lambda o: -len(o.data.vertices)):
    d = driver_of(o, "hide_viewport")
    prop = {v.name: v.targets[0].data_path.split('"')[1] for v in d.variables}[d.variables[0].name]
    accessory = prop.startswith("01 ") and prop != "01 Tóc"
    n = re.search(r"\bv!=(\d+)", d.expression)
    value = int(n[1]) if n and not (accessory and len(d.variables) > 1) else 1
    if o.name in ("Headpiece_Mai",): prop, value = "01 Mấn · Mai Xuân", 1
    same = next((k for k, x in ITEMS.items() if x[1:] == (prop, value)), None)
    if same: ITEMS[same][0].append(o.name)
    else: ITEMS[o.name.lower().replace("_", "-")] = ([o.name], prop, value)
SLOTS = sorted({p for _, p, _ in ITEMS.values()})
assert {TOP, BOTTOM, SHOES} <= set(SLOTS) and all(p in arm for p in SLOTS)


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
        if isinstance(n, ast.Call) and n.func.id in ("min", "max", "abs", "atan2", "sin", "cos"): return f"Math.{n.func.id}({', '.join(map(go, n.args))})"
        raise SystemExit(f"Chưa dịch được driver: {expr}")
    return go(ast.parse(expr.strip(), mode="eval").body)


def names_of(driver):
    r = {"frame": "(p.time * 24)"}  # cánh vỗ theo khung hình
    for v in driver.variables:
        t = v.targets[0]
        bone = re.fullmatch(r'pose\.bones\["(.+?)"\]\.head\[(\d)\]', t.data_path)
        prop = re.fullmatch(r'\["(.+?)"\]', t.data_path)
        if bone:
            r[v.name] = f'p.head("{bone[1].replace(":", "")}", {bone[2]})'
        elif v.type == "TRANSFORMS":
            assert (t.transform_type, t.transform_space, t.rotation_mode) == ("ROT_X", "LOCAL_SPACE", "XYZ")
            r[v.name] = f'p.rotX("{t.bone_target.replace(":", "")}")'
        elif prop and prop[1] in SLOTS:
            r[v.name] = f's("{prop[1]}")'
        elif prop:  # hằng số đã chốt trong Blender (độ cao đế)
            r[v.name] = repr(round(float(t.id[prop[1]]), 4))
        else:
            raise SystemExit(f"Chưa dịch được biến driver: {t.data_path}")
    return r


ts = lambda d: js(d.expression, names_of(d))
morphs = {}
for file, (parts, *_) in {"base": ([o.name for o in bodies],), **ITEMS}.items():
    for n in parts:
        keys = O[n].data.shape_keys
        for f in keys.animation_data.drivers if keys and keys.animation_data else []:
            morphs.setdefault(file, {})[f.data_path.split('"')[1]] = ts(f.driver)
# Phụ kiện chỉ hợp với một số món khác (miện cần búi cao, ghim cần Tuxedo).
needs = {n: "!" + ts(driver_of(O[parts[0]], "hide_viewport")) for n, (parts, p, _) in ITEMS.items()
         if p.startswith("01 ") and len(driver_of(O[parts[0]], "hide_viewport").variables) > 1}
# Mỗi dòng: (mesh, tên mask hoặc None nếu ẩn cả mesh, điều kiện)
hide = [(o.name, m.name, ts(driver_of(o, f'modifiers["{m.name}"].show_viewport'))) for o in bodies for m in o.modifiers if m.type == "MASK"]
if who == "nam":  # Blender tắt hẳn các phần này; web cần chúng khi bỏ áo hoặc quần
    t, b = f's("{TOP}")', f's("{BOTTOM}")'
    hide += [("Body_Torso", None, f"{t} > 0"), ("Body_Hips", None, f"{b} > 0"), ("Body_Thigh", None, f"{b} > 1"),
             ("Body_UpperArm", None, f"{t} > 0 && ![1, 6, 7].includes({t})")]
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
srgb = lambda c: "#" + "".join("%02x" % round(255 * min(1, max(0, x * 12.92 if x <= .0031308 else 1.055 * x ** (1 / 2.4) - .055))) for x in c)
swatch = {k: srgb(arm[k]) for k in arm.keys() if re.match(r"\d\d ", k) and hasattr(arm[k], "to_list")}
# Đồ có màu nằm sẵn trong ảnh: tách vùng theo sắc độ để nhuộm riêng từng vùng, giữ nguyên hình in.
ZONES = {"Tee • Cotton thêu": {"24 Tee · Vải": (.762, .22, .017)},
         "Sweatshirt • Jersey thể thao": {"65 Thể thao · Thân": (.047, .509, .444), "66 Thể thao · Tay": (.40, .34, .26), "67 Thể thao · Sọc": (.67, .32, .01)},
         "Hoodie • Nỉ bông": {"68 Hoodie · Nỉ": (.81, .054, .136)},
         "Sneaker_SlipOn • Canvas": {"21 Giày · Slip-on": (.196, .245, .558)}}
def zones(name, image):
    im = image.copy(); im.scale(1024, 1024); p = np.empty(1024 * 1024 * 4, "f"); im.pixels.foreach_get(p); p = p.reshape(1024, 1024, 4)[..., :3]
    lin = np.where(p <= .04045, p / 12.92, ((p + .055) / 1.055) ** 2.4); total = lin.sum(-1); chroma = lin / np.maximum(total, 1e-4)[..., None]
    far = np.stack([np.linalg.norm(chroma - np.array(c), axis=-1) for c in ZONES[name].values()], -1); lum = lin @ np.array([.2126, .7152, .0722])
    w = np.clip(1 - (far - .12) / .08, 0, 1) * (far == far.min(-1, keepdims=True)); w[total < .02] = 0; w[total < .02, 0] = 1  # nền đen ngoài rập đi theo vùng chính để mép không viền
    if name.startswith("Tee"):  # tường nhà cùng tông cam với vải: trong khung hình thêu thì so cả độ sáng
        me = O["Tee"].data; on = {v for v in range(len(me.vertices)) if me.attributes["Tee · Vùng thêu"].data[v].value > .5}
        uv = np.array([me.uv_layers[0].data[i].uv[:] for f in me.polygons if all(v in on for v in f.vertices) for i in f.loop_indices])
        (x0, y0), (x1, y1) = (uv.min(0) * 1024).astype(int), np.ceil(uv.max(0) * 1024).astype(int); box = lin[y0:y1, x0:x1]
        w[y0:y1, x0:x1, 0] *= 1 - np.clip((np.linalg.norm(box - np.array([.853, .249, .021]), axis=-1) - .18) / .076, 0, 1)
    gains = [round(1 / float(lum[(w[..., i] > .9) & (total > .02)].mean()), 3) for i in range(w.shape[-1])]
    for i, slot in enumerate(ZONES[name]): swatch[slot] = srgb(np.median(lin[(w[..., i] > .9) & (total > .02)], axis=0).tolist())
    o = np.ones((1024, 1024, 4), "f"); o[..., :3] = 0; o[..., :w.shape[-1]] = w
    mask = bpy.data.images.new(name + " · Vùng", 1024, 1024, alpha=False, is_data=True); mask.pixels.foreach_set(o.ravel()); mask.pack()
    return list(ZONES[name]), gains, mask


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
    elif photo := next((n for n in N if n.type == "TEX_IMAGE" and n.image.size[0] >= 1024 and n.image.colorspace_settings.name == "sRGB"), None):
        hair = next((n for n in N if n.label == "Độ sâu màu"), None)
        if hair:
            mat["dye"] = json.dumps({"photo": ["03 Màu tóc"], "gain": [hair.inputs[1].default_value]}, ensure_ascii=False)
        elif mat.name in ZONES:
            slots, gains, mask = zones(mat.name, photo.image)
            mat["dye"] = json.dumps({"photo": slots, "gain": gains, "rough": round(bs.inputs["Roughness"].default_value, 3)}, ensure_ascii=False)
            tex = N.new("ShaderNodeTexImage"); tex.image = mask
            if photo.inputs[0].is_linked: link(photo.inputs[0].links[0].from_socket, tex.inputs[0])
            sep = N.new("ShaderNodeSeparateColor"); link(tex.outputs[0], sep.inputs[0])
            link(sep.outputs[1], bs.inputs["Roughness"]); link(sep.outputs[2], bs.inputs["Metallic"])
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


def bake_pattern(o, mat):
    """Hoa văn vẽ bằng node (Voronoi) không theo được GLB: nướng ra một ảnh màu trên UV riêng."""
    me, tree = o.data, mat.node_tree; bs = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED"); base = bs.inputs["Base Color"]
    o.animation_data_clear(); o.hide_set(False); o.hide_viewport = o.hide_render = False; bpy.context.view_layer.update()
    uv = me.uv_layers.new(name="Hoa văn"); me.uv_layers.active = uv; uv.active_render = True
    bpy.ops.object.select_all(action="DESELECT"); bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.004); bpy.ops.object.mode_set(mode="OBJECT")
    img = bpy.data.images.new(mat.name, 1024, 1024, alpha=False); src = base.links[0].from_socket; end = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"]; keep = end.links[0].from_socket
    for m in me.materials: n = m.node_tree.nodes.new("ShaderNodeTexImage"); n.image = img; n.name = "Nướng"; m.node_tree.nodes.active = n
    glow = tree.nodes.new("ShaderNodeEmission"); tree.links.new(src, glow.inputs[0]); tree.links.new(glow.outputs[0], end)
    sc = bpy.context.scene; engine = sc.render.engine; sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = 4
    bpy.ops.object.bake(type="EMIT", margin=8); sc.render.engine = engine; img.pack(); tree.links.new(keep, end); tree.nodes.remove(glow)
    for m in me.materials:
        n = m.node_tree.nodes["Nướng"]
        if m != mat: m.node_tree.nodes.remove(n)
    u = tree.nodes.new("ShaderNodeUVMap"); u.uv_map = "Hoa văn"; tree.links.new(u.outputs[0], tree.nodes["Nướng"].inputs[0]); tree.links.new(tree.nodes["Nướng"].outputs[0], base)
    if bs.inputs["Normal"].is_linked: tree.links.remove(bs.inputs["Normal"].links[0])


bake_pattern(O["Sneaker_SlipOn"], bpy.data.materials["Sneaker_SlipOn • Canvas"])
deps = bpy.context.evaluated_depsgraph_get()
for mat in {m for parts, *_ in ITEMS.values() for n in parts for m in O[n].data.materials}:
    bake(mat)
for img in bpy.data.images:
    if max(img.size) > 1024 and any(img == n.image for m in bpy.data.materials if m.node_tree for n in m.node_tree.nodes if n.type == "TEX_IMAGE"): img.scale(1024, 1024)

masks = {(o.name, m.name): (o.vertex_groups[m.vertex_group].index, m.threshold, m.use_smooth) for o in bodies for m in o.modifiers if m.type == "MASK" if m.invert_vertex_group}
assert len(masks) == sum(m.type == "MASK" for o in bodies for m in o.modifiers)
arm.animation_data_clear(); arm.data.pose_position = "REST"; arm.delta_location = (0, 0, 0)
arm.hide_set(False); arm.hide_viewport = False
for o in [arm, *arm.children]:
    for k in list(o.keys()): del o[k]


def evaluated(o):
    d = bpy.context.evaluated_depsgraph_get()
    return bpy.data.meshes.new_from_object(o.evaluated_get(d), preserve_all_data_layers=True, depsgraph=d)


for o in arm.children:
    if o.type != "MESH": continue
    o.animation_data_clear(); o.hide_set(False); o.hide_viewport = o.hide_render = False
    keys = o.data.shape_keys
    if keys:
        keys.animation_data_clear()
        for k in keys.key_blocks: k.value = 0
    for m in [m for m in o.modifiers if m.type == "MASK"]: o.modifiers.remove(m)
    if any(m.type == "SUBSURF" for m in o.modifiers):  # làm mịn trước, giữ từng shape key trên lưới đã mịn
        shapes = {}
        for k in keys.key_blocks[1:] if keys else []:
            k.value = 1; shapes[k.name] = [v.co.copy() for v in evaluated(o).vertices]; k.value = 0
        o.data = evaluated(o)
        for m in [m for m in o.modifiers if m.type == "SUBSURF"]: o.modifiers.remove(m)
        if shapes: o.shape_key_add(name="Basis")
        for name, points in shapes.items():
            block = o.shape_key_add(name=name); assert len(points) == len(block.data)
            for q, p in zip(block.data, points): q.co = p

def fix_smile_uv(mesh):
    # Mảnh UV nhỏ ở mép trái lấy nhầm dải trống khi thu nhỏ ảnh: dùng lại nửa miệng phải.
    from mathutils import Vector, geometry

    uv = mesh.uv_layers.active.data
    coords = [v.co.copy() for v in mesh.vertices]
    tris = [t for t in mesh.loop_triangles if t.center.x >= 0 and t.center.y < -0.05 and 1.39 < t.center.z < 1.47]
    tree = BVHTree.FromPolygons(coords, [t.vertices[:] for t in tris], all_triangles=True)
    for face in mesh.polygons:
        x, y, z = face.center
        if y >= -0.06 or not -0.046 < x < 0 or abs(z - 1.431) > 0.014:
            continue
        for i in face.loop_indices:
            x, y, z = coords[mesh.loops[i].vertex_index]
            point, _, index, _ = tree.find_nearest(Vector((abs(x), y, z)))
            tri = tris[index]
            uv[i].uv = geometry.barycentric_transform(
                point, *(coords[v] for v in tri.vertices), *(uv[k].uv.to_3d() for k in tri.loops)).xy

if who == "nam" and "nam_v3" not in O["Body_Head"]: fix_smile_uv(O["Body_Head"].data)

# Mỗi điều kiện là một bit trong _HIDE; web bỏ tam giác có đỉnh bị che. Lưới phải cắt sẵn theo mép che,
# nếu không mép da thành răng cưa: mask mượt cắt theo đường ngưỡng, mask thường chia mặt từ đỉnh bị che.
assert len(hide) <= 16  # nén Draco 16 bit vẫn làm tròn đúng
for o in bodies:
    bm = bmesh.new(); bm.from_mesh(o.data); weights = bm.verts.layers.deform.active
    mine = [(i, *masks[o.name, m]) for i, (n, m, _) in enumerate(hide) if n == o.name and m]
    for _, g, cut, smooth in mine:
        w = {v: v[weights].get(g, 0) for v in bm.verts}
        if not smooth:
            for f in [f for f in bm.faces if len(f.verts) > 3]:
                apex = next((v for v in f.verts if w[v] > cut), None)
                if apex and any(w[v] <= cut for v in f.verts):
                    while len(f.verts) > 3:
                        vs = list(f.verts); k = vs.index(apex); new, _ = bmesh.utils.face_split(f, apex, vs[(k + 2) % len(vs)])
                        f = max((f, new), key=lambda x: len(x.verts))
            continue
        rim = [v for v, x in w.items() if abs(x - cut) < 1e-4]
        for e in [e for e in bm.edges if (w[e.verts[0]] - cut) * (w[e.verts[1]] - cut) < 0 and not any(v in rim for v in e.verts)]:
            v0, v1 = e.verts
            _, v = bmesh.utils.edge_split(e, v0, (cut - w[v0]) / (w[v1] - w[v0]))
            rim.append(v)
        for v in rim: v[weights][g] = cut
        bmesh.ops.connect_verts(bm, verts=rim)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bm.to_mesh(o.data); bm.free()
    whole = sum(1 << i for i, (n, m, _) in enumerate(hide) if n == o.name and m is None)
    bits = [whole | sum(1 << i for i, g, cut, _ in mine if any(x.group == g and x.weight > cut + 1e-3 for x in v.groups)) for v in o.data.vertices]
    o.data.attributes.new("_HIDE", "FLOAT", "POINT").data.foreach_set("value", bits)
    for g in [g for g in o.vertex_groups if g.name not in arm.data.bones]: o.vertex_groups.remove(g)


def pack_morphs(path, light):
    """Draco bỏ qua morph: chỉ ghi các đỉnh lệch đủ thấy, dạng thưa.
    Giữ float vì bộ nạp của drei (three-stdlib) đọc sai morph thưa kiểu số nguyên."""
    data = path.read_bytes(); n = int.from_bytes(data[12:16], "little"); g = json.loads(data[20:20 + n]); blob = data[28 + n:]
    if light:  # phụ kiện chỉ dịch nhẹ theo áo: bỏ pháp tuyến của morph cho nhẹ một nửa
        dead = [t.pop("NORMAL") for m in g["meshes"] for p in m["primitives"] for t in p.get("targets", []) if "NORMAL" in t]
        dead = {v for a in dead for x in [g["accessors"][a]] for s in [x.pop("sparse", None)] for v in [x.pop("bufferView", None), *([s["indices"]["bufferView"], s["values"]["bufferView"]] if s else [])] if v is not None}
    ids = {a for m in g["meshes"] for p in m["primitives"] for t in p.get("targets", []) for a in t.values()}
    if not ids: return
    normals = {t["NORMAL"] for m in g["meshes"] for p in m["primitives"] for t in p.get("targets", []) if "NORMAL" in t}
    views = g["bufferViews"]; chunks = {i: blob[v.get("byteOffset", 0):][:v["byteLength"]] for i, v in enumerate(views)}
    read = lambda ref, kind, count: np.frombuffer(chunks[ref["bufferView"]], kind, count, ref.get("byteOffset", 0))
    old = dead if light else set()
    for i in ids:
        a = g["accessors"][i]; assert a["componentType"] == 5126 and a["type"] == "VEC3"
        full = np.zeros((a["count"], 3), "f")
        if "bufferView" in a:
            assert "byteStride" not in views[a["bufferView"]]
            full[:] = read(a, "<f4", a["count"] * 3).reshape(-1, 3); old.add(a.pop("bufferView"))
        if s := a.get("sparse"):
            at = read(s["indices"], {5121: "u1", 5123: "<u2", 5125: "<u4"}[s["indices"]["componentType"]], s["count"])
            full[at] = read(s["values"], "<f4", s["count"] * 3).reshape(-1, 3); old |= {s["indices"]["bufferView"], s["values"]["bufferView"]}
        hit = np.flatnonzero(np.abs(full).max(1) > (1e-2 if i in normals else 3e-4 if light else 5e-5))  # pháp tuyến 0,6°, vị trí 0,05 mm
        if not len(hit): hit = np.array([0])
        full[np.setdiff1d(np.arange(len(full)), hit)] = 0
        wide = a["count"] > 65535; base = len(views)
        views += [{"buffer": 0}, {"buffer": 0}]; chunks[base] = hit.astype("<u4" if wide else "<u2").tobytes(); chunks[base + 1] = full[hit].astype("<f4").tobytes()
        a.pop("byteOffset", None)
        a.update(min=full.min(0).tolist(), max=full.max(0).tolist(),
                 sparse={"count": len(hit), "indices": {"bufferView": base, "componentType": 5125 if wide else 5123}, "values": {"bufferView": base + 1}})
    keep = [i for i in range(len(views)) if i not in old]; new = {i: k for k, i in enumerate(keep)}; blob = b""
    for i in keep:
        views[i].update(byteOffset=len(blob), byteLength=len(chunks[i])); blob += chunks[i] + bytes(-len(chunks[i]) % 4)
    g["bufferViews"] = [views[i] for i in keep]; g["buffers"] = [{"byteLength": len(blob)}]
    def remap(x):
        for k, v in x.items() if isinstance(x, dict) else enumerate(x):
            if k == "bufferView": x[k] = new[v]
            elif isinstance(v, (dict, list)): remap(v)
    remap({k: v for k, v in g.items() if k != "bufferViews"})
    head = json.dumps(g, ensure_ascii=False, separators=(",", ":")).encode(); head += b" " * (-len(head) % 4)
    word = lambda v: v.to_bytes(4, "little")
    path.write_bytes(b"glTF" + word(2) + word(28 + len(head) + len(blob)) + word(len(head)) + b"JSON" + head + word(len(blob)) + b"BIN\0" + blob)


def export(name, parts):
    bpy.ops.object.select_all(action="DESELECT"); bpy.context.view_layer.objects.active = arm; arm.select_set(True)
    for n in parts: O[n].select_set(True)
    colored = any(len(O[n].data.color_attributes) for n in parts)
    path = out / (name + ".glb")
    layered = any(m.name in LAYERED for n in parts for m in O[n].data.materials)
    bpy.ops.export_scene.gltf(
        filepath=str(path), use_selection=True, export_skins=True, export_animations=False, export_apply=False, export_extras=True,
        export_attributes=name == "base", export_vertex_color="ACTIVE" if colored else "NONE",
        export_image_format="WEBP", export_image_quality=100 if layered else 95 if name == "base" else 88,  # 100 = không mất, vùng màu không lem
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=10, export_draco_position_quantization=16,
        export_draco_normal_quantization=12, export_draco_texcoord_quantization=14, export_draco_generic_quantization=16)
    pack_morphs(path, name in ITEMS and ITEMS[name][1].startswith("01 ") and ITEMS[name][1] != "01 Tóc")
    data = path.read_bytes(); g = json.loads(data[20:20 + int.from_bytes(data[12:16], "little")])
    order = [g["nodes"][i]["name"] for i in g["skins"][0]["joints"]]
    assert len(order) == len(arm.data.bones) and len(g["meshes"]) == len(parts)
    for mesh in g["meshes"]:
        assert set(mesh.get("extras", {}).get("targetNames", [])) <= set(morphs.get(name, {})), (name, mesh.get("extras"))
        assert all(sum(a.startswith("COLOR") for a in p["attributes"]) <= 1 for p in mesh["primitives"])
    for m in g.get("materials", []):
        dye = json.loads(m.get("extras", {}).get("dye", "{}"))
        for s in dye.get("layers") or dye.get("photo") or [dye.get("slot")]:
            if s: slots_used.setdefault(name, []).append(s)
    print("WARDROBE", who, name, len(data) // 1024, "KB", sorted(set(slots_used.get(name, []))))
    return order


out.mkdir(parents=True, exist_ok=True)
order = export("base", [o.name for o in bodies])
for name, (parts, *_) in ITEMS.items(): assert export(name, parts) == order, name

q = lambda v: json.dumps(v, ensure_ascii=False)
lines = ["// Sinh bởi scripts/export-wardrobe.py, không sửa tay.", 'import type { WardrobeRules } from "./rules";', "", "export const rules: WardrobeRules = {",
         "  items: {", *[f"    {q(n)}: {{ {q(p)}: {v} }}," for n, (_, p, v) in ITEMS.items()], "  },",
         "  needs: {", *[f"    {q(n)}: (s) => {e}," for n, e in needs.items()], "  },",
         "  // Thứ tự trùng số bit trong thuộc tính _hide của base.glb", "  hide: [", *[f"    (s) => {e}, // {n} {m or ''}".rstrip() for n, m, e in hide], "  ],",
         "  dyes: {", *[f"    {q(n)}: {q({s: swatch[s] for s in sorted(set(v))})}," for n, v in slots_used.items()], "  },",
         f"  lift: (s) => {lift},", "  morphs: {"]
for f, d in morphs.items(): lines += [f"    {q(f)}: {{", *[f"      {q(k)}: ({'p' if 'p.' in e else '_'}{', s' if 's("' in e else ''}) => {e}," for k, e in d.items()], "    },"]
(Path(args[0]) if args else root / "packages/game-config/src/wardrobe").joinpath(f"wardrobe-{who}.generated.ts").write_text("\n".join(lines + ["  },", "};", ""]), encoding="utf-8", newline="\n")
