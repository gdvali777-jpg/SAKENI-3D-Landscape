import { readFileSync } from 'node:fs';

function pairs(flat) {
  const pts = [];
  for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  return pts;
}

function inside(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

function crosses(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
  const o1 = o(a, b, c);
  const o2 = o(a, b, d);
  const o3 = o(c, d, a);
  const o4 = o(c, d, b);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

export function walkBuildingHits(ctx = JSON.parse(readFileSync(new URL('../../public/data/context.json', import.meta.url), 'utf8'))) {
  const lines = ctx.walk || [];
  const hits = [];
  ctx.buildings.forEach((building, index) => {
    let ring = pairs(building.p);
    if (ring.length >= 2 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring = ring.slice(0, -1);
    if (ring.length < 3) return;
    for (const line of lines) {
      const pts = pairs(line);
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const x = a[0] + (b[0] - a[0]) * t;
          const z = a[1] + (b[1] - a[1]) * t;
          if (inside(x, z, ring)) {
            hits.push(index);
            return;
          }
        }
        for (let e = 0; e < ring.length; e++) {
          if (crosses(a, b, ring[e], ring[(e + 1) % ring.length])) {
            hits.push(index);
            return;
          }
        }
      }
    }
  });
  return hits;
}
