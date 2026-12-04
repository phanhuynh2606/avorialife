"""Nén texture WebP/PNG trong GLB sang KTX2 (KHR_texture_basisu + full mipmaps) bằng libktx."""

from __future__ import annotations

import argparse
import ctypes
import io
import json
import math
import os
import struct
import sys
import tempfile
from pathlib import Path
from PIL import Image

GLB_MAGIC = 0x46546C67
CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x004E4942
VK_FORMAT_R8G8B8A8_UNORM = 37
VK_FORMAT_R8G8B8A8_SRGB = 43
KTX_TEXTURE_CREATE_ALLOC_STORAGE = 1
KTX_PACK_UASTC_LEVEL_DEFAULT = 2

DEFAULT_KTX_DLL = Path(
    os.environ.get(
        "KTX_DLL",
        r"C:\Program Files\Blender Foundation\Blender 5.3\blender.shared\ktx.dll",
    )
)


class KtxTextureCreateInfo(ctypes.Structure):
    _fields_ = [
        ("glInternalformat", ctypes.c_uint32),
        ("vkFormat", ctypes.c_uint32),
        ("pDfd", ctypes.c_void_p),
        ("baseWidth", ctypes.c_uint32),
        ("baseHeight", ctypes.c_uint32),
        ("baseDepth", ctypes.c_uint32),
        ("numDimensions", ctypes.c_uint32),
        ("numLevels", ctypes.c_uint32),
        ("numLayers", ctypes.c_uint32),
        ("numFaces", ctypes.c_uint32),
        ("isArray", ctypes.c_bool),
        ("generateMipmaps", ctypes.c_bool),
    ]


class KtxBasisParams(ctypes.Structure):
    _fields_ = [
        ("structSize", ctypes.c_uint32),
        ("uastc", ctypes.c_bool),
        ("verbose", ctypes.c_bool),
        ("noSSE", ctypes.c_bool),
        ("threadCount", ctypes.c_uint32),
        ("compressionLevel", ctypes.c_uint32),
        ("qualityLevel", ctypes.c_uint32),
        ("maxEndpoints", ctypes.c_uint32),
        ("endpointRDOThreshold", ctypes.c_float),
        ("maxSelectors", ctypes.c_uint32),
        ("selectorRDOThreshold", ctypes.c_float),
        ("inputSwizzle", ctypes.c_char * 4),
        ("normalMap", ctypes.c_bool),
        ("separateRGToRGB_A", ctypes.c_bool),
        ("preSwizzle", ctypes.c_bool),
        ("noEndpointRDO", ctypes.c_bool),
        ("noSelectorRDO", ctypes.c_bool),
        ("uastcFlags", ctypes.c_uint32),
        ("uastcRDO", ctypes.c_bool),
        ("uastcRDOQualityScalar", ctypes.c_float),
        ("uastcRDODictSize", ctypes.c_uint32),
        ("uastcRDOMaxSmoothBlockErrorScale", ctypes.c_float),
        ("uastcRDOMaxSmoothBlockStdDev", ctypes.c_float),
        ("uastcRDODontFavorSimplerModes", ctypes.c_bool),
        ("uastcRDONoMultithreading", ctypes.c_bool),
    ]


def load_libktx(dll_path: Path = DEFAULT_KTX_DLL) -> ctypes.CDLL:
    if not dll_path.exists():
        raise FileNotFoundError(f"Không tìm thấy libktx: {dll_path}")
    os.add_dll_directory(str(dll_path.parent))
    lib = ctypes.CDLL(str(dll_path))
    lib.ktxTexture2_Create.argtypes = [ctypes.POINTER(KtxTextureCreateInfo), ctypes.c_uint32, ctypes.POINTER(ctypes.c_void_p)]
    lib.ktxTexture2_Create.restype = ctypes.c_int
    lib.ktxTexture2_Destroy.argtypes = [ctypes.c_void_p]
    lib.ktxTexture_GetData.argtypes = [ctypes.c_void_p]
    lib.ktxTexture_GetData.restype = ctypes.c_void_p
    lib.ktxTexture2_GetImageOffset.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_uint32, ctypes.c_uint32, ctypes.POINTER(ctypes.c_size_t)]
    lib.ktxTexture2_GetImageOffset.restype = ctypes.c_int
    lib.ktxTexture2_CompressBasisEx.argtypes = [ctypes.c_void_p, ctypes.POINTER(KtxBasisParams)]
    lib.ktxTexture2_CompressBasisEx.restype = ctypes.c_int
    lib.ktxTexture2_DeflateZstd.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
    lib.ktxTexture2_DeflateZstd.restype = ctypes.c_int
    lib.ktxTexture2_WriteToNamedFile.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
    lib.ktxTexture2_WriteToNamedFile.restype = ctypes.c_int
    return lib


