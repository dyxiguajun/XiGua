"""Refresh a reviewed Cleveland Museum of Art catalogue into an atomic NAS cache.

Usage: python3 deploy/sync_art_wallpapers.py /path/to/wallpaper-library
Each configured artwork/image pair is curated. A changed image or public-domain
status requires review. Existing catalogue stays available if refresh fails.
"""
import argparse
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import struct
import subprocess
import tempfile
from datetime import datetime, timezone

MAX_BYTES = 6 * 1024 * 1024


def fetch(url, limit):
    # --retry-all-errors covers transient 429s from upload.wikimedia.org.
    return subprocess.check_output(['curl', '--fail', '--silent', '--show-error',
        '--proto', '=https', '--max-time', '45', '--retry', '4', '--retry-all-errors',
        '--retry-delay', '3', '--max-filesize', str(limit), url])


def jpeg_size(data):
    if data[:2] != b'\xff\xd8':
        raise ValueError('Expected JPEG')
    cursor = 2
    while cursor + 9 < len(data):
        marker = data[cursor:cursor + 2]
        if marker in (b'\xff\xc0', b'\xff\xc1', b'\xff\xc2'):
            h, w = struct.unpack('>HH', data[cursor+5:cursor+9])
            return w, h
        if marker[0] != 255 or marker[1] == 218:
            break
        cursor += 2 + int.from_bytes(data[cursor+2:cursor+4], 'big')
    raise ValueError('Missing JPEG dimensions')


def atomic_write(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(data)
        tmp = Path(f.name)
    tmp.chmod(0o644)
    tmp.replace(path)


def sync(entry, directory):
    work_id, expected = entry['work'], entry['sha256']
    api = f'https://openaccess-api.clevelandart.org/api/artworks/{work_id}'
    art = json.loads(fetch(api, 200000))['data']
    origin = art['images']['print']['url']
    if (art['share_license_status'] != 'CC0' or art['id'] != work_id or
            origin != entry['image'] or not origin.startswith('https://openaccess-cdn.clevelandart.org/')):
        raise ValueError(f'Approval changed for {work_id}')
    path = directory / (expected + '.jpg')
    data = path.read_bytes() if path.exists() else fetch(origin, MAX_BYTES)
    digest = hashlib.sha256(data).hexdigest()
    w, h = jpeg_size(data)
    if digest != expected or min(w,h)<1080 or max(w,h)<1920 or not .35 <= len(data)*8/(w*h) or len(data)>MAX_BYTES:
        raise ValueError(f'Quality or digest mismatch for {work_id}')
    if not path.exists():
        atomic_write(path, data)
    return dict(id=digest, layout='pc' if w>=h else 'pe', width=w,height=h, title=entry['title'],
        author=art['creators'][0]['description'],source=f"https://www.clevelandart.org/art/{art['accession_number']}",upstream=origin,
        license='CC0 · Cleveland Museum of Art',licenseUrl='https://creativecommons.org/publicdomain/zero/1.0/',audience='public')


def sync_mixed(entry, directory):
    from urllib.parse import urlsplit
    from urllib.parse import urlencode
    if entry['provider'] == 'Cleveland':
        api = f"https://openaccess-api.clevelandart.org/api/artworks/{entry['work']}"
        data = json.loads(fetch(api, 200000))['data']
        if data['share_license_status'] != 'CC0' or data['images']['print']['url'] != entry['upstream']:
            raise ValueError(f"Approval changed: {entry['work']}")
    elif entry['provider'] == 'Wikimedia':
        args = dict(action='query', pageids=entry['work'], prop='imageinfo', iiprop='extmetadata',
                    iiextmetadatafilter='LicenseShortName', format='json', formatversion=2)
        info = json.loads(fetch('https://commons.wikimedia.org/w/api.php?' + urlencode(args), 120000))
        meta = info['query']['pages'][0]['imageinfo'][0]['extmetadata']
        if meta['LicenseShortName']['value'] != entry['license'] or urlsplit(entry['upstream']).hostname != 'upload.wikimedia.org':
            raise ValueError(f"Approval changed: {entry['work']}")
    elif entry['provider'] == 'Met':
        # Met Open Access: per-object isPublicDomain flag; v1 object endpoint.
        obj = json.loads(fetch(f"https://collectionapi.metmuseum.org/public/collection/v1/objects/{entry['work']}", 200000))
        if (obj.get('isPublicDomain') is not True or obj.get('objectID') != entry['work']
                or obj.get('primaryImage') != entry['upstream']
                or urlsplit(entry['upstream']).hostname != 'images.metmuseum.org'):
            raise ValueError(f"Approval changed: {entry['work']}")
    elif entry['provider'] == 'NASA':
        # NASA media usage guidelines: public domain unless noted. The asset
        # endpoint must still list the approved file under images-assets.nasa.gov.
        asset = json.loads(fetch(f"https://images-api.nasa.gov/asset/{entry['work']}", 200000))
        files = [f.get('href', '').replace('http://images-assets.nasa.gov/', 'https://images-assets.nasa.gov/')
                 for f in asset.get('collection', {}).get('items', [])]
        if entry['upstream'] not in files or urlsplit(entry['upstream']).hostname != 'images-assets.nasa.gov':
            raise ValueError(f"Approval changed: {entry['work']}")
    else:
        raise ValueError('Unknown catalogue provider')
    path = directory / (entry['id'] + '.jpg')
    data = path.read_bytes() if path.exists() else fetch(entry['upstream'], MAX_BYTES)
    width, height = jpeg_size(data)
    if (hashlib.sha256(data).hexdigest() != entry['id'] or (width, height) != (entry['width'], entry['height'])
            or min(width,height)<1080 or max(width,height)<1920 or len(data)>MAX_BYTES or len(data)*8/(width*height)<.35):
        raise ValueError('Mixed artwork failed validation')
    if not path.exists():
        atomic_write(path, data)
    return entry


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    directory=parser.parse_args().directory
    directory.mkdir(parents=True,exist_ok=True)
    entries=json.loads(Path(__file__).with_name('art_wallpaper_approvals.json').read_text())
    with ThreadPoolExecutor(max_workers=3) as pool:
        items=list(pool.map(lambda entry: sync(entry,directory),entries))
    for item in items:
        item.update(category='东方版画', provider='Cleveland')
    mixed = json.loads(Path(__file__).with_name('mixed_wallpaper_approvals.json').read_text())
    with ThreadPoolExecutor(max_workers=2) as pool:
        items.extend(pool.map(lambda entry: sync_mixed(entry, directory), mixed))
    atomic_write(directory/'catalogue.json', json.dumps(dict(updatedAt=datetime.now(timezone.utc).isoformat(),items=items),ensure_ascii=False).encode())
    print(f'{len(items)} approved artworks synchronized')
