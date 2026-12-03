#!/usr/bin/env python3
"""Build public/data/apartments.json for Sakeni.

Inputs (read-only, passed as arguments):
  1. the biograpi.ge page data of /ka/sa/apartments (apartment catalogue and floor drawings)
  2. the saved Overpass response (osm_context.json), for the building outline

Only residential rows (property_type = ბინა) are used. Parking and penthouse rows are never written.
Prices are kept only for available apartments. No client data exists in the source.

Usage: python3 -I scripts/build-sakeni-data.py site_sa_apartments.json osm_context.json
"""
import json
import math
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public' / 'data' / 'apartments.json'
SNAPSHOT = {'date': '2026-12-03', 'time': '21:55'}
BUILDING_WAY = 1385786420  # OSM: Vazha-Pshavela Ave 25, building=construction (the podium)
BLOCK = 'SK'
FLOOR_H = 3.3
FLOOR_FIRST = 8
# Penthouse level 36 is at +128.66 (Penthouses / SA EXL); 3.30 m a floor below it.
FLOOR_FIRST_ELEV = round(128.66 - (36 - FLOOR_FIRST) * FLOOR_H, 2)

sys.path.insert(0, str(ROOT / 'scripts'))
from geom import parse_path, parse_points, area, centroid, hull  # noqa: E402

STATUS = {17: 'available', 18: 'reserved', 19: 'sold'}
KIND = {52: ('studio', 0), 10: ('1br', 1), 6: ('2br', 2), 11: ('3br', 3)}
# Plan order on a typical floor (14 apartments). On six floors plans 1 and 2 are one
# apartment, Mokvi; it takes plan slot 1.
ORDER = ['ოტაფი', 'ნიკოსია', 'მიუსერა', 'გაგრიფში', 'ბესლეთი', 'ბზიფი', 'ფსოუ', 'რეპრუა', 'ბავიუ', 'რიწა',
         'ანაკოფია', 'კელასური', 'კრუბერა', 'ანარია']
EXTRA = ['მოქვი']
NAME = {
    'ოტაფი': ('Otapi', 'Отапи'), 'ნიკოსია': ('Nikosia', 'Никосия'), 'მიუსერა': ('Miusera', 'Мюссера'),
    'გაგრიფში': ('Gagripshi', 'Гагрипши'), 'ბესლეთი': ('Besleti', 'Беслети'), 'ბზიფი': ('Bzipi', 'Бзыпи'),
    'ფსოუ': ('Psou', 'Псоу'), 'რეპრუა': ('Reprua', 'Репруа'), 'ბავიუ': ('Baviu', 'Бавиу'), 'რიწა': ('Ritsa', 'Рица'),
    'ანაკოფია': ('Anakopia', 'Анакопия'), 'კელასური': ('Kelasuri', 'Келасури'), 'კრუბერა': ('Krubera', 'Крубера'),
    'ანარია': ('Anaria', 'Анария'), 'მოქვი': ('Mokvi', 'Мокви'),
}
VIEW = {
    'avenue': {'ka': 'ვაჟა-ფშაველას გამზირი', 'en': 'Vazha-Pshavela Ave', 'ru': 'пр. Важа-Пшавела'},
    'yard': {'ka': 'ეზოს მხარე', 'en': 'Yard side', 'ru': 'Сторона двора'},
    'end': {'ka': 'კუთხის ხედი', 'en': 'Corner view', 'ru': 'Угловой вид'},
}
# The floor drawing is an axonometric view with plan edges at 28 deg (the long side) and
# 128 deg (across) in drawing pixels.
AXES = (28.0, 128.0)
# The OSM podium outline's long side runs at a bearing of 82.5 deg, along Vazha-Pshavela Ave
# to the south. The drawing's lower long row (plans 4-9) is taken to face the avenue.
ROT = 7.5
# The tower stands on the avenue side of the podium (Isometry / Isometric-Facade):
# its centre is taken 5.5 m south of the podium centre.
TOWER_OFFSET_M = 5.5


