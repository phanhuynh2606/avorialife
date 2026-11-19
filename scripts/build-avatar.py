# Gộp nhân vật Nam/Nữ mới + quần áo (Data Transfer) + 11 động tác thành public/models/avatar/avatar_{male,female}.glb, chép tóc rời.
# Chạy: "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python scripts/build-avatar.py
import bpy, bmesh, glob, math, mathutils, os, shutil
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "apps/web/src/assests/models")
RAW_CLOTHES = r"D:\Project\game\Assest\old_avatar\src\body_raw.glb"
MALE_BLEND = r"D:\Blender\Model\base_male_tach_toc.blend1"
CARGO_PANTS = r"D:\Project\game\Assest\Quan_ao\Meshy_AI_White_Cargo_Pants_1119135904_generate.glb"
OVERSIZE_TOP = r"D:\Project\game\Assest\Quan_ao\Meshy_AI_White_Short_Sleeve_Sw_1119144840_generate.glb"
STREETWEAR_BLEND = r"D:\Project\game\Assest\Quan_ao\male_strreetwear.blend"
OUT = os.path.join(ROOT, "apps/web/public/models/avatar")
os.makedirs(OUT, exist_ok=True)


def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for d in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.actions, bpy.data.armatures):
        for item in list(d):
            d.remove(item)


