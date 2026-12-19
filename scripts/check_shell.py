"""Exercise native links across the public origins with a fresh, anonymous browser.

Offline after building all sites: python scripts/check_shell.py --bili ../Bili/web --progress ../Progress/dist
Public read-only smoke test: python scripts/check_shell.py --live
"""
import argparse
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DOMAIN = 'dyxiguajun.dpdns.org'
HOME = f'https://home.{DOMAIN}/'
FARM = f'https://ai-farm.{DOMAIN}/'
URLS = dict(home=HOME, blog=HOME+'blog/', bili=f'https://bili.{DOMAIN}/',
            progress=f'https://progress.{DOMAIN}/', farm=FARM, about=HOME+'About/')
ALLOWED = {urlsplit(url).hostname for url in URLS.values()}
READY = {'home': '.settings-toggle', 'blog': '.site-header', 'bili': '#video-url',
         'progress': '.hosted-demo', 'farm': '.farm-page', 'about': '.facet-shell'}
METRICS = '''() => {
  const filters = [...document.querySelectorAll('body *')].filter(el => getComputedStyle(el).backdropFilter !== 'none')
    .map(el => el.getBoundingClientRect()).filter(r => r.width*r.height && r.bottom>0 && r.top<innerHeight);
  const scripts = performance.getEntriesByType('resource').filter(t => t.name.startsWith(location.origin + '/') && new URL(t.name).pathname.endsWith('.js'));
  const rect = document.querySelector('#xg-nav').getBoundingClientRect();
  return {overflow: document.documentElement.scrollWidth-innerWidth, nav: [rect.x,rect.y,rect.width,rect.height],
    targets: [...document.querySelectorAll('#xg-nav a')].every(a=>{const r = a.getBoundingClientRect();return r.height>=44 && r.width>=44 && a.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),
    maps: document.querySelectorAll('feDisplacementMap').length, blurs: filters.length,
    area: Math.round(filters.reduce((s,r)=>s+r.width*r.height,0)), lens: document.querySelectorAll('#xg-nav canvas').length,
    js: scripts.reduce((n,t)=>n+t.decodedBodySize,0), scripts:scripts.length};
}'''


def fixture(route, opts, views):
    request = route.request
    url = urlsplit(request.url)
    if url.hostname not in ALLOWED or request.method not in ('GET', 'HEAD'):
        return route.abort()
    if opts.live:
        return route.continue_()
    path = unquote(url.path)
    name = url.hostname.split('.')[0]
    if path.startswith('/api/'):
        mocks = {
            '/api/session': {'signed_in': False},
            '/api/v1/auth/session': {'enabled': True, 'user': None, 'registration': True},
            '/api/home-auth/session': {'enabled': True, 'user': None},
            '/api/status': {'devices': [], 'services': []},
            '/api/network-status': {'status': 'unknown'},
            '/api/friends': {'items': []},
            '/api/weather': {'temperature_2m': 12, 'weather_code': 3},
        }
        return route.fulfill(json=mocks.get(path, {}))
    if name == 'home' and path in views:
        return route.fulfill(body=views[path], content_type='text/html; charset=utf-8')
    directories = [ROOT/'homepage/dist', ROOT/'dist', ROOT/'deploy/blogdesk']
    if name == 'ai-farm' and not path.startswith('/assets/'):
        directories = [ROOT/'homepage/dist/ai-farm']
    if name == 'bili':
        directories = [opts.bili]
        path = path.removeprefix('/static')
    if name == 'progress':
        directories = [opts.progress]
    for folder in directories:
        file = (folder / path.lstrip('/') / ('index.html' if path.endswith('/') else '')).resolve()
        if not file.is_relative_to(folder.resolve()) or not file.is_file():
            continue
        if name == 'progress' and path == '/':
            return route.fulfill(content_type='text/html; charset=utf-8', body=file.read_text().replace(
                '<head>', '<head><meta name="progress-accounts" content="1">'))
        if name == 'ai-farm' and file.suffix == '.html':
            return route.fulfill(path=file, headers={'Content-Security-Policy':
                "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'"})
        return route.fulfill(path=file)
    return route.fulfill(status=404)


