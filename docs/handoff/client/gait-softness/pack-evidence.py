"""Run after review capture: python docs/handoff/client/gait-softness/pack-evidence.py."""
import hashlib
import json
import struct
import subprocess
import shutil
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[4]
TEMP = ROOT / "tmp/gait-softness"
OUT = Path(__file__).parent
FRAMES = TEMP / "frames"
FONT = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 15)
PRESETS = ["female_01", "female_02", "male_01", "male_02"]
CLIPS = ["walk", "run", "run_to_walk"]


def glb(data):
    size = struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20:20 + size]), data[28 + size:]


library, _ = glb((ROOT / "apps/web/public/models/characters/anims.glb").read_bytes())
idle = next(a for a in library["animations"] if a["name"] == "idle")
idle_duration = max(library["accessors"][s["input"]]["max"][0] for s in idle["samplers"])


def label(image, text):
    # Same pixel crop for old/new, all presets and views; no pose or framing edits.
    result = Image.new("RGB", (480, 340), "#dfe7d2")
    result.paste(image.crop((80, 210, 320, 520)), (0, 30))
    result.paste(image.crop((480, 210, 720, 520)), (240, 30))
    draw = ImageDraw.Draw(result)
    draw.text((6, 5), "Trước  |  " + text, fill="#202820", font=FONT)
    draw.text((246, 5), "Sau  |  " + text, fill="#202820", font=FONT)
    return result