def align4(size: int) -> int:
    return (size + 3) & ~3


def texture_image_index(tex: dict) -> int | None:
    ext = tex.get("extensions", {})
    if "KHR_texture_basisu" in ext:
        return ext["KHR_texture_basisu"].get("source")
    if "EXT_texture_webp" in ext:
        return ext["EXT_texture_webp"].get("source")
    return tex.get("source")


def classify_images(gltf: dict) -> dict[int, str]:
    """Gắn nhãn tuyến tính ('normal' | 'orm') hoặc 'color' theo vai trò material."""
    roles: dict[int, str] = {}
    textures = gltf.get("textures", [])

    def mark(tex_ref: dict | None, role: str) -> None:
        if not tex_ref:
            return
        img_idx = texture_image_index(textures[tex_ref["index"]])
        if img_idx is None:
            return
        # Bất kỳ ảnh nào được dùng làm normal/ORM phải giữ UNORM tuyến tính
        if role in ("normal", "orm") or img_idx not in roles:
            roles[img_idx] = role if img_idx not in roles or role == "normal" else roles[img_idx]

    for mat in gltf.get("materials", []):
        pbr = mat.get("pbrMetallicRoughness", {})
        mark(pbr.get("baseColorTexture"), "color_uastc" if "Sign_Atlas" in mat.get("name", "") else "color")
        mark(mat.get("emissiveTexture"), "color")
        mark(mat.get("normalTexture"), "normal")
        mark(pbr.get("metallicRoughnessTexture"), "orm")
        mark(mat.get("occlusionTexture"), "orm")
    return roles


def encode_ktx2(
    lib: ctypes.CDLL, raw_img: bytes, role: str, tmp_dir: Path, idx: int, deterministic: bool = False,
) -> tuple[bytes, int, int]:
    """Mã hóa ảnh thành KTX2 đủ chuỗi mipmap (three-stdlib đặt LinearMipmapLinearFilter)."""
    im = Image.open(io.BytesIO(raw_img)).convert("RGBA")
    w = max(4, (im.width + 3) & ~3)
    h = max(4, (im.height + 3) & ~3)
    if (w, h) != im.size:
        im = im.resize((w, h), Image.Resampling.LANCZOS)

    levels = int(math.floor(math.log2(max(w, h)))) + 1
    is_color = role in ("color", "color_uastc")
    vk_fmt = VK_FORMAT_R8G8B8A8_SRGB if is_color else VK_FORMAT_R8G8B8A8_UNORM
    info = KtxTextureCreateInfo(0, vk_fmt, None, w, h, 1, 2, levels, 1, 1, False, False)

    tex = ctypes.c_void_p()
    rc = lib.ktxTexture2_Create(ctypes.byref(info), KTX_TEXTURE_CREATE_ALLOC_STORAGE, ctypes.byref(tex))
    if rc != 0:
        raise RuntimeError(f"ktxTexture2_Create lỗi {rc}")

    try:
        base_ptr = lib.ktxTexture_GetData(tex)
        offset = ctypes.c_size_t()
        for lv in range(levels):
            mw, mh = max(1, w >> lv), max(1, h >> lv)
            mip = im if lv == 0 else im.resize((mw, mh), Image.Resampling.LANCZOS)
            rc = lib.ktxTexture2_GetImageOffset(tex, lv, 0, 0, ctypes.byref(offset))
            if rc != 0:
                raise RuntimeError(f"GetImageOffset lỗi {rc} ở level {lv}")
            mip_bytes = mip.tobytes()
            ctypes.memmove(base_ptr + offset.value, mip_bytes, len(mip_bytes))

        params = KtxBasisParams()
        params.structSize = ctypes.sizeof(KtxBasisParams)
        params.threadCount = 1 if deterministic else max(1, min(8, os.cpu_count() or 4))
        if role == "color":
            params.uastc = False
            params.compressionLevel = 2
            params.qualityLevel = 160
        else:
            params.uastc = True
            # Khong bat normalMap vi libktx tu swizzle XYZ sang RRR_G (DXT5nm), lam mat kenh B (Z) trong glTF PBR
            params.normalMap = False
            params.separateRGToRGB_A = False
            params.uastcFlags = KTX_PACK_UASTC_LEVEL_DEFAULT
            # UASTC RDO can change the encoded bytes even with one worker.
            params.uastcRDO = not (deterministic or is_color)
            params.uastcRDOQualityScalar = 1.0 if role == "normal" else 1.5
            params.uastcRDODictSize = 4096
            params.uastcRDOMaxSmoothBlockErrorScale = 10.0
            params.uastcRDOMaxSmoothBlockStdDev = 18.0

        rc = lib.ktxTexture2_CompressBasisEx(tex, ctypes.byref(params))
        if rc != 0:
            raise RuntimeError(f"CompressBasisEx lỗi {rc} ({role})")

        if role != "color":
            rc = lib.ktxTexture2_DeflateZstd(tex, 18)
            if rc != 0:
                raise RuntimeError(f"DeflateZstd lỗi {rc}")

        out_ktx = tmp_dir / f"{idx}.ktx2"
        rc = lib.ktxTexture2_WriteToNamedFile(tex, str(out_ktx).encode("utf-8"))
        if rc != 0:
            raise RuntimeError(f"WriteToNamedFile lỗi {rc}")
        return out_ktx.read_bytes(), w, h
    finally:
        lib.ktxTexture2_Destroy(tex)