def check(page, label, site, enabled, opts, width, geometry, ready=None):
    page.locator(ready or READY[site]).first.wait_for(state='visible')
    nav = page.locator('#xg-nav')
    expect(nav).to_be_visible()
    expect(nav.locator('a')).to_have_count(6)
    if site == 'credits':
        expect(nav.locator('[aria-current]')).to_have_count(0)
    else:
        expect(nav.locator('[aria-current]')).to_have_attribute('data-xg-link', site)
    links = nav.locator('a').evaluate_all('links=>links.map(a=>a.href)')
    assert links == list(URLS.values()), (label, links)
    root = page.locator('html')
    assert (root.get_attribute('data-liquid-glass') is not None) == enabled, (label, enabled)
    page.evaluate('document.fonts.ready')
    if enabled and site != 'credits':
        expect(nav.locator('canvas')).to_have_count(1, timeout=9000)
    else:
        expect(nav.locator('canvas')).to_have_count(0)
    metrics = page.evaluate(METRICS)
    print(width, label, metrics, flush=True)
    if opts.screenshots:
        page.screenshot(path=opts.screenshots/f'{label}-{width}.png')
    assert metrics['overflow'] <= 1 and metrics['targets'], (label, metrics)
    assert not geometry or all(abs(x-y) <= 1 for x, y in zip(metrics['nav'], geometry)), (label, geometry)
    if not enabled:
        assert not metrics['blurs'] and not metrics['maps'], (label, metrics)
        assert not page.evaluate("performance.getEntriesByType('resource').some(t=>t.name.includes('/xigua-art/lens.js'))"), label
    else:
        assert metrics['blurs'] <= 1, (label, metrics)
    if site == 'blog':
        assert metrics['maps'] == 0
    return metrics['nav']


def check_original_pages(page, opts, width):
    # The original home and Facet have their own navigation and appearance.
    page.goto(HOME, wait_until='domcontentloaded')
    page.locator('.settings-toggle').wait_for()
    expect(page.locator('#xg-nav, .sections, script[data-site="home"]')).to_have_count(0)
    expect(page.locator('.left .social')).to_be_visible()
    expect(page.locator('.right > .function')).to_be_visible()
    expect(page.locator('.right .link-all a')).to_have_count(6)
    page.locator('.aa-Input').click()
    expect(page.locator('.search-layer')).to_have_attribute('data-open', 'true')
    page.keyboard.press('Escape')
    expect(page.locator('.search-layer')).to_have_attribute('data-open', 'false')
    if opts.screenshots:
        page.screenshot(path=opts.screenshots/f'home-plain-{width}.png')
    page.locator('.settings-toggle').click()
    control = page.locator('#home-settings input[role=switch][aria-label="Liquid Glass"]')
    control.press('Space')
    page.wait_for_function('document.documentElement.hasAttribute("data-liquid-glass") && localStorage.getItem("xigua-liquid-glass") === "true"')
    page.keyboard.press('Escape')
    expect(page.locator('#home-settings')).not_to_be_visible()
    if opts.screenshots:
        page.screenshot(path=opts.screenshots/f'home-glass-{width}.png')
    page.locator('a[data-about-link]').click()
    page.wait_for_url(URLS['about'])
    page.locator('html[data-view="hero"] .facet-up').wait_for()
    expect(page.locator('#xg-nav, .facet-brand, script[data-site="about"]')).to_have_count(0)
    expect(page.locator('.facet-menu a')).to_have_count(2)
    if opts.screenshots:
        page.screenshot(path=opts.screenshots/f'about-{width}.png')
    page.locator('.facet-up').click()
    page.wait_for_url(HOME)
    page.locator('.settings-toggle').wait_for()
    expect(page.locator('html')).to_have_attribute('data-liquid-glass', opts.scheme)
    assert not any(c['name'] == '__Secure-xg-glass' for c in page.context.cookies(URLS['bili']))
    print(width, 'original home, search, settings, Facet and return verified', flush=True)


