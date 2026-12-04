"""Tô tràn màu từng mảnh UV ra khe hở trong texture nhân vật mẫu (Meshy).

Khe đen/độ nhám 0 bị mipmap trộn vào mép mảnh thành vết nứt trên mặt, tóc.
Khe nhận theo kênh R (AO) của texture metallicRoughness: ngoài mảnh UV thì R gần 0.
Chạy: python scripts/bleed-character-textures.py  (ghi đè GLB + mask, chạy lại vô hại)
"""
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "apps/web/public/models/characters"
PRESETS = ["male_01", "male_02", "female_01", "female_02"]


def bleed(img: np.ndarray, valid: np.ndarray) -> np.ndarray:
    out = img.astype(np.float32)
    valid = valid.copy()
    for _ in range(256):
        if valid.all():
            break
        acc = np.zeros_like(out)
        cnt = np.zeros(valid.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            v = np.roll(valid, (dy, dx), (0, 1))
            acc += np.roll(out, (dy, dx), (0, 1)) * v[..., None]
            cnt += v
        grow = ~valid & (cnt > 0)
        out[grow] = acc[grow] / cnt[grow][:, None]
        valid |= grow
    return out.round().clip(0, 255).astype(np.uint8)


def webp(arr: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, "WEBP", quality=92, method=6)
    return buf.getvalue()


def process(code: str) -> None:
    path = ROOT / f"{code}.glb"
    data = path.read_bytes()
    json_len = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + json_len])
    bin_start = 20 + json_len + 8
    binary = data[bin_start:]
    views = gltf["bufferViews"]

    def source(tex_ref):
        tex = gltf["textures"][tex_ref["index"]]
        return tex.get("extensions", {}).get("EXT_texture_webp", {}).get("source", tex.get("source"))

    def load(img_idx):
        v = views[gltf["images"][img_idx]["bufferView"]]
        raw = binary[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]]
        return np.array(Image.open(io.BytesIO(raw)).convert("RGB"))

    pbr = gltf["materials"][0]["pbrMetallicRoughness"]
    color_idx, orm_idx = source(pbr["baseColorTexture"]), source(pbr["metallicRoughnessTexture"])
    orm = load(orm_idx)
    covered = orm[..., 0] >= 128
    replace = {color_idx: webp(bleed(load(color_idx), covered)), orm_idx: webp(bleed(orm, covered))}

    mask_path = ROOT / f"{code}_mask.png"
    if mask_path.exists():
        mask = np.array(Image.open(mask_path).convert("RGB"))
        Image.fromarray(bleed(mask, covered)).save(mask_path)

    total = write_glb(path, gltf, binary, replace)
    print(code, f"{len(data) // 1024} KB -> {total // 1024} KB", "gutter %.1f%%" % ((~covered).mean() * 100))


def write_glb(path: Path, gltf: dict, binary: bytes, replace: dict[int, bytes]) -> int:
    """Ghi GLB với ảnh (theo chỉ số image) thay mới: dồn offset các bufferView, căn 4 byte."""
    views = gltf["bufferViews"]
    by_view = {gltf["images"][i]["bufferView"]: b for i, b in replace.items()}
    out = bytearray()
    for i, v in enumerate(views):
        off = v.get("byteOffset", 0)
        chunk = by_view.get(i, binary[off : off + v["byteLength"]])
        out += b"\0" * (-len(out) % 4)
        v["byteOffset"] = len(out)
        v["byteLength"] = len(chunk)
        out += chunk
    out += b"\0" * (-len(out) % 4)
    gltf["buffers"][0]["byteLength"] = len(out)
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    path.write_bytes(
        struct.pack("<4sII", b"glTF", 2, total)
        + struct.pack("<I4s", len(js), b"JSON") + js
        + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out)
    )
    return total


if __name__ == "__main__":
    for preset in PRESETS:
        process(preset)
