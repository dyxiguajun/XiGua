"""Offline regression for both public blog renderers. Run after `python -m xigua build`.

python -B scripts/check_single.py [--screenshots NEW_DIR]  # Django, Playwright, Chrome
"""

import argparse
from datetime import date
from pathlib import Path
from urllib.parse import unquote, urlsplit

import django
from django.conf import settings
from django.core.paginator import Paginator
from django.template.loader import render_to_string
from django.urls import path
from django.utils.safestring import mark_safe
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
DESK = ROOT / "deploy/blogdesk"
ORIGIN = "https://blog.test"

# Just the production templates, without the server, accounts, database or a listener.
urlpatterns = [
    path("blog/", lambda r: None, name="blog-index"),
    path("blog/community/login/", lambda r: None, name="blog-login"),
    path("blog/community/logout/", lambda r: None, name="blog-logout"),
    path("blog/community/desk/", lambda r: None, name="blog-desk"),
    path("blog/community/write/", lambda r: None, name="blog-write"),
    path("blog/community/article/<int:pk>/", lambda r, pk: None, name="blog-article"),
]


def render_views():
    settings.configure(
        ROOT_URLCONF=__name__, STATIC_URL="/static/", LANGUAGE_CODE="zh-hans",
        TEMPLATES=[{"BACKEND": "django.template.backends.django.DjangoTemplates", "DIRS": [DESK / "templates"]}],
    )
    django.setup()
    posts = [{"pk": i, "title": f"本地测试文章 {i}", "published_at": date(2026, 1, i)} for i in range(1, 6)]
    article = ("<pre><code>first line\nsecond line</code></pre><pre>plain text</pre>"
               + "<h2>第一节</h2>" + "<p>正文</p>" * 25 + "<h2>第二节</h2>" + "<p>正文</p>" * 25)
    return {
        # Both production and GitHub Pages builds use absolute links on this page.
        "/404.html": (DIST / "404.html").read_text(encoding="utf-8").replace(
            "https://dyxiguajun.github.io/XiGua/assets/", "/assets/",
        ).replace("https://home.dyxiguajun.dpdns.org/assets/", "/assets/"),
        "/blog/": render_to_string("blog.html", {"screen": "index", "title": "博客", "page": []}),
        "/blog/community/": render_to_string("blog.html", {
            "screen": "index", "title": "博客", "page": Paginator(posts, 3).page(1),
        }),
        "/blog/community/article/1/": render_to_string("blog.html", {
            "screen": "article", "title": posts[0]["title"], "entry": {"visibility": "public"},
            "rendered": mark_safe(article),
        }),
        "/blog/community/desk/": render_to_string("blog.html", {
            "screen": "desk", "title": "我的投稿", "page": [], "user": {"is_authenticated": True},
        }),
        "/blog/community/write/": render_to_string("blog.html", {
            "screen": "edit", "title": "写文章", "form": {"as_p": mark_safe('<textarea name="body" required></textarea>')},
        }),
    }


def offline(route, views):
    url = route.request.url
    if not url.startswith(ORIGIN + "/") or route.request.method != "GET":
        return route.abort()
    pathname = unquote(urlsplit(url).path)
    if pathname in views:
        return route.fulfill(content_type="text/html; charset=utf-8", body=views[pathname])
    base = DESK if pathname.startswith("/static/blogdesk/") else DIST
    asset = (base / pathname.lstrip("/") / ("index.html" if pathname.endswith("/") else "")).resolve()
    if not asset.is_relative_to(base) or not asset.is_file():
        return route.fulfill(status=404)
    return route.fulfill(path=asset)


def visit(page, pathname, screenshot=None):
    page.goto(ORIGIN + pathname)
    if pathname == "/blog/":
        page.wait_for_selector(".archive-entry")
    page.wait_for_selector(".xigua-wallpaper")
    page.wait_for_selector("#xg-nav")
    page.evaluate("document.fonts.ready")
    page.evaluate("Promise.allSettled(document.getAnimations().map(a => a.finished))")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), pathname
    assert page.evaluate("getComputedStyle(document.body).fontFamily.startsWith('Inter')"), pathname
    assert page.evaluate("getComputedStyle(document.body).backgroundColor === 'rgba(0, 0, 0, 0)'")
    expect(page.locator("#xg-nav a")).to_have_count(6)
    expect(page.locator(".site-header .brand")).not_to_be_visible()
    expect(page.locator(".site-nav > a")).to_have_text(["博客", "归档", "标签", "订阅", "投稿"])
    assert page.evaluate("""() => {
        const bottom = document.querySelector('#xg-nav').getBoundingClientRect().bottom;
        const sections = document.querySelectorAll('.reader-section, button.theme-control');
        return [...sections].every(node => {
            const r = node.getBoundingClientRect();
            return r.top > bottom && r.height >= 44 && r.width >= 44 && r.right <= innerWidth;
        });
    }"""), pathname
    if screenshot:
        page.screenshot(path=screenshot)