def imp_fbx(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def add_track(arm, name, act):
    tr = arm.animation_data.nla_tracks.new()
    tr.name = name
    st = tr.strips.new(name, int(act.frame_range[0]), act)
    if hasattr(st, "action_slot") and act.slots:
        st.action_slot = act.slots[0]


def hips_curves(a):
    fcs = [fc for l in a.layers for s in l.strips for cb in s.channelbags for fc in cb.fcurves]
    return {fc.array_index: fc for fc in fcs if fc.data_path.endswith('Hips"].location')}


def strip_colon_rig(arm, meshes):
    for b in arm.data.bones:
        if ":" in b.name:
            b.name = b.name.replace(":", "")
    for m in meshes:
        for vg in m.vertex_groups:
            if ":" in vg.name:
                vg.name = vg.name.replace(":", "")


def strip_colon_action(act):
    for l in act.layers:
        for s in l.strips:
            for cb in s.channelbags:
                for fc in cb.fcurves:
                    if ":" in fc.data_path:
                        fc.data_path = fc.data_path.replace(":", "")


def collapse_finger_weights(mesh_obj):
    """Dồn toàn bộ weight các ngón tay vào xương bàn tay (LeftHand/RightHand) để tay stylized không bị xé ngón."""
    fingers = ("Thumb", "Index", "Middle", "Ring", "Pinky")
    for side in ("Left", "Right"):
        hand_name = f"mixamorig{side}Hand"
        hand_vg = mesh_obj.vertex_groups.get(hand_name)
        if not hand_vg:
            continue
        finger_vgs = [
            vg for vg in list(mesh_obj.vertex_groups)
            if vg.name.startswith(f"mixamorig{side}Hand") and any(k in vg.name for k in fingers)
        ]
        for v in mesh_obj.data.vertices:
            extra = 0.0
            for fvg in finger_vgs:
                for g in v.groups:
                    if g.group == fvg.index:
                        extra += g.weight
            if extra > 0.0:
                hand_vg.add([v.index], extra, "ADD")
        for fvg in finger_vgs:
            mesh_obj.vertex_groups.remove(fvg)


def force_white_mat(obj, name, roughness=0.85):
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    mat = bpy.data.materials.new(name=name)
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def fill_interior_holes(bm, keep_openings):
    """Giữ N lỗ mở có chu vi lớn nhất (gấu/cổ/hai tay) và bịt 100% lỗ rách còn lại bằng tâm vòng cạnh."""
    if keep_openings <= 0:
        return
    b_edges = {e for e in bm.edges if e.is_boundary}
    seen_e = set()
    loops = []
    for e in b_edges:
        if e in seen_e:
            continue
        loop, stack = [], [e]
        while stack:
            ce = stack.pop()
            if ce in seen_e:
                continue
            seen_e.add(ce)
            loop.append(ce)
            for v in ce.verts:
                for ne in v.link_edges:
                    if ne in b_edges and ne not in seen_e:
                        stack.append(ne)
        perim = sum(ed.calc_length() for ed in loop)
        loops.append((perim, loop))
    if len(loops) <= keep_openings:
        return
    loops.sort(key=lambda x: x[0], reverse=True)
    new_centers = []
    for _, lp in loops[keep_openings:]:
        valid = [e for e in lp if e.is_valid and e.is_boundary]
        if not valid:
            continue
        vs = list({v for e in valid for v in e.verts})
        center = sum((v.co for v in vs), mathutils.Vector((0.0, 0.0, 0.0))) / len(vs)
        cv = bm.verts.new(center)
        new_centers.append(cv)
        for e in valid:
            v1, v2 = e.verts[0], e.verts[1]
            if e.link_faces:
                f = e.link_faces[0]
                fl = list(f.verts)
                i1 = fl.index(v1)
                if fl[(i1 + 1) % len(fl)] == v2:
                    v1, v2 = v2, v1
            try:
                bm.faces.new((v1, v2, cv))
            except ValueError:
                pass
    # Chia đôi các cạnh fan vừa tạo + làm mịn để miếng vá cong đều theo bả vai, không bị gập lõm khi hạ tay
    fan_edges = [e for cv in new_centers if cv.is_valid for e in cv.link_edges]
    if fan_edges:
        sub = bmesh.ops.subdivide_edges(bm, edges=fan_edges, cuts=1)
        patch_verts = [g for g in sub.get("geom_inner", []) if isinstance(g, bmesh.types.BMVert)] + [cv for cv in new_centers if cv.is_valid]
        ngons = [f for f in bm.faces if f.is_valid and len(f.verts) > 4]
        if ngons:
            bmesh.ops.triangulate(bm, faces=ngons)
        if patch_verts:
            for _ in range(3):
                bmesh.ops.smooth_vert(bm, verts=[v for v in patch_verts if v.is_valid], factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()


def clean_garment(obj, decimate_ratio, keep_openings=0):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
    bm.verts.ensure_lookup_table()
    visited = set()
    islands = []
    for v in bm.verts:
        if v.index in visited:
            continue
        st = [v]
        comp = []
        while st:
            c = st.pop()
            if c.index in visited:
                continue
            visited.add(c.index)
            comp.append(c)
            for e in c.link_edges:
                ov = e.other_vert(c)
                if ov.index not in visited:
                    st.append(ov)
        islands.append(comp)
    kept = [comp for comp in islands if len(comp) >= 50] or islands[:1]
    keep_set = {v for comp in kept for v in comp}
    del_verts = [v for v in bm.verts if v not in keep_set]
    if del_verts:
        bmesh.ops.delete(bm, geom=del_verts, context="VERTS")
    fill_interior_holes(bm, keep_openings)
    # Chỉ làm mịn + recalc toàn cục với mesh 1 lớp; giữ nguyên normal 2 mặt trong/ngoài của áo double-wall
    if len(kept) == 1:
        interior = [v for v in bm.verts if v.is_valid and not v.is_boundary]
        if keep_openings > 0 and interior:
            bmesh.ops.smooth_vert(bm, verts=interior, factor=0.4, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if decimate_ratio < 0.999:
        dec = obj.modifiers.new("Dec", "DECIMATE")
        dec.ratio = decimate_ratio
        bpy.ops.object.modifier_apply(modifier=dec.name)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    fill_interior_holes(bm, keep_openings)
    if len(kept) == 1:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()

    obj.data.validate(verbose=False)
    for p in obj.data.polygons:
        p.use_smooth = True


def load_raw_clothes_aligned(body_mesh):
    """Lấy áo/quần nguyên vẹn từ body_raw.glb (không bị thủng tay áo) và căn đúng theo Base_male 1.6m."""
    before = set(bpy.data.objects)
    source_file = RAW_CLOTHES if os.path.exists(RAW_CLOTHES) else os.path.join(SRC, "boy_clean.glb")
    bpy.ops.import_scene.gltf(filepath=source_file)
    imported = [o for o in bpy.data.objects if o not in before]
    bpy.ops.object.select_all(action="DESELECT")
    for o in imported:
        if o.type == "MESH":
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    raw_base = next((o for o in imported if o.name.startswith("Base_male")), None)
    top = bpy.data.objects["top_tee"]
    bot = bpy.data.objects["bottom_short"]

    if raw_base and source_file == RAW_CLOTHES:
        # Align raw clothes to current body_mesh space (scale & center feet at Z=0)
        clean_garment(raw_base, 1.0)
        rvs = [v.co for v in raw_base.data.vertices]
        bvs = [body_mesh.matrix_world @ v.co for v in body_mesh.data.vertices]
        r_xspan = max(p.x for p in rvs) - min(p.x for p in rvs)
        b_xspan = max(p.x for p in bvs) - min(p.x for p in bvs)
        sf = b_xspan / r_xspan
        rcx = 0.5 * (min(p.x for p in rvs) + max(p.x for p in rvs))
        rcy = 0.5 * (min(p.y for p in rvs) + max(p.y for p in rvs))
        rz0 = min(p.z for p in rvs)
        bcx = 0.5 * (min(p.x for p in bvs) + max(p.x for p in bvs))
        bcy = 0.5 * (min(p.y for p in bvs) + max(p.y for p in bvs))
        bz0 = min(p.z for p in bvs)
        for o in (top, bot):
            for v in o.data.vertices:
                v.co.x = (v.co.x - rcx) * sf + bcx
                v.co.y = (v.co.y - rcy) * sf + bcy
                v.co.z = (v.co.z - rz0) * sf + bz0
            o.data.update()
        clean_garment(top, 1.0, keep_openings=4)
        clean_garment(bot, 0.45, keep_openings=3)

    for o in list(imported):
        if o not in (top, bot):
            bpy.data.objects.remove(o, do_unlink=True)
    return top, bot


def make_female_shorts_from_body(arm, body_mesh):
    """Cắt quần đùi nữ trực tiếp từ Base_female bằng bisect_plane (mép ống phẳng, giữ nguyên 100% weight nội suy của nữ)."""
    bot = body_mesh.copy()
    bot.data = body_mesh.data.copy()
    bot.name = "bottom_short"
    bpy.context.scene.collection.objects.link(bot)
    bot.parent = arm
    bot.matrix_parent_inverse = body_mesh.matrix_parent_inverse.copy()

    bm = bmesh.new()
    bm.from_mesh(bot.data)
    for plane_z, clear_inner, clear_outer in ((0.57, True, False), (0.90, False, True)):
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(
            bm,
            geom=geom,
            plane_co=(0.0, 0.0, plane_z),
            plane_no=(0.0, 0.0, 1.0),
            clear_inner=clear_inner,
            clear_outer=clear_outer,
        )
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()

    # Đẩy đều ra ngoài da 10 mm rồi làm mịn nhẹ + kẹp tối thiểu 9 mm
    deps = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(body_mesh, deps)
    for v in bm.verts:
        v.co += v.normal * 0.010
    interior = [v for v in bm.verts if not v.is_boundary]
    if interior:
        bmesh.ops.smooth_vert(bm, verts=interior, factor=0.3, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    for v in bm.verts:
        loc, norm, _, _ = bvh.find_nearest(v.co, 0.08)
        if loc is not None and norm is not None:
            push = norm if norm.dot(v.normal) > 0.25 else v.normal
            if (v.co - loc).dot(push) < 0.009:
                v.co = loc + push * 0.0095
    bm.normal_update()
    bm.to_mesh(bot.data)
    bm.free()

    force_white_mat(bot, "bottom_mat")
    for p in bot.data.polygons:
        p.use_smooth = True
    return bot


def build_cargo_pants(body_mesh, bvh, bot_mat, fit_female):
    """Nạp quần cargo Meshy, cắt mở cạp/2 ống, giảm lưới ~11k tri và căn khớp chân Nam/Nữ."""
    if not os.path.exists(CARGO_PANTS):
        return None
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=CARGO_PANTS)
    imported = [o for o in bpy.data.objects if o not in before]
    cargo = next((o for o in imported if o.type == "MESH"), None)
    for o in imported:
        if o != cargo:
            bpy.data.objects.remove(o, do_unlink=True)
    if cargo is None:
        return None
    cargo.name = "bottom_cargo"
    bpy.ops.object.select_all(action="DESELECT")
    cargo.select_set(True)
    bpy.context.view_layer.objects.active = cargo
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Cắt mở hẳn nắp lõm ở đáy 2 ống quần (+0.11) và mặt trên cạp quần (-0.06)
    bm = bmesh.new()
    bm.from_mesh(cargo.data)
    zs = [v.co.z for v in bm.verts]
    z0, z1 = min(zs), max(zs)
    for plane_z, clear_in, clear_out in ((z0 + 0.11, True, False), (z1 - 0.06, False, True)):
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0.0, 0.0, plane_z), plane_no=(0.0, 0.0, 1.0), clear_inner=clear_in, clear_outer=clear_out)
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.to_mesh(cargo.data)
    bm.free()

    # Giữ ~11k tam giác để giữ sắc nét túi hộp, cúc, nếp vải mà vẫn nhẹ GPU
    dec = cargo.modifiers.new("Dec", "DECIMATE")
    dec.ratio = 0.08
    bpy.ops.object.modifier_apply(modifier=dec.name)

    # Căn tỉ lệ vào khung eo (z=0.905) -> cổ chân (z=0.115) & độ nghiêng chân theo từng giới tính
    vs = [v.co for v in cargo.data.vertices]
    cz0, cz1 = min(p.z for p in vs), max(p.z for p in vs)
    top_pts = [p for p in vs if p.z > cz1 - 0.12]
    rcx = 0.5 * (min(p.x for p in top_pts) + max(p.x for p in top_pts))
    rcy = 0.5 * (min(p.y for p in top_pts) + max(p.y for p in top_pts))
    sx = 0.365 if not fit_female else 0.365
    sy = 0.315 if not fit_female else 0.292
    sz = (0.885 - 0.115) / max(cz1 - cz0, 1e-4)
    hip_cy = 0.002 if not fit_female else -0.004
    ankle_cy = 0.081 if not fit_female else 0.055
    tuck_x = 0.022 if not fit_female else 0.020
    for v in cargo.data.vertices:
        z = (v.co.z - cz0) * sz + 0.115
        t = max(0.0, min(1.0, (0.80 - z) / 0.685))
        x = (v.co.x - rcx) * sx
        if abs(x) > 0.02:
            x -= math.copysign(t * tuck_x, x)
        y = (v.co.y - rcy) * sy + hip_cy + t * (ankle_cy - hip_cy)
        v.co = mathutils.Vector((x, y, z))
    cargo.data.update()

    # Đẩy mọi điểm sát da ra ngoài >= 11 mm để không lòi da khi di chuyển/ngồi
    bm = bmesh.new()
    bm.from_mesh(cargo.data)
    bm.normal_update()
    for v in bm.verts:
        loc, norm, _, _ = bvh.find_nearest(v.co, 0.12)
        if loc is not None and norm is not None and (v.co - loc).dot(norm) < 0.011:
            v.co = loc + norm * 0.012
    bm.normal_update()
    bm.to_mesh(cargo.data)
    bm.free()

    cargo.data.materials.clear()
    cargo.data.materials.append(bot_mat)
    for p in cargo.data.polygons:
        p.use_smooth = True
    return cargo


def build_oversize_top(body_mesh, bvh, bot_bvhs, top_mat, fit_female):
    """Nạp áo thun oversize Meshy giữ nguyên phom gốc (cổ bo, gấu tay, nếp vải), chỉ giảm lưới nhẹ và đặt đúng tâm thân/tay Nam-Nữ."""
    if not os.path.exists(OVERSIZE_TOP):
        return None
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=OVERSIZE_TOP)
    imported = [o for o in bpy.data.objects if o not in before]
    tee = next((o for o in imported if o.type == "MESH"), None)
    for o in imported:
        if o != tee:
            bpy.data.objects.remove(o, do_unlink=True)
    if tee is None:
        return None
    tee.name = "top_oversize"
    bpy.ops.object.select_all(action="DESELECT")
    tee.select_set(True)
    bpy.context.view_layer.objects.active = tee
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Giảm lưới nhẹ (269k -> ~16k tri) giữ nguyên cổ bo, viền tay, viền gấu và nếp vải mượt của Meshy
    dec = tee.modifiers.new("Dec", "DECIMATE")
    dec.ratio = 0.06
    bpy.ops.object.modifier_apply(modifier=dec.name)

    # Scale đồng đều (uniform) + căn đúng tâm Y của thân & tay để giữ nguyên nếp vải, không lòi lưng/ngực/bắp tay
    vs = [v.co for v in tee.data.vertices]
    cx = 0.5 * (min(p.x for p in vs) + max(p.x for p in vs))
    cy = 0.5 * (min(p.y for p in vs) + max(p.y for p in vs))
    cz0 = min(p.z for p in vs)
    scale = 0.50 if not fit_female else 0.49
    body_cy = 0.032 if not fit_female else -0.022
    z_bot = 0.765 if not fit_female else 0.78
    for v in tee.data.vertices:
        v.co = mathutils.Vector((
            (v.co.x - cx) * scale,
            (v.co.y - cy) * scale + body_cy,
            (v.co.z - cz0) * scale + z_bot,
        ))
    tee.data.update()

    tee.data.materials.clear()
    tee.data.materials.append(top_mat)
    for p in tee.data.polygons:
        p.use_smooth = True
    return tee