def main():
    site, osm = sys.argv[1], sys.argv[2]
    d = json.load(open(site, encoding='utf-8'))
    cat = d['apartmentCatalogue']
    types = {t['id']: t for t in cat['types']}
    site_apts = {str(a['id']): a for a in cat['apartments'] if a['property_type'] == 'ბინა'}
    if len(site_apts) != 386:
        raise SystemExit(f'expected 386 apartments, got {len(site_apts)}')
    floors = d['pageData']['blocks'][0]['data']['data_bindings'][0]['binding']['data']
    floor_no = {f['id']: int(f['number']) for f in floors if str(f['number']).isdigit()}
    name_of = lambda a: types[a['type_id']]['name'].strip()

    U = (math.cos(math.radians(AXES[0])), math.sin(math.radians(AXES[0])))
    V = (math.cos(math.radians(AXES[1])), math.sin(math.radians(AXES[1])))
    det = U[0] * V[1] - U[1] * V[0]

    def ab(p):
        x, y = p
        return ((x * V[1] - y * V[0]) / det, (U[0] * y - U[1] * x) / det)

    # Each apartment's outline comes from its own floor's drawing (floors with Mokvi differ).
    px = {}
    for f in floors:
        dr = f.get('drawing') or {}
        if not dr.get('svg'):
            continue
        for tag, attrs in re.findall(r'<(path|polygon)\b([^>]*)/?>', dr['svg']):
            u = re.search(r'data-uuid="([^"]+)"', attrs)
            if not u:
                continue
            a = site_apts.get(str((dr['polygons'].get(u.group(1)) or {}).get('resource_id') or ''))
            if not a:
                continue
            pts = parse_path(re.search(r'\sd="([^"]+)"', attrs).group(1)) if tag == 'path' else parse_points(re.search(r'points="([^"]+)"', attrs).group(1))
            px[str(a['id'])] = [ab(p) for p in pts]
    missing = [k for k in site_apts if k not in px]
    if missing:
        raise SystemExit(f'no drawing polygon for {len(missing)} apartments')

    # Numbers run floor by floor from 1 on floor 8; a floor holds 13 or 14 apartments.
    by_floor = {}
    for k, a in site_apts.items():
        by_floor.setdefault(floor_no[a['floor_id']], []).append(k)
    expect = 1
    for fn in sorted(by_floor):
        ks = sorted(by_floor[fn], key=lambda k: int(site_apts[k]['number']))
        nums = [int(site_apts[k]['number']) for k in ks]
        if nums != list(range(expect, expect + len(ks))):
            raise SystemExit(f'floor {fn}: numbers {nums[0]}..{nums[-1]} do not follow {expect}')
        seq = [name_of(site_apts[k]) for k in ks]
        if seq not in (ORDER, EXTRA + ORDER[2:]):
            raise SystemExit(f'floor {fn}: unexpected plan order {seq}')
        expect += len(ks)

    def pos_of(a):
        n = name_of(a)
        return 1 if n == 'მოქვი' else ORDER.index(n) + 1

    first = by_floor[FLOOR_FIRST]
    ratios = sorted(float(site_apts[k]['space']) / abs(area(px[k])) for k in first)
    mpp = math.sqrt(ratios[len(ratios) // 2])
    allp = [(x * mpp, y * mpp) for k in first for x, y in px[k]]
    cu = (min(x for x, _ in allp) + max(x for x, _ in allp)) / 2
    cv = (min(y for _, y in allp) + max(y for _, y in allp)) / 2
    ref = {name_of(site_apts[k]): centroid([(x * mpp - cu, y * mpp - cv) for x, y in px[k]]) for k in first}

    # The drawings for the other floors are not all in the same frame (the Mokvi floors are
    # shifted and scaled). Each floor gets its own scale and shift, fitted on the apartments
    # it shares with floor 8 (plans 3-14).
    fit = {}
    for fn, ks in by_floor.items():
        common = [k for k in ks if name_of(site_apts[k]) in ORDER[2:]]
        rs = sorted(float(site_apts[k]['space']) / abs(area(px[k])) for k in common)
        m = math.sqrt(rs[len(rs) // 2])
        cs = [centroid([(x * m, y * m) for x, y in px[k]]) for k in common]
        rf = [ref[name_of(site_apts[k])] for k in common]
        du = sum(r[0] - c[0] for r, c in zip(rf, cs)) / len(cs)
        dv = sum(r[1] - c[1] for r, c in zip(rf, cs)) / len(cs)
        fit[fn] = (m, du, dv)

    def local(k):
        m, du, dv = fit[floor_no[site_apts[k]['floor_id']]]
        out = []
        for x, y in px[k]:
            q = (round(x * m + du, 2), round(y * m + dv, 2))
            if not out or abs(out[-1][0] - q[0]) + abs(out[-1][1] - q[1]) > 0.05:
                out.append(q)
        if len(out) > 2 and abs(out[0][0] - out[-1][0]) + abs(out[0][1] - out[-1][1]) <= 0.05:
            out.pop()
        if area(out) < 0:
            out.reverse()
        return [list(p) for p in out]

    outline_of = {k: local(k) for k in site_apts}

    els = json.load(open(osm, encoding='utf-8'))['elements']
    w = next(e for e in els if e['type'] == 'way' and e['id'] == BUILDING_WAY)
    # Origin: the area centroid of the podium outline (its vertices are uneven, so their mean is not the middle).
    g = [(p['lat'], p['lon']) for p in w['geometry']][:-1]
    la, lo = sum(a for a, _ in g) / len(g), sum(b for _, b in g) / len(g)
    kx0 = 111320 * math.cos(math.radians(la))
    ring = [((b - lo) * kx0, (a - la) * 110574) for a, b in g]
    A = cx = cy = 0.0
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        cr = x1 * y2 - x2 * y1
        A += cr; cx += (x1 + x2) * cr; cy += (y1 + y2) * cr
    cx /= 3 * A; cy /= 3 * A
    lat0 = la + cy / 110574
    lon0 = lo + cx / kx0
    r = math.radians(ROT)
    centre = [round(TOWER_OFFSET_M * math.sin(r), 2), round(TOWER_OFFSET_M * math.cos(r), 2)]

    def slot(poly, span):
        c = centroid(poly)
        mid = (math.atan2(c[1], c[0]) % math.tau) / math.tau
        return {'from': round((mid - span / 2) % 1, 4), 'to': round((mid + span / 2) % 1, 4)}

    def facing(poly, half):
        # Tower frame: +x east-ish along the avenue, +z toward the avenue (south).
        cx, cz = centroid(poly)
        bx, bz = half
        if abs(cx) > bx - 6:
            side = 'E' if cx > 0 else 'W'
            return side, 'end'
        return ('S', 'avenue') if cz > 0 else ('N', 'yard')

    media = ROOT / 'public' / 'data' / 'media-index.json'
    plans_idx = json.loads(media.read_text(encoding='utf-8')).get('plans', {}) if media.exists() else {}
    shaft = hull([p for k in first for p in outline_of[k]])
    half = (max(x for x, _ in shaft), max(z for _, z in shaft))
    types_out = []
    for name in ORDER + EXTRA:
        reps = [k for k, a in site_apts.items() if name_of(a) == name]
        areas = Counter(site_apts[k]['space'] for k in reps)
        common = areas.most_common(1)[0][0]
        rep = next(k for k in sorted(reps, key=lambda k: int(site_apts[k]['number'])) if site_apts[k]['space'] == common)
        a = site_apts[rep]
        t = types[a['type_id']]
        kind, beds = KIND[t['type_id']]
        rooms = {kk.strip(): float(str(v).strip()) for kk, v in (t.get('extra_attributes') or {}).items() if re.fullmatch(r'[\d.]+', str(v).strip())}
        en, ru = NAME[name]
        side, view = facing(outline_of[rep], half)
        pos = pos_of(a)
        types_out.append({
            'key': f'P-{pos:02d}' if name != 'მოქვი' else 'P-12M', 'type_no': pos, 'plate': 'P', 'block': BLOCK, 'kind': kind, 'bedrooms': beds,
            'name': {'ka': name, 'en': en, 'ru': ru},
            'area_m2': float(common), 'rooms_m2': rooms,
            'orientation': side, 'view': VIEW[view], 'slot': slot(outline_of[rep], 1 / 14), 'outline': outline_of[rep],
            'plan_2d': plans_idx.get(name, {}).get('plan_2d'),
            'plan_3d': plans_idx.get(name, {}).get('plan_3d'),
        })
    tmap = {t['name']['ka']: t for t in types_out}
    apartments = []
    for k, a in sorted(site_apts.items(), key=lambda kv: int(kv[1]['number'])):
        fn = floor_no[a['floor_id']]
        no = int(a['number'])
        tt = tmap[name_of(a)]
        status = STATUS.get(a['status_id'])
        if not status:
            raise SystemExit(f'unknown status {a["status_id"]} on {no}')
        side, _ = facing(outline_of[k], half)
        apt = {
            'id': f'{BLOCK}-{fn:02d}-{no:03d}', 'block': BLOCK, 'floor': fn, 'number': str(no),
            'position': pos_of(a), 'type_key': tt['key'], 'area_m2': float(a['space']),
            'status': status, 'orientation': side, 'slot': slot(outline_of[k], 1 / 14), 'outline': outline_of[k],
            'source': f'biograpi.ge-{SNAPSHOT["date"]}',
        }
        if status == 'available':
            price = float(a['price']) if a.get('price') else None
            if not price:
                raise SystemExit(f'available apartment {no} has no price')
            apt['price_usd'] = round(price)
            ppm = str(a.get('price_per_m2') or '').split('|')[0]
            if ppm:
                apt['price_per_m2_usd'] = round(float(ppm))
        apartments.append(apt)

    top = max(a['floor'] for a in apartments)
    out = {
        'schema_version': 2,
        'meta': {
            'project': 'Sakeni by Biograpi Living',
            'updated': SNAPSHOT['date'],
            'floor_height_m': FLOOR_H,
            'floor_8_elevation_m': FLOOR_FIRST_ELEV,
            'residential_floors': [FLOOR_FIRST, top],
            'notes': [
                f'{len(apartments)} apartments on floors {FLOOR_FIRST}–{top}: 14 on most floors, 13 where plans 1 and 2 are one apartment (Mokvi).',
                f'Status and list price are the biograpi.ge snapshot of {SNAPSHOT["date"]} {SNAPSHOT["time"]} Asia/Tbilisi. Prices are stored only for available apartments.',
                'Parking, offices, commercial space and the penthouse level (36) are not part of this site.',
                'Outlines are the public biograpi.ge floor-drawing polygons, taken out of their axonometric view onto plan axes and turned to the OSM podium outline (way 1385786420). They show where each apartment is, not its surveyed shape. Which long side faces the avenue is inferred, not surveyed.',
            ],
            'site_snapshot': {**SNAPSHOT, 'note': 'Sold and reserved prices are omitted.'},
            'origin': [lat0, lon0], 'rot_deg': ROT, 'metres_per_unit': round(mpp, 5),
            'axonometric_axes_deg': list(AXES),
        },
        'blocks': [
            {'id': BLOCK, 'name': {'ka': 'საკენი', 'en': 'Sakeni', 'ru': 'Сакени'}, 'floors': top, 'residential_floors': [FLOOR_FIRST, top],
             'has_data': True, 'apartments_per_floor': 14, 'shaft': shaft, 'centre': centre},
        ],
        'types': types_out,
        'apartments': apartments,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    print(len(apartments), Counter(a['status'] for a in apartments), 'mpp', round(mpp, 4),
          'plate', round(max(x for x, _ in shaft) - min(x for x, _ in shaft), 1), 'x', round(max(z for _, z in shaft) - min(z for _, z in shaft), 1),
          'floor8', FLOOR_FIRST_ELEV, Counter(t['orientation'] for t in types_out))


if __name__ == '__main__':
    main()
