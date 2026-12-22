"""Check a local Wardrobe GLB in Three.js without starting Next, uploading data or writing files."""
import argparse
import json
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import Error, sync_playwright


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("item", type=Path, help="GLB xuất từ Wardrobe Lab")
    parser.add_argument("--base", type=Path, help="Base tương ứng, mặc định dùng bản trong repo")
    parser.add_argument("--shoulders", action="store_true", help="Khoanh vùng hai vai trên base game-v3")
    args = parser.parse_args()
    app = Path.cwd() / "apps/web"
    models = app / "public/models/characters"
    three = (app / "node_modules/three").resolve()
    files = {
        "/base.glb": args.base or models / "wardrobe/base-male.glb",
        "/item.glb": args.item,
        "/anims.glb": models / "anims.glb",
        "/ref.glb": models / "male_01.glb",
        "/check.js": Path(__file__).with_name("check-poses.js"),
    }
    for file in [*files.values(), three / "build/three.module.js"]:
        if not file.is_file():
            parser.error(f"Thiếu {file}. Chạy tại gốc repo Avoria đã có dependencies.")
    origin = "http://127.0.0.1"
    html = '<script type="importmap">{"imports":{"three":"/three/build/three.module.js"}}</script>'

    # Route only the four inputs, checker and installed Three.js. No HTTP server or external resources.
    def local(route):
        url = urlsplit(route.request.url)
        path = unquote(url.path)
        if url.scheme != "http" or url.netloc != "127.0.0.1":
            return route.abort()
        if path == "/":
            return route.fulfill(body=html, content_type="text/html")
        file = files.get(path)
        if path.startswith("/three/"):
            candidate = (three / path[7:]).resolve()
            if candidate.is_relative_to(three) and candidate.suffix in (".js", ".wasm"):
                file = candidate
        if not file or not file.is_file():
            return route.abort()
        mime = {".js": "text/javascript", ".wasm": "application/wasm"}
        route.fulfill(path=file, content_type=mime.get(file.suffix, "model/gltf-binary"))

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page(service_workers="block")
        page.route("**/*", local)
        page.goto(origin)
        report = page.evaluate("async shoulders => (await import('/check.js')).run(shoulders)", args.shoulders)
        browser.close()
    print(json.dumps({"file": str(args.item), "bytes": args.item.stat().st_size, **report}, ensure_ascii=False, indent=2))
    # Suspicious orientation needs a visual check, it does not prove cloth penetration.
    return 2 if report["suspectFrames"] else 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Error as exc:
        print(str(exc).splitlines()[0], file=sys.stderr)
        raise SystemExit(1) from None