def load_streetwear_blend(arm, body_mesh, top_mat, bot_mat, fit_female):
    """Nạp đúng phom quần cargo, áo oversize và giày Jordan đã chỉnh tay trong male_strreetwear.blend (giữ nguyên tọa độ, nén texture giày 512px)."""
    if not os.path.exists(STREETWEAR_BLEND):
        return None, None, None
    want = ["Base_male", "giay_phai", "giay_trai"] + ([] if fit_female else ["bottom_cargo", "mesh_node"])
    before = set(bpy.data.objects)
    with bpy.data.libraries.load(STREETWEAR_BLEND, link=False) as (data_from, data_to):
        data_to.objects = [n for n in want if n in data_from.objects]
    loaded = {}
    for o in data_to.objects:
        if o is None:
            continue
        bpy.context.scene.collection.objects.link(o)
        loaded[o.name.split(".")[0]] = o
    bpy.context.view_layer.update()

    # Tính đúng độ lệch giữa Base_male trong file blend và body_mesh hiện tại (thường lệch Z +0.09 m)
    b_wvs = [body_mesh.matrix_world @ v.co for v in body_mesh.data.vertices]
    ref = loaded.get("Base_male")
    if ref is not None:
        r_wvs = [ref.matrix_world @ v.co for v in ref.data.vertices]
        delta = mathutils.Vector((
            0.5 * (min(p.x for p in b_wvs) + max(p.x for p in b_wvs)) - 0.5 * (min(p.x for p in r_wvs) + max(p.x for p in r_wvs)),
            0.5 * (min(p.y for p in b_wvs) + max(p.y for p in b_wvs)) - 0.5 * (min(p.y for p in r_wvs) + max(p.y for p in r_wvs)),
            min(p.z for p in b_wvs) - min(p.z for p in r_wvs),
        ))
        bpy.data.objects.remove(ref, do_unlink=True)
    else:
        delta = mathutils.Vector((0.0, 0.0, 0.0))

    inv_body = body_mesh.matrix_world.inverted()

    def bake_obj(obj, extra_offset=mathutils.Vector((0.0, 0.0, 0.0))):
        obj.modifiers.clear()
        obj.parent = None
        obj.vertex_groups.clear()
        mat = obj.matrix_world.copy()
        for v in obj.data.vertices:
            v.co = inv_body @ ((mat @ v.co) + delta + extra_offset)
        obj.matrix_world = body_mesh.matrix_world.copy()
        obj.data.update()
        for p in obj.data.polygons:
            p.use_smooth = True

    # Giày Jordan: giữ nguyên texture đỏ-trắng-đen, thu ảnh về 512px để xuất WebP nhẹ, khóa cứng weight từng bàn chân
    shoe_l = loaded.get("giay_phai")
    shoe_r = loaded.get("giay_trai")
    shoes = None
    if shoe_l is not None and shoe_r is not None:
        for s_obj, is_left in ((shoe_l, True), (shoe_r, False)):
            extra = mathutils.Vector((0.0, 0.0, 0.0))
            if fit_female:
                foot_pts = [p for p in b_wvs if p.z < 0.09 and (p.x > 0 if is_left else p.x < 0)]
                s_pts = [(s_obj.matrix_world @ v.co) + delta for v in s_obj.data.vertices]
                if foot_pts and s_pts:
                    extra = mathutils.Vector((
                        0.5 * (min(p.x for p in foot_pts) + max(p.x for p in foot_pts)) - 0.5 * (min(p.x for p in s_pts) + max(p.x for p in s_pts)),
                        0.5 * (min(p.y for p in foot_pts) + max(p.y for p in foot_pts)) - 0.5 * (min(p.y for p in s_pts) + max(p.y for p in s_pts)),
                        min(p.z for p in foot_pts) - min(p.z for p in s_pts),
                    ))
            bake_obj(s_obj, extra)
        bpy.ops.object.select_all(action="DESELECT")
        shoe_l.select_set(True)
        shoe_r.select_set(True)
        bpy.context.view_layer.objects.active = shoe_l
        bpy.ops.object.join()
        shoes = shoe_l
        shoes.name = "shoes_jordan"
        for m in shoes.data.materials:
            if m is None:
                continue
            m.name = "shoes_mat"
            if m.use_nodes and m.node_tree:
                for n in m.node_tree.nodes:
                    if n.type == "TEX_IMAGE" and n.image is not None and max(n.image.size) > 512:
                        n.image.scale(512, 512)
        vg_l = shoes.vertex_groups.new(name="mixamorigLeftFoot")
        vg_r = shoes.vertex_groups.new(name="mixamorigRightFoot")
        for v in shoes.data.vertices:
            (vg_l if v.co.x > 0 else vg_r).add([v.index], 1.0, "REPLACE")
        am = shoes.modifiers.new(name="Armature", type="ARMATURE")
        am.object = arm
        shoes.parent = arm
        shoes.matrix_parent_inverse = arm.matrix_world.inverted()

    cargo = loaded.get("bottom_cargo")
    if cargo is not None:
        bake_obj(cargo)
        cargo.name = "bottom_cargo"
        cargo.data.materials.clear()
        cargo.data.materials.append(bot_mat)

    oversize = loaded.get("mesh_node")
    if oversize is not None:
        bake_obj(oversize)
        oversize.name = "top_oversize"
        oversize.data.materials.clear()
        oversize.data.materials.append(top_mat)

    return cargo, oversize, shoes


