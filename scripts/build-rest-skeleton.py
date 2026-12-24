"""Tách riêng xương ở tư thế nghỉ của male_01: động tác được làm theo dáng này, còn lưới và ảnh thì không cần tải."""
import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "apps/web/public/models/characters"
data = (ROOT / "male_01.glb").read_bytes()
size = struct.unpack("<I", data[12:16])[0]
source = json.loads(data[20 : 20 + size])
nodes = [{k: v for k, v in node.items() if k not in ("mesh", "skin", "extensions")} for node in source["nodes"]]
text = json.dumps(
    {"asset": {"version": "2.0"}, "scene": source["scene"], "scenes": source["scenes"], "nodes": nodes},
    separators=(",", ":"),
).encode()
text += b" " * (-len(text) % 4)
(ROOT / "rest-skeleton.glb").write_bytes(
    struct.pack("<4sIIII", b"glTF", 2, 20 + len(text), len(text), 0x4E4F534A) + text
)
