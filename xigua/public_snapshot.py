"""Rebuild a public archive from Markdown only. No network or service imports."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
import tempfile
from dataclasses import replace
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

from .build import build
from .config import SiteConfig, load_config
from .content import Post, _as_bool, load_posts, parse_front_matter
from .errors import BuildError, XiguaError
from .rendering import STATIC_DIR
from .utils import slugify

_ID = r"[1-9][0-9]{0,24}"
_IMPORTED = re.compile(rf"bilibili-(?:opus|cv)-({_ID})")
_IMAGES = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif"}


def _canonical(slug: object) -> bool:
    return isinstance(slug, str) and bool(slug) and slug == slugify(slug, fallback="")


def read_withdrawn(path: Path | None) -> list[str]:
    """Never interpret a missing, malformed or ambiguous policy as permission."""
    if path is None:
        return []
    values = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(values, list) or not all(_canonical(value) for value in values):
        raise BuildError("撤稿单必须是规范 slug 的 JSON 数组，不能使用 URL 或文件名。")
    return sorted(set(values))


def resolve_release(state: Path) -> Path:
    current = state / "current"
    release = current.resolve(strict=True)
    # A real directory is also accepted for a read-only export of one release.
    if release != current and release.parent != state / "releases":
        raise BuildError("同步版本必须位于本状态目录的 releases/ 中。")
    folder = release / "imported"
    if folder.is_symlink() or not folder.is_dir():
        raise BuildError("同步版本缺少独立的 imported/ 目录。")
    return release


def _verify_import(name: str, text: str, uid: str | None) -> None:
    slug = Path(name).stem
    meta, _ = parse_front_matter(text, name)
    if (not _IMPORTED.fullmatch(slug) or name != slug + ".md" or meta.get("slug") != slug
            or meta.get("bilibili_key") != slug.removeprefix("bilibili-")
            or str(meta.get("bilibili_author")) != uid):
        raise BuildError("同步稿件名称、编号、slug 或作者不符，拒绝整批构建。")


def read_imports(release: Path, uid: str | None) -> dict[str, str]:
    if not isinstance(uid, str) or not re.fullmatch(_ID, uid):
        raise BuildError("读取同步稿必须指定有效的数字 UID。")
    imports = {}
    for file in sorted((release / "imported").iterdir()):
        if file.suffix.lower() not in {".md", ".markdown"}:
            continue
        if file.is_symlink() or not file.is_file():
            raise BuildError("同步稿必须是独立的普通文件。")
        text = file.read_text(encoding="utf-8")
        _verify_import(file.name, text, uid)
        imports[file.name] = text
    return imports


def _posts(config: SiteConfig, work: Path, visible_dir: Path, imports: dict[str, str],
           uid: str | None, withdrawn: list[str]) -> list[Post]:
    directory = work / "merged"
    directory.mkdir()
    visible_dir.mkdir()
    for source in sorted(config.posts_dir.iterdir()):
        if source.name.startswith(("_", ".")) or source.suffix.lower() not in {".md", ".markdown"}:
            continue
        if source.is_symlink() or not source.is_file():
            raise BuildError("文章必须是独立的普通文件。")
        text = source.read_text(encoding="utf-8")
        meta, body = parse_front_matter(text, source)
        if body == text.lstrip("\ufeff") and re.match(r"^---[ \t]*\n", body):
            raise BuildError("文章头部未闭合，无法安全判断草稿状态。")
        if source.name in imports:
            # Only a matching Bilibili seed may be superseded. A local draft
            # cannot become public just because the remote service returns it.
            _verify_import(source.name, text, uid)
            if not _as_bool(meta.get("draft")):
                continue
        shutil.copy2(source, directory / source.name)
    for name, text in imports.items():
        target = directory / name
        if not target.exists():
            target.write_text(text, encoding="utf-8")

    # Resolve derived slugs exactly as the ordinary generator does. Reject
    # automatic '-2' renames: deleting a sibling must never resurrect a post.
    merged = replace(config, posts_dir=directory)
    visible = []
    for post in load_posts(merged, include_drafts=True):
        meta, _ = parse_front_matter(post.source.read_text(encoding="utf-8"), post.source)
        original = slugify(meta.get("slug") or post.title, fallback=post.source.stem)
        if not _canonical(post.slug) or post.slug != original or post.slug in {"community", "archive"}:
            raise BuildError("文章 slug 重复、无效或占用保留路由，请为每篇文章指定唯一 slug。")
        if not post.draft and post.slug not in withdrawn:
            shutil.copy2(post.source, visible_dir / post.source.name)
            visible.append(post)
    return visible


class _Pictures(HTMLParser):
    """Only copy images referenced by their visible owner, not entire albums."""

    def __init__(self):
        super().__init__()
        self.sources = set()

    def handle_starttag(self, tag, attrs):
        if tag == "img" and (src := dict(attrs).get("src")):
            self.sources.add(src)


def _assets(config: SiteConfig, directory: Path, posts: list[Post]) -> None:
    # Never copy static/blog, a stale sitemap, a community tree, or NAS site/.
    assets = config.static_dir / "assets"
    if assets.exists():
        for source in assets.rglob("*"):
            relative = source.relative_to(assets)
            if relative.parts[0] == "bilibili" or source.is_dir():
                continue
            if source.suffix.lower() not in _IMAGES | {".ico", ".svg", ".css", ".js", ".woff2", ".txt"}:
                raise BuildError("站点 assets/ 含非公开资源类型。")
            target = directory / "assets" / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
    for post in posts:
        match = _IMPORTED.fullmatch(post.slug)
        if not match:
            continue
        parser = _Pictures()
        parser.feed(post.html)
        parser.close()
        for src in parser.sources | {post.cover}:
            url = urlsplit(src)
            if url.scheme or url.netloc:
                continue
            name = unquote(url.path).removeprefix("../../").lstrip("/")
            prefix = f"assets/bilibili/{match[1]}/"
            if not name.startswith(prefix):
                continue
            filename = name[len(prefix):]
            if (not filename or filename.startswith(".") or "/" in filename or "\\" in filename
                    or Path(filename).suffix.lower() not in _IMAGES):
                raise BuildError("本地同步图片路径无效。")
            target = directory / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(config.static_dir / name, target)


def _finish(site: Path, posts: list[Post], withdrawn: list[str]) -> dict:
    # Both timestamps are optional. Never republish solely because the build
    # clock advanced; per-article RSS pubDate and sitemap lastmod stay intact.
    feed = site / "feed.xml"
    feed.write_bytes(re.sub(rb"^ +<lastBuildDate>[^<]*</lastBuildDate>\r?\n", b"", feed.read_bytes(), count=1, flags=re.M))
    if not posts:
        sitemap = site / "sitemap.xml"
        sitemap.write_bytes(re.sub(rb"^ +<lastmod>[^<]*</lastmod>\r?\n", b"", sitemap.read_bytes(), flags=re.M))
    # Older public releases omit path; keep their index usable by Home too.
    index = site / "search-index.json"
    rows = json.loads(index.read_text(encoding="utf-8"))
    for row, post in zip(rows, posts, strict=True):
        row["path"] = post.path
    index.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    digest = hashlib.sha256(json.dumps(withdrawn).encode())
    for file in sorted(site.rglob("*")):
        if file.is_file():
            digest.update(file.relative_to(site).as_posix().encode() + b"\0")
            digest.update(hashlib.sha256(file.read_bytes()).digest())
    return {"digest": digest.hexdigest(), "slugs": sorted(p.slug for p in posts), "withdrawn": withdrawn}


def render_sources(config: SiteConfig, imports: dict[str, str], output: Path, base_url: str | None,
                   denied: list[str], uid: str | None) -> dict:
    """Build into unpublished staging, shared with the optional NAS poller."""
    if output.exists() or output.is_symlink():
        raise BuildError("内部暂存目录已存在。")
    for source in (config.posts_dir, config.static_dir):
        if (source.resolve() != source or not source.is_relative_to(config.root) or source == config.root
                or output.is_relative_to(source) or source.is_relative_to(output)):
            raise BuildError("公开内容必须在站点根目录内且与输出隔离。")
    if (STATIC_DIR / "bilibili").exists():
        raise BuildError("同步图片必须放在站点的 static/assets/bilibili/ 而非生成器资源目录。")
    for folder in (STATIC_DIR, config.static_dir / "assets"):
        if folder.is_symlink() or any(f.is_symlink() or f.name.startswith(".") or not (f.is_dir() or f.is_file())
                                      for f in folder.rglob("*")):
            raise BuildError("静态资源只能包含公开目录和普通文件。")
    with tempfile.TemporaryDirectory(dir=output.parent, prefix=".sources-") as temporary:
        work = Path(temporary)
        source = replace(config, posts_dir=work / "public-posts", static_dir=work / "static")
        posts = _posts(config, work, source.posts_dir, imports, uid, denied)
        _assets(config, source.static_dir, posts)
        build(source, out_dir=output, base_url=base_url, clean=False)
        return _finish(output, posts, denied)


def render(root: Path, state: Path | None, output: Path, base_url: str,
           withdrawn: Path | None, uid: str | None) -> dict:
    """Atomically materialize one new site without writing to the input trees."""
    config = load_config(root)
    if output.is_symlink() or (output.exists() and (not output.is_dir() or any(output.iterdir()))):
        raise BuildError("请为快照指定新的空目录。")
    output = output.resolve()
    if config.root.is_relative_to(output) or any(output.is_relative_to(folder) or folder.is_relative_to(output)
                                                for folder in (STATIC_DIR, config.posts_dir, config.static_dir)):
        raise BuildError("快照输出位置与站点重叠。")
    if state is not None:
        state = state.resolve(strict=True)
        if output.is_relative_to(state) or state.is_relative_to(output):
            raise BuildError("请勿直接在同步状态目录中输出快照。")
    denied = read_withdrawn(withdrawn)
    release = resolve_release(state) if state is not None else None
    imports = read_imports(release, uid) if release is not None else {}
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent, prefix=".public-") as temporary:
        site = Path(temporary) / "site"
        result = render_sources(config, imports, site, base_url, denied, uid)
        if (state is not None and resolve_release(state) != release) or read_withdrawn(withdrawn) != denied:
            raise BuildError("构建期间同步版本或撤稿单已改变，请重试。")
        site.replace(output)
    return result


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="使用公开 Markdown 离线重建一个独立的静态快照")
    parser.add_argument("--site", type=Path, default=Path("."))
    parser.add_argument("--state", type=Path)
    parser.add_argument("--uid")
    parser.add_argument("--withdrawn", type=Path)
    parser.add_argument("--output", "--out", type=Path, required=True)
    parser.add_argument("--base-url", required=True)
    args = parser.parse_args(argv)
    try:
        result = render(args.site, args.state, args.output, args.base_url, args.withdrawn, args.uid)
    except (XiguaError, OSError, ValueError) as exc:
        # Do not print YAML snippets, draft titles, filesystem paths, or UIDs.
        print(f"公开快照构建失败（{type(exc).__name__}），请检查站点、同步版本与撤稿单。", file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
