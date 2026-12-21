from datetime import date
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from xigua.bilibili_sync import (
    DETAIL, FEED, Candidate, SyncError, discover, fetch_article, poll, publish,
)
from xigua.config import load_config
from xigua.content import load_posts, parse_front_matter

UID = "12345"
TARGET = "https://blog.example.test/"
LA = ZoneInfo("America/Los_Angeles")


def response(*items, more=False, offset=""):
    return {"items": list(items), "has_more": more, "offset": offset}


def entry(number, title):
    return {"jump_url": f"//www.bilibili.com/opus/{number}", "content": title}


def opus(number="1001", title="【博客】示例", author=UID, blocked=False):
    return {"item": {
        "id_str": number,
        "basic": {"uid": author, "is_only_fans": blocked},
        "modules": [
            {"module_title": {"text": title}},
            {"module_author": {"mid": author, "pub_ts": "1796073839"}},
            {"module_content": {"paragraphs": [
                {"para_type": 1, "text": {"nodes": [
                    {"word": {"words": '<script>never()</script>\n第一段'}},
                    {"rich": {"text": "不可点", "jump_url": "javascript:alert(1)"}},
                ]}},
                {"para_type": 2, "pic": {"pics": [
                    {"url": "//i0.hdslb.com/bfs/article/picture.jpg"},
                    {"url": "https://example.test/private.png"},
                ]}},
                {"para_type": 7, "code": {"content": "a < b"}},
            ]}},
        ],
    }}


def make_site(tmp_path: Path):
    site = tmp_path / "source"
    site.mkdir()
    (site / "xigua.toml").write_text('[site]\ntitle = "Test Blog"\n', encoding="utf-8")
    (site / "posts").mkdir()
    (site / "posts" / "manual.md").write_text("---\ntitle: 手写文章\ndate: 2026-10-01\n---\n\n保留手写正文。", encoding="utf-8")
    state = tmp_path / "state"
    state.mkdir()
    return load_config(site), state


def test_discovers_only_columns_marked_dynamics_and_explicit_ids():
    def fetch(path, **args):
        assert path == FEED and args["host_mid"] == UID
        if args["type"] == "article":
            return response(entry("1001", "正式专栏"), more=True, offset="page") if not args["offset"] else response(entry("1001", "正式专栏"))
        return response(entry("1002", "普通动态"), entry("1003", "【博客】实验记录"),
                        {"jump_url": "https://evil.example/opus/1004", "content": "[博客]域名不符"})

    assert discover(UID, {"opus-1005"}, fetch) == [Candidate("opus-1001"), Candidate("opus-1003", True), Candidate("opus-1005")]


def test_formats_verified_article_and_rejects_restricted_or_mismatched_content(tmp_path):
    article = fetch_article(Candidate("opus-1001", True), UID, tmp_path, lambda *_a, **_kw: opus())
    meta, body = parse_front_matter(article.markdown(LA))
    assert meta["date"] == "2026-11-30"
    assert meta["title"] == "示例"
    assert meta["slug"] == "bilibili-opus-1001"
    assert "&lt;script&gt;" in body
    assert "javascript:" not in body and "private.png" not in body
    assert 'src="https://i0.hdslb.com/bfs/article/picture.jpg"' in body
    assert "<pre><code>a &lt; b</code></pre>" in body
    for payload in (opus(author="999"), opus(blocked=True), opus(title="短动态")):
        assert fetch_article(Candidate("opus-1001", True), UID, tmp_path, lambda *_a, **_kw: payload) is None


