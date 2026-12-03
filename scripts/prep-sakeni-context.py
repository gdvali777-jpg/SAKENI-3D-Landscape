#!/usr/bin/env python3
"""Build public/data/context.json for Sakeni from a saved Overpass response.

Usage: python3 -I scripts/prep-sakeni-context.py osm_context.json

The Overpass query is the one in docs/MASTER-PLAN.md (720 m around the building).
Origin is the centroid of the Sakeni podium outline, OSM way 1385786420, Vazha-Pshavela
Ave 25. Run build-sakeni-data.py first: the tower comes from its floor plate.
"""
import hashlib
import json
import math
import sys
from pathlib import Path

from shapely.geometry import Polygon

ROOT = Path(__file__).resolve().parents[1]
CTX = ROOT / 'public' / 'data' / 'context.json'
APTS = ROOT / 'public' / 'data' / 'apartments.json'
PLOT_WAY = 1385786420
R = 720


def main():
    d = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    els = d['elements']
    ts = d['osm3s']['timestamp_osm_base']
    doc = json.loads(APTS.read_text(encoding='utf-8'))
    LAT0, LON0 = doc['meta']['origin']
    TOWER_ROT = doc['meta']['rot_deg']
    kx = 111320 * math.cos(math.radians(LAT0))
    ky = 110574

    def xy(n):
        return ((n['lon'] - LON0) * kx, (n['lat'] - LAT0) * ky)

    def pts(w):
        return [xy(g) for g in w.get('geometry') or [] if g]

    def rnd(p):
        return [v for a in p for v in (round(a[0], 1), round(-a[1], 1))]

    def ccw_scene(flat):
        p = list(zip(flat[0::2], flat[1::2]))
        a = sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))
        if a < 0:
            p.reverse()
            return [v for x, z in p for v in (x, z)]
        return flat

    def hsh(i):
        return int(hashlib.md5(str(i).encode()).hexdigest()[:6], 16) / 0xffffff

    def height(t, i):
        try:
            if 'height' in t:
                return float(str(t['height']).split()[0].replace(',', '.'))
        except ValueError:
            pass
        try:
            if 'building:levels' in t:
                return float(t['building:levels']) * 3.2 + 1
        except ValueError:
            pass
        base = {'detached': 2, 'house': 2, 'garage': 1, 'garages': 1, 'shed': 1, 'kiosk': 1,
                'apartments': 5, 'industrial': 2, 'school': 3, 'retail': 2, 'commercial': 3,
                'hotel': 4, 'construction': 3, 'ruins': 1}.get(t.get('building', 'yes'), 2.5)
        return round(base * 3.1 * (0.85 + 0.3 * hsh(i)) + 1, 1)

    plot = next(e for e in els if e['type'] == 'way' and e['id'] == PLOT_WAY)
    plot_xy = pts(plot)[:-1]
    plot_scene = [[round(x, 2), round(-y, 2)] for x, y in plot_xy]
    plot_shape = Polygon(plot_xy).buffer(1.0)


    def podium_scene():
        # Floors -1 to 7 (commercial, parking, offices) fill the OSM podium outline.
        return [list(p) for p in plot_scene]

    out = {
        'meta': {
            'source': '© OpenStreetMap contributors (ODbL)',
            'osm_timestamp': ts,
            'origin': [LAT0, LON0],
            'radius_m': R,
            'note': 'Surroundings are © OpenStreetMap contributors (ODbL). Heights come from OSM height or building:levels where present, otherwise from the building type (illustrative). The site is the Sakeni podium outline on Vazha-Pshavela Ave, OSM way 1385786420.',
        },
        'buildings': [], 'roads': {}, 'green': [], 'water': [], 'rail': [], 'trees': [], 'pitches': [],
        'site': {
            'boundary': [[round(x, 2), round(-y, 2)] for x, y in list(Polygon(plot_xy).buffer(4.0, join_style=2).exterior.coords)[:-1]],
            'podium': podium_scene(),
            'note': 'Site pad is the OSM building outline (way 1385786420) plus 4 m. The podium (floors -1 to 7: commercial, parking and offices) is drawn on the same outline.',
        },
        'towers': [{'id': b['id'], 'shape': 'poly', 'x': b['centre'][0], 'z': b['centre'][1], 'rot': TOWER_ROT, 'poly': b['shaft'],
                    'top': b['residential_floors'][1]} for b in doc['blocks']],
        'walk': [],
    }
    roadw = {'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary',
             'tertiary_link', 'residential', 'unclassified', 'living_street', 'service', 'pedestrian',
             'footway', 'path', 'steps', 'track', 'construction'}
    skipped = 0
    for e in els:
        if e['type'] != 'way':
            continue
        t = e.get('tags', {})
        p = pts(e)
        if len(p) < 2:
            continue
        cx = sum(a for a, _ in p) / len(p); cy = sum(b for _, b in p) / len(p)
        if math.hypot(cx, cy) > R:
            continue
        if 'building' in t and len(p) >= 4:
            if t.get('building') == 'roof':
                continue
            ring = p[:-1] if p[0] == p[-1] else p
            try:
                shape = Polygon(ring)
                shape = shape if shape.is_valid else shape.buffer(0)
                if shape.intersection(plot_shape).area > 0.3 * shape.area:
                    skipped += 1
                    continue
            except Exception:
                pass
            out['buildings'].append({'h': height(t, e['id']), 'p': ccw_scene(rnd(ring))})
        elif 'highway' in t and t['highway'] in roadw:
            out['roads'].setdefault(t['highway'], []).append(rnd(p))
        elif t.get('leisure') in ('park', 'garden', 'playground') or t.get('landuse') in ('grass', 'forest', 'recreation_ground', 'meadow', 'village_green') or t.get('natural') in ('wood', 'scrub', 'grassland'):
            if len(p) >= 4:
                out['green'].append(rnd(p[:-1] if p[0] == p[-1] else p))
        elif t.get('leisure') in ('pitch', 'sports_centre', 'stadium', 'track') and len(p) >= 4:
            out['pitches'].append(rnd(p[:-1] if p[0] == p[-1] else p))
        elif t.get('natural') == 'water' or t.get('waterway'):
            out['water'].append(rnd(p))
        elif t.get('railway') in ('subway', 'rail', 'tram') and t.get('tunnel') != 'yes':
            out['rail'].append(rnd(p))
    for e in els:
        if e['type'] == 'node' and e.get('tags', {}).get('natural') == 'tree':
            x, y = xy(e)
            if math.hypot(x, y) < R and not plot_shape.contains(Polygon([(x - .1, y - .1), (x + .1, y - .1), (x + .1, y + .1)])):
                out['trees'].append([round(x, 1), round(-y, 1)])
    CTX.write_text(json.dumps(out, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    print('buildings', len(out['buildings']), 'on plot skipped', skipped, 'roads', {k: len(v) for k, v in out['roads'].items()},
          'green', len(out['green']), 'trees', len(out['trees']), 'bytes', CTX.stat().st_size)


if __name__ == '__main__':
    main()
