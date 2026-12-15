"""The static build must work without the optional Nginx random-image route."""
import hashlib
import json
import re
from pathlib import Path

from tests.conftest import write_post
from xigua.build import build


def test_gallery_bundle(config):
    write_post(config.root, "2026-01-02-post.md", "---\ntitle: Hello\n---\nHello!")
    root = build(config).out_dir
    assets = root / "assets"
    gallery = assets / "xigua-art"
    items = json.loads((gallery / "catalogue.json").read_text(encoding="utf-8"))["items"]
    keys = {item["key"] for item in items}
    assert len(keys) == len(items) > 1
    assert keys == {img.stem for img in gallery.glob("*.webp")}
    for item in items:
        assert item["license"] in {"CC BY 4.0", "CC BY-SA 4.0"} and item["author"]
        image = gallery / (item["key"] + ".webp")
        assert hashlib.sha256(image.read_bytes()).hexdigest() == item["id"]
    for sheet in (assets / "ui.css", gallery / "theme.css", assets / "noto-sans-sc-v41/font.css"):
        for name in re.findall(r'url\(["\']?([^"\')]+)', sheet.read_text(encoding="utf-8")):
            assert (sheet.parent / name).is_file(), name
    html = (root / "blog/index.html").read_text(encoding="utf-8")
    assert 'href="../assets/ui.css"' in html
    assert 'id="theme-select"' in html and 'id="search"' in html


def test_draw_pool_matches_artwork():
    repo = Path(__file__).resolve().parents[1]
    source = repo / "xigua/static/xigua-art"
    config = (repo / "deploy/nginx.conf").read_text(encoding="utf-8")
    draw = config.split("$xigua_art {", 1)[1].split("}", 1)[0]
    assert sorted(line.split()[-1][:-1] for line in draw.splitlines() if line.strip()) == sorted(
        image.stem for image in source.glob("*.webp")
    )