def attach_clothes(arm, body_mesh, fit_female):
    top, bot_raw = load_raw_clothes_aligned(body_mesh)
    if fit_female:
        bpy.data.objects.remove(bot_raw, do_unlink=True)
        bot = make_female_shorts_from_body(arm, body_mesh)
        clothes_to_transfer = [top]
    else:
        bot = bot_raw
        clothes_to_transfer = [top, bot]

    bm_b = bmesh.new()
    bm_b.from_mesh(body_mesh.data)
    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
    bm_b.normal_update()
    bm_b.to_mesh(body_mesh.data)
    bm_b.free()

    if fit_female:
        for v in top.data.vertices:
            v.co.y -= 0.016
            v.co.z += 0.028
        top.data.update()

    # Tạo bản sao chỉ gồm thân (xóa tay) để áo nữ ôm gọn eo không trùm qua cánh tay khi buông xuôi
    torso_obj = body_mesh.copy()
    torso_obj.data = body_mesh.data.copy()
    bpy.context.scene.collection.objects.link(torso_obj)
    arm_vg_ids = {vg.index for vg in torso_obj.vertex_groups if "Arm" in vg.name or "Hand" in vg.name}
    bm_t = bmesh.new()
    bm_t.from_mesh(torso_obj.data)
    bm_t.verts.ensure_lookup_table()
    drop_t = [
        bm_t.verts[v.index] for v in torso_obj.data.vertices
        if any(g.group in arm_vg_ids and g.weight > 0.35 for g in v.groups)
    ]
    if drop_t:
        bmesh.ops.delete(bm_t, geom=drop_t, context="VERTS")
    bm_t.normal_update()
    bm_t.to_mesh(torso_obj.data)
    bm_t.free()

    deps = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(body_mesh, deps)
    torso_bvh = BVHTree.FromObject(torso_obj, deps)
    top_inner = {}
    for o in clothes_to_transfer:
        base_gap = (0.015 if o == top else 0.010) if fit_female else (0.014 if o == top else 0.011)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.normal_update()
        # Phân biệt mặt ngoài (>= 0) vs lớp lót mặt trong (< 0) để giữ khe dày ~5–6 mm, triệt tiêu Z-fighting loang màu
        is_inner = {}
        for v in bm.verts:
            loc, norm, _, _ = bvh.find_nearest(v.co, 0.25)
            is_inner[v.index] = (o == top and loc is not None and norm is not None and v.normal.dot(norm) < 0.0)
        if o == top:
            top_inner = is_inner
        # Áo nữ chỉ ép gọn phần eo dưới (z < 1.02) ôm thân 11–13.5 mm; ngực giữ nguyên phom như nam để không bị ép lót
        for pass_idx in range(2):
            for v in bm.verts:
                inner = is_inner.get(v.index, False)
                layer_off = -0.006 if inner else 0.0
                if fit_female and o == top and v.co.z < 1.02 and abs(v.co.x) < 0.24:
                    loc, norm, _, _ = torso_bvh.find_nearest(v.co, 0.16)
                    if loc is not None and norm is not None:
                        lo_d = 0.0115 + layer_off
                        hi_d = 0.014 + layer_off
                        d = (v.co - loc).dot(norm)
                        if d < lo_d:
                            v.co = loc + norm * (lo_d + 0.0003)
                        elif not inner and d > hi_d:
                            v.co = loc + norm * (hi_d - 0.0003)
                    continue
                min_gap = base_gap + (0.008 if o == top and abs(v.co.x) > 0.15 else 0.0) + layer_off
                loc, norm, idx, dist = bvh.find_nearest(v.co, 0.12)
                if loc is None or norm is None:
                    continue
                d = (v.co - loc).dot(norm)
                if d < min_gap:
                    v.co = loc + norm * (min_gap + 0.0005)
                elif inner and d > min_gap + 0.002:
                    v.co = loc + norm * (min_gap + 0.0015)
            if pass_idx == 0 and o != top:
                interior = [v for v in bm.verts if not v.is_boundary]
                if interior:
                    bmesh.ops.smooth_vert(bm, verts=interior, factor=0.2, use_axis_x=True, use_axis_y=True, use_axis_z=True)
            bm.normal_update()
        bm.to_mesh(o.data)
        bm.free()
    bpy.data.objects.remove(torso_obj, do_unlink=True)

    # Kẹp lớp ngoài gấu áo luôn nằm ngoài quần đùi >= 4 mm để gập người không lòi quần qua áo
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    bot_bvh = BVHTree.FromObject(bot, deps)
    bm_top = bmesh.new()
    bm_top.from_mesh(top.data)
    bm_top.normal_update()
    for v in bm_top.verts:
        if v.co.z > 0.98 or top_inner.get(v.index, False):
            continue
        loc, norm, _, _ = bot_bvh.find_nearest(v.co, 0.04)
        if loc is not None and norm is not None and (v.co - loc).dot(norm) < 0.004:
            v.co = loc + norm * 0.0042
    bm_top.normal_update()
    bm_top.to_mesh(top.data)
    bm_top.free()

    force_white_mat(top, "top_mat")
    if not fit_female:
        force_white_mat(bot, "bottom_mat")
    sw_cargo, sw_oversize, shoes = load_streetwear_blend(arm, body_mesh, top.data.materials[0], bot.data.materials[0], fit_female)
    cargo = sw_cargo if sw_cargo is not None else build_cargo_pants(body_mesh, bvh, bot.data.materials[0], fit_female)
    if cargo is not None:
        clothes_to_transfer.append(cargo)
    bot_bvhs = [bot_bvh]
    if cargo is not None:
        bpy.context.view_layer.update()
        bot_bvhs.append(BVHTree.FromObject(cargo, bpy.context.evaluated_depsgraph_get()))
    oversize = sw_oversize if sw_oversize is not None else build_oversize_top(body_mesh, bvh, bot_bvhs, top.data.materials[0], fit_female)
    if oversize is not None:
        clothes_to_transfer.append(oversize)

    for o in clothes_to_transfer:
        o.matrix_world = body_mesh.matrix_world.copy()
        bpy.context.view_layer.update()
        dt = o.modifiers.new(name="DT", type="DATA_TRANSFER")
        dt.object = body_mesh
        dt.use_vert_data = True
        dt.data_types_verts = {"VGROUP_WEIGHTS"}
        dt.vert_mapping = "POLYINTERP_NEAREST"
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.datalayout_transfer(modifier=dt.name)
        bpy.ops.object.modifier_apply(modifier=dt.name)

        # Keep shirt collar from pulling up into chin/head, and waist hem from dragging with lowered arms
        if o in (top, oversize):
            s2 = o.vertex_groups.get("mixamorigSpine2")
            for bad_name in ("mixamorigHead", "mixamorigNeck"):
                bad = o.vertex_groups.get(bad_name)
                if bad and s2:
                    for v in o.data.vertices:
                        w = sum(g.weight for g in v.groups if g.group == bad.index)
                        if w > 0:
                            s2.add([v.index], w, "ADD")
                    o.vertex_groups.remove(bad)
            s0 = o.vertex_groups.get("mixamorigSpine")
            if s0:
                arm_vgs = [o.vertex_groups.get(n) for n in ("mixamorigLeftArm", "mixamorigLeftForeArm", "mixamorigRightArm", "mixamorigRightForeArm")]
                for v in o.data.vertices:
                    if v.co.z >= 1.05 or abs(v.co.x) > 0.18:
                        continue
                    for avg in arm_vgs:
                        if not avg:
                            continue
                        w = sum(g.weight for g in v.groups if g.group == avg.index)
                        if w > 0:
                            s0.add([v.index], w, "ADD")
                            avg.remove([v.index])

        if o == oversize:
            # 1) Mép dưới thân áo (z < 1.01) không được dính xương tay
            s0 = o.vertex_groups.get("mixamorigSpine")
            arm_vgs = [o.vertex_groups.get(n) for n in ("mixamorigLeftArm", "mixamorigLeftForeArm", "mixamorigRightArm", "mixamorigRightForeArm")]
            if s0:
                for v in o.data.vertices:
                    if v.co.z >= 1.01:
                        continue
                    for avg in arm_vgs:
                        if not avg:
                            continue
                        w = sum(g.weight for g in v.groups if g.group == avg.index)
                        if w > 0:
                            s0.add([v.index], w, "ADD")
                            avg.remove([v.index])
            # 2) Toàn bộ ống tay (|x| > 0.25, z >= 1.01 — gồm cả mặt dưới ống tay xuống tới z=1.02) đi theo xương tay, xóa weight thân để hết gấp nát tay áo
            l_arm = o.vertex_groups.get("mixamorigLeftArm")
            r_arm = o.vertex_groups.get("mixamorigRightArm")
            torso_vgs = [o.vertex_groups.get(n) for n in ("mixamorigHips", "mixamorigSpine", "mixamorigSpine1", "mixamorigSpine2")]
            for v in o.data.vertices:
                if abs(v.co.x) <= 0.25 or v.co.z < 1.01:
                    continue
                target_vg = l_arm if v.co.x > 0 else r_arm
                if not target_vg:
                    continue
                for tvg in torso_vgs:
                    if not tvg:
                        continue
                    w = sum(g.weight for g in v.groups if g.group == tvg.index)
                    if w > 0:
                        target_vg.add([v.index], w, "ADD")
                        tvg.remove([v.index])
            # 3) Làm mượt chuyển tiếp weight vùng nách bằng Smooth có sẵn của Blender để nếp rủ mềm, không bị gấp cục
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
            bpy.ops.object.vertex_group_smooth(group_select_mode="ALL", factor=0.5, repeat=8)
            bpy.ops.object.mode_set(mode="OBJECT")

        if o == cargo:
            # Khóa tuyệt đối weight 2 ống quần rộng: ống trái (+X) không được dính xương chân phải và ngược lại
            leg_pairs = [
                (o.vertex_groups.get(f"mixamorigLeft{p}"), o.vertex_groups.get(f"mixamorigRight{p}"))
                for p in ("UpLeg", "Leg", "Foot", "ToeBase")
            ]
            for v in o.data.vertices:
                if v.co.z >= 0.66 or abs(v.co.x) < 0.005:
                    continue
                is_left = v.co.x > 0.0
                for lvg, rvg in leg_pairs:
                    bad, good = (rvg, lvg) if is_left else (lvg, rvg)
                    if not bad or not good:
                        continue
                    w = sum(g.weight for g in v.groups if g.group == bad.index)
                    if w > 0:
                        good.add([v.index], w, "ADD")
                        bad.remove([v.index])

        am = o.modifiers.new(name="Armature", type="ARMATURE")
        am.object = arm
        o.parent = arm
        o.matrix_parent_inverse = arm.matrix_world.inverted()

    return [top, bot, *([cargo] if cargo is not None else []), *([oversize] if oversize is not None else []), *([shoes] if shoes is not None else [])]