def unpack_glb(path: Path) -> tuple[dict, bytes]:
    data = path.read_bytes()
    magic, version, _ = struct.unpack_from("<3I", data, 0)
    if magic != GLB_MAGIC or version != 2:
        raise ValueError(f"Không phải GLB v2 hợp lệ: {path}")
    jlen, jtype = struct.unpack_from("<2I", data, 12)
    if jtype != CHUNK_JSON:
        raise ValueError(f"Chunk JSON không hợp lệ: {path}")
    gltf = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    boff = 20 + jlen
    blen, btype = struct.unpack_from("<2I", data, boff)
    if btype != CHUNK_BIN:
        raise ValueError(f"Chunk BIN không hợp lệ: {path}")
    return gltf, data[boff + 8 : boff + 8 + blen]


def pack_glb(gltf: dict, bin_bytes: bytes) -> bytes:
    jbytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    jpad = align4(len(jbytes))
    jchunk = jbytes + b" " * (jpad - len(jbytes))
    bpad = align4(len(bin_bytes))
    bchunk = bin_bytes + b"\x00" * (bpad - len(bin_bytes))
    total = 12 + 8 + len(jchunk) + 8 + len(bchunk)
    return b"".join([
        struct.pack("<3I", GLB_MAGIC, 2, total),
        struct.pack("<2I", len(jchunk), CHUNK_JSON),
        jchunk,
        struct.pack("<2I", len(bchunk), CHUNK_BIN),
        bchunk,
    ])


