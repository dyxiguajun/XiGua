"""Offline contract tests: only the public generator and synthetic inputs."""

import json
import re
from datetime import datetime
from pathlib import Path
from xml.etree import ElementTree

import pytest

from xigua import public_snapshot
from xigua.errors import XiguaError
from xigua.public_snapshot import main, render

URL = "https://example.test/archive/"
UID = "12345"
OPUS = "bilibili-opus-1001"


def write(path: Path, body: str):
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text(body, encoding="utf-8")
    return path


def article(title, meta="", body="Public text"):
    return f"---\ntitle: {title}\ndate: 2026-01-15\n{meta}---\n\n{body}\n"


def imported(title="Imported", slug=OPUS, uid=UID, meta="", body="Imported text"):
    key = slug.removeprefix("bilibili-")
    return article(title, f"slug: {slug}\nbilibili_key: {key}\nbilibili_author: '{uid}'\n{meta}", body)


@pytest.fixture
def root(tmp_path):
    site = tmp_path / "source"
    write(site / "xigua.toml", '[site]\ntitle = "Blog"\n')
    write(site / "posts/manual.md", article("Manual Post", "tags: [manualonly]\n"))
    write(site / "posts/other.markdown", article("中文标题", "slug: 中文短名\n"))
    write(site / "posts/draft.md", article("HiddenDraft", "draft: true\n"))
    write(site / "posts/_note.md", "UnlistedNote")
    write(site / "static/blog/community/private.html", "PrivateHtml")
    return site


@pytest.fixture
def state(tmp_path):
    folder = tmp_path / "sync"
    version = folder / "releases/blog-1"
    write(version / f"imported/{OPUS}.md", imported())
    write(version / "imported/bilibili-cv-22.md", imported("ImportedDraft", "bilibili-cv-22", meta="draft: true\n"))
    write(version / "site/blog/index.html", "PreviousHtml")
    write(version / "posts/old.md", "PreviousPosts")
    write(version / "site/blog/community/db.sqlite3", "PreviousDb")
    (folder / "current").symlink_to("releases/blog-1", target_is_directory=True)
    return folder


def rendered_text(output):
    return " ".join(path.read_text(encoding="utf-8") for path in output.rglob("*")
                    if path.suffix in {".html", ".xml", ".json"})


def test_imports_one_pinned_release_without_old_render_or_drafts(tmp_path, root, state):
    write(root / f"posts/{OPUS}.md", imported("OlderSeed"))
    out = tmp_path / "out"
    out.mkdir()
    result = render(root, state, out, URL, None, UID)
    assert re.fullmatch("[0-9a-f]{64}", result["digest"])
    assert result["slugs"] == [OPUS, "manual-post", "中文短名"]
    assert result["withdrawn"] == []
    for key in ("blog/index.html", "tags/index.html", "feed.xml", "sitemap.xml", "search-index.json", "assets/app.js"):
        assert (out / key).is_file()
    assert not (out / "blog/community").exists()
    assert not list(out.rglob("*.md"))
    assert not list(out.rglob("*.sqlite3"))
    contents = rendered_text(out)
    assert "Imported text" in contents and "Manual Post" in contents
    for text in ("Previous", "HiddenDraft", "ImportedDraft", "UnlistedNote", "OlderSeed", "PrivateHtml"):
        assert text not in contents
    assert {row["path"] for row in json.loads((out / "search-index.json").read_text())} == {
        f"blog/{slug}/" for slug in result["slugs"]}
    assert URL + f"blog/{OPUS}/" in (out / "feed.xml").read_text()
    assert (state / "current").readlink() == Path("releases/blog-1")


def test_policy_survives_checkout_rollback_and_filters_local_images(tmp_path, root, state):
    pictures = root / "static/assets/bilibili"
    for name in ("1001/cover.jpg", "1001/used.png", "1001/unused.jpg", "22/draft.jpg", "999/extra.png"):
        write(pictures / name, "pixels")
    content = imported("OneOffTitle", meta="cover: /assets/bilibili/1001/cover.jpg\ntags: [blogonly]\n",
                       body="![plot](../../assets/bilibili/1001/used.png)")
    write(state / f"current/imported/{OPUS}.md", content)
    write(root / f"posts/{OPUS}.md", content)
    policy = write(tmp_path / "withdrawn.json", "[]")
    out = tmp_path / "before"
    active = render(root, state, out, URL, policy, UID)
    assert sorted(path.name for path in (out / "assets/bilibili").rglob("*") if path.is_file()) == ["cover.jpg", "used.png"]
    assert (out / "tags/blogonly/index.html").exists()
    policy.write_text(json.dumps(["manual-post", OPUS, OPUS]))
    for name, source in [("after", state), ("rollback", None)]:
        out = tmp_path / name
        result = render(root, source, out, URL, policy, UID if source else None)
        assert result["slugs"] == ["中文短名"] and result["withdrawn"] == [OPUS, "manual-post"]
        assert result["digest"] != active["digest"]
        for path in (f"blog/{OPUS}", "blog/manual-post", "tags/manualonly", "tags/blogonly", "assets/bilibili"):
            assert not (out / path).exists()
        content = rendered_text(out)
        for text in ("OneOffTitle", "Manual Post", OPUS, "manual-post", "blogonly", "manualonly"):
            assert text not in content
    assert (pictures / "1001/used.png").is_file()
    assert (state / f"current/imported/{OPUS}.md").is_file()


