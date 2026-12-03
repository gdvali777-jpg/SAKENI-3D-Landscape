#!/usr/bin/env python3
"""Turn the Sakeni "10. Marketing, Sale & IT" files into web media under public/.

Usage: python3 -I scripts/prep-sakeni-media.py <folder holding the "10. Marketing, Sale & IT" tree>

Only resized WebP copies and the sales PDFs are written to the repo. Originals stay on
SharePoint. Parking, the Archicad model and the 3D working files are never read.
There is no exterior film and no drone set for Sakeni, so the site has neither.
"""
import difflib
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageChops

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parents[1]
PUB = ROOT / 'public'
SRC = Path(sys.argv[1])
ORDER = ['ოტაფი', 'ნიკოსია', 'მიუსერა', 'გაგრიფში', 'ბესლეთი', 'ბზიფი', 'ფსოუ', 'რეპრუა', 'ბავიუ', 'რიწა',
         'ანაკოფია', 'კელასური', 'კრუბერა', 'ანარია', 'მოქვი']
# Latin names as in Isometry/ (file names) and SALES/APARTMENTS.
SLUG = ['otafi', 'nikosia', 'miusera', 'gagrifshi', 'besleti', 'bzifi', 'fsou', 'reprua', 'baviu', 'ritsa',
        'anakofia', 'kelasuri', 'krubera', 'anaria', 'mokvi']


def flat(im, bg=(255, 255, 255)):
    """RGB on a white background (the plan PNGs and TIFs are transparent)."""
    if im.mode in ('RGBA', 'LA', 'P'):
        im = im.convert('RGBA')
        base = Image.new('RGB', im.size, bg)
        base.paste(im, mask=im.split()[-1])
        return base
    return im.convert('RGB')


def trim(im, pad=24):
    """Crop the white margin around a drawing."""
    diff = ImageChops.difference(im, Image.new('RGB', im.size, (255, 255, 255)))
    box = diff.convert('L').point(lambda v: 255 if v > 12 else 0).getbbox()
    if not box:
        return im
    l, t, r, b = box
    return im.crop((max(0, l - pad), max(0, t - pad), min(im.width, r + pad), min(im.height, b + pad)))


def webp(im, out, max_w, max_h=None, q=80):
    im = flat(im)
    im.thumbnail((max_w, max_h or max_w * 4), Image.LANCZOS)
    out.parent.mkdir(parents=True, exist_ok=True)
    im.save(out, 'WEBP', quality=q, method=6)
    return list(im.size)


def renders():
    out = PUB / 'renders'
    ext = SRC / 'Exterior'
    sizes = {}
    # Hero: render.ge 01, the frontal street view of the whole tower (May 2024).
    im = Image.open(ext / '2024.05.15_Renders by render.ge' / '01.jpg')
    sizes['hero'] = webp(im, out / 'hero.webp', 1600, 2420, 82)
    webp(im, out / 'hero-1280.webp', 1280, 1940, 80)
    webp(im, out / 'hero-thumb.webp', 320, 480, 70)
    shots = (
        ('ext-01', ext / '2024.05.15_Renders by render.ge' / '03.jpg'),
        ('ext-02', ext / '2024.05.15_Renders by render.ge' / '02.jpg'),
        ('ext-03', ext / '2026.03.10_Sakeni_with Logo' / '1.jpg'),
        ('ext-04', ext / '2024.05.15_Renders by render.ge' / '08.jpg'),
        ('ext-05', ext / '2024.05.15_Renders by render.ge' / '07.jpg'),
        ('ext-06', ext / '2024.08.09_Photomontage' / 'Sakeni_Views-6.jpg'),
        ('ext-07', ext / '2025.08.04_Sakeni_Renders' / 'montage_1_final_v2.png'),
        ('ext-08', ext / '2024.11.11_Sakeni_Seasonal' / 'AutumnInSakeni.png'),
    )
    for key, path in shots:
        im = Image.open(path)
        sizes[key] = webp(im, out / f'{key}.webp', 1600, 1600, 80)
        webp(im, out / f'{key}-960.webp', 960, 960, 78)
        webp(im, out / f'{key}-thumb.webp', 360, 360, 70)
    return sizes


def lobby():
    """Residential lobby and hallways (Interior / Lobby_Hallway / 2026.02.04), then the pool and gym."""
    shots = []
    base = SRC / 'Interior' / 'Lobby_Hallway' / '2026.02.04_საცოვრებლების ლობი და დერეფნები'
    files = [(base / f'{i}_{i}.jpg', 'lobby') for i in range(1, 6)] + [(base / f'Hallway_{i}.jpg', 'hallway') for i in (1, 2)]
    files += [(SRC / 'Interior' / 'Pool' / n, 'pool') for n in ('1-1.png', '2-2.png', '3-3.png')]
    files += [(SRC / 'Interior' / 'Gym & Spa' / '2023.04.20' / n, 'gym') for n in ('1-2.png', '2-2.png', '3.png')]
    for i, (path, kind) in enumerate(files):
        w, h = webp(Image.open(path), PUB / 'lobby' / f'{i + 1:02d}.webp', 1600, 2134, 80)
        shots.append({'file': f'lobby/{i + 1:02d}.webp', 'kind': kind, 'w': w, 'h': h})
    return shots