def replace_male_body_clean(arm, old_body):
    """Lấy thân/mặt sạch từ base_male_tach_toc.blend1 (không lỗi mắt như boy_clean.glb), khóa vùng mắt khi decimate rồi transfer weight."""
    if not os.path.exists(MALE_BLEND):
        return old_body
    with bpy.data.libraries.load(MALE_BLEND, link=False) as (data_from, data_to):
        data_to.objects = ["Base_male"]
    new_body = next((o for o in data_to.objects if o is not None), None)
    if new_body is None:
        return old_body
    bpy.context.scene.collection.objects.link(new_body)
    new_body.hide_viewport = False
    new_body.hide_render = False
    new_body.hide_set(False)
    bpy.ops.object.select_all(action="DESELECT")
    new_body.select_set(True)
    bpy.context.view_layer.objects.active = new_body
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Giữ đúng 1 material da mặt/mắt (Material_0.003)
    while len(new_body.data.materials) > 1:
        new_body.data.materials.pop(index=1)

    bvs = [old_body.matrix_world @ v.co for v in old_body.data.vertices]
    bcx = 0.5 * (min(p.x for p in bvs) + max(p.x for p in bvs))
    bcy = 0.5 * (min(p.y for p in bvs) + max(p.y for p in bvs))
    bz0, bz1 = min(p.z for p in bvs), max(p.z for p in bvs)

    rvs = [v.co for v in new_body.data.vertices]
    rcx = 0.5 * (min(p.x for p in rvs) + max(p.x for p in rvs))
    rcy = 0.5 * (min(p.y for p in rvs) + max(p.y for p in rvs))
    rz0, rz1 = min(p.z for p in rvs), max(p.z for p in rvs)
    sf = (bz1 - bz0) / (rz1 - rz0)
    for v in new_body.data.vertices:
        v.co.x = (v.co.x - rcx) * sf + bcx
        v.co.y = (v.co.y - rcy) * sf + bcy
        v.co.z = (v.co.z - rz0) * sf + bz0
    new_body.data.update()

    # Khóa toàn bộ vùng mắt/mặt để decimate phần thân không làm méo mắt
    face_vg = new_body.vertex_groups.new(name="FACE_LOCK")
    face_ids = [
        v.index for v in new_body.data.vertices
        if 1.35 < v.co.z < 1.52 and v.co.y < -0.03 and abs(v.co.x) < 0.12
    ]
    if face_ids:
        face_vg.add(face_ids, 1.0, "REPLACE")
    dec = new_body.modifiers.new("Dec", "DECIMATE")
    dec.ratio = 0.14
    dec.vertex_group = face_vg.name
    dec.invert_vertex_group = True
    bpy.ops.object.modifier_apply(modifier=dec.name)
    new_body.vertex_groups.clear()
    new_body.data.validate(verbose=False)
    for p in new_body.data.polygons:
        p.use_smooth = True

    new_body.matrix_world = old_body.matrix_world.copy()
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    new_body.select_set(True)
    bpy.context.view_layer.objects.active = new_body
    dt = new_body.modifiers.new(name="DT", type="DATA_TRANSFER")
    dt.object = old_body
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    bpy.ops.object.datalayout_transfer(modifier=dt.name)
    bpy.ops.object.modifier_apply(modifier=dt.name)

    am = new_body.modifiers.new(name="Armature", type="ARMATURE")
    am.object = arm
    new_body.parent = arm
    new_body.matrix_parent_inverse = arm.matrix_world.inverted()
    bpy.data.objects.remove(old_body, do_unlink=True)
    new_body.name = "Base_male"
    return new_body


