"""One-way import of public Bilibili articles into the XiGua blog."""

from __future__ import annotations

import argparse
import fcntl
import html
import json
import logging
import re
import shutil
import tempfile
import time
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import yaml

from .build import build
from .config import SiteConfig, load_config
from .content import parse_front_matter
from .errors import XiguaError
from .public_snapshot import read_imports, read_withdrawn, render_sources, resolve_release

logger = logging.getLogger("xigua.bilibili")
API = "https://api.bilibili.com"
FEED = "/x/polymer/web-dynamic/v1/opus/feed/space"
DETAIL = "/x/polymer/web-dynamic/v1/opus/detail"
ID = re.compile(r"[1-9][0-9]{0,24}\Z")
KEY = re.compile(r"(opus|cv)-([1-9][0-9]{0,24})\Z")
MARKER = re.compile(r"^(?:【博客】|\[博客\])\s*")
MAX_RESPONSE = 6 * 1024 * 1024
MAX_PAGES = 8


class SyncError(XiguaError):
    """The source could not be read safely."""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def get_json(path: str, **params) -> dict:
    time.sleep(0.65)
    request = Request(API + path + "?" + urlencode(params), headers={
        "Accept": "application/json",
        "User-Agent": "XiGua-Blog-Sync/1.0",
    })
    try:
        with build_opener(NoRedirect()).open(request, timeout=15) as response:
            raw = response.read(MAX_RESPONSE + 1)
    except HTTPError as exc:
        raise SyncError(f"B 站响应 HTTP {exc.code}，已停止本轮。") from exc
    except (OSError, URLError) as exc:
        raise SyncError("访问 B 站超时或连接失败，已停止本轮。") from exc
    if len(raw) > MAX_RESPONSE:
        raise SyncError("B 站响应超过大小限制。")
    try:
        data = json.loads(raw)
    except ValueError as exc:
        raise SyncError("B 站没有返回可读的 JSON。") from exc
    if not isinstance(data, dict) or data.get("code") != 0 or not isinstance(data.get("data"), dict):
        code = data.get("code") if isinstance(data, dict) else None
        raise SyncError(f"B 站返回异常状态 {code!r}，已保留上次发布内容。")
    return data["data"]


def object_value(value) -> dict:
    return value if isinstance(value, dict) else {}


def array(value) -> list:
    return value if isinstance(value, list) else []


def clean_text(value) -> str:
    return value.replace("\x00", "") if isinstance(value, str) else ""


def valid_id(value) -> str | None:
    literal = str(value)
    return literal if ID.fullmatch(literal) else None


def safe_url(value, *, image=False) -> str:
    text = clean_text(value).strip()
    if not text or any(char.isspace() or ord(char) < 32 for char in text) or "\\" in text:
        return ""
    try:
        parsed = urlsplit("https:" + text if text.startswith("//") else text)
        if parsed.scheme not in {"https", "http"} or not parsed.hostname or parsed.username or parsed.password:
            return ""
        if image:
            if not re.fullmatch(r"i[0-9]\.hdslb\.com", parsed.netloc, re.ASCII | re.IGNORECASE) or not parsed.path.startswith("/bfs/"):
                return ""
            return urlunsplit(("https", parsed.netloc, parsed.path, "", ""))
        return urlunsplit(parsed)
    except ValueError:
        return ""


def text_html(value: str) -> str:
    return html.escape(value).replace("\n", "<br>\n")


def anchor(value, label) -> str:
    href = safe_url(value)
    label = html.escape(clean_text(label) or href)
    return f'<a href="{html.escape(href, quote=True)}">{label}</a>' if href else label


def image_html(value, alt="", localize=lambda url: url) -> str:
    source = safe_url(value, image=True)
    if not source:
        return ""
    return f'<img src="{html.escape(localize(source), quote=True)}" alt="{html.escape(clean_text(alt), quote=True)}" referrerpolicy="no-referrer">'


