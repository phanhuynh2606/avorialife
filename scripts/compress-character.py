# Nén nhân vật Meshy cho game: texture 2048 → 1024 px, hình khối Draco độ chính xác cao (không méo/rách khi cử động).
# Chạy: blender -b --factory-startup --python scripts/compress-character.py -- <vào.glb> <ra.glb> [cạnh texture]
import bpy, os, sys

args = sys.argv[sys.argv.index("--") + 1:]
SRC, OUT = args[:2]
TEX = int(args[2]) if len(args) > 2 else 1024

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
for img in bpy.data.images:
    if img.size[0] > TEX:
        img.scale(TEX, TEX)

arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
for c in arm.children:
    c.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=OUT, use_selection=True, export_skins=True, export_animations=False,
    export_image_format="WEBP", export_image_quality=90,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=10,
    # mức lượng tử cao hơn mặc định (14/10/12/12): đỉnh lệch < 0,03 mm, trọng số xương đủ mịn → khớp không hở khi cử động
    export_draco_position_quantization=16,
    export_draco_normal_quantization=12,
    export_draco_texcoord_quantization=14,
    export_draco_color_quantization=10,
    export_draco_generic_quantization=16,
)
print("EXPORTED", OUT, round(os.path.getsize(OUT) / 1e6, 2), "MB")