def spread_female_arms(act, deg=9.0):
    """Vai nữ hẹp hơn nam ~4.3 cm nên nâng nhẹ góc dạng cánh tay khỏi thân để mọi clip không chui tay vào áo/quần."""
    rad = math.radians(deg)
    offsets = {
        'pose.bones["mixamorigLeftArm"].rotation_quaternion': mathutils.Quaternion((0.0, 0.0, 1.0), -rad),
        'pose.bones["mixamorigRightArm"].rotation_quaternion': mathutils.Quaternion((0.0, 0.0, 1.0), rad),
    }
    for l in act.layers:
        for s in l.strips:
            for cb in s.channelbags:
                by_path = {}
                for fc in cb.fcurves:
                    if fc.data_path in offsets:
                        by_path.setdefault(fc.data_path, {})[fc.array_index] = fc
                for path, qoff in offsets.items():
                    fcs = by_path.get(path)
                    if not fcs or len(fcs) < 4:
                        continue
                    for k_idx in range(len(fcs[0].keyframe_points)):
                        q = mathutils.Quaternion(tuple(fcs[i].keyframe_points[k_idx].co.y for i in range(4)))
                        q_new = qoff @ q
                        for i in range(4):
                            fcs[i].keyframe_points[k_idx].co.y = q_new[i]
                    for i in range(4):
                        fcs[i].update()


