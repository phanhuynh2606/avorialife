"""Tách avatar_<giới tính>.glb (user export từ Blender) thành file thân + mỗi món đồ 1 file, KHÔNG đụng hình học.

python scripts/split-avatar.py

Đầu vào : apps/web/public/models/avatar/avatar_{male,female}.glb
Đầu ra  : apps/web/public/models/avatar/{male,female}/body.glb   (thân + xương + animation)
          apps/web/public/models/avatar/{male,female}/<top_|bottom_|shoes_|hat_...>.glb   (xương + 1 món, không animation)
          packages/game-client/src/avatar-items.ts                 (danh sách món có thật cho game)
Món đồ giữ nguyên toàn bộ cây xương nên game gắn vào bộ xương của thân theo tên xương.
"""
import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AV = ROOT / "apps/web/public/models/avatar"
SLOTS = ("top_", "bottom_", "shoes_", "hat_")


def read_glb(path):
    b = path.read_bytes()
    n = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20 : 20 + n])
    bin_len = struct.unpack("<I", b[20 + n : 24 + n])[0]
    return j, b[28 + n : 28 + n + bin_len]


def write_glb(path, j, bin_data):
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    bin_data += b"\0" * (-len(bin_data) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_data)
    path.write_bytes(
        struct.pack("<III", 0x46546C67, 2, total)
        + struct.pack("<II", len(js), 0x4E4F534A) + js
        + struct.pack("<II", len(bin_data), 0x004E4942) + bin_data
    )


def subset(j, bin_data, keep_mesh_node, keep_anims):
    """Giữ nguyên cây node (để chỉ số xương không đổi), bỏ mesh ở node không giữ, rồi dọn dữ liệu thừa."""
    j = json.loads(json.dumps(j))
    for nd in j["nodes"]:
        if "mesh" in nd and not keep_mesh_node(nd["name"]):
            nd.pop("mesh")
            nd.pop("skin", None)
    if not keep_anims:
        j.pop("animations", None)

    # thu thập những gì còn được dùng
    used_mesh = sorted({nd["mesh"] for nd in j["nodes"] if "mesh" in nd})
    used_skin = sorted({nd["skin"] for nd in j["nodes"] if "skin" in nd})
    acc, mats = set(), set()
    for mi in used_mesh:
        for p in j["meshes"][mi]["primitives"]:
            acc.update(p["attributes"].values())
            if "indices" in p:
                acc.add(p["indices"])
            for t in p.get("targets", []):
                acc.update(t.values())
            if "material" in p:
                mats.add(p["material"])
    for si in used_skin:
        if "inverseBindMatrices" in j["skins"][si]:
            acc.add(j["skins"][si]["inverseBindMatrices"])
    for a in j.get("animations", []):
        for s in a["samplers"]:
            acc.update((s["input"], s["output"]))
    tex = set()
    for mi in mats:
        m = j["materials"][mi]
        for v in [m.get("pbrMetallicRoughness", {}), m]:
            for k, t in v.items():
                if k.endswith("Texture") and isinstance(t, dict):
                    tex.add(t["index"])
    # ảnh có thể nằm ở "source" hoặc trong extension (EXT_texture_webp…)
    tex_srcs = lambda t: [t] + list(t.get("extensions", {}).values())
    imgs = {d["source"] for t in tex for d in tex_srcs(j["textures"][t]) if "source" in d}
    views = {j["accessors"][a]["bufferView"] for a in acc if "bufferView" in j["accessors"][a]}
    views |= {j["images"][i]["bufferView"] for i in imgs if "bufferView" in j["images"][i]}

    # ghép lại buffer chỉ với bufferView còn dùng
    remap = lambda keep: {old: new for new, old in enumerate(sorted(keep))}
    vmap, amap, mmap, tmap, imap = map(remap, (views, acc, mats, tex, imgs))
    meshmap, skinmap = remap(used_mesh), remap(used_skin)
    out, new_views = bytearray(), []
    for old in sorted(views):
        v = dict(j["bufferViews"][old])
        out += b"\0" * (-len(out) % 4)
        start = v.get("byteOffset", 0)
        v["byteOffset"] = len(out)
        out += bin_data[start : start + v["byteLength"]]
        v["buffer"] = 0
        new_views.append(v)

    def fix_tex(d):
        for k, t in list(d.items()):
            if k.endswith("Texture") and isinstance(t, dict):
                t["index"] = tmap[t["index"]]

    j["bufferViews"] = new_views
    j["accessors"] = [dict(j["accessors"][a], **({"bufferView": vmap[j["accessors"][a]["bufferView"]]} if "bufferView" in j["accessors"][a] else {})) for a in sorted(acc)]
    j["materials"] = [j["materials"][m] for m in sorted(mats)]
    for m in j["materials"]:
        fix_tex(m)
        fix_tex(m.get("pbrMetallicRoughness", {}))
    if tex:
        j["textures"] = [j["textures"][t] for t in sorted(tex)]
        for t in j["textures"]:
            for d in tex_srcs(t):
                if "source" in d:
                    d["source"] = imap[d["source"]]
        j["images"] = [dict(j["images"][i], **({"bufferView": vmap[j["images"][i]["bufferView"]]} if "bufferView" in j["images"][i] else {})) for i in sorted(imgs)]
    else:
        for k in ("textures", "images", "samplers"):
            j.pop(k, None)
    j["meshes"] = [j["meshes"][m] for m in used_mesh]
    for m in j["meshes"]:
        for p in m["primitives"]:
            p["attributes"] = {k: amap[v] for k, v in p["attributes"].items()}
            if "indices" in p:
                p["indices"] = amap[p["indices"]]
            if "material" in p:
                p["material"] = mmap[p["material"]]
            if "targets" in p:
                p["targets"] = [{k: amap[v] for k, v in t.items()} for t in p["targets"]]
    j["skins"] = [j["skins"][s] for s in used_skin]
    for s in j["skins"]:
        if "inverseBindMatrices" in s:
            s["inverseBindMatrices"] = amap[s["inverseBindMatrices"]]
    for nd in j["nodes"]:
        if "mesh" in nd:
            nd["mesh"] = meshmap[nd["mesh"]]
        if "skin" in nd:
            nd["skin"] = skinmap[nd["skin"]]
    for a in j.get("animations", []):
        for s in a["samplers"]:
            s["input"], s["output"] = amap[s["input"]], amap[s["output"]]
    j["buffers"] = [{"byteLength": len(out)}]
    return j, bytes(out)


items = {}
for g in ("male", "female"):
    j, bin_data = read_glb(AV / f"avatar_{g}.glb")
    names = [nd["name"] for nd in j["nodes"] if "mesh" in nd]
    wear = [n for n in names if n.startswith(SLOTS)]
    (AV / g).mkdir(exist_ok=True)
    write_glb(AV / g / "body.glb", *subset(j, bin_data, lambda n: n not in wear, True))
    for w in wear:
        write_glb(AV / g / f"{w}.glb", *subset(j, bin_data, lambda n, w=w: n == w, False))
    items[g] = sorted(wear)
    sizes = ", ".join(f"{p.stem} {p.stat().st_size // 1024}KB" for p in sorted((AV / g).glob("*.glb")))
    print(f"{g}: {sizes}")

ts = "// Tự sinh bởi scripts/split-avatar.py — không sửa tay. Món đồ có file thật trong public/models/avatar/<giới tính>/.\n"
ts += f"export const AVATAR_ITEMS = {json.dumps(items, indent=2)} as const;\n"
(ROOT / "packages/game-client/src/avatar-items.ts").write_text(ts, encoding="utf-8")