def check_blog(browser, views, width, shots):
    reduced = width < 700
    page = browser.new_page(viewport={"width": width, "height": 850}, color_scheme="dark" if reduced else "light",
                            reduced_motion="reduce" if reduced else "no-preference", service_workers="block")
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", lambda route: offline(route, views))
    page.add_init_script("""
        Object.defineProperty(navigator, "clipboard", {value: {writeText: async text => window.copied = text}});
    """)
    visit(page, "/blog/", shots and shots / f"stream-{width}.png")
    expect(page.locator("h1")).to_have_text("新闻与博客")
    expect(page.locator(".site-nav [aria-current]")).to_have_text("博客")
    expect(page.locator('.site-nav a[href="/blog/archive/"]')).to_have_count(1)
    expect(page.locator(".post-list .empty")).to_have_count(0)
    expect(page.locator("#xg-nav canvas")).to_have_count(0)
    expect(page.locator(".archive-entry .archive-label").first).to_have_text("来自归档")
    if reduced:
        assert page.evaluate("document.getAnimations().length === 0")
    first_image = page.locator(".xigua-wallpaper").get_attribute("src")
    page.reload()
    page.wait_for_selector(".xigua-wallpaper")
    assert first_image != page.locator(".xigua-wallpaper").get_attribute("src")
    visit(page, "/blog/index.html", shots and shots / f"archive-{width}.png")
    expect(page.locator(".site-nav [aria-current]")).to_have_text("归档")
    expect(page.locator("h1")).to_have_text("文章归档")
    expect(page.locator("#search")).to_have_count(1)
    rows = page.locator(".post-item:not([hidden])")
    title = rows.first.locator("h2").inner_text()
    page.keyboard.press("/")
    search = page.locator("#search")
    expect(search).to_be_focused()
    search.fill("no-results-000000000")
    expect(page.locator("#no-results")).to_be_visible()
    page.keyboard.press("Escape")
    expect(search).to_be_focused()
    expect(search).to_have_value("")
    search.fill(title)
    search.press("Enter")
    expect(rows.first.locator("a")).to_be_focused()
    rows.first.locator("a").click()
    page.wait_for_selector(".post-header")
    assert "index.html?q=" in page.locator(".back-link").get_attribute("href")
    page.locator(".back-link").click()
    expect(search).to_have_value(title)
    page.locator(".clear-search").click()
    page.locator(".density-switch").click()
    expect(page.locator(".density-switch")).to_have_attribute("aria-checked", "true")
    trigger = page.locator("button.theme-control")
    trigger.click()
    page.locator('input[value="largest"] + span').click()
    page.locator('input[value="dark"] + span').click()
    page.keyboard.press("Escape")
    expect(trigger).to_be_focused()
    visit(page, "/blog/community/?page=1")
    expect(page.locator("html")).to_have_attribute("data-reading-size", "largest")
    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
    expect(page.locator(".density-switch")).to_have_attribute("aria-checked", "true")
    coords = rows.evaluate_all("els => els.map(el => el.getBoundingClientRect().toJSON())")
    assert len(coords) == 3 and all(a["left"] == b["left"] and a["bottom"] < b["top"] for a, b in zip(coords, coords[1:]))
    search.fill("文章 1")
    expect(rows).to_have_count(1)
    assert "本页" in page.locator("#search-count").inner_text() and "page=1&q=" in page.url
    expect(page.locator(".pagination a")).to_have_attribute("href", "?page=2")
    rows.first.locator("a").click()
    copies = page.locator(".copy-code")
    copies.first.click()
    assert page.evaluate("window.copied") == "first line\nsecond line"
    copies.last.click()
    assert page.evaluate("window.copied") == "plain text"
    page.evaluate("() => { navigator.clipboard.writeText = async () => { throw new Error('denied') } }")
    copies.last.click()
    expect(copies.last).to_have_text("请手动复制")
    assert page.evaluate("String(getSelection())") == "plain text"
    page.locator("details.toc summary").click()
    page.locator("details.toc a").last.click()
    expect(page.locator(".prose :target")).to_have_text("第二节")
    assert page.evaluate("document.querySelector('.prose :target').getBoundingClientRect().top > "
                         "document.querySelector('#xg-nav').getBoundingClientRect().bottom")
    page.evaluate("scrollTo(0, document.documentElement.scrollHeight)")
    page.wait_for_function("document.querySelector('.progress-bar').style.transform === 'scaleX(1)'")
    assert "page=1&q=" in page.locator(".back-link").get_attribute("href")
    page.locator(".reader-top").click()
    expect(page.locator(".back-link")).to_be_in_viewport()
    visit(page, "/blog/community/desk/")
    expect(page.locator(".site-nav [aria-current]")).to_have_attribute("href", "/blog/community/desk/")
    expect(page.locator("form.blogdesk-logout")).to_have_attribute("method", "post")
    expect(page.locator("form.blogdesk-logout")).to_have_attribute("action", "/blog/community/logout/")
    expect(page.locator("#search, .archive-entry")).to_have_count(0)
    visit(page, "/blog/community/write/")
    expect(page.locator("form.blogdesk-form")).to_have_attribute("method", "post")
    assert page.locator("form.blogdesk-form button").evaluate_all("els => els.map(el => el.value)") == ["draft", "review"]
    page.locator("textarea").press("/")
    expect(page.locator("textarea")).to_have_value("/")
    visit(page, "/tags/")
    expect(page.locator(".site-nav [aria-current]")).to_have_text("标签")
    page.locator(".tag-card").first.click()
    expect(page.locator("#search")).to_be_visible()
    page.locator(".post-item-link").first.click()
    page.wait_for_selector(".post-header")
    expect(page.locator(".back-link")).to_have_text("← 返回标签")
    visit(page, "/subscribe/")
    expect(page.locator(".site-nav [aria-current]")).to_have_text("订阅")
    page.locator("#copy-feed").click()
    assert page.evaluate("window.copied") == ORIGIN + "/feed.xml"
    visit(page, "/404.html")
    page.evaluate("localStorage.setItem('xigua-liquid-glass', 'true')")
    visit(page, "/blog/index.html")
    expect(page.locator("html")).to_have_attribute("data-liquid-glass", "dark")
    expect(page.locator('#xg-nav [aria-current="page"]')).to_have_attribute('data-xg-link', 'blog')
    expect(page.locator('#xg-nav canvas')).to_have_count(1)
    expect(page.locator('.liquid-blog-scene, lg-panel, feDisplacementMap')).to_have_count(0)
    expect(page.locator("button.theme-control")).to_be_visible()
    assert not errors, errors
    page.close()