def build_gender(gender, idle_file, body_name):
    clear_scene()
    objs = imp_fbx(os.path.join(SRC, idle_file))
    arm = next(o for o in objs if o.type == "ARMATURE")
    body_mesh = bpy.data.objects[body_name]
    idle_act = arm.animation_data.action
    idle_act.name = "idle"
    idle_act.use_fake_user = True

    strip_colon_rig(arm, [body_mesh])
    strip_colon_action(idle_act)
    if gender == "female":
        spread_female_arms(idle_act)

    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    if gender == "male":
        body_mesh = replace_male_body_clean(arm, body_mesh)
    collapse_finger_weights(body_mesh)
    clothes = attach_clothes(arm, body_mesh, fit_female=(gender == "female"))
    hips_bone = arm.data.bones["mixamorigHips"]
    new_hip_h = (arm.matrix_world @ hips_bone.head_local).z
    arm.data.pose_position = "POSE"
    bpy.context.view_layer.update()

    IDLE0 = {i: fc.keyframe_points[0].co.y for i, fc in hips_curves(idle_act).items()}

    for f in sorted(glob.glob(os.path.join(SRC, "anim/*.fbx"))):
        name = os.path.splitext(os.path.basename(f))[0]
        if name == "idle":
            continue
        new = imp_fbx(f)
        anim_arm = next(o for o in new if o.type == "ARMATURE")
        a = anim_arm.animation_data.action
        a.name = name
        a.use_fake_user = True
        strip_colon_action(a)
        if gender == "female":
            spread_female_arms(a)
        delta_scale = (0.01 * (new_hip_h / 0.569)) if anim_arm.scale.x < 0.1 else 1.0
        for i, fc in hips_curves(a).items():
            k0 = fc.keyframe_points[0].co.y
            base0 = IDLE0.get(i, 0.0)
            for k in fc.keyframe_points:
                k.co.y = base0 + (k.co.y - k0) * delta_scale
                k.handle_left.y = base0 + (k.handle_left.y - k0) * delta_scale
                k.handle_right.y = base0 + (k.handle_right.y - k0) * delta_scale
        add_track(arm, name, a)
        for o in new:
            bpy.data.objects.remove(o, do_unlink=True)

    add_track(arm, "idle", idle_act)
    arm.animation_data.action = None

    bpy.ops.object.select_all(action="DESELECT")
    for o in [arm, body_mesh, *clothes]:
        o.select_set(True)
    out_path = os.path.join(OUT, f"avatar_{gender}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        use_selection=True,
        export_apply=True,
        export_animation_mode="NLA_TRACKS",
        export_image_format="WEBP",
        export_image_quality=85,
    )
    print(f"BUILT {out_path}: {os.path.getsize(out_path)} bytes")


build_gender("male", "idle_male.fbx", "Base_male")
build_gender("female", "idle_female.fbx", "Base_female")

# Ensure clean exact "hair_mat" material name on female hair GLB (hair_male_01.glb đã export mượt sẵn)
for hair_file in ("hair_female_02.glb",):
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, hair_file))
    h = next(o for o in bpy.data.objects if o.type == "MESH")
    force_white_mat(h, "hair_mat", roughness=0.78)
    bpy.ops.object.select_all(action="DESELECT")
    h.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, hair_file), use_selection=True, export_apply=True)

print("OK")