def check_width(browser, width, opts, views):
    context = browser.new_context(viewport={'width': width, 'height': 868 if width >= 1000 else 844},
                                  reduced_motion='reduce', color_scheme=opts.scheme, service_workers='block')
    context.route('**/*', lambda route: fixture(route, opts, views))
    context.add_init_script('''if (location.hostname.startsWith('home.')) {
      localStorage.setItem('xigua-enabled-wallpaper-apis','[]'); localStorage.setItem('xigua-wallpaper-presets-v2','1');
      localStorage.setItem('xigua-about-mode','lite');
    }''')
    page = context.new_page()
    page.set_default_timeout(25000 if opts.live else 15000)
    errors = []
    blocked_beacons = set()

    def policy(message):
        if 'Content Security Policy' not in message.text:
            return
        # The edge injects an optional analytics script into browser requests.
        # Keep the site's strict CSP. Report it separately from application errors.
        if opts.live and message.text.startswith((
            "Loading the script 'https://static.cloudflareinsights.com/beacon.min.js/",
            'Refused to load https://static.cloudflareinsights.com/beacon.min.js/',
        )):
            blocked_beacons.add(urlsplit(page.url).hostname)
        else:
            errors.append(message.text[:200])

    def check_asset(response):
        url = urlsplit(response.url)
        if url.hostname in ALLOWED and response.request.resource_type in ('script', 'stylesheet') and response.status >= 400:
            errors.append(f'{url.hostname}{url.path}: {response.status}')

    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('console', policy)
    page.on('response', check_asset)
    try:
        check_original_pages(page, opts, width)
        # Exercise the remaining sites with a pre-existing cross-domain preference.
        context.add_cookies([dict(name='__Secure-xg-glass', value='1', domain='.'+DOMAIN,
                                  path='/', secure=True, sameSite='Lax')])
        page.goto(URLS['blog'], wait_until='domcontentloaded')
        geometry = check(page, 'blog-glass', 'blog', True, opts, width, None)
        for site in ['bili', 'progress', 'farm']:
            page.locator(f'#xg-nav a[data-xg-link="{site}"]').click()
            page.wait_for_url(URLS[site], wait_until='domcontentloaded')
            check(page, site+'-glass', site, True, opts, width, geometry)
        for label, url, site, ready in [('archive', HOME+'blog/index.html', 'blog', '.site-header'),
                                       ('plan', FARM+'plan.html', 'farm', 'h1'),
                                       ('embedded', HOME+'ai-farm/', 'farm', None),
                                       ('credits', HOME+'assets/xigua-art/credits.html', 'credits', 'article')]:
            page.goto(url, wait_until='domcontentloaded')
            check(page, label, site, True, opts, width, geometry, ready)
        page.locator('a[data-xg-home]').click()
        page.locator('.settings-toggle').wait_for()
        expect(page.locator('#xg-nav')).to_have_count(0)
        page.evaluate('localStorage.removeItem("xigua-liquid-glass")')
        context.clear_cookies(name='__Secure-xg-glass')
        for site in ['bili', 'progress', 'farm', 'blog']:
            page.goto(URLS[site], wait_until='domcontentloaded')
            check(page, site+'-plain', site, False, opts, width, geometry)
        if blocked_beacons:
            print('CSP blocked the external Cloudflare beacon:', sorted(blocked_beacons), flush=True)
        assert not errors, errors[:4]
    except Exception:
        print('Failure:', page.url, errors[:4], page.evaluate('document.documentElement.outerHTML.slice(0,220)'), flush=True)
        if opts.screenshots:
            page.screenshot(path=opts.screenshots/f'failure-{width}.png')
        raise
    finally:
        context.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--bili', type=Path)
    parser.add_argument('--progress', type=Path)
    parser.add_argument('--screenshots', type=Path)
    parser.add_argument('--live', action='store_true')
    parser.add_argument('--scheme', choices=['light', 'dark'], default='light')
    parser.add_argument('--webkit', type=Path)
    parser.add_argument('--widths', type=int, nargs='+', default=[1350, 390, 320])
    options = parser.parse_args()
    if options.webkit and options.screenshots:
        parser.error('Use Chrome for screenshots. The WebKit screenshot helper injects inline CSS blocked by the Farm policy.')
    fixtures = {}
    if not options.live:
        if not options.bili or not options.progress:
            parser.error('Offline runs need --bili and --progress')
        import check_single
        fixtures = check_single.render_views()
    if options.screenshots:
        options.screenshots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        engine = (pw.webkit.launch(executable_path=options.webkit) if options.webkit else pw.chromium.launch(channel='chrome'))
        try:
            print('Browser', engine.version)
            for size in options.widths:
                check_width(engine, size, options, fixtures)
        finally:
            engine.close()
