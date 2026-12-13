"""Build staged city GLBs with mipmapped PBR atlases and bounded mesh simplification."""

from __future__ import annotations

import argparse
from collections import defaultdict
import ctypes as c
from functools import lru_cache
import io
from pathlib import Path
import runpy
import struct
import subprocess
import tempfile

import numpy as np
from PIL import Image

SCRIPTS = Path(__file__).resolve().parent
KTX = runpy.run_path(str(SCRIPTS / "compress-glb-ktx2.py"))
AUDIT = runpy.run_path(str(SCRIPTS / "audit-city-glbs.py"))
PAD = 12
REPEAT_TEXELS = 24
MAX_REPEAT_TILE = 480
TRIANGLE_TARGET = 23_000
MAX_TRIANGLES = 25_000
GENERATOR = "Avoria Life city atlas v1"
ALLOWED_EXTENSIONS = {
    "EXT_meshopt_compression", "KHR_texture_basisu",
    "EXT_texture_webp", "KHR_materials_emissive_strength",
}
# The clearance test and animated fountain material use these authored node names.
PRESERVED_NODES = {"Carved honey-grey stone", "Aerated water"}


def decoder():
    lib = KTX["load_libktx"]()
    lib.ktxTexture2_CreateFromMemory.argtypes = [c.c_char_p, c.c_size_t, c.c_uint32, c.POINTER(c.c_void_p)]
    lib.ktxTexture2_CreateFromMemory.restype = c.c_int
    lib.ktxTexture2_TranscodeBasis.argtypes = [c.c_void_p, c.c_int, c.c_uint32]
    lib.ktxTexture2_TranscodeBasis.restype = c.c_int
    return lib


def decode_image(lib, data):
    if not data.startswith(bytes.fromhex("ab4b5458203230bb0d0a1a0a")):
        return Image.open(io.BytesIO(data)).convert("RGBA")
    width, height = struct.unpack_from("<2I", data, 20)
    texture = c.c_void_p()
    if lib.ktxTexture2_CreateFromMemory(data, len(data), 1, c.byref(texture)):
        raise ValueError("Could not open embedded KTX2")
    try:
        # KTX_TTF_RGBA32, an uncompressed RGBA8888 image for atlas baking.
        if lib.ktxTexture2_TranscodeBasis(texture, 13, 0):
            raise ValueError("Could not decode embedded Basis texture")
        offset = c.c_size_t()
        if lib.ktxTexture2_GetImageOffset(texture, 0, 0, 0, c.byref(offset)):
            raise ValueError("Missing KTX2 base level")
        pixels = c.string_at(lib.ktxTexture_GetData(texture) + offset.value, width * height * 4)
        return Image.frombytes("RGBA", (width, height), pixels)
    finally:
        lib.ktxTexture2_Destroy(texture)


def read_accessor(doc, data, index):
    ac = doc["accessors"][index]
    bv = doc["bufferViews"][ac["bufferView"]]
    dtype = np.dtype({5126: "<f4", 5123: "<u2", 5125: "<u4"}[ac["componentType"]])
    size = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[ac["type"]]
    return np.ndarray((ac["count"], size), dtype=dtype, buffer=data,
                      offset=bv.get("byteOffset", 0) + ac.get("byteOffset", 0),
                      strides=(bv.get("byteStride", size * dtype.itemsize), dtype.itemsize))


def material_inputs(mat):
    pbr = mat.get("pbrMetallicRoughness", {})
    return {key: slot for key, slot in (
        ("base", pbr.get("baseColorTexture")), ("normal", mat.get("normalTexture")),
        ("orm", pbr.get("metallicRoughnessTexture")), ("ao", mat.get("occlusionTexture")),
        ("glow", mat.get("emissiveTexture")),
    ) if slot}


def srgb_multiply(values, factor):
    if np.all(np.asarray(factor) == 1):
        return values
    srgb = values / 255
    linear = np.where(srgb <= .04045, srgb / 12.92, ((srgb + .055) / 1.055) ** 2.4)
    linear = np.clip(linear * factor, 0, 1)
    return np.rint(255 * np.where(linear <= .0031308, 12.92 * linear, 1.055 * linear ** (1 / 2.4) - .055)).astype(np.uint8)