def test_publishes_whole_blog_and_keeps_last_version_on_source_error(tmp_path):
    config, state = make_site(tmp_path)
    publish(config, state, {}, TARGET)

    def fetch(path, **args):
        if path == DETAIL:
            return opus(title="正式专栏")
        return response(entry("1001", "正式专栏")) if args["type"] == "article" else response()

    assert poll(config, state, UID, set(), LA, TARGET, fetch) == (1, 1)
    current = (state / "current").resolve()
    assert (current / "site/blog/bilibili-opus-1001/index.html").is_file()
    assert "正式专栏" in (current / "site/search-index.json").read_text()
    assert "手写文章" in (current / "site/blog/index.html").read_text()
    assert len(load_posts(config)) == 1 and load_posts(config)[0].date == date(2026, 10, 1)
    assert poll(config, state, UID, set(), LA, TARGET, fetch) == (1, 0)

    def failure(*_a, **_kw):
        raise SyncError("source is limited")

    with pytest.raises(SyncError, match="limited"):
        poll(config, state, UID, set(), LA, TARGET, failure)
    assert (state / "current").resolve() == current
    assert poll(config, state, UID, set(), LA, TARGET, lambda *_a, **_kw: response()) == (0, 0)
    assert (current / "site/blog/bilibili-opus-1001/index.html").exists()


def test_legacy_html_keeps_headings_and_filters_active_content(tmp_path):
    payload = {"id": 1204, "author": {"mid": int(UID)}, "original": 1, "private_pub": 0, "title": "专栏",
               "type": 0, "publish_time": 1796073839, "content":
               '<h2>标题</h2><img onerror="bad()" data-src="//i1.hdslb.com/bfs/a.png">'
               '<script>bad()</script><a href="javascript:bad()">文字</a>'}
    article = fetch_article(Candidate("cv-1204"), UID, tmp_path, lambda *_a, **_kw: payload)
    assert article.url.endswith("/read/cv1204")
    assert "<h2>标题</h2>" in article.body
    assert "onerror" not in article.body and "bad()" not in article.body
    assert "https://i1.hdslb.com/bfs/a.png" in article.body


def test_mid_poll_failure_keeps_one_complete_batch(tmp_path):
    config, state = make_site(tmp_path)
    publish(config, state, {}, TARGET)
    current = (state / "current").resolve()

    def fetch(path, **args):
        if path == FEED:
            return response(entry("1001", "First"), entry("1002", "Second")) if args["type"] == "article" else response()
        if args["id"] == "1002":
            raise SyncError("upstream failure")
        return opus()

    with pytest.raises(SyncError, match="upstream failure"):
        poll(config, state, UID, set(), LA, TARGET, fetch)
    assert (state / "current").resolve() == current
    assert not list((current / "imported").iterdir())


def test_withdrawal_applies_offline_and_persists_across_refresh(tmp_path):
    config, state = make_site(tmp_path)
    policy = tmp_path / "policy.json"
    policy.write_text("[]")
    slug = "bilibili-opus-1001"

    def fetch(path, **args):
        if path == DETAIL:
            return opus()
        return response(entry("1001", "Title")) if args["type"] == "article" else response()

    def offline(*_args, **_kwargs):
        raise SyncError("offline")

    assert poll(config, state, UID, set(), LA, TARGET, fetch, withdrawn=policy) == (1, 1)
    page = state / f"current/site/blog/{slug}/index.html"
    assert page.exists()
    policy.write_text('["手写文章", "bilibili-opus-1001"]', encoding="utf-8")
    with pytest.raises(SyncError, match="offline"):
        poll(config, state, UID, set(), LA, TARGET, offline, withdrawn=policy)
    assert not page.exists()
    assert (state / f"current/imported/{slug}.md").is_file()
    assert (state / "current/site/search-index.json").read_text().strip() == "[]"
    current = (state / "current").resolve()
    assert poll(config, state, UID, set(), LA, TARGET, fetch, withdrawn=policy) == (1, 0)
    assert (state / "current").resolve() == current
    with pytest.raises(SyncError, match="withdrawn"):
        poll(config, state, UID, set(), LA, TARGET, fetch)
    policy.write_text("[]")
    assert poll(config, state, UID, set(), LA, TARGET, lambda *_a, **_kw: response(), withdrawn=policy) == (0, 0)
    assert page.exists()
