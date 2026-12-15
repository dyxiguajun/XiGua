"""Validate and export the reviewed catalogue and sharded UI fonts to standalone sites."""
import argparse
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from uuid import UUID

STATIC = Path(__file__).resolve().parents[1] / "xigua/static"
ART = STATIC / "xigua-art"
FONTS = STATIC / "noto-sans-sc-v41"


def check_catalogue():
    items = json.loads((ART / "catalogue.json").read_text())["items"]
    keys = [entry["key"] for entry in items]
    if not keys or len(set(keys)) != len(keys) or set(keys) != {file.stem for file in ART.glob("*.webp")}:
        raise ValueError("Artwork inventory does not match catalogue.json")
    for entry in items:
        key = entry["key"]
        if not re.fullmatch(r"[a-z0-9-]+", key) or not entry["author"] or entry["license"] not in {"CC BY 4.0", "CC BY-SA 4.0"}:
            raise ValueError(f"Check the credits for {key}")
        if hashlib.sha256((ART / f"{key}.webp").read_bytes()).hexdigest() != entry["id"]:
            raise ValueError(f"Unreviewed image change: {key}")
    nginx = (STATIC.parents[1] / "deploy/nginx.conf").read_text()
    choices = re.findall(r"^    (?:[0-9.]+%|[*]) +([a-z0-9-]+);$", nginx.split("$xigua_art {", 1)[1].split("}", 1)[0], re.M)
    if sorted(choices) != sorted(keys):
        raise ValueError("The public API draw pool differs from the client catalogue")
    return keys


def verify_sources():
    """Check upstream metadata without importing new or unreviewed media."""
    def request(url):
        headers = {"User-Agent": "XiGua-Wallpaper-Review/1.0 (https://home.dyxiguajun.dpdns.org)"}
        with urlopen(Request(url, headers=headers), timeout=12) as response:
            return json.load(response)

    items = json.loads((ART / "catalogue.json").read_text())["items"]
    commons = {i["key"][1:]: i for i in items if i["provider"] == "commons"}
    params = urlencode(dict(action="query", format="json", prop="imageinfo", iiprop="sha1", pageids="|".join(commons)))
    pages = request("https://commons.wikimedia.org/w/api.php?" + params)["query"]["pages"]
    for page, entry in commons.items():
        if pages[page]["imageinfo"][0]["sha1"] != entry["sha1"]:
            raise ValueError(f"Wikimedia Commons file changed: {page}")
    for entry in items:
        if "openverse" not in entry:
            continue
        reference = str(UUID(entry["openverse"]))
        record = request(f"https://api.openverse.org/v1/images/{reference}/")
        license_name = f'CC {record["license"].upper()} {record["license_version"]}'
        if (record["id"] != reference or record["mature"] or record["creator"] != entry["author"]
                or record["foreign_landing_url"] != entry["work"] or license_name != entry["license"]):
            raise ValueError(f"Review upstream Openverse metadata: {reference}")
    print("Verified Commons hashes and Openverse records. Review Krita credits manually.")


def export(target, check):
    if target.name != "xigua-art" or target.is_symlink() or target.resolve() == ART:
        raise ValueError(f"Expected a standalone xigua-art directory: {target}")
    for folder, prefix in [(ART, Path()), (FONTS, Path("noto"))]:
        for source in folder.iterdir():
            if not source.is_file():
                continue
            dest = target / prefix / source.name
            data = source.read_bytes()
            if source.name == "OFL.txt":
                data = b"\n".join(line.rstrip() for line in data.split(b"\n"))
            if source.name == "theme.css":
                data = b'@import url("./noto/font.css");\n' + data
            if source.name == "credits.css":
                data = data.replace(b'@import url("../noto-sans-sc-v41/font.css");\n', b"")
            if source.name == "credits.html":
                data = data.replace(b"../noto-sans-sc-v41/", b"./noto/")
            if dest.is_file() and dest.read_bytes() == data:
                continue
            if check or dest.is_symlink() or not dest.resolve().is_relative_to(target.resolve()):
                raise ValueError(f"Check generated asset: {dest}")
            dest.parent.mkdir(exist_ok=True, parents=True)
            dest.write_bytes(data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--verify-sources", action="store_true")
    parser.add_argument("targets", type=Path, nargs="*")
    args = parser.parse_args()
    print(f"{len(check_catalogue())} reviewed wallpapers")
    if args.verify_sources:
        verify_sources()
    for directory in args.targets:
        export(directory, args.check)
