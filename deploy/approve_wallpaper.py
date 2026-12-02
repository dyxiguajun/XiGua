"""Approve reviewed wallpaper candidates into the catalogue.

Reads deploy/wallpaper_candidates.json (from discover_wallpapers.py), downloads
the selected image, validates dimensions/bitrate, computes the content digest,
and appends a verified entry to mixed_wallpaper_approvals.json. The entry only
becomes active after sync_art_wallpapers.py re-verifies license + digest.

Usage:
    python3 deploy/approve_wallpaper.py <provider> <work> --category 宇宙天文
    python3 deploy/approve_wallpaper.py --list
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from sync_art_wallpapers import MAX_BYTES, fetch, jpeg_size  # noqa: E402

HERE = Path(__file__).resolve().parent
CANDIDATES = HERE / 'wallpaper_candidates.json'
APPROVALS = HERE / 'mixed_wallpaper_approvals.json'


def approve(candidate, category):
    upstream = candidate['upstream']
    try:
        data = fetch(upstream, MAX_BYTES)
    except Exception:
        # NASA ~orig files can exceed the size cap; fall back to ~large.
        if '~orig.' not in upstream:
            raise
        upstream = upstream.replace('~orig.', '~large.')
        data = fetch(upstream, MAX_BYTES)
        candidate = {**candidate, 'upstream': upstream}
    width, height = jpeg_size(data)
    if min(width, height) < 1080 or max(width, height) < 1920:
        raise ValueError(f"below wallpaper resolution: {width}x{height}")
    if len(data) > MAX_BYTES or len(data) * 8 / (width * height) < .35:
        raise ValueError('bitrate too low (likely over-compressed)')
    digest = hashlib.sha256(data).hexdigest()
    return {
        'upstream': candidate['upstream'],
        'title': candidate['title'],
        'source': candidate['source'],
        'author': candidate['author'],
        'license': candidate['license'],
        'licenseUrl': candidate['licenseUrl'],
        'category': category,
        'provider': candidate['provider'],
        'work': candidate['work'],
        'id': digest,
        'width': width,
        'height': height,
        'layout': 'pc' if width >= height else 'pe',
        'audience': 'public',
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('provider', nargs='?')
    parser.add_argument('work', nargs='?')
    parser.add_argument('--category')
    parser.add_argument('--list', action='store_true')
    args = parser.parse_args()

    candidates = json.loads(CANDIDATES.read_text()) if CANDIDATES.is_file() else []
    if args.list:
        for c in candidates:
            print(f"{c['provider']}:{c['work']}  [{c.get('category','?')}] {c['title'][:70]}")
        return
    if not (args.provider and args.work and args.category):
        parser.error('provider, work and --category are required')

    candidate = next((c for c in candidates
                      if c['provider'] == args.provider and str(c['work']) == args.work), None)
    if candidate is None:
        raise SystemExit(f'candidate {args.provider}:{args.work} not found; run discover_wallpapers.py first')
    approvals = json.loads(APPROVALS.read_text())
    if any(str(e.get('work')) == args.work and e.get('provider') == args.provider for e in approvals):
        raise SystemExit('already approved')
    entry = approve(candidate, args.category)
    approvals.append(entry)
    APPROVALS.write_text(json.dumps(approvals, ensure_ascii=False, indent=1) + '\n')
    print(f"approved {args.provider}:{args.work} [{args.category}] {entry['width']}x{entry['height']} {entry['title'][:60]}")


if __name__ == '__main__':
    main()