def test_digests_ignore_clock_but_not_entry_edits_or_new_tombstones(tmp_path, root, monkeypatch):
    import xigua.build as generator

    policy = write(tmp_path / "policy.json", "[]")

    def run(name):
        return render(root, None, tmp_path / name, URL, policy, None)["digest"]

    original = run("a")

    class AnotherDay(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2001, 2, 3, tzinfo=tz)

    monkeypatch.setattr(generator, "datetime", AnotherDay)
    assert run("b") == original
    assert (tmp_path / "a/feed.xml").read_bytes() == (tmp_path / "b/feed.xml").read_bytes()
    write(root / "posts/manual.md", article("Manual Post", body="Edited body"))
    changed = run("c")
    assert changed != original
    policy.write_text('["gone-before-publication"]')
    assert run("d") != changed
    policy.write_text('["manual-post", "中文短名"]', encoding="utf-8")
    run("empty")
    assert not ElementTree.parse(tmp_path / "empty/feed.xml").findall("channel/item")
    assert not ElementTree.parse(tmp_path / "empty/sitemap.xml").findall(".//{*}lastmod")
    assert json.loads((tmp_path / "empty/search-index.json").read_text()) == []


@pytest.mark.parametrize("policy", [None, "{", "{}", '["../oops"]', '["Mixed Case"]', '[1]', '[""]', '["a.md"]'])
def test_explicit_bad_policy_never_publishes(tmp_path, root, policy):
    path = tmp_path / "withdrawn.json"
    if policy is not None:
        path.write_text(policy)
    with pytest.raises((XiguaError, OSError, ValueError)):
        render(root, None, tmp_path / "out", URL, path, None)
    assert not (tmp_path / "out").exists()


@pytest.mark.parametrize("uid", [None, "", "not-a-number", "98765"])
def test_state_must_match_owner(tmp_path, root, state, uid):
    with pytest.raises(XiguaError):
        render(root, state, tmp_path / "out", URL, None, uid)
    assert not (tmp_path / "out").exists()


def test_refuses_bad_state_duplicates_and_unsafe_destinations(tmp_path, root, state):
    out = tmp_path / "out"
    out.mkdir()
    for destination in (root / "posts", root / "static/assets", state / "unsafe"):
        with pytest.raises(XiguaError):
            render(root, state, destination, URL, None, UID)
    with pytest.raises(OSError):
        render(root, tmp_path / "missing", out, URL, None, UID)
    bad = tmp_path / "bad"
    bad.mkdir()
    (bad / "current").symlink_to(state / "current")
    with pytest.raises(XiguaError):
        render(root, bad, out, URL, None, UID)
    for content in (imported(slug="bilibili-opus-222"), article("Spurious")):
        write(state / f"current/imported/{OPUS}.md", content)
        with pytest.raises(XiguaError):
            render(root, state, out, URL, None, UID)
    for meta in ("slug: community\n", "slug: archive\n", "slug: manual-post\n"):
        write(root / "posts/duplicate.md", article("Duplicate", meta))
        with pytest.raises(XiguaError):
            render(root, None, out, URL, None, None)
    assert not list(out.iterdir())


@pytest.mark.parametrize("change", ["release", "policy", "failure"])
def test_mid_build_changes_never_publish_partial_results(tmp_path, root, state, monkeypatch, change):
    existing = public_snapshot.build
    policy = write(tmp_path / "policy.json", "[]")
    out = tmp_path / "out"

    def build_then_change(*args, **kwargs):
        existing(*args, **kwargs)
        if change == "failure":
            raise OSError("injected build failure")
        if change == "policy":
            policy.write_text('["manual-post"]')
        else:
            (state / "releases/blog-2/imported").mkdir(parents=True)
            pointer = state / "staging"
            pointer.symlink_to("releases/blog-2")
            pointer.replace(state / "current")

    monkeypatch.setattr(public_snapshot, "build", build_then_change)
    with pytest.raises((XiguaError, OSError)):
        render(root, state, out, URL, policy, UID)
    assert not out.exists()
    assert not list(tmp_path.glob(".public-*"))


def test_cli_machine_output_and_no_overwrite(tmp_path, root, capsys):
    args = ["--site", str(root), "--base-url", URL, "--output", str(tmp_path / "out")]
    assert main(args) == 0
    assert json.loads(capsys.readouterr().out)["slugs"] == ["manual-post", "中文短名"]
    assert main(args) == 1
    error = capsys.readouterr()
    assert not error.out and "HiddenDraft" not in error.err