class ArticleHTML(HTMLParser):
    """Retain old-column article formatting without executing source markup."""

    allowed = set("p div br h2 h3 h4 h5 ul ol li blockquote pre code strong b em i s del hr a img table thead tbody tr td th figure figcaption".split())
    void = {"br", "hr", "img"}
    hidden = {"script", "style", "iframe", "object", "svg", "template"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.output: list[str] = []
        self.suppressed: list[str] = []
        self.stack: list[str] = []

    def handle_starttag(self, tag, attrs):
        if self.suppressed or tag in self.hidden:
            if tag in self.hidden:
                self.suppressed.append(tag)
            return
        if tag not in self.allowed:
            return
        fields = dict(attrs)
        if tag == "img":
            self.output.append(image_html(fields.get("data-src") or fields.get("src"), fields.get("alt")))
            return
        href = safe_url(fields.get("href")) if tag == "a" else ""
        extra = f' href="{html.escape(href, quote=True)}"' if href else ""
        self.output.append(f"<{tag}{extra}>")
        if tag not in self.void:
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in self.void:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if self.suppressed:
            if self.suppressed[-1] == tag:
                self.suppressed.pop()
            return
        if tag in self.stack:
            while self.stack:
                current = self.stack.pop()
                self.output.append(f"</{current}>")
                if current == tag:
                    break

    def handle_data(self, data):
        if not self.suppressed:
            self.output.append(html.escape(data))

    def result(self):
        self.close()
        self.output.extend(f"</{tag}>" for tag in reversed(self.stack))
        return "".join(self.output)


@dataclass(frozen=True)
class Candidate:
    key: str
    marked: bool = False


@dataclass(frozen=True)
class Article:
    candidate: Candidate
    url: str
    title: str
    published: datetime
    author: str
    body: str
    tags: tuple[str, ...] = ()

    def markdown(self, timezone: ZoneInfo) -> str:
        slug = "bilibili-" + self.candidate.key
        data = {
            "title": self.title,
            "date": self.published.astimezone(timezone).date().isoformat(),
            "slug": slug,
            "tags": list(dict.fromkeys((*self.tags, "B 站同步"))),
            "bilibili_key": self.candidate.key,
            "bilibili_author": self.author,
            "bilibili_original_url": self.url,
            "bilibili_published_at": self.published.isoformat(),
        }
        header = yaml.safe_dump(data, sort_keys=False, allow_unicode=True)
        return f"---\n{header}---\n\n[查看 B 站原文]({self.url})\n\n{self.body}\n"


def candidate_link(value) -> str | None:
    target = safe_url(value)
    parsed = urlsplit(target)
    if parsed.netloc not in {"www.bilibili.com", "bilibili.com"}:
        return None
    found = re.fullmatch(r"/(?:opus/([1-9][0-9]{0,24})|read/cv([1-9][0-9]{0,24}))/?", parsed.path)
    if not found:
        return None
    return ("opus-" + found[1]) if found[1] else ("cv-" + found[2])


def discover(uid: str, include: set[str], fetch=get_json) -> list[Candidate]:
    selected: dict[str, Candidate] = {}
    for kind in ("article", "dynamic"):
        offset = ""
        for _ in range(MAX_PAGES):
            data = fetch(FEED, host_mid=uid, type=kind, offset=offset)
            items, more, next_cursor = data.get("items"), data.get("has_more"), data.get("offset")
            if not isinstance(items, list) or not isinstance(more, bool):
                raise SyncError("B 站列表格式已变化。")
            for item in items:
                fields = object_value(item)
                marked = bool(MARKER.match(clean_text(fields.get("content"))))
                key = candidate_link(fields.get("jump_url"))
                if key and (kind == "article" or marked):
                    selected.setdefault(key, Candidate(key, marked))
            if not more:
                break
            if not isinstance(next_cursor, str) or not next_cursor or next_cursor == offset:
                raise SyncError("B 站列表没有返回有效的下一页游标。")
            offset = next_cursor
        else:
            logger.warning("B 站 %s 已检查最近 %d 页。", kind, MAX_PAGES)

    for key in sorted(include):
        selected.setdefault(key, Candidate(key))
    return list(selected.values())


def rich_nodes(raw) -> str:
    parts = []
    for entry in array(raw):
        node = object_value(entry)
        word = object_value(node.get("word"))
        rich = object_value(node.get("rich"))
        if word:
            value = text_html(clean_text(word.get("words")))
            style = object_value(word.get("style"))
            for field, tag in (("bold", "strong"), ("italic", "em"), ("strikethrough", "s")):
                if style.get(field):
                    value = f"<{tag}>{value}</{tag}>"
            parts.append(value)
        elif rich:
            label = clean_text(rich.get("text") or rich.get("orig_text"))
            parts.append(anchor(rich.get("jump_url"), label))
        elif node.get("formula"):
            formula = object_value(node["formula"])
            parts.append(f'<code>{html.escape(clean_text(formula.get("latex_content")))}</code>')
    return "".join(parts)


def render_paragraphs(module: dict, localize) -> list[str]:
    sections = []
    for paragraph in array(module.get("paragraphs")):
        fields = object_value(paragraph)
        kind = fields.get("para_type")
        if kind in {1, 4}:
            value = rich_nodes(object_value(fields.get("text")).get("nodes")).strip()
            if value:
                tag = "blockquote" if kind == 4 else "p"
                sections.append(f"<{tag}>{value}</{tag}>")
        elif kind == 2:
            photos = object_value(fields.get("pic")).get("pics")
            sections.extend(image_html(p.get("url"), p.get("alt"), localize) for p in array(photos) if isinstance(p, dict))
        elif kind == 3:
            sections.append("<hr>")
        elif kind == 5:
            listing = object_value(fields.get("list"))
            tag = "ol" if listing.get("style") == 1 else "ul"
            rows = "".join(f'<li>{rich_nodes(row.get("nodes"))}</li>' for row in array(listing.get("items")) if isinstance(row, dict))
            sections.append(f"<{tag}>{rows}</{tag}>")
        elif kind == 6:
            card = object_value(object_value(fields.get("link_card")).get("card"))
            for content in (card, *(value for value in card.values() if isinstance(value, dict))):
                href = safe_url(content.get("jump_url") or content.get("url"))
                if href:
                    sections.append(f'<p>{anchor(href, content.get("title"))}</p>')
                    break
        elif kind == 7:
            code = object_value(fields.get("code"))
            sections.append(f'<pre><code>{html.escape(clean_text(code.get("content")))}</code></pre>')
    return [part for part in sections if part]


def published(value) -> datetime:
    try:
        timestamp = datetime.fromtimestamp(int(value), UTC)
        if 2009 <= timestamp.year <= 2099:
            return timestamp
    except (TypeError, ValueError, OverflowError, OSError):
        pass
    raise SyncError("B 站原稿缺少有效的发布日期。")


def fetch_column(candidate: Candidate, article_id: str, uid: str, fetch) -> Article | None:
    data = fetch("/x/article/view", id=article_id)
    if valid_id(object_value(data.get("author")).get("mid")) != uid or valid_id(data.get("id")) != article_id:
        return None
    if data.get("private_pub") or data.get("original") != 1:
        return None
    title = clean_text(data.get("title")).strip()
    if data.get("type") != 0 or not title:
        raise SyncError(f"专栏 cv{article_id} 没有返回可导入的公开正文。")
    parser = ArticleHTML()
    parser.feed(clean_text(data.get("content")))
    body = parser.result().strip()
    if not body:
        raise SyncError(f"专栏 cv{article_id} 正文为空。")
    tags = tuple(clean_text(tag.get("name")) for tag in array(data.get("tags")) if isinstance(tag, dict) and tag.get("name"))
    return Article(candidate, f"https://www.bilibili.com/read/cv{article_id}", title, published(data.get("publish_time")), uid, body, tags)


def fetch_article(candidate: Candidate, uid: str, static_dir: Path, fetch=get_json) -> Article | None:
    match = KEY.fullmatch(candidate.key)
    if not match:
        raise SyncError("B 站稿件编号无效。")
    kind, number = match.groups()
    if kind == "cv":
        return fetch_column(candidate, number, uid, fetch)
    detail = fetch(DETAIL, id=number, features="htmlNewStyle")
    item = object_value(detail.get("item"))
    if not item:
        fallback = object_value(detail.get("fallback"))
        legacy_id = valid_id(fallback.get("id"))
        if fallback.get("type") == 2 and legacy_id:
            return fetch_column(candidate, legacy_id, uid, fetch)
        raise SyncError(f"图文 {number} 没有返回可导入的公开正文。")
    if valid_id(item.get("id_str")) != number:
        raise SyncError(f"图文 {number} 的正文编号不匹配。")
    basic = object_value(item.get("basic"))
    modules = {key: value for module in array(item.get("modules")) if isinstance(module, dict)
               for key, value in module.items() if key.startswith("module_") and isinstance(value, dict)}
    author = modules.get("module_author", {})
    if valid_id(author.get("mid")) != uid or valid_id(basic.get("uid")) not in {None, uid}:
        return None
    if basic.get("is_only_fans") or basic.get("private_pub") or any(
        key in modules for key in ("module_paywall", "module_blocked", "module_reprint_source", "module_item_null")
    ):
        return None
    title_fields = modules.get("module_title", {})
    title = clean_text(title_fields.get("text")).strip()
    if candidate.marked and not MARKER.match(title):
        return None
    title = MARKER.sub("", title).strip()
    if not title:
        raise SyncError(f"图文 {number} 缺少独立标题。")

    def localize(url: str) -> str:
        name = Path(urlsplit(url).path).name
        relative = Path("assets") / "bilibili" / number / name
        return "../../" + relative.as_posix() if (static_dir / relative).is_file() else url

    display = object_value(modules.get("module_top", {}).get("display"))
    gallery = object_value(display.get("album")).get("pics")
    body = render_paragraphs(modules.get("module_content", {}), localize)
    if not body:
        raise SyncError(f"图文 {number} 缺少可读取的段落。")
    body += [image_html(photo.get("url"), localize=localize) for photo in array(gallery) if isinstance(photo, dict)]
    tags = tuple(clean_text(tag.get("text")) for tag in array(title_fields.get("tags")) if isinstance(tag, dict) and tag.get("text"))
    return Article(candidate, f"https://www.bilibili.com/opus/{number}", title, published(author.get("pub_ts")), uid, "\n\n".join(filter(None, body)), tags)


def imported_snapshot(state: Path, uid: str) -> dict[str, str]:
    current = state / "current"
    if not current.exists() and not current.is_symlink():
        if any((state / "releases").glob("blog-*")):
            raise SyncError("同步目录缺少 current，拒绝以空历史覆盖旧版本。")
        return {}
    return read_imports(resolve_release(state.resolve()), uid)


def publish(config: SiteConfig, state: Path, imports: dict[str, str], base_url: str | None,
            *, withdrawn: Path | None = None, uid: str | None = None) -> None:
    state = state.resolve()
    releases = state / "releases"
    if releases.is_symlink():
        raise SyncError("同步版本目录不能是符号链接。")
    if withdrawn is None and (state / "current" / "withdrawn.json").exists():
        raise SyncError("此状态目录已启用撤稿单，必须继续指定 --withdrawn。")
    denied = read_withdrawn(withdrawn)
    releases.mkdir(exist_ok=True)
    staged = Path(tempfile.mkdtemp(prefix="blog-", dir=releases))
    staged.chmod(0o755)
    current = state / "current"
    previous = current.resolve() if current.is_symlink() else None
    pointer = state / ".publishing"
    try:
        imported = staged / "imported"
        imported.mkdir()
        for name, source in imports.items():
            key = Path(name).stem.removeprefix("bilibili-")
            if not KEY.fullmatch(key) or name != f"bilibili-{key}.md":
                raise SyncError("同步稿文件名无效。")
            (imported / name).write_text(source, encoding="utf-8")
        if withdrawn is not None:
            # Keep history outside the web root. The external policy, not the
            # previous release or any fetch result, is authoritative on rollback.
            render_sources(config, read_imports(staged, uid), staged / "site", base_url, denied, uid)
            (staged / "withdrawn.json").write_text(json.dumps(denied), encoding="utf-8")
            if read_withdrawn(withdrawn) != denied:
                raise SyncError("撤稿单已变动，本次不切换。")
        else:
            posts = staged / "posts"
            shutil.copytree(config.posts_dir, posts)
            for name, source in imports.items():
                path = posts / name
                if path.exists():
                    meta, _ = parse_front_matter(path.read_text(encoding="utf-8"), path)
                    if meta.get("bilibili_key") != path.stem.removeprefix("bilibili-"):
                        raise SyncError(f"文章名称冲突，已保留手写稿 {name}。")
                path.write_text(source, encoding="utf-8")
            build(replace(config, posts_dir=posts), out_dir=staged / "site", base_url=base_url)
        pointer.unlink(missing_ok=True)
        pointer.symlink_to(staged.relative_to(state))
        pointer.replace(current)
    except BaseException:
        shutil.rmtree(staged)
        raise
    # Retain the active and previous render so requests and rollback can finish.
    for path in releases.glob("blog-*"):
        if path not in {staged, previous} and path.is_dir() and not path.is_symlink():
            shutil.rmtree(path)


def poll(config, state, uid, include, timezone, base_url, fetch=get_json, *, withdrawn=None) -> tuple[int, int]:
    stored = imported_snapshot(state, uid)
    applied = state / "current" / "withdrawn.json"
    denied = read_withdrawn(withdrawn)
    if withdrawn is None and applied.exists():
        raise SyncError("此状态目录已启用撤稿单，必须继续指定 --withdrawn。")
    if withdrawn is not None and (not applied.exists() or read_withdrawn(applied) != denied):
        # A policy change must take effect even when discovery is offline.
        publish(config, state, stored, base_url, withdrawn=withdrawn, uid=uid)
    updated = stored.copy()
    candidates = discover(uid, include, fetch)
    for candidate in candidates:
        if "bilibili-" + candidate.key in denied:
            continue
        article = fetch_article(candidate, uid, config.static_dir, fetch)
        if article:
            name = "bilibili-" + candidate.key + ".md"
            updated[name] = article.markdown(timezone)
    changes = sum(stored.get(name) != source for name, source in updated.items())
    if changes:
        publish(config, state, updated, base_url, withdrawn=withdrawn, uid=uid)
    return len(candidates), changes


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="将 B 站公开专栏和标记图文单向同步到 XiGua 博客")
    parser.add_argument("--site", default=".")
    parser.add_argument("--uid", required=True)
    parser.add_argument("--state", required=True, type=Path)
    parser.add_argument("--withdrawn", type=Path, help="状态目录以外持久保存的 JSON 撤稿单")
    parser.add_argument("--include-opus", action="append", default=[])
    parser.add_argument("--timezone", default="America/Los_Angeles")
    parser.add_argument("--base-url")
    parser.add_argument("--interval", type=int, help="循环间隔秒数，默认执行一轮")
    args = parser.parse_args(argv)
    if not valid_id(args.uid) or any(not valid_id(value) for value in args.include_opus):
        parser.error("UID 和图文编号必须是有效的十进制数字。")
    if args.interval is not None and args.interval < 3600:
        parser.error("自动同步至少间隔一小时。")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    try:
        config = load_config(args.site)
        timezone = ZoneInfo(args.timezone)
        state = args.state.resolve()
        if state == config.root or config.root.is_relative_to(state):
            raise SyncError("请使用独立的同步状态目录。")
        state.mkdir(parents=True, exist_ok=True)
        with (state / ".lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            publish(config, state, imported_snapshot(state, args.uid), args.base_url,
                    withdrawn=args.withdrawn, uid=args.uid)
            include = {"opus-" + value for value in args.include_opus}
            for post in config.posts_dir.glob("bilibili-opus-*.md"):
                key = post.stem.removeprefix("bilibili-")
                meta, _ = parse_front_matter(post.read_text(encoding="utf-8"), post)
                if KEY.fullmatch(key) and meta.get("bilibili_key") == key and valid_id(meta.get("bilibili_author")) == args.uid:
                    include.add(key)
            while True:
                try:
                    total, changes = poll(config, state, args.uid, include, timezone, args.base_url,
                                          withdrawn=args.withdrawn)
                    logger.info("本轮检查 %d 篇，新增或更新 %d 篇。", total, changes)
                except (OSError, XiguaError, ValueError) as exc:
                    logger.error("%s", exc)
                    if args.interval is None:
                        return 1
                if args.interval is None:
                    return 0
                time.sleep(args.interval)
    except (OSError, XiguaError, ValueError, ZoneInfoNotFoundError) as exc:
        logger.error("%s", exc)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