def check_legacy(browser, views):
    # Read-only sync exports predate the search form, select and shared CSS.
    archive = """<!doctype html><html lang="zh-CN"><head>
      <link rel="stylesheet" href="../assets/style.css"><script src="../assets/app.js" defer></script></head>
      <body><header class="site-header"><div class="wrap header-inner"><a class="brand" href="../">西瓜</a>
        <nav class="site-nav"><a href="../">首页</a><a href="../blog/">文章</a><a href="../tags/">标签</a></nav>
        <button class="theme-toggle">◐</button></div></header>
      <main class="wrap" id="main"><header class="page-head"><h1>文章</h1><a class="button" href="../feed.xml">RSS</a></header>
        <nav class="tag-cloud"><a href="../tags/test/">#主题<span>1</span></a></nav>
        <div class="search-wrap"><input id="search" type="search"></div>
        <ul class="post-list post-list-full" id="post-list"><li class="post-item">
          <a class="post-item-link" href="../blog/sample/"><h3>示例</h3><p>同步摘要</p></a></li></ul>
      </main></body></html>"""
    fixtures = {**views, "/blog/index.html": archive}
    page = browser.new_page(viewport={"width": 320, "height": 800}, reduced_motion="reduce")
    page.route("**/*", lambda route: offline(route, fixtures))
    visit(page, "/blog/index.html?q=同步")
    expect(page.locator("#search")).to_have_value("同步")
    expect(page.locator(".post-item")).to_be_visible()
    page.locator("#search").fill("不存在")
    page.locator("#no-results button").click()
    expect(page.locator("#search")).to_be_focused()
    expect(page.locator(".post-item")).to_be_visible()
    page.locator("button.theme-control").click()
    expect(page.locator(".reading-settings")).to_be_visible()
    page.close()


def check_fallback(browser, views):
    page = browser.new_page()
    page.route("**/*", lambda route: offline(route, views))
    page.route("**/search-index.json", lambda route: route.fulfill(json=[
        {"title": "invalid path", "path": "blog/%2e%2e/"}, {"title": "external", "path": "//other.test/"},
        {"title": "<img src=x>", "path": "blog/safe/", "url": "https://other.test/", "description": "<b>literal</b>"},
    ]))
    page.goto(ORIGIN + "/blog/")
    expect(page.locator(".archive-entry")).to_have_count(1)
    expect(page.locator(".archive-entry a")).to_have_attribute("href", "/blog/safe/")
    expect(page.locator(".archive-entry img, .archive-entry b")).to_have_count(0)
    page.route("**/search-index.json", lambda route: route.fulfill(status=404))
    page.route("**/catalogue.json", lambda route: route.fulfill(status=503))
    page.reload(wait_until="networkidle")
    expect(page.locator(".empty a")).to_be_visible()
    expect(page.locator(".post-item, .xigua-wallpaper")).to_have_count(0)
    page.close()
    page = browser.new_page(java_script_enabled=False, viewport={"width": 320, "height": 800})
    page.route("**/*", lambda route: offline(route, views))
    for url, selector in [("/blog/", ".empty a"), ("/blog/index.html", ".post-item-link")]:
        page.goto(ORIGIN + url)
        expect(page.locator(selector).first).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.close()


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--screenshots", type=Path)
    output = cli.parse_args().screenshots
    if output:
        output.mkdir()
    templates = render_views()
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel="chrome")
        try:
            for size in (1366, 360, 320):
                check_blog(chrome, templates, size, output)
            check_legacy(chrome, templates)
            check_fallback(chrome, templates)
        finally:
            chrome.close()
    print("OK: public stream, archive, article, controls, preferences, layout and fallbacks")
