"""Count city GLB geometry and embedded images without loading a 3D renderer."""

import argparse
import json
import struct
from pathlib import Path

CITY = Path(__file__).resolve().parents[1] / "apps/web/public/models/city"


def read_document(path):
    with path.open("rb") as stream:
        magic, version, size, json_size, kind = struct.unpack("<4sIII4s", stream.read(20))
        if (magic, version, size, kind) != (b"glTF", 2, path.stat().st_size, b"JSON"):
            raise ValueError(f"Invalid GLB header: {path}")
        return json.loads(stream.read(json_size))


def audit(path, far=False):
    doc = read_document(path)
    scenes = doc.get("scenes", [])
    meshes = doc.get("meshes", [])
    if len(scenes) > 1 and scenes[1].get("name") == "Far":
        # Near and far scenes share vertex buffers and are never drawn together.
        nodes = [doc["nodes"][i] for i in scenes[1 if far else doc.get("scene", 0)]["nodes"]]
        meshes = [meshes[node["mesh"]] for node in nodes]
    primitives = [primitive for mesh in meshes for primitive in mesh["primitives"]]
    triangles = 0
    for primitive in primitives:
        mode = primitive.get("mode", 4)
        if mode not in (4, 5, 6):
            continue
        accessor = primitive.get("indices", primitive["attributes"]["POSITION"])
        count = doc["accessors"][accessor]["count"]
        triangles += count // 3 if mode == 4 else max(0, count - 2)
    images = doc.get("images", [])
    ktx2 = sum(image.get("mimeType") == "image/ktx2" for image in images)
    materials = {p["material"] for p in primitives if "material" in p}
    return path.stat().st_size, triangles, len(primitives), len(materials), len(images), ktx2


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, nargs="?", default=CITY)
    parser.add_argument("--far", action="store_true", help="Count the Far scene where available")
    args = parser.parse_args()
    files = sorted(args.directory.glob("*.glb"))
    if not files:
        parser.error(f"No GLBs in {args.directory}")
    print(f"{'file':29} | {'size_kb':>9} | {'tris':>8} | {'primitives':>10} | {'materials':>9} | images(ktx2)")
    totals = [0] * 6
    for path in files:
        metrics = audit(path, args.far)
        totals = [a + b for a, b in zip(totals, metrics)]
        size, tris, primitives, materials, images, ktx2 = metrics
        print(f"{path.name:29} | {size / 1024:9.1f} | {tris:8} | {primitives:10} | {materials:9} | {images} ({ktx2})")
    size, tris, primitives, materials, images, ktx2 = totals
    print(f"TOTAL ({len(files)} files): {size / 1024**2:.2f} MiB | {tris:,} tris | {primitives} primitives | {materials} materials | {images} images ({ktx2} KTX2)")


if __name__ == "__main__":
    main()
