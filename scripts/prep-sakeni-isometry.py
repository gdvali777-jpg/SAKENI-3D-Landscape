#!/usr/bin/env python3
"""Facade drawing for the isometry view, from the public biograpi.ge block page.

Usage: python3 -I scripts/prep-sakeni-isometry.py site_sa_apartments.json site_block_facade.webp

The block drawing on /ka/sa/apartments has one shape per floor (8–35) over the block picture.
Floor numbers are the site's own. Shapes keep the drawing's own viewBox, so they sit on the picture.
"""
import json
import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PUB = ROOT / 'public'


def main():
    doc = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    binding = doc['pageData']['blocks'][0]['data']['data_bindings']
    floors = {str(f['id']): int(f['number']) for f in binding[0]['binding']['data'] if str(f['number']).isdigit() and 8 <= int(f['number']) <= 35}
    block = binding[1]['binding']['data'][0]
    svg = block['drawing']['svg']
    polys = block['drawing']['polygons']
    vb = [float(v) for v in re.search(r'viewBox="([^"]+)"', svg).group(1).split()]
    out = []
    for tag, attrs in re.findall(r'<(path|polygon)\b([^>]*)/?>', svg):
        u = re.search(r'data-uuid="([^"]+)"', attrs)
        if not u or u.group(1) not in polys:
            continue
        floor = floors.get(str(polys[u.group(1)].get('resource_id')))
        if floor is None:
            continue
        if tag == 'path':
            d = re.search(r'\sd="([^"]+)"', attrs).group(1)
        else:
            pts = re.search(r'points="([^"]+)"', attrs).group(1).split()
            d = 'M' + 'L'.join(f'{pts[i]},{pts[i + 1]}' for i in range(0, len(pts), 2)) + 'Z'
        out.append({'block': 'SK', 'floor': floor, 'd': d})
    out.sort(key=lambda f: -f['floor'])
    im = Image.open(sys.argv[2]).convert('RGB')
    im.thumbnail((1600, 1700), Image.LANCZOS)
    w, h = im.size
    im.save(PUB / 'renders' / 'sakeni-facade.webp', 'WEBP', quality=82, method=6)
    data = {'image': 'renders/sakeni-facade.webp', 'w': w, 'h': h, 'viewBox': vb, 'floors': out, 'roofs': [], 'badges': [],
            'source': 'biograpi.ge /ka/sa/apartments block drawing'}
    (PUB / 'data' / 'isometry-floors.json').write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
    print(len(out), 'floors', sorted(f['floor'] for f in out), (w, h), vb)


if __name__ == '__main__':
    main()