reports = {}
for version in ["baseline", "after"]:
    reports[version] = [row for preset in PRESETS for row in json.loads((TEMP / version / f"{preset}.json").read_text())]
    (OUT / f"measurements-{version}.json").write_text(json.dumps(reports[version], ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

for preset in PRESETS:
    clips = (["idle"] if (FRAMES / f"{preset}-idle-front-000.png").exists() else []) + CLIPS
    for clip in clips:
        duration = idle_duration if clip == "idle" else next(r["duration"] for r in reports["after"] if r["preset"] == preset and r["name"] == clip)
        for view in ["rear", "front", "side"]:
            paths = sorted(FRAMES.glob(f"{preset}-{clip}-{view}-*.png"))
            if not paths:
                continue
            assert len(paths) == 32, (preset, clip, view, len(paths))
            images = [label(Image.open(path), f"{preset} · {clip}") for path in paths]
            palette = images[0].quantize(colors=128)
            images = [im.quantize(palette=palette, dither=Image.Dither.NONE) for im in images]
            delays = [round((i + 1) * duration / 32 * 100) * 10 - round(i * duration / 32 * 100) * 10 for i in range(32)]
            images[0].save(OUT / f"{preset}-{clip}-{view}.gif", save_all=True, append_images=images[1:], duration=delays, loop=0, disposal=2, optimize=True)
    sheet = Image.new("RGB", (480 * 4, 340 * len(clips) * 2), "#dfe7d2")
    for row, (clip, view) in enumerate((c, v) for c in clips for v in ["front", "side"]):
        for col in range(4):
            path = FRAMES / f"gear-{preset}-{clip}-{view}-{col}.png"
            sheet.paste(label(Image.open(path), f"{clip} {view} {col}/4"), (col * 480, row * 340))
    sheet.save(OUT / f"{preset}-gear.jpg", quality=88)
    posture_clips = ["idle", "walk", "run", "run_to_walk"] if (FRAMES / f"posture-{preset}-idle-front-0.png").exists() else ["run", "run_to_walk"]
    posture = Image.new("RGB", (320 * 8, 490 * len(posture_clips) * 3), "#dfe7d2")
    found = False
    for row, (clip, view) in enumerate((c, v) for c in posture_clips for v in ["front", "side", "rear"]):
        for col in range(8):
            path = FRAMES / f"posture-{preset}-{clip}-{view}-{col}.png"
            if not path.exists():
                continue
            found = True
            image = Image.open(path).crop((440, 20, 760, 490))
            posture.paste(image, (col * 320, row * 490 + 20))
            ImageDraw.Draw(posture).text((col * 320 + 3, row * 490 + 2), f"{clip} {view} {col}/8", fill="#202820", font=FONT)
    if found:
        posture.save(OUT / f"{preset}-posture.jpg", quality=92)


before_bytes = subprocess.check_output(["git", "show", "65d6f495:apps/web/public/models/characters/anims.glb"], cwd=ROOT)
after_bytes = (ROOT / "apps/web/public/models/characters/anims.glb").read_bytes()
before, before_bin = glb(before_bytes)
after, after_bin = glb(after_bytes)
assert before["nodes"] == after["nodes"]


def accessor(document, binary, index):
    a = document["accessors"][index]
    v = document["bufferViews"][a["bufferView"]]
    offset = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    length = a["count"] * {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]] * 4
    return binary[offset:offset + length]


unchanged = []
for old in before["animations"]:
    if old["name"] in CLIPS:
        continue
    new = next(a for a in after["animations"] if a["name"] == old["name"])
    assert old == new
    for left, right in zip(old["samplers"], new["samplers"]):
        for key in ["input", "output"]:
            assert accessor(before, before_bin, left[key]) == accessor(after, after_bin, right[key])
    unchanged.append(old["name"])
accepted_bytes = subprocess.check_output(["git", "show", "92227e11:apps/web/public/models/characters/anims.glb"], cwd=ROOT)
accepted, accepted_bin = glb(accepted_bytes)
for old in accepted["animations"]:
    if old["name"] in ("run", "run_to_walk"):
        continue
    new = next(a for a in after["animations"] if a["name"] == old["name"])
    assert old == new
    for sampler in old["samplers"]:
        for key in ("input", "output"):
            assert accessor(accepted, accepted_bin, sampler[key]) == accessor(after, after_bin, sampler[key])
(OUT / "asset-integrity.json").write_text(json.dumps({
    "beforeCommit": "65d6f495", "sourceCommit": "92227e11", "runSource": "apps/web/src/assests/models/anim/run.fbx", "preservedWalkAnd12ClipsFrom92227e11": True, "preservedClips": unchanged,
    "preservedNodes": len(after["nodes"]), "beforeMd5": hashlib.md5(before_bytes).hexdigest(),
    "afterSha256": hashlib.sha256(after_bytes).hexdigest(),
}, indent=2) + "\n")
print("Packed GIFs, garment contact sheets, measurements and exact track integrity check.")

head_rows = []
for preset in PRESETS:
    before_path = ROOT / f"tmp/run-approved/head-before/{preset}-head.json"
    after_path = ROOT / f"tmp/run-approved/{preset}-head.json"
    if not before_path.exists() or not after_path.exists():
        continue
    old = json.loads(before_path.read_text(encoding="utf-8"))
    new = json.loads(after_path.read_text(encoding="utf-8"))
    clips = []
    for row in new["results"]:
        original = next(r for r in old["results"] if r["name"] == row["name"])
        clips.append({"name": row["name"], "meanPitchBefore": original["mean"], "meanPitchAfter": row["mean"], "pitchRangeAfter": [b - a for a, b in zip(row["min"], row["max"])]})
    head_rows.append({"preset": preset, "bones": new["names"], "clips": clips})
if head_rows:
    (OUT / "head-posture.json").write_text(json.dumps({"baselineCommit": "ae434f04", "unit": "degrees relative to each bone's bind forward; compare clips within one preset", "presets": head_rows}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

runtime = ROOT / "tmp/run-approved"
frames = sorted(runtime.glob("play-frame-*.png"))
if frames:
    assert len(frames) == 64
    images = [Image.open(path).convert("RGB") for path in frames]
    palette = images[0].quantize(colors=128)
    images = [im.quantize(palette=palette, dither=Image.Dither.NONE) for im in images]
    delays = [round((i + 1) / 12 * 100) * 10 - round(i / 12 * 100) * 10 for i in range(len(images))]
    images[0].save(OUT / "play-jog.gif", save_all=True, append_images=images[1:], duration=delays, loop=0, disposal=2, optimize=True)
    shutil.copyfile(runtime / "play-jog.webm", OUT / "play-jog.webm")
    print("Packed the real /play canvas recording (64 decoded video frames, 12 fps).")
