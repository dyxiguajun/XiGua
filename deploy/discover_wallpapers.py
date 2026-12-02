"""Discover wallpaper candidates from open-access APIs (Met, NASA).

Queries official APIs by category keywords, pre-checks license signals, and
writes candidates to candidates.json for human review. Nothing here enters
the approved catalogue without a human adding it to mixed_wallpaper_approvals.json
and passing sync_art_wallpapers.py validation.

Usage:
    python3 deploy/discover_wallpapers.py [--category 宇宙天文] [--limit 12]
"""
import argparse
import json
from pathlib import Path
import subprocess
import urllib.parse

MAX_META = 200_000
MAX_SEARCH = 2 * 1024 * 1024


def fetch_json(url, limit=MAX_META):
    body = subprocess.check_output([
        'curl', '--fail', '--silent', '--show-error', '--proto', '=https',
        '--max-time', '30', '--retry', '2', '--max-filesize', str(limit), url])
    return json.loads(body)


# --- The Metropolitan Museum of Art (CC0 / Open Access) -----------------------
# API: https://metmuseum.github.io/  License: CC0 for public-domain works.

def met_candidates(query, limit):
    # v1 search was retired 2026-10-01; v1.1 is Elastic-backed and paginated.
    search = ('https://collectionapi.metmuseum.org/public/collection/v1.1/search'
              '?hasImages=true&isPublicDomain=true&limit=48&q=' + urllib.parse.quote(query))
    ids = (fetch_json(search, MAX_SEARCH).get('objectIDs') or [])[: limit * 3]
    found = []
    for object_id in ids:
        if len(found) >= limit:
            break
        try:
            obj = fetch_json(f'https://collectionapi.metmuseum.org/public/collection/v1/objects/{object_id}')
        except Exception:
            continue
        image = obj.get('primaryImage') or ''
        if (obj.get('isPublicDomain') is not True or obj.get('objectID') != object_id
                or not image.startswith('https://images.metmuseum.org/')):
            continue
        found.append({
            'provider': 'Met',
            'work': object_id,
            'upstream': image,
            'title': obj.get('title', '').strip()[:120],
            'author': (obj.get('artistDisplayName') or obj.get('culture') or 'Unknown').strip()[:120],
            'source': obj.get('objectURL', ''),
            'license': 'CC0',
            'licenseUrl': 'https://creativecommons.org/publicdomain/zero/1.0/',
            'licenseNote': 'Met Open Access: isPublicDomain=true',
        })
    return found


# --- NASA Image and Video Library (public domain) -----------------------------
# API: https://images.nasa.gov/  License: NASA media usage guidelines
# (public domain unless noted; no endorsement implied).

def nasa_candidates(query, limit):
    search = ('https://images-api.nasa.gov/search?media_type=image&page_size=24&q='
              + urllib.parse.quote(query))
    items = (fetch_json(search, MAX_SEARCH).get('collection', {}).get('items') or [])[: limit * 2]
    found = []
    for item in items:
        if len(found) >= limit:
            break
        data = (item.get('data') or [{}])[0]
        nasa_id = data.get('nasa_id')
        title = (data.get('title') or '').strip()
        # Skip junk entries: untitled frames and numeric-only identifiers.
        if not nasa_id or data.get('media_type') != 'image' or not title or title.isdigit():
            continue
        try:
            asset = fetch_json(f'https://images-api.nasa.gov/asset/{urllib.parse.quote(nasa_id)}')
        except Exception:
            continue
        # Asset hrefs arrive as http://; the CDN serves the same paths over https.
        files = [f.get('href', '').replace('http://images-assets.nasa.gov/', 'https://images-assets.nasa.gov/')
                 for f in asset.get('collection', {}).get('items', [])]
        files = [h for h in files if h.startswith('https://images-assets.nasa.gov/')]

        def pick(suffixes):
            return next((h for h in files if h.lower().endswith(suffixes)), None)

        original = (pick(('~orig.jpg', '~orig.jpeg')) or pick(('~large.jpg', '~large.jpeg'))
                    or pick(('~medium.jpg', '~medium.jpeg')))
        if not original:
            continue
        found.append({
            'provider': 'NASA',
            'work': nasa_id,
            'upstream': original,
            'title': (data.get('title') or nasa_id).strip()[:120],
            'author': 'NASA' + (f" / {data['center']}" if data.get('center') else ''),
            'source': f'https://images.nasa.gov/details/{urllib.parse.quote(nasa_id)}',
            'license': 'Public domain',
            'licenseUrl': 'https://www.nasa.gov/nasa-brand-center/images-and-media/',
            'licenseNote': 'NASA media usage guidelines: public domain, no endorsement',
        })
    return found


PROVIDERS = {'met': met_candidates, 'nasa': nasa_candidates}

# Category → (provider, query) discovery plan. Scarce categories first.
PLAN = {
    '宇宙天文': [('nasa', 'nebula hubble'), ('nasa', 'galaxy jwst'), ('nasa', 'planet')],
    '抽象几何': [('met', 'geometric abstraction'), ('met', 'bauhaus')],
    '插画': [('met', 'much a poster'.replace(' ', ' ')), ('met', 'art nouveau poster'), ('met', 'beardsley')],
    '科幻': [('nasa', 'space art concept'), ('met', 'science fiction')],
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--category', choices=list(PLAN), help='only this category')
    parser.add_argument('--limit', type=int, default=8, help='max candidates per query')
    parser.add_argument('--out', type=Path, default=Path(__file__).with_name('wallpaper_candidates.json'))
    args = parser.parse_args()

    existing = json.loads(args.out.read_text()) if args.out.is_file() else []
    seen = {(c['provider'], str(c['work'])) for c in existing}
    added = []
    for category, queries in PLAN.items():
        if args.category and category != args.category:
            continue
        for provider, query in queries:
            try:
                found = PROVIDERS[provider](query, args.limit)
            except Exception as error:
                print(f'[{category}] {provider} query {query!r} failed: {error}')
                continue
            for candidate in found:
                key = (candidate['provider'], str(candidate['work']))
                if key in seen:
                    continue
                seen.add(key)
                candidate['category'] = category
                candidate['status'] = 'pending-review'
                added.append(candidate)
                print(f"[{category}] {candidate['provider']}:{candidate['work']} {candidate['title'][:60]}")
    args.out.write_text(json.dumps(existing + added, ensure_ascii=False, indent=1) + '\n')
    print(f'{len(added)} new candidates -> {args.out} (total {len(existing) + len(added)}); review before approving')


if __name__ == '__main__':
    main()
