"""Make small repeatable color maps for the hall's WebGPU and WebGL2 materials."""

import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageOps

SIZE = 512
ROOT = Path(__file__).resolve().parent
OUT = ROOT.parents[2] / "apps/web/public/models/game-hall"
EMBEDDED = ROOT / "runtime/texture-source"
OUT.mkdir(parents=True, exist_ok=True)
EMBEDDED.mkdir(parents=True, exist_ok=True)
rng = random.Random(259)


def noise(width, height):
    image = Image.frombytes("L", (width, height), rng.randbytes(width * height))
    # Resample with a repeated border so the map wraps in both directions.
    repeat = Image.new("L", (width * 3, height * 3))
    for x in range(3):
        for y in range(3):
            repeat.paste(image, (x * width, y * height))
    return repeat.resize((SIZE * 3, SIZE * 3), Image.Resampling.BICUBIC).crop(
        (SIZE, SIZE, SIZE * 2, SIZE * 2))


def save(image, name, directory=OUT):
    image.save(directory / name, "WEBP", quality=88, method=6)


plaster = ImageChops.blend(noise(13, 13), noise(180, 180), 0.33)
save(ImageOps.colorize(plaster, "#d7c7b2", "#f1e8d8"), "plaster.webp", EMBEDDED)
wood = ImageChops.blend(noise(5, 95), noise(19, 192), 0.24)
save(ImageOps.colorize(wood, "#a68c75", "#f7e7d5"), "wood.webp")
save(ImageOps.colorize(wood, "#493020", "#8c5839"), "trim-wood.webp", EMBEDDED)
felt = ImageChops.blend(noise(62, 62), noise(180, 180), 0.75)
save(ImageOps.colorize(felt, "#c6c6c6", "#efefef"), "felt.webp")

tiles = Image.new("RGB", (SIZE, SIZE), "#7a563f")
draw = ImageDraw.Draw(tiles)
for row in range(6):
    offset = SIZE // 8 if row % 2 else 0
    for col in range(-1, 4):
        x, y = col * SIZE // 4 + offset, row * SIZE // 6
        variation = rng.randint(-8, 8)
        color = tuple(value + variation for value in (162, 112, 76))
        draw.rectangle((x + 1, y + 1, x + SIZE // 4 - 2, (row + 1) * SIZE // 6 - 2), fill=color)
save(ImageChops.multiply(tiles, Image.merge("RGB", [noise(120, 120).point(lambda v: 215 + v // 7)] * 3)), "tile.webp", EMBEDDED)
