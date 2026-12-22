"""Chụp ảnh từng món trong tủ đồ cho giao diện: python scripts/wardrobe-photos.py [mã,mã]
Cần dev server web ở cổng 3107, playwright, Pillow và Chrome. Chạy lại khi thêm hoặc sửa món."""
import io
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "apps/web/public/images/wardrobe"
cfg = json.loads(subprocess.check_output(
    ["node", "-e", 'import("@avoria/game-config").then(m=>console.log(JSON.stringify(m.WARDROBE_CONFIG)))'],
    cwd=ROOT / "apps/web", text=True, encoding="utf-8"))
# Khung: tâm nhìn, chiều cao vùng thấy được (m), hướng máy ảnh
FRAME = {
    "head": ((0, 1.53, 0), 0.66, (0.5, 0.12, 0.85)),
    "ear": ((0, 1.47, 0), 0.5, (0.9, 0.05, 0.6)),
    "chest": ((0, 1.08, 0), 0.92, (0.35, 0.12, 0.95)),
    "back": ((0, 1.1, 0), 1.15, (0.6, 0.2, -0.85)),
    "legs": ((0, 0.5, 0), 1.1, (0.45, 0.1, 0.9)),
    "feet": ((0, 0.09, 0.03), 0.62, (0.65, 0.5, 0.8)),
    "watch": ((0.39, 0.87, 0.02), 0.36, (0.5, 0.2, 1)),
    "bracelet": ((-0.39, 0.87, 0.02), 0.36, (-0.5, 0.2, 1)),
    "full": ((0, 0.88, 0), 1.98, (0.4, 0.1, 0.95)),
}


def frame_of(code, slot):
    if slot == "accessory":
        for frame, names in {"back": ("wings", "bag-backpack"), "chest": ("bag-tote", "scarf", "pin"), "watch": ("watch",), "bracelet": ("bracelet",), "ear": ("earrings",)}.items():
            if code.startswith(names):
                return frame
        return "head"
    return {"hair": "head", "top": "chest", "bottom": "legs", "shoes": "feet", "dress": "full"}[slot]


def outfit_of(body, code, slot):
    wear = {"hair": "hair-fluffy" if body == "nam" else "hair-ponytail", "top": "tee-base", "bottom": "joggers", "shoes": "sandals-flipflop"}
    if slot == "dress":
        wear.update(top=None, bottom=None)
    if code.startswith(("tiara", "headpiece")):
        wear["hair"] = "hair-bun"
    if code.startswith("pin"):
        wear["top"] = "tuxedo"
    if slot == "shoes":
        wear["bottom"] = "shorts"
    wear[slot] = code
    return [item for item in wear.values() if item]


only = set(sys.argv[1].split(",")) if len(sys.argv) > 1 else None
jobs = {}
for code, item in cfg["items"].items():
    for body in item["bodies"]:
        jobs.setdefault((body, frame_of(code, item["slot"])), []).append((code, outfit_of(body, code, item["slot"])))
for code, preset in cfg["presets"].items():
    jobs.setdefault((preset["body"], "full"), []).append((code, preset["items"]))

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", args=["--use-angle=d3d11", "--enable-unsafe-webgpu"])
    page = browser.new_page(viewport={"width": 700, "height": 700})
    for (body, frame), shots in jobs.items():
        shots = [shot for shot in shots if not only or shot[0] in only]
        if not shots:
            continue
        center, height, way = FRAME[frame]
        length = sum(v * v for v in way) ** 0.5
        eye = [c + w / length * height * 1.586 for c, w in zip(center, way)]
        view = ",".join(f"{v:.3f}" for v in [*eye, *center])
        page.goto(f"http://localhost:3107/lab/preset?o={body}&view={view}&items={','.join(shots[0][1])}")
        page.wait_for_selector("canvas", timeout=60000)
        # Ẩn nút của Next dev để không lọt vào ảnh
        page.add_style_tag(content="nextjs-portal{display:none}")
        page.wait_for_timeout(4500)
        for code, items in shots:
            page.evaluate("v => { location.hash = 'items=' + v }", ",".join(items))
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(900)
            photo = Image.open(io.BytesIO(page.screenshot(clip={"x": 14, "y": 14, "width": 672, "height": 672}))).convert("RGB").resize((192, 192), Image.LANCZOS)
            target = OUT / body / f"{code}.webp"
            target.parent.mkdir(parents=True, exist_ok=True)
            photo.save(target, quality=82)
    browser.close()
