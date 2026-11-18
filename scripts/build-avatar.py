# Gộp nhân vật Nam/Nữ mới + quần áo (Data Transfer) + 11 động tác thành public/models/avatar/avatar_{male,female}.glb, chép tóc rời.
# Chạy: "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python scripts/build-avatar.py
import bpy, bmesh, glob, mathutils, os, shutil
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "apps/web/src/assests/models")
RAW_CLOTHES = r"D:\Project\game\Assest\old_avatar\src\body_raw.glb"
MALE_BLEND = r"D:\Blender\Model\base_male_tach_toc.blend1"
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
    for _, lp in loops[keep_openings:]:
        valid = [e for e in lp if e.is_valid and e.is_boundary]
        if not valid:
            continue
        vs = list({v for e in valid for v in e.verts})
        center = sum((v.co for v in vs), mathutils.Vector((0.0, 0.0, 0.0))) / len(vs)
        cv = bm.verts.new(center)
        for e in valid:
            v1, v2 = e.verts[0], e.verts[1]
            # Giữ đúng chiều mặt theo cạnh kề duy nhất của e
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
    islands.sort(key=len, reverse=True)
    del_verts = [v for comp in islands[1:] for v in comp]
    if del_verts:
        bmesh.ops.delete(bm, geom=del_verts, context="VERTS")
    fill_interior_holes(bm, keep_openings)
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


def attach_clothes(arm, body_mesh, fit_female):
    top, bot = load_raw_clothes_aligned(body_mesh)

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
        for v in bot.data.vertices:
            v.co.y -= 0.015
            v.co.z += 0.048
        bot.data.update()

    # Đẩy áo rộng hơn quần một chút ở eo để vạt áo phủ ngoài cạp quần (không lẹm vào quần)
    deps = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(body_mesh, deps)
    for o in (top, bot):
        min_gap = (0.021 if o == top else 0.011) if fit_female else (0.011 if o == top else 0.006)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.normal_update()
        for pass_idx in range(2):
            for v in bm.verts:
                loc, norm, idx, dist = bvh.find_nearest(v.co, 0.12)
                if loc is None:
                    continue
                push_dir = norm if (norm is not None and norm.dot(v.normal) > 0.25) else v.normal
                if (v.co - loc).dot(push_dir) < min_gap:
                    v.co = loc + push_dir * (min_gap + 0.001)
            if pass_idx == 0:
                interior = [v for v in bm.verts if not v.is_boundary]
                if interior:
                    bmesh.ops.smooth_vert(bm, verts=interior, factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
            bm.normal_update()
        bm.to_mesh(o.data)
        bm.free()

    force_white_mat(top, "top_mat")
    force_white_mat(bot, "bottom_mat")

    for o in (top, bot):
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

        # Keep shirt collar from pulling up into chin/head when head rotates
        if o == top:
            s2 = o.vertex_groups.get("mixamorigSpine2")
            for bad_name in ("mixamorigHead", "mixamorigNeck"):
                bad = o.vertex_groups.get(bad_name)
                if bad and s2:
                    for v in o.data.vertices:
                        w = sum(g.weight for g in v.groups if g.group == bad.index)
                        if w > 0:
                            s2.add([v.index], w, "ADD")
                    o.vertex_groups.remove(bad)

        am = o.modifiers.new(name="Armature", type="ARMATURE")
        am.object = arm
        o.parent = arm
        o.matrix_parent_inverse = arm.matrix_world.inverted()

    return [top, bot]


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