def pdf_image(path):
    with tempfile.TemporaryDirectory() as td:
        subprocess.run(['pdftoppm', '-r', '150', '-png', '-singlefile', str(path), f'{td}/p'], check=True)
        return Image.open(f'{td}/p.png').copy()


def plans():
    """2D plans (Plans/<name>) and 3D plans (Isometry/<latin>.jpg). Mokvi has neither; its 2D plan
    is the apartment sheet in Interior / Appartment Plans / 2024.09.26_Appartments."""
    found = {}
    for ka, en in zip(ORDER, SLUG):
        p2 = next((p for p in (SRC / 'Plans').glob(f'{ka}.*')), None)
        if ka == 'მოქვი':
            p2 = SRC / 'Interior' / 'Appartment Plans' / '2024.09.26_Appartments' / 'საკენი - ბინა 1 - მოქვი.pdf'
        if p2 and p2.exists():
            im = pdf_image(p2) if p2.suffix == '.pdf' else Image.open(p2)
            webp(trim(flat(im)), PUB / 'plans' / '2d' / f'{en}.webp', 1100, 1500, 84)
            found.setdefault(ka, {})['plan_2d'] = f'plans/2d/{en}.webp'
        p3 = SRC / 'Isometry' / f'{en}.jpg'
        if p3.exists():
            webp(trim(flat(Image.open(p3))), PUB / 'plans' / '3d' / f'{en}.webp', 1400, 1400, 80)
            found.setdefault(ka, {})['plan_3d'] = f'plans/3d/{en}.webp'
    full = SRC / 'Plans' / '1_1_სრული-სართული.jpg'
    if full.exists():
        webp(trim(flat(Image.open(full))), PUB / 'plans' / '2d' / 'full-floor.webp', 1800, 1800, 84)
    return found


def sales_pdfs(apartments):
    """SALES/FLOORS: one PDF per floor. SALES/APARTMENTS/FLOOR n/"N-NAME.pdf": N is the site number."""
    floors, units = {}, {}
    dest = PUB / 'plans' / 'sales'
    dest.mkdir(parents=True, exist_ok=True)
    for p in (SRC / 'SALES' / 'FLOORS').glob('FLOOR *.pdf'):
        n = int(re.search(r'FLOOR (\d+)', p.name).group(1))
        shutil.copyfile(p, dest / f'floor-{n:02d}.pdf')
        floors[str(n)] = f'plans/sales/floor-{n:02d}.pdf'
    for p in (SRC / 'SALES' / 'APARTMENTS').glob('FLOOR */*.pdf'):
        no = int(re.match(r'(\d+)-', p.name).group(1))
        shutil.copyfile(p, dest / f'unit-{no:03d}.pdf')
        units[str(no)] = f'plans/sales/unit-{no:03d}.pdf'
    by_block = {}
    for a in apartments:
        b = by_block.setdefault(a['block'], {'floors': {}, 'units': {}})
        if str(a['floor']) in floors:
            b['floors'][str(a['floor'])] = floors[str(a['floor'])]
        if a['number'] in units:
            b['units'][a['number']] = units[a['number']]
    (PUB / 'data' / 'plan-pdfs.json').write_text(json.dumps(by_block, ensure_ascii=False), encoding='utf-8')
    return {'floors': len(floors), 'units': len(units)}


def interiors():
    """Renovation / V1_Bright Design_Halo and V2_Dark Design_Eclipse: the two finish options,
    shown for every apartment kind (they are not tied to a plan)."""
    files = []
    for folder in ('V1_Bright Design_Halo', 'V2_Dark Design_Eclipse'):
        ps = sorted([p for p in (SRC / 'Renovation' / folder).iterdir() if p.suffix.lower() in ('.jpg', '.png')], key=lambda p: int(re.sub(r'\D', '', p.stem) or 0))
        files += ps
    rel = []
    for i, p in enumerate(files):
        r = f'interiors/finish-{i + 1:02d}.webp'
        webp(Image.open(p), PUB / r, 1600, 1600, 78)
        rel.append(r)
    index = {kind: rel for kind in ('studio', '1br', '2br', '3br')}
    (PUB / 'data' / 'interiors.json').write_text(json.dumps({'SK': index}, ensure_ascii=False), encoding='utf-8')
    return {'finish': len(rel)}


def main():
    apts = json.loads((PUB / 'data' / 'apartments.json').read_text(encoding='utf-8'))['apartments']
    (PUB / 'data' / 'drone-views.json').write_text('{}', encoding='utf-8')
    report = {'renders': renders(), 'lobby': lobby(), 'plans': plans(), 'sales': sales_pdfs(apts), 'interiors': interiors()}
    (PUB / 'data' / 'media-index.json').write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps({k: (len(v) if isinstance(v, (dict, list)) else v) for k, v in report.items()}))


if __name__ == '__main__':
    main()