def convert_glb(lib: ctypes.CDLL, path: Path, dry_run: bool, deterministic: bool = False) -> dict:
    gltf, old_bin = unpack_glb(path)
    images = gltf.get("images", [])
    bvs = gltf.get("bufferViews", [])
    roles = classify_images(gltf)

    img_bv_set = {
        im["bufferView"]
        for im in images
        if "bufferView" in im and im.get("mimeType") != "image/ktx2"
    }
    if not img_bv_set:
        return {"name": path.name, "skipped": True, "old_kb": path.stat().st_size / 1024}

    new_bin = bytearray()
    seen_slices: dict[tuple[int, int], int] = {}

    def copy_slice(old_off: int, length: int) -> int:
        key = (old_off, length)
        if key in seen_slices:
            return seen_slices[key]
        pad = align4(len(new_bin)) - len(new_bin)
        if pad:
            new_bin.extend(b"\x00" * pad)
        new_off = len(new_bin)
        new_bin.extend(old_bin[old_off : old_off + length])
        seen_slices[key] = new_off
        return new_off

    # Giữ nguyên mọi bufferView hình học & EXT_meshopt_compression trước khi chèn ảnh mới
    for i, bv in enumerate(bvs):
        if i in img_bv_set:
            continue
        if bv.get("buffer", 0) == 0:
            bv["byteOffset"] = copy_slice(bv.get("byteOffset", 0), bv["byteLength"])
        mopt = bv.get("extensions", {}).get("EXT_meshopt_compression")
        if mopt and mopt.get("buffer", 0) == 0:
            mopt["byteOffset"] = copy_slice(mopt.get("byteOffset", 0), mopt["byteLength"])

    old_vram = 0
    new_vram = 0
    with tempfile.TemporaryDirectory(prefix="ktx2-glb-") as tmp:
        tmp_dir = Path(tmp)
        for i, im in enumerate(images):
            if im.get("mimeType") == "image/ktx2" or "bufferView" not in im:
                continue
            bv = bvs[im["bufferView"]]
            raw = old_bin[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv["byteLength"]]
            ktx_bytes, w, h = encode_ktx2(lib, raw, roles.get(i, "color"), tmp_dir, i, deterministic)
            # RGBA 32-bit vs BC7/ETC2 GPU block compression (~4x nhỏ hơn trên VRAM)
            mip_factor = 1.333
            old_vram += int(w * h * 4 * mip_factor)
            new_vram += int(w * h * mip_factor)

            pad = align4(len(new_bin)) - len(new_bin)
            if pad:
                new_bin.extend(b"\x00" * pad)
            bv["buffer"] = 0
            bv["byteOffset"] = len(new_bin)
            bv["byteLength"] = len(ktx_bytes)
            new_bin.extend(ktx_bytes)
            im["mimeType"] = "image/ktx2"

    for tex in gltf.get("textures", []):
        img_idx = texture_image_index(tex)
        if img_idx is None:
            continue
        if images[img_idx].get("mimeType") == "image/ktx2":
            tex.pop("source", None)
            exts = tex.setdefault("extensions", {})
            exts.pop("EXT_texture_webp", None)
            exts["KHR_texture_basisu"] = {"source": img_idx}

    for key in ("extensionsUsed", "extensionsRequired"):
        if key in gltf:
            items = [e for e in gltf[key] if e != "EXT_texture_webp"]
            if "KHR_texture_basisu" not in items:
                items.append("KHR_texture_basisu")
            gltf[key] = items
    if "KHR_texture_basisu" not in gltf.get("extensionsUsed", []):
        gltf.setdefault("extensionsUsed", []).append("KHR_texture_basisu")
    if "KHR_texture_basisu" not in gltf.get("extensionsRequired", []):
        gltf.setdefault("extensionsRequired", []).append("KHR_texture_basisu")

    if gltf.get("buffers"):
        gltf["buffers"][0]["byteLength"] = len(new_bin)

    out_bytes = pack_glb(gltf, bytes(new_bin))
    if not dry_run:
        path.write_bytes(out_bytes)

    return {
        "name": path.name,
        "skipped": False,
        "old_kb": path.stat().st_size / 1024 if dry_run else len(old_bin) / 1024,
        "new_kb": len(out_bytes) / 1024,
        "old_vram_mb": old_vram / 1e6,
        "new_vram_mb": new_vram / 1e6,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("files", nargs="+", type=Path)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--max-bytes", type=int, default=2_500_000)
    parser.add_argument("--deterministic", action="store_true", help="Dùng 1 luồng để tái tạo đầu ra ổn định")
    args = parser.parse_args()

    lib = load_libktx()
    tot_old_kb = 0.0
    tot_new_kb = 0.0
    tot_old_vram = 0.0
    tot_new_vram = 0.0
    over_limit: list[str] = []

    for f in args.files:
        orig_kb = f.stat().st_size / 1024
        res = convert_glb(lib, f, dry_run=args.dry_run, deterministic=args.deterministic)
        if res["skipped"]:
            print(f"SKIP {res['name']} (đã KTX2 hoặc không có ảnh)")
            continue
        new_kb = res["new_kb"]
        tot_old_kb += orig_kb
        tot_new_kb += new_kb
        tot_old_vram += res["old_vram_mb"]
        tot_new_vram += res["new_vram_mb"]
        flag = " [>MAX!]" if new_kb * 1024 > args.max_bytes else ""
        if flag:
            over_limit.append(res["name"])
        print(
            f"{res['name']:30s} disk {orig_kb:6.1f}KB -> {new_kb:6.1f}KB  "
            f"VRAM {res['old_vram_mb']:5.2f}MB -> {res['new_vram_mb']:4.2f}MB{flag}"
        )

    print(
        f"TOTAL: disk {tot_old_kb/1024:.2f}MB -> {tot_new_kb/1024:.2f}MB | "
        f"VRAM {tot_old_vram:.1f}MB -> {tot_new_vram:.1f}MB"
    )
    if over_limit:
        print("Cảnh báo vượt max-bytes:", ", ".join(over_limit), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
