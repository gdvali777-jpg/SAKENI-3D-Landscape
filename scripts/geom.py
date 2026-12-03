"""SVG path parsing and small polygon helpers shared by the data scripts."""
import re


def num(s):
    s = (s or '').replace(' ', '').replace(' ', '').replace(',', '.')
    return float(s) if s else None


def tokens(d):
    return re.findall(r'[MmLlHhVvCcSsZz]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?', d)


def parse_path(d, samples=4):
    parts = tokens(d)
    i = 0
    cx = cy = sx = sy = 0.0
    cmd = None
    pts = []
    last_c = None

    def n():
        nonlocal i
        v = float(parts[i]); i += 1
        return v

    def add(x, y):
        if not pts or abs(pts[-1][0] - x) > 1e-6 or abs(pts[-1][1] - y) > 1e-6:
            pts.append((x, y))

    def bez(p0, p1, p2, p3):
        for s in range(1, samples + 1):
            t = s / samples; u = 1 - t
            add(u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0],
                u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1])

    while i < len(parts):
        if re.match(r'[A-Za-z]', parts[i]):
            cmd = parts[i]; i += 1
        rel = cmd.islower()
        c = cmd.upper()
        if c == 'M':
            x, y = n(), n()
            if rel: x += cx; y += cy
            cx, cy = sx, sy = x, y
            add(cx, cy)
            cmd = 'l' if rel else 'L'
            continue
        if c == 'L':
            x, y = n(), n()
            if rel: x += cx; y += cy
            cx, cy = x, y; add(cx, cy)
        elif c == 'H':
            x = n(); cx = cx + x if rel else x; add(cx, cy)
        elif c == 'V':
            y = n(); cy = cy + y if rel else y; add(cx, cy)
        elif c == 'C':
            x1, y1, x2, y2, x, y = n(), n(), n(), n(), n(), n()
            if rel: x1 += cx; y1 += cy; x2 += cx; y2 += cy; x += cx; y += cy
            bez((cx, cy), (x1, y1), (x2, y2), (x, y)); last_c = (x2, y2); cx, cy = x, y
        elif c == 'S':
            x2, y2, x, y = n(), n(), n(), n()
            if rel: x2 += cx; y2 += cy; x += cx; y += cy
            x1, y1 = (2 * cx - last_c[0], 2 * cy - last_c[1]) if last_c else (cx, cy)
            bez((cx, cy), (x1, y1), (x2, y2), (x, y)); last_c = (x2, y2); cx, cy = x, y
        elif c == 'Z':
            cx, cy = sx, sy; add(cx, cy)
        else:
            raise SystemExit(f'unsupported path command {cmd}')
        if c not in ('C', 'S'):
            last_c = None
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    return pts


def parse_points(s):
    v = [float(x) for x in re.findall(r'[-+]?(?:\d*\.\d+|\d+)', s)]
    return list(zip(v[0::2], v[1::2]))


def area(p):
    return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p))) / 2


def centroid(p):
    a = area(p)
    if abs(a) < 1e-9:
        return (sum(x for x, _ in p) / len(p), sum(y for _, y in p) / len(p))
    cx = cy = 0.0
    for i in range(len(p)):
        x, y = p[i]; x2, y2 = p[(i + 1) % len(p)]
        c = x * y2 - x2 * y
        cx += (x + x2) * c; cy += (y + y2) * c
    return (cx / (6 * a), cy / (6 * a))


def hull(points):
    pts = sorted(set((round(x, 3), round(y, 3)) for x, y in points))

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]