def emission(mat):
    strength = mat.get("extensions", {}).get("KHR_materials_emissive_strength", {}).get("emissiveStrength", 1)
    return np.asarray(mat.get("emissiveFactor", [0, 0, 0])) * strength


def tiles_for(bounds, sizes, *, linear=False):
    tiles = {}
    for key, (low, high) in bounds.items():
        lo = np.floor(low).astype(int)
        repeats = np.maximum(1, np.ceil(high).astype(int) - lo)
        source_size = sizes[key]
        if source_size is None:
            period = np.maximum(1, 8 // repeats)
        else:
            period = np.asarray(source_size)
            if np.max(repeats) > 2:
                period = np.minimum(period, np.minimum(REPEAT_TEXELS, np.maximum(4, MAX_REPEAT_TILE // repeats)))
            elif np.max(repeats) == 2 and max(source_size) <= 256:
                period = np.minimum(period, 128)
            # The fine-scale linear maps do not need the color atlas's texel density.
            if linear:
                period = np.maximum(4, period // 2)
        tiles[key] = (lo, repeats, period)
    return tiles


def pack_tiles(tiles):
    sizes = {key: tuple(repeats * period + PAD * 2) for key, (_, repeats, period) in tiles.items()}
    ordered = sorted(sizes, key=lambda key: sizes[key][::-1], reverse=True)
    candidates = []
    for width in (128, 256, 512, 1024, 2048, 4096):
        if any(w > width for w, _ in sizes.values()):
            continue
        x = y = row = 0
        rects = {}
        for key in ordered:
            w, h = sizes[key]
            if x + w > width:
                x, y, row = 0, y + row, 0
            rects[key] = (x, y)
            x += w
            row = max(row, h)
        height = 1 << int(y + row - 1).bit_length()
        if height <= 4096:
            candidates.append((width * height, max(width, height), width, height, rects))
    if not candidates:
        raise ValueError("PBR atlas exceeds 4096 pixels")
    _, _, w, h, rects = min(candidates, key=lambda candidate: candidate[:2])
    return (w, h), rects


def bake_tile(image, wrap, tile, default):
    lo, repeats, period = tile
    w, h = repeats * period
    if image is None:
        return np.broadcast_to(default, (h + PAD * 2, w + PAD * 2, 4)).astype(np.uint8)
    pixels = np.asarray(image.resize(tuple(period), Image.Resampling.LANCZOS))

    def sample_axis(axis, count):
        n = period[axis]
        values = np.arange(-PAD, count + PAD) + lo[axis] * n
        if wrap[axis] == 33071:
            return values.clip(0, n - 1)
        if wrap[axis] == 33648:
            values %= 2 * n
            return np.minimum(values, 2 * n - 1 - values)
        return values % n

    return pixels[sample_axis(1, h)[:, None], sample_axis(0, w)[None, :]].copy()


def map_uv(uv, tile, xy, size):
    lo, _, period = tile
    return ((uv - lo) * period + np.asarray(xy) + PAD).astype(np.float32) / np.asarray(size, dtype=np.float32)


def optimize(lib, original, destination, work):
    raw = work / "raw.glb"
    stage = work / "atlas.glb"
    meshopt = str(SCRIPTS / "city-glb-meshopt.mjs")
    triangle_args = [str(TRIANGLE_TARGET)] if AUDIT["audit"](original)[1] > MAX_TRIANGLES else []
    subprocess.run(["node", meshopt, "decode", str(original), str(raw), *triangle_args], check=True)
    doc, data = KTX["unpack_glb"](raw)
    if set(doc.get("extensionsUsed", [])) - ALLOWED_EXTENSIONS or len(doc["scenes"]) != 1:
        raise ValueError("Unsupported city scene extensions or multiple scenes")
    if any(key in doc for key in ("animations", "skins", "cameras")):
        raise ValueError("Expected a static landmark")

    @lru_cache(maxsize=None)
    def image(index):
        bv = doc["bufferViews"][doc["images"][index]["bufferView"]]
        start = bv.get("byteOffset", 0)
        return decode_image(lib, data[start:start + bv["byteLength"]])

    def texture(slot):
        if slot.get("texCoord", 0) or slot.get("extensions"):
            raise ValueError("Only source TEXCOORD_0 textures without transform are supported")
        tex = doc["textures"][slot["index"]]
        sampler = doc.get("samplers", [])[tex["sampler"]] if "sampler" in tex else {}
        return image(KTX["texture_image_index"](tex)), (sampler.get("wrapS", 10497), sampler.get("wrapT", 10497))

    materials = doc["materials"]
    bindings = [{role: texture(slot) for role, slot in material_inputs(mat).items()} for mat in materials]
    has_normal = any("normal" in m for m in bindings)
    emissive_scale = max(1, *(float(emission(mat).max()) for mat in materials))
    bounds, parts = {}, []
    for nid in doc["scenes"][0]["nodes"]:
        node = doc["nodes"][nid]
        if "children" in node or "mesh" not in node:
            raise ValueError("Expected root mesh nodes")
        for p in doc["meshes"][node["mesh"]]["primitives"]:
            if p.get("targets") or p.get("mode", 4) != 4 or set(p["attributes"]) - {"POSITION", "NORMAL", "TEXCOORD_0", "TEXCOORD_1"}:
                raise ValueError("Unsupported primitive attributes")
            a = p["attributes"]
            position = read_accessor(doc, data, a["POSITION"])
            normal = read_accessor(doc, data, a["NORMAL"])
            uv = read_accessor(doc, data, a["TEXCOORD_0"]) if "TEXCOORD_0" in a else np.zeros((len(position), 2), np.float32)
            indices = read_accessor(doc, data, p["indices"]).ravel() if "indices" in p else np.arange(len(position))
            position_meta = doc["accessors"][a["POSITION"]]
            box = np.asarray([position_meta["min"], position_meta["max"]])
            # Keep the original bounds even if a locked extreme is referenced by a discarded degenerate triangle.
            extrema = np.r_[position.argmin(axis=0), position.argmax(axis=0)]
            used = np.unique(np.concatenate((indices, extrema)))
            parts.append((nid, p["material"], position[used], normal[used], uv[used], np.searchsorted(used, indices), box))
            low, high = uv.min(axis=0), uv.max(axis=0)
            mid = p["material"]
            if mid in bounds:
                low, high = np.minimum(low, bounds[mid][0]), np.maximum(high, bounds[mid][1])
            bounds[mid] = (low, high)

    def tex_size(slots):
        values = [im.size for im, _ in slots]
        return tuple(max(v[i] for v in values) for i in range(2)) if values else None

    main_tiles = tiles_for(bounds, {
        mid: tex_size([bindings[mid]["base"]]) if "base" in bindings[mid] else None
        for mid in bounds
    })
    linear_tiles = tiles_for(bounds, {
        mid: tex_size(slot for key, slot in bindings[mid].items() if key in {"orm", "ao", "normal"})
        for mid in bounds
    }, linear=True)
    glow_bounds = {("glow", mid): uv for mid, uv in bounds.items() if emission(materials[mid]).any()}
    glow_tiles = tiles_for(glow_bounds, {
        key: tex_size([bindings[key[1]]["glow"]]) if "glow" in bindings[key[1]] else None for key in glow_bounds
    })
    linear_size, linear_xy = pack_tiles(linear_tiles)
    color_tiles = {**main_tiles, **glow_tiles}
    color_size, color_xy = pack_tiles(color_tiles)
    color = Image.new("RGBA", color_size, "white")
    orm = Image.new("RGBA", linear_size, (255, 255, 0, 255))
    normal = Image.new("RGBA", linear_size, (128, 128, 255, 255)) if has_normal else None
    for mid, tile in main_tiles.items():
        mat = materials[mid]
        pbr = mat.get("pbrMetallicRoughness", {})
        slots = bindings[mid]

        def pixels(role, default):
            rect = tile if role == "base" else linear_tiles[mid]
            return bake_tile(*slots.get(role, (None, (10497, 10497))), rect, default)

        base = pixels("base", (255, 255, 255, 255))
        factor = pbr.get("baseColorFactor", [1, 1, 1, 1])
        base[..., :3] = srgb_multiply(base[..., :3], factor[:3])
        base[..., 3] = np.rint(base[..., 3] * factor[3])
        color.paste(Image.fromarray(base), color_xy[mid])
        packed = pixels("orm", (255, 255, 255, 255))
        packed[..., 1] = np.rint(packed[..., 1] * pbr.get("roughnessFactor", 1))
        packed[..., 2] = np.rint(packed[..., 2] * pbr.get("metallicFactor", 1))
        ao = pixels("ao", (255, 255, 255, 255))[..., 0]
        packed[..., 0] = np.rint(255 - (255 - ao) * mat.get("occlusionTexture", {}).get("strength", 1))
        orm.paste(Image.fromarray(packed), linear_xy[mid])
        if normal is not None:
            encoded = pixels("normal", (128, 128, 255, 255))
            scale = mat.get("normalTexture", {}).get("scale", 1)
            encoded[..., :2] = np.clip(np.rint(127.5 + (encoded[..., :2] - 127.5) * scale), 0, 255)
            normal.paste(Image.fromarray(encoded), linear_xy[mid])

    for key, tile in glow_tiles.items():
        mid = key[1]
        glow = bake_tile(*bindings[mid].get("glow", (None, (10497, 10497))), tile, (255, 255, 255, 255))
        glow[..., :3] = srgb_multiply(glow[..., :3], emission(materials[mid]) / emissive_scale)
        color.paste(Image.fromarray(glow), color_xy[key])

    result = {
        "asset": {**doc["asset"], "generator": GENERATOR},
        "scene": 0, "scenes": [{"nodes": []}],
        "nodes": [], "meshes": [], "materials": [], "images": [],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "textures": [], "accessors": [], "bufferViews": [], "buffers": [],
        "extensionsUsed": ["KHR_texture_basisu"], "extensionsRequired": ["KHR_texture_basisu"],
    }
    output = bytearray()

    def view(payload, **props):
        index = len(result["bufferViews"])
        result["bufferViews"].append({"buffer": 0, "byteOffset": len(output), "byteLength": len(payload), **props})
        output.extend(payload)
        output.extend(b"\x00" * (-len(output) % 4))
        return index

    color_role = "color_uastc" if any("Sign_Atlas" in m.get("name", "") for m in materials) else "color"
    for im, role in ((color, color_role), (orm, "orm"), (normal, "normal")):
        if im is None:
            continue
        png = io.BytesIO()
        im.save(png, format="PNG", compress_level=1)
        index = len(result["images"])
        payload, _, _ = KTX["encode_ktx2"](lib, png.getvalue(), role, work, index)
        result["images"].append({"bufferView": view(payload), "mimeType": "image/ktx2"})
        result["textures"].append({"sampler": 0, "extensions": {"KHR_texture_basisu": {"source": index}}})

    def accessor(values, kind, component=5126, **props):
        index = len(result["accessors"])
        target = 34963 if kind == "SCALAR" else 34962
        result["accessors"].append({
            "bufferView": view(values.tobytes(), target=target), "componentType": component,
            "count": len(values), "type": kind, **props,
        })
        return index

    material_ids = {}
    groups = defaultdict(list)
    for nid, mid, position, normals, uv, indices, box in parts:
        src_mat, src_node = materials[mid], doc["nodes"][nid]
        alpha = src_mat.get("alphaMode", "OPAQUE")
        glow = ("glow", mid) in glow_tiles
        key = (alpha, src_mat.get("alphaCutoff", .5), src_mat.get("doubleSided", False), glow)
        if key not in material_ids:
            material_ids[key] = len(result["materials"])
            pbr = {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 1, "texCoord": 1}}
            material = {"pbrMetallicRoughness": pbr, "alphaMode": alpha, "doubleSided": key[2]}
            if alpha == "MASK":
                material["alphaCutoff"] = key[1]
            if has_normal:
                material["normalTexture"] = {"index": 2, "texCoord": 1}
            if any("ao" in slots for slots in bindings):
                material["occlusionTexture"] = {"index": 1, "texCoord": 1}
            if glow:
                material.update(emissiveTexture={"index": 0, "texCoord": 2}, emissiveFactor=[1, 1, 1])
                if emissive_scale > 1:
                    ext = "KHR_materials_emissive_strength"
                    material["extensions"] = {ext: {"emissiveStrength": emissive_scale}}
                    if ext not in result["extensionsUsed"]:
                        result["extensionsUsed"].append(ext)
            result["materials"].append(material)
        # Keep authored transforms and BLEND ordering isolated. Only identity opaque nodes are merged.
        keep_node = (alpha == "BLEND" or src_node.get("name") in PRESERVED_NODES
                     or set(src_node) - {"mesh", "name"})
        separate = nid if keep_node else None
        base_uv = map_uv(uv, main_tiles[mid], color_xy[mid], color_size)
        linear_uv = map_uv(uv, linear_tiles[mid], linear_xy[mid], linear_size)
        glow_uv = map_uv(uv, glow_tiles["glow", mid], color_xy["glow", mid], color_size) if glow else None
        groups[material_ids[key], separate].append((position, normals, base_uv, linear_uv, glow_uv, indices, box))

    for (mid, nid), group in groups.items():
        offsets = np.cumsum([0, *(len(p[0]) for p in group[:-1])])
        position, normal, uv, pbr_uv = [np.concatenate([p[i] for p in group]) for i in range(4)]
        indices = np.concatenate([p[5] + offset for p, offset in zip(group, offsets)])
        boxes = np.asarray([p[6] for p in group])
        attrs = {
            "POSITION": accessor(position, "VEC3", min=boxes[:, 0].min(axis=0).tolist(), max=boxes[:, 1].max(axis=0).tolist()),
            "NORMAL": accessor(normal, "VEC3"),
            "TEXCOORD_0": accessor(uv, "VEC2"),
            "TEXCOORD_1": accessor(pbr_uv, "VEC2"),
        }
        if group[0][4] is not None:
            attrs["TEXCOORD_2"] = accessor(np.concatenate([p[4] for p in group]), "VEC2")
        short = len(position) <= 65536
        primitive = {"attributes": attrs, "indices": accessor(indices.astype("<u2" if short else "<u4"), "SCALAR", 5123 if short else 5125), "material": mid}
        node = {"name": f"City batch {mid}"} if nid is None else dict(doc["nodes"][nid])
        node["mesh"] = len(result["meshes"])
        result["meshes"].append({"primitives": [primitive]})
        result["scenes"][0]["nodes"].append(len(result["nodes"]))
        result["nodes"].append(node)

    result["buffers"] = [{"byteLength": len(output)}]
    stage.write_bytes(KTX["pack_glb"](result, output))
    subprocess.run(["node", meshopt, "encode", str(stage), str(destination)], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", type=Path, nargs="+")
    parser.add_argument("--output-dir", type=Path, required=True)
    args = parser.parse_args()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    lib = decoder()
    for source in args.files:
        dest = args.output_dir / source.name
        if source.resolve() == dest.resolve():
            parser.error("Use a separate output directory for inspection before promotion")
        before = AUDIT["audit"](source)
        if (before[1] <= MAX_TRIANGLES and before[3] <= 6 and before[4] <= 6
                or AUDIT["read_document"](source)["asset"].get("generator") == GENERATOR):
            print(f"SKIP {source.name}: within budget or already atlased", flush=True)
            continue
        with tempfile.TemporaryDirectory(prefix="avoria-city-glb-") as tmp:
            candidate = Path(tmp) / dest.name
            optimize(lib, source, candidate, Path(tmp))
            after = AUDIT["audit"](candidate)
            if after[-1] > 6 or after[3] > 6:
                raise ValueError(f"{source.name}: optimization exceeds texture/material budget: {after}")
            dest.write_bytes(candidate.read_bytes())
        print(f"{source.name}: {before[0]/1024:.0f} -> {after[0]/1024:.0f} KiB, "
              f"{before[1]} -> {after[1]} tris, {before[3]} -> {after[3]} materials, {before[-1]} -> {after[-1]} KTX2", flush=True)


if __name__ == "__main__":
    main()
