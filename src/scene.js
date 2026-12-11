import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GroundedSkybox } from 'three/examples/jsm/objects/GroundedSkybox.js';
import { floorFreeShare, floorBandArcs, FLOOR_BAND_GREEN_HEX, FLOOR_BAND_RED_HEX, FLOOR_BAND_ALPHA } from './floor-match.js';
import { PROJECT, floorElevation, floorTop } from './project.config.js';

export const FLOOR_H = PROJECT.geometry.floorToFloorM;
export const FLOORS = PROJECT.geometry.aboveGround;
export const PODIUM_H = PROJECT.geometry.podiumTopM;
const RES_FROM = PROJECT.geometry.residentialFrom;
const RES_TO = PROJECT.geometry.residentialTo;
const SHAFT_TOP = floorTop(RES_TO);
const TOP_Y = PROJECT.geometry.structuralHeightM;

function towerOutline(T) {
  if (T.shape === 'poly' && T.poly?.length >= 3) return T.poly;
  if (T.shape === 'ellipse') return ellipsePts(T.a, T.b);
  return rrectPts(T.w, T.d, 13);
}
function towerRadius(T) {
  if (T.shape === 'ellipse') return Math.max(T.a, T.b);
  if (T.shape === 'poly' && T.poly?.length) return Math.max(...T.poly.map(([x, z]) => Math.hypot(x, z)));
  return Math.hypot(T.w || 0, T.d || 0) / 2;
}

const C = {
  terracotta: 0xb06e4b, terracottaDark: 0x8e5236, cream: 0xebe3d2, fiber: 0xe7dfd0,
  glass: 0x30343a, ground: 0xe4e0d3, site: 0xd9d6c4, grass: 0xc3d5ad, road: 0xa7a49c, foot: 0xd2cdbf,
  primary: 0xd9714f, secondary: 0xcf9b42, navy: 0x1a1120,
};
export const STATUS_COLOR = { available: 0x2f7d4a, reserved: 0xe2a54b, queue: 0x4f6fa8, sold: 0xb5524a, nfs: 0x9a9a9a, unknown: 0x9a9a9a };

const rand = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const statusMaps = {};
function statusMap(status, hex) {
  const key = `${status}:${hex}`;
  if (statusMaps[key]) return statusMaps[key];
  const tex = canvasTex(64, 64, (g) => {
    g.fillStyle = `#${hex.toString(16).padStart(6, '0')}`;
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = 'rgba(28,19,34,.82)';
    g.fillStyle = 'rgba(28,19,34,.88)';
    g.lineWidth = 3;
    if (status === 'reserved') { for (let y = 6; y < 64; y += 10) { g.beginPath(); g.moveTo(0, y); g.lineTo(64, y); g.stroke(); } }
    else if (status === 'queue') { for (let i = -64; i < 64; i += 10) { g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke(); } }
    else if (status === 'sold') { g.lineWidth = 5; g.beginPath(); g.moveTo(14, 14); g.lineTo(50, 50); g.moveTo(50, 14); g.lineTo(14, 50); g.stroke(); }
    else if (status === 'nfs') { g.setLineDash([4, 5]); g.strokeRect(10, 10, 44, 44); }
    else { g.beginPath(); g.arc(32, 32, 9, 0, Math.PI * 2); g.fill(); }
  });
  tex.repeat.set(3, 2);
  statusMaps[key] = tex;
  return tex;
}

// 8×8 grid of window cells. Not applied: surrounding buildings are plain massing.
// Call it again from the neighbourhood material to put the windows back.
function windowTextures() {
  const lit = []; for (let i = 0; i < 64; i++) lit.push(rand() < 0.38);
  const day = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = '#b9bcc0'; g.fillRect(i * 32 + 9, j * 32 + 8, 14, 15); }
  });
  const night = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (lit[i * 8 + j]) { g.fillStyle = rand() < 0.7 ? '#ffd29a' : '#fff1d6'; g.fillRect(i * 32 + 9, j * 32 + 8, 14, 15); }
  });
  return { day, night };
}

// Tower facade: terracotta fins + cream slab edge + dark glazing. 16 bays × 8 floors per tile.
function facadeTextures() {
  const BW = 32, FH = 64, NB = 16, NF = 8;
  const lit = []; for (let i = 0; i < NB * NF; i++) lit.push(rand() < 0.45);
  const day = canvasTex(BW * NB, FH * NF, (g) => {
    for (let f = 0; f < NF; f++) for (let b = 0; b < NB; b++) {
      const x = b * BW, y = f * FH;
      g.fillStyle = '#2f3237'; g.fillRect(x, y, BW, FH);                // glazing
      g.fillStyle = '#4a4f57'; g.fillRect(x + 3, y + 8, BW - 18, FH - 26); // reflection hint
      g.fillStyle = '#b56f4a'; g.fillRect(x + BW - 11, y, 11, FH);       // vertical terracotta fin
      g.fillStyle = '#a7623f'; g.fillRect(x, y + FH - 22, BW, 14);       // terracotta balustrade
      g.fillStyle = '#ece4d3'; g.fillRect(x, y + FH - 8, BW, 8);         // fibre-cement slab edge
    }
  });
  const night = canvasTex(BW * NB, FH * NF, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, BW * NB, FH * NF);
    for (let f = 0; f < NF; f++) for (let b = 0; b < NB; b++) if (lit[f * NB + b]) {
      g.fillStyle = rand() < 0.6 ? '#ffcf8f' : '#ffe6bf'; g.fillRect(b * BW, f * FH + 2, BW - 11, FH - 24);
    }
  });
  return { day, night };
}

function archTexture() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#efe9dc'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#3a3936';
    g.beginPath(); g.moveTo(30, h); g.lineTo(30, 52); g.arc(128, 52, 98, Math.PI, 0); g.lineTo(226, h); g.closePath(); g.fill();
    g.fillStyle = '#5b5751'; g.fillRect(40, 70, 176, 4);
  });
}

// Sakeni podium (floors -1 to 5): terracotta and ochre vertical panels with dark glass between,
// as on the renders. One tile is 6 m wide and one storey (4.7 m) high.
function panelTexture() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#2f2d2b'; g.fillRect(0, 0, w, h);
    const cols = ['#c9874f', '#b4643f', '#d9a35a', '#a85a3a', '#cf9b62', '#e2c08a'];
    for (let i = 0; i < 8; i++) { g.fillStyle = cols[(i * 5) % cols.length]; g.fillRect(i * 32 + 4, 0, 14, h); }
    g.fillStyle = '#e8e0cf'; g.fillRect(0, h - 10, w, 10);
  });
}

// outline helpers (local x/z)
function ellipsePts(a, b, n = 96) { const p = []; for (let i = 0; i < n; i++) { const t = -i / n * Math.PI * 2; p.push([a * Math.cos(t), -b * Math.sin(t)]); } return p; }
function rrectPts(w, d, r, n = 12) {
  const p = []; const hw = w / 2 - r, hd = d / 2 - r;
  const corners = [[hw, -hd, 0], [-hw, -hd, Math.PI / 2], [-hw, hd, Math.PI], [hw, hd, Math.PI * 1.5]];
  for (const [cx, cz, a0] of corners) for (let i = 0; i <= n; i++) { const a = a0 + i / n * Math.PI / 2; p.push([cx + r * Math.cos(a), cz - r * Math.sin(a)]); }
  return p;
}
function offsetPts(pts, d) { // offset a convex-ish closed outline outward by d
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.map(([x, z]) => { const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1; return [x + dx / l * d, z + dz / l * d]; });
}
function shapeFrom(pts) { return new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))); }
function flatShapeGeo(pts, y) { const g = new THREE.ShapeGeometry(shapeFrom(pts)); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); return g; }
function extrudeY(pts, y0, h, opts = {}) { const g = new THREE.ExtrudeGeometry(shapeFrom(pts), { depth: h, bevelEnabled: false, ...opts }); g.rotateX(-Math.PI / 2); g.translate(0, y0, 0); return g; }

// vertical strip around an outline with u = metres/uScale, v = metres/vScale
function stripGeo(pts, y0, y1, uScale, vScale, closed = true) {
  const pos = [], uv = [], idx = []; let acc = 0; const n = pts.length;
  const segments = closed ? n : Math.max(0, n - 1);
  for (let i = 0; i <= segments; i++) {
    const p = closed ? pts[i % n] : pts[i];
    if (i > 0) { const q = closed ? pts[(i - 1) % n] : pts[i - 1]; acc += Math.hypot(p[0] - q[0], p[1] - q[1]); }
    pos.push(p[0], y0, p[1], p[0], y1, p[1]); uv.push(acc / uScale, y0 / vScale, acc / uScale, y1 / vScale);
    if (i < segments) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // ensure outward normals
  const nrm = g.attributes.normal; const c = pts.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
  if ((pts[0][0] - c[0]) * nrm.getX(0) + (pts[0][1] - c[1]) * nrm.getZ(0) < 0) { g.setIndex(idx.map((v, i) => idx[i - (i % 3) + (2 - (i % 3))])); g.computeVertexNormals(); }
  return g;
}

function mergeGeos(geos) {
  // minimal merge for non-indexed / indexed geometries with position, normal, (uv), (color)
  let total = 0; const parts = geos.map((g) => { const ng = g.index ? g.toNonIndexed() : g; total += ng.attributes.position.count; return ng; });
  const hasUv = parts.every((g) => g.attributes.uv), hasCol = parts.every((g) => g.attributes.color);
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = hasUv ? new Float32Array(total * 2) : null, col = hasCol ? new Float32Array(total * 3) : null;
  let o = 0; for (const g of parts) {
    if (!g.attributes.normal) g.computeVertexNormals();
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    if (uv) uv.set(g.attributes.uv.array, o * 2); if (col) col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count;
  }
  const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (uv) m.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); if (col) m.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return m;
}

function pairs(flat) { const p = []; for (let i = 0; i < flat.length; i += 2) p.push([flat[i], flat[i + 1]]); return p; }
function signedArea(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; }
function pointIn(pt, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > pt[1]) !== (zj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - zi) / (zj - zi) + xi) c = !c; } return c; }

async function buildNeighbourhood(ctx, yieldFn) {
  const wallPos = [], wallUv = [], wallCol = [], roofPos = [], roofCol = [];
  // One soft cream for every surrounding building. No window grid.
  const col = new THREE.Color(0xe4e0d6);
  let tris = 0;
  let bi = 0;
  for (const b of ctx.buildings) {
    if (++bi % 250 === 0) await yieldFn();
    let p = pairs(b.p); if (p.length < 3) continue;
    const A = signedArea(p); const h = b.h;
    let acc = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], c = p[(i + 1) % p.length]; const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const u0 = acc / 3.6 / 8, u1 = (acc + L) / 3.6 / 8, v1 = h / 3.2 / 8; acc += L;
      const q = A > 0 ? [[a, 0, u0, 0], [c, h, u1, v1], [c, 0, u1, 0], [a, 0, u0, 0], [a, h, u0, v1], [c, h, u1, v1]]
                      : [[a, 0, u0, 0], [c, 0, u1, 0], [c, h, u1, v1], [a, 0, u0, 0], [c, h, u1, v1], [a, h, u0, v1]];
      for (const [pt, y, u, v] of q) { wallPos.push(pt[0], y, pt[1]); wallUv.push(u, v); wallCol.push(col.r, col.g, col.b); }
    }
    const tr = THREE.ShapeUtils.triangulateShape(p.map(([x, z]) => new THREE.Vector2(x, z)), []);
    const rc = col;
    for (const [i0, i1, i2] of tr) {
      const ord = A > 0 ? [i0, i1, i2] : [i0, i2, i1];
      for (const k of ord) { roofPos.push(p[k][0], h, p[k][1]); roofCol.push(rc.r, rc.g, rc.b); }
    }
    tris += p.length * 2 + tr.length;
  }
  const walls = new THREE.BufferGeometry(); walls.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3)); walls.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2)); walls.setAttribute('color', new THREE.Float32BufferAttribute(wallCol, 3)); walls.computeVertexNormals();
  const roofs = new THREE.BufferGeometry(); roofs.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3)); roofs.setAttribute('color', new THREE.Float32BufferAttribute(roofCol, 3)); roofs.computeVertexNormals();
  // OSM rings wind both ways. Flip each downward roof triangle. A single flip of the
  // whole buffer used to leave the other half culled.
  const rn = roofs.attributes.normal;
  const rp = roofs.attributes.position.array;
  const rc = roofs.attributes.color.array;
  for (let i = 0; i < rn.count; i += 3) {
    if (rn.getY(i) >= 0) continue;
    const o = i * 3;
    for (let k = 0; k < 3; k++) {
      const t = rp[o + 3 + k]; rp[o + 3 + k] = rp[o + 6 + k]; rp[o + 6 + k] = t;
      const c = rc[o + 3 + k]; rc[o + 3 + k] = rc[o + 6 + k]; rc[o + 6 + k] = c;
    }
  }
  roofs.attributes.position.needsUpdate = true;
  roofs.attributes.color.needsUpdate = true;
  roofs.computeVertexNormals();
  return { walls, roofs, tris };
}

function pushUp(out, color, y, ax, az, bx, bz, cx, cz) {
  const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  if (ny < 0) { const tx = bx, tz = bz; bx = cx; bz = cz; cx = tx; cz = tz; }
  out.pos.push(ax, y, az, bx, y, bz, cx, y, cz);
  out.col.push(color.r, color.g, color.b, color.r, color.g, color.b, color.r, color.g, color.b);
}
function ribbon(line, w, y, color, out) {
  for (let i = 0; i < line.length - 1; i++) {
    const [x0, z0] = line[i], [x1, z1] = line[i + 1]; const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1; const nx = -dz / L * w / 2, nz = dx / L * w / 2;
    const v = [[x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]];
    pushUp(out, color, y, v[0][0], v[0][1], v[2][0], v[2][1], v[1][0], v[1][1]);
    pushUp(out, color, y, v[0][0], v[0][1], v[3][0], v[3][1], v[2][0], v[2][1]);
    const seg = 6;
    for (let s = 0; s < seg; s++) {
      const a0 = s / seg * Math.PI * 2, a1 = (s + 1) / seg * Math.PI * 2;
      pushUp(out, color, y, x1, z1, x1 + Math.cos(a1) * w / 2, z1 + Math.sin(a1) * w / 2, x1 + Math.cos(a0) * w / 2, z1 + Math.sin(a0) * w / 2);
    }
  }
}

const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 120 }) : setTimeout(r, 0)));
export async function createScene(container, ctx, { weak = false, onPick, onHover, onProgress, onRangeSwipe, apartments = [] } = {}) {
  let _t = performance.now(); const DBG = location.search.includes('debug');
  const step = async (p) => { if (DBG) console.log('[sakeni] step', p, Math.round(performance.now() - _t)); onProgress?.(p); await idle(); _t = performance.now(); };
  const renderer = new THREE.WebGLRenderer({ antialias: !weak, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, weak ? 1.25 : 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = !weak; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, container.clientWidth / container.clientHeight, 2, 4000);
  // Home camera. The landing still is the distant full-tower view (renders/hero.webp).
  // Sakeni: one tower on Vazha-Pshavela Ave (to the south), its long side along the avenue.
  // Home looks from the south-south-west, across the avenue, so the avenue facade and the full height are in view.
  const HOME_WIDE = { pos: [-140, 170, 300], look: [0, 65, 0] };
  const homeView = () => {
    if (camera.aspect < 0.8) { const k = 1.7; return { pos: [-100 * k, 150 * k, 210 * k], look: [0, 70, 0] }; }
    return HOME_WIDE;
  };
  camera.position.set(...homeView().pos);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 65, 0); controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minDistance = 25; controls.maxDistance = 1100; controls.maxPolarAngle = Math.PI * 0.47; controls.minPolarAngle = 0.05;
  controls.screenSpacePanning = false; controls.zoomToCursor = true;

  const hemi = new THREE.HemisphereLight(0xf4f1ea, 0x8b8577, 1.2); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.castShadow = !weak;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -380, right: 380, top: 380, bottom: -380, near: 10, far: 1600 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);

  // ground
  const ground = new THREE.Mesh(new THREE.CircleGeometry(1600, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: C.ground, roughness: 1 }));
  ground.receiveShadow = true; scene.add(ground);

  const layers = { buildings: new THREE.Group(), vegetation: new THREE.Group(), context: new THREE.Group(), project: new THREE.Group() };
  Object.values(layers).forEach((g) => scene.add(g));

  await step(0.1);
  // roads, green, rail
  const flat = { pos: [], col: [] };
  const roadW = { trunk: 16, trunk_link: 8, primary: 14, primary_link: 8, secondary: 11, secondary_link: 7, tertiary: 9, tertiary_link: 6, residential: 6.5, service: 4, construction: 5, footway: 2, path: 1.5, steps: 2, track: 3 };
  const roadCol = new THREE.Color(C.road), footCol = new THREE.Color(C.foot);
  const order = ['footway', 'path', 'steps', 'track', 'service', 'construction', 'residential', 'tertiary_link', 'tertiary', 'secondary_link', 'secondary', 'primary_link', 'primary', 'trunk_link', 'trunk'];
  order.forEach((k, i) => (ctx.roads[k] || []).forEach((l) => ribbon(pairs(l), roadW[k] || 4, 0.08 + i * 0.012, ['footway', 'path', 'steps', 'track'].includes(k) ? footCol : roadCol, flat)));
  (ctx.rail || []).forEach((l) => ribbon(pairs(l), 3, 0.3, new THREE.Color(0x8d8578), flat));
  // Optional walk line (context.walk): short dashes, not a road. Sakeni has none yet.
  const walk = { pos: [], col: [] };
  const walkCol = new THREE.Color(0x1a1120);
  for (const line of ctx.walk || []) {
    const pts = pairs(line);
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
      const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1;
      for (let s = 0; s < L; s += 5.2) {
        const a = s / L, b = Math.min(s + 2.1, L) / L;
        ribbon([[x0 + dx * a, z0 + dz * a], [x0 + dx * b, z0 + dz * b]], 1.1, 0.22, walkCol, walk);
      }
    }
  }
  if (walk.pos.length) flat.pos.push(...walk.pos), flat.col.push(...walk.col);
  const flatGeo = new THREE.BufferGeometry(); flatGeo.setAttribute('position', new THREE.Float32BufferAttribute(flat.pos, 3)); flatGeo.setAttribute('color', new THREE.Float32BufferAttribute(flat.col, 3)); flatGeo.computeVertexNormals();
  const roadMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, emissive: 0x000000 });
  const roads = new THREE.Mesh(flatGeo, roadMat); roads.receiveShadow = true; layers.context.add(roads);

  const greens = []; const greenPolys = [];
  for (const g of ctx.green) { const p = pairs(g); if (p.length >= 3) { greens.push(flatShapeGeo(p, 0.05)); greenPolys.push(p); } }
  for (const g of ctx.pitches || []) { const p = pairs(g); if (p.length >= 3) greens.push(flatShapeGeo(p, 0.06)); }
  const greenMat = new THREE.MeshStandardMaterial({ color: C.grass, roughness: 1 });
  if (greens.length) { const gm = new THREE.Mesh(mergeGeos(greens), greenMat); gm.receiveShadow = true; layers.vegetation.add(gm); }

  await step(0.25);
  // neighbourhood buildings (2 draw calls). windowTextures() is kept for a later restore.
  const nb = await buildNeighbourhood(ctx, idle);
  const bMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 });
  const rMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const walls = new THREE.Mesh(nb.walls, bMat), roofs = new THREE.Mesh(nb.roofs, rMat);
  [walls, roofs].forEach((m) => { m.castShadow = !weak; m.receiveShadow = true; layers.buildings.add(m); });

  await step(0.55);
  // project site
  const site = ctx.site; const sitePoly = site.boundary; const podPoly = site.podium;
  const projectDress = [];
  const siteMesh = new THREE.Mesh(flatShapeGeo(sitePoly, 0.12), new THREE.MeshStandardMaterial({ color: 0xc3d5ad, roughness: 1 })); siteMesh.receiveShadow = true; layers.project.add(siteMesh); projectDress.push(siteMesh);
  const archT = panelTexture(); archT.repeat.set(1 / 6, 1 / 4.7);
  const podGeo = extrudeY(podPoly, 0, PODIUM_H);
  const podMats = [new THREE.MeshStandardMaterial({ color: 0xd9d4c2, roughness: 0.9 }), new THREE.MeshStandardMaterial({ map: archT, roughness: 0.8 })];
  const podium = new THREE.Mesh(podGeo, podMats); podium.castShadow = !weak; podium.receiveShadow = true; layers.project.add(podium); projectDress.push(podium);
  // terrace greens on podium (simple patches)
  const patches = [];
  for (let i = 0; i < 26; i++) { const x = -110 + rand() * 230, z = -20 + rand() * 80; if (pointIn([x, z], podPoly)) patches.push(new THREE.CircleGeometry(3 + rand() * 5, 12).rotateX(-Math.PI / 2).translate(x, PODIUM_H + 0.05, z)); }
  if (patches.length) { const pm = new THREE.Mesh(mergeGeos(patches), new THREE.MeshStandardMaterial({ color: 0x82975e, roughness: 1 })); layers.project.add(pm); projectDress.push(pm); }

  // One residential shaft over the commercial ground floor (label only).
  // The tower stands out: window facade and a slab edge on each floor.
  // Same free-share paint as the render overlay: green for available apartments,
  // red for every other status, a hard stop where the two meet. Context buildings stay plain.
  const ft = facadeTextures();
  const towers = new Map();
  const floorBands = [];
  for (const T of ctx.towers) {
    const g = new THREE.Group(); g.position.set(T.x, 0, T.z); g.rotation.y = THREE.MathUtils.degToRad(T.rot);
    // Towers can be lower than the tallest block (T.top = last residential floor).
    const resTo = T.top ?? RES_TO; const shaftTop = floorTop(resTo); const topY = shaftTop + (TOP_Y - SHAFT_TOP);
    T.topY = topY;
    const outline = towerOutline(T);
    const body = offsetPts(outline, -0.6);
    const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e5), gclip = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1e5);
    const tex = ft.day.clone(); tex.repeat.set(1 / 16, 1 / 8); tex.needsUpdate = true;
    const bodyMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.05, clippingPlanes: [clip] });
    const bodyMesh = new THREE.Mesh(stripGeo(body, PODIUM_H, shaftTop, 1.9, FLOOR_H), bodyMat); bodyMesh.castShadow = !weak; bodyMesh.receiveShadow = true;
    bodyMesh.userData = { kind: 'tower', id: T.id }; g.add(bodyMesh);
    const slabGeo = extrudeY(offsetPts(outline, 0.12), 0, 0.28, { curveSegments: 4 });
    const slabMat = new THREE.MeshStandardMaterial({ color: C.fiber, roughness: 0.85, clippingPlanes: [clip] });
    const nSl = resTo - RES_FROM + 1;
    const slabs = new THREE.InstancedMesh(slabGeo, slabMat, nSl);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < nSl; i++) { m4.makeTranslation(0, floorTop(RES_FROM + i) - 0.28, 0); slabs.setMatrixAt(i, m4); }
    slabs.castShadow = !weak;
    slabs.raycast = () => {};
    g.add(slabs);
    for (let floor = RES_FROM; floor <= resTo; floor++) {
      addFloorBand(g, offsetPts(outline, 0.2), apartments, T.id, floor, clip);
    }
    const roofG = new THREE.Group();
    const roof = new THREE.Mesh(flatShapeGeo(outline, shaftTop + 0.1), new THREE.MeshStandardMaterial({ color: 0x8f8a83, roughness: 0.9 }));
    roofG.add(roof);
    const crown = new THREE.Mesh(stripGeo(offsetPts(outline, 0.2), shaftTop, topY, 4, 4), new THREE.MeshStandardMaterial({ color: C.terracottaDark, roughness: 0.7, side: THREE.DoubleSide }));
    roofG.add(crown);
    const mech = new THREE.Mesh(new THREE.BoxGeometry(T.shape === 'ellipse' ? 16 : 14, 4.5, 7), new THREE.MeshStandardMaterial({ color: 0xdcd6c9, roughness: 0.9 }));
    mech.position.y = (shaftTop + topY) / 2;
    roofG.add(mech);
    roofG.traverse((o) => { if (o.isMesh) { o.castShadow = !weak; o.userData = { kind: 'roof', id: T.id }; } });
    g.add(roofG);
    const ghost = new THREE.Mesh(bodyMesh.geometry, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false, clippingPlanes: [gclip] }));
    ghost.visible = false;
    g.add(ghost);
    const ring = new THREE.Mesh(stripGeo(offsetPts(outline, 1.2), PODIUM_H + 0.3, PODIUM_H + 1.2, 4, 4), new THREE.MeshBasicMaterial({ color: C.secondary, side: THREE.DoubleSide, transparent: true, opacity: 0 }));
    ring.visible = false;
    g.add(ring);
    layers.project.add(g);
    towers.set(T.id, { T, group: g, outline, bodyMat, ring, ghost, roofG, clip, gclip, label: new THREE.Vector3(T.x, topY + 12, T.z) });
  }
  let openFloor = null;
  let hotFloor = null;
  function bandMaterial(hex, clip) {
    return new THREE.MeshStandardMaterial({
      color: hex,
      transparent: true,
      opacity: FLOOR_BAND_ALPHA,
      roughness: 0.85,
      metalness: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      clippingPlanes: [clip],
      emissive: 0x000000,
    });
  }
  function addFloorBand(parent, outline, rows, id, floor, clip) {
    const { share, total } = floorFreeShare(rows || [], id, floor);
    const gap = 0.22;
    const y0 = floorElevation(floor) + gap / 2;
    const y1 = floorTop(floor) - gap / 2;
    if (!total) return;
    const arcs = floorBandArcs(outline, share);
    const pieces = [];
    if (arcs.green) pieces.push(['green', arcs.green, share >= 1]);
    if (arcs.red) pieces.push(['red', arcs.red, share <= 0]);
    for (const [part, pts, closed] of pieces) {
      if (!pts || pts.length < 2) continue;
      const mat = bandMaterial(part === 'green' ? FLOOR_BAND_GREEN_HEX : FLOOR_BAND_RED_HEX, clip);
      const band = new THREE.Mesh(stripGeo(pts, y0, y1, 8, 8, closed), mat);
      band.castShadow = false;
      band.userData = { kind: 'floor', id, floor, part, share };
      parent.add(band);
      floorBands.push(band);
    }
  }
  function toneFloorBands() {
    for (const band of floorBands) {
      const hot = hotFloor && band.userData.id === hotFloor.id && band.userData.floor === hotFloor.floor;
      const selected = openFloor && band.userData.id === openFloor.id && band.userData.floor === openFloor.floor;
      band.material.emissive.setHex(hot || selected ? 0xffffff : 0x000000);
      band.material.emissiveIntensity = hot ? 0.22 : selected ? 0.12 : 0;
    }
  }
  function paintFloorBands(rows) {
    const next = rows || [];
    for (const band of floorBands) {
      const { share, total } = floorFreeShare(next, band.userData.id, band.userData.floor);
      const above = openFloor && band.userData.id === openFloor.id && band.userData.floor > openFloor.floor;
      const show = total > 0 && !above && (band.userData.part === 'green' ? share > 0 : share < 1);
      band.visible = show;
      band.material.opacity = show ? FLOOR_BAND_ALPHA : 0;
    }
    toneFloorBands();
    request();
  }

  await step(0.75);
  // trees: OSM trees + scatter inside parks and the project yard
  const treePts = [...ctx.trees];
  for (const p of greenPolys) { const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]); const minx = Math.min(...xs), maxx = Math.max(...xs), minz = Math.min(...zs), maxz = Math.max(...zs); const area = Math.abs(signedArea(p)); const n = Math.min(60, Math.floor(area / 160)); for (let i = 0; i < n * 2 && treePts.length < 2600; i++) { const x = minx + rand() * (maxx - minx), z = minz + rand() * (maxz - minz); if (pointIn([x, z], p)) treePts.push([x, z]); } }
  const towerHit = (x, z) => [...towers.values()].some(({ T }) => Math.hypot(x - T.x, z - T.z) < 34);
  for (let i = 0; i < 900; i++) { const x = -135 + rand() * 300, z = -80 + rand() * 175; if (pointIn([x, z], sitePoly) && !pointIn([x, z], podPoly) && !towerHit(x, z) && !(Math.abs(x + 38) < 22 && Math.abs(z + 47) < 13)) treePts.push([x, z]); if (treePts.length > 2800) break; }
  // street trees along primary/trunk roads
  for (const k of ['primary', 'trunk', 'secondary']) for (const l of ctx.roads[k] || []) { const p = pairs(l); for (let i = 0; i < p.length - 1; i++) { const [x0, z0] = p[i], [x1, z1] = p[i + 1]; const L = Math.hypot(x1 - x0, z1 - z0); for (let s = 0; s < L; s += 14) { const t = s / L, nx = -(z1 - z0) / L, nz = (x1 - x0) / L; const off = (roadW[k] / 2 + 2.5) * (rand() < 0.5 ? 1 : -1); const x = x0 + (x1 - x0) * t + nx * off, z = z0 + (z1 - z0) * t + nz * off; if (Math.hypot(x, z) < 650 && !pointIn([x, z], podPoly)) treePts.push([x, z]); } } }
  const maxTrees = weak ? 1400 : 3200; const tp = treePts.slice(0, maxTrees);
  const crownGeo = new THREE.IcosahedronGeometry(1, weak ? 0 : 1); const trunkGeo = new THREE.CylinderGeometry(0.18, 0.25, 1, 5).translate(0, 0.5, 0);
  // Foliage sampled from the white SharePoint isometry: leaf #82975E,
  // dark crowns #6E834A, bright crowns #8BAD60, lawn wash #C3D5AD.
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), tp.length);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x6b5643, roughness: 1 }), tp.length);
  const tm = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), cc = new THREE.Color();
  tp.forEach(([x, z], i) => { const s = 2.4 + rand() * 2.4; const h = 2 + rand() * 2; sc.set(s, s * (1.05 + rand() * 0.3), s); ps.set(x, h + s * 0.9, z); tm.compose(ps, q, sc); crowns.setMatrixAt(i, tm); cc.setHSL(0.228 + rand() * 0.014, 0.23 + rand() * 0.09, 0.40 + rand() * 0.13); crowns.setColorAt(i, cc); sc.set(1, h + s * 0.4, 1); ps.set(x, 0, z); tm.compose(ps, q, sc); trunks.setMatrixAt(i, tm); });
  crowns.castShadow = trunks.castShadow = !weak; crowns.receiveShadow = true; layers.vegetation.add(crowns, trunks);

  await step(0.9);
  // floor explorer group (block III)
  const floorGroup = new THREE.Group(); floorGroup.visible = false; layers.project.add(floorGroup);
  let aptMeshes = []; let activeTower = null;

  function disposeFloor() {
    floorGroup.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      const mats = child.material ? [].concat(child.material) : [];
      // Status textures are cached and reused. Disposing the material must not free them.
      for (const mat of mats) { mat.map = null; mat.dispose(); }
    });
    floorGroup.clear();
    aptMeshes = [];
  }
  function buildFloor(towerId, floor, apts, colorFor) {
    disposeFloor();
    const tw = towers.get(towerId); const { T } = tw; floorGroup.position.copy(tw.group.position); floorGroup.rotation.copy(tw.group.rotation);
    const y0 = floorElevation(floor) ?? (floor - 1) * FLOOR_H;
    const slab = new THREE.Mesh(flatShapeGeo(offsetPts(tw.outline, 0.2), y0 + 0.02), new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.9 })); slab.receiveShadow = true; floorGroup.add(slab);
    const slabSide = new THREE.Mesh(stripGeo(offsetPts(tw.outline, 0.2), y0 - 0.35, y0 + 0.02, 4, 4), new THREE.MeshStandardMaterial({ color: C.fiber })); floorGroup.add(slabSide);
    const A = (T.a ?? T.w / 2) - 0.9, B = (T.b ?? T.d / 2) - 0.9;
    const ai = A * 0.41, bi = B * 0.38;     // corridor outer edge (schematic)
    // The schematic elliptical core is only for towers without drawn apartment outlines.
    if (Number.isFinite(ai) && Number.isFinite(bi) && !apts.some((a) => a.outline?.length >= 3)) {
      const core = new THREE.Mesh(extrudeY(ellipsePts(ai * 0.78, bi * 0.64, 48), y0, FLOOR_H * 0.82), new THREE.MeshStandardMaterial({ color: 0xbdb7ab, roughness: 0.9 })); core.castShadow = true; floorGroup.add(core);
    }
    for (const a of apts) {
      let pts;
      if (a.outline?.length >= 3) pts = a.outline.map(([x, z]) => [x, z]);
      else {
        const { from, to } = a.slotR; const gap = 0.0016; const th0 = -2 * Math.PI * (from + gap), th1 = -2 * Math.PI * (to - gap); const n = Math.max(4, Math.ceil((to - from) * 120));
        pts = []; for (let i = 0; i <= n; i++) { const t = th0 + (th1 - th0) * i / n; pts.push([A * Math.cos(t), -B * Math.sin(t)]); }
        for (let i = n; i >= 0; i--) { const t = th0 + (th1 - th0) * i / n; pts.push([ai * Math.cos(t), -bi * Math.sin(t)]); }
      }
      // Built at y 0 and lifted by position, so the selected apartment's taller scale grows from its own floor.
      const geo = extrudeY(pts, 0, FLOOR_H * 0.62, { curveSegments: 1 });
      const base = colorFor(a);
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: statusMap(a.status, base), roughness: 0.7, transparent: true, opacity: 0.93 });
      const m = new THREE.Mesh(geo, mat); m.position.y = y0 + 0.05; m.castShadow = true; m.userData = { kind: 'apt', id: a.id, status: a.status, base };
      floorGroup.add(m); aptMeshes.push(m);
    }
    // corridor ring floor
    floorGroup.visible = true;
    towers.forEach((o) => { o.clip.constant = 1e5; o.gclip.constant = -1e5; o.ghost.visible = false; o.roofG.visible = true; });
    tw.clip.constant = y0 + 0.01; tw.gclip.constant = -(y0 + 0.01); activeTower = tw;
    // The roof and every floor above this one are gone. The faint upper ghost stays off.
    tw.ghost.visible = false;
    tw.roofG.visible = false;
    openFloor = { id: towerId, floor };
    for (const band of floorBands) {
      if (band.userData.id === towerId && band.userData.floor > floor) band.visible = false;
    }
    toneFloorBands();
    shadowsDirty();
    return new THREE.Vector3(T.x, y0, T.z);
  }
  function clearFloor() {
    disposeFloor();
    floorGroup.visible = false; activeTower = null;
    openFloor = null;
    towers.forEach((tw) => { tw.clip.constant = 1e5; tw.gclip.constant = -1e5; tw.ghost.visible = false; tw.roofG.visible = true; });
    for (const band of floorBands) if (band.material.opacity > 0) band.visible = true;
    toneFloorBands();
    shadowsDirty();
    restoreView();
  }
  function recolorApts(colorFor, selectedId, dimIds) {
    for (const m of aptMeshes) {
      const a = m.userData.id; const base = colorFor(a);
      m.material.color.setHex(0xffffff); m.userData.base = base;
      m.material.map = statusMap(m.userData.status || 'unknown', base);
      m.material.opacity = dimIds && dimIds.has(a) ? 0.28 : 0.93;
      m.material.emissive.setHex(a === selectedId ? 0x553322 : 0x000000);
      m.scale.y = a === selectedId ? 1.25 : 1;
    }
    request();
  }

  // lighting presets
  const presets = {
    day: { bg: 0xe5e8e4, fog: 0xe5e8e4, sun: 0xfff6ea, si: 2.5, el: 52, az: 215, hemi: 1.15, hs: 0xf4f1ea, hg: 0x8b8577, exp: 1.0, night: 0 },
  };
  let mode = 'day';
  let realOn = false;
  let realCam = false;
  let sky = null;
  let skyMat = null;
  let panoToken = 0;
  const layerWant = { buildings: true, vegetation: true, context: true, project: true };
  // Each drone pass has its own heading. Yaw turns the ground-projected photo so the
  // Mtkvari / Mtatsminda ridge sits to world west. Sun azimuth is measured from view 1
  // (bright disc near texture u=0.73, ~35° up) and shifted for the other headings.
  // pos is the drone, a few metres off the site origin so the camera is not inside a tower.
  const REAL_VIEWS = {
    1: { yaw: 2.39, height: 70, pos: [6, 70, 8], look: [-72, 46, 8], fov: 60, sunEl: 35, sunAz: -129 },
    2: { yaw: 3.96, height: 70, pos: [-14, 70, 20], look: [-92, 44, 12], fov: 60, sunEl: 32, sunAz: -100 },
    3: { yaw: 2.65, height: 70, pos: [18, 70, -2], look: [-64, 46, -18], fov: 60, sunEl: 38, sunAz: -145 },
  };
  let realView = null;
  let pmrem = null;
  let realEnv = null;
  let shadowGroup = null;
  let armAfterFly = false;
  function applyLayerVis() {
    for (const name of Object.keys(layerWant)) layers[name].visible = realOn && name !== 'project' ? false : layerWant[name];
    ground.visible = !realOn;
    if (shadowGroup) shadowGroup.visible = realOn;
    for (const m of projectDress) m.visible = !realOn;
    towers.forEach((tw) => { tw.bodyMat.envMapIntensity = realOn ? 0.85 : 1; });
  }
  function setLight(m) {
    if (!presets[m]) m = 'day';
    mode = m; const p = presets[m];
    if (!realOn) {
      scene.background = new THREE.Color(p.bg);
      scene.fog = new THREE.Fog(p.fog, 900, 2400);
      scene.environment = null;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
    } else if (realView) {
      applyRealGrade(realView);
      return;
    }
    const el = THREE.MathUtils.degToRad(p.el), az = THREE.MathUtils.degToRad(p.az);
    sun.position.set(Math.sin(az) * Math.cos(el) * 700, Math.sin(el) * 700, -Math.cos(az) * Math.cos(el) * 700); sun.target.position.set(0, 0, 0);
    sun.color.setHex(p.sun); sun.intensity = p.si; hemi.intensity = p.hemi; hemi.color.setHex(p.hs); hemi.groundColor.setHex(p.hg);
    renderer.toneMappingExposure = p.exp;
    const lit = p.night; bMat.emissive.setRGB(lit, lit * 0.9, lit * 0.75); bMat.emissiveIntensity = 1.1;
    towers.forEach((tw) => { tw.bodyMat.emissive.setRGB(lit, lit * 0.92, lit * 0.8); tw.bodyMat.emissiveIntensity = 1.4; });
    roadMat.emissive.setRGB(0.16 * lit, 0.12 * lit, 0.06 * lit);
    podMats[1].emissive = new THREE.Color(0.35 * lit, 0.28 * lit, 0.18 * lit);
    ground.material.color.setHex(m === 'night' ? 0x3a3c44 : C.ground);
    shadowsDirty(); request();
    // WebKit may draw the requested frame before the new shaders finish compiling.
    // Repaint only — label layout is not part of the shader warmup.
    if (renderer.compileAsync) renderer.compileAsync(scene, camera).then(() => { shadowsDirty(); requestPaint(); }).catch(() => {});
    let frames = 0;
    const pump = () => { requestPaint(); if (++frames < 12) requestAnimationFrame(pump); };
    requestAnimationFrame(pump);
  }

  // labels (HTML overlay)
  const labelItems = [];
  // priority: lower = more important. Towers 0, POIs 10+. Lower-priority labels are lifted on a
  // leader line or hidden when they would overlap a more important label or a tower silhouette.
  function addLabel(el, pos, priority = 50, isTower = false) { labelItems.push({ el, pos: new THREE.Vector3(pos.x, pos.y, pos.z), priority, isTower }); labelItems.sort((a, b) => a.priority - b.priority); request(); }
  const v3 = new THREE.Vector3();
  const corner = new THREE.Vector3();
  function towerRects(w, h) {
    const out = [];
    towers.forEach((tw) => {
      const { T } = tw; const R = towerRadius(T) + 4;
      const top = tw.clip.constant < 1e4 ? Math.min(tw.clip.constant + 4, tw.T.topY ?? TOP_Y) : (tw.T.topY ?? TOP_Y) + 3;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, ok = false;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2; const ca = Math.cos(a), sa = Math.sin(a);
        const lx = R * ca, lz = R * sa;
        const r = THREE.MathUtils.degToRad(T.rot); const wx = T.x + lx * Math.cos(r) + lz * Math.sin(r), wz = T.z - lx * Math.sin(r) + lz * Math.cos(r);
        for (const y of [PODIUM_H, top]) {
          corner.set(wx, y, wz).project(camera); if (corner.z >= 1) continue; ok = true;
          const sx = (corner.x * 0.5 + 0.5) * w, sy = (-corner.y * 0.5 + 0.5) * h;
          x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
        }
      }
      if (ok) { const sh = (x1 - x0) * 0.12; out.push([x0 + sh, y0, x1 - sh, y1]); } // ellipse is narrower than its bbox
      void R;
    });
    return out;
  }
  const LABEL_AVOID = '#intro, #explorer, .sheet, .layers, .tools, .place-card, .crumbs, .header, .map-meta, footer, #hint, #toast, #bg-switch, #block-picker, #places-panel, .day-night, #view-toggle, #back-list';
  const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  function updateLabels(precise) {
    const w = container.clientWidth, h = container.clientHeight;
    const tRects = towerRects(w, h); const placed = []; const panels = [];
    const cr = container.getBoundingClientRect();
    for (const el of document.querySelectorAll(LABEL_AVOID)) {
      if (el.hidden) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const box = [r.left - cr.left, r.top - cr.top, r.right - cr.left, r.bottom - cr.top];
      const pad = el.id === 'places-panel' ? 12 : el.id === 'crumbs' ? 16 : (el.id === 'block-picker' ? 8 : 0);
      const grown = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
      placed.push(grown);
      panels.push({ l: grown[0], t: grown[1], r: grown[2], b: grown[3] });
    }
    const ui = panels.slice();
    const header = document.querySelector('.header');
    if (header) {
      const hb = header.getBoundingClientRect().bottom - cr.top + 16;
      ui.push({ l: 0, t: 0, r: w, b: hb });
      placed.push([0, 0, w, hb]);
    }
    // A wide breadcrumb row leaves gaps between chips. Fill the whole band so a tower label
    // cannot sit in one of those gaps, under the crumbs.
    const crumbs = document.querySelector('#crumbs');
    if (crumbs && !crumbs.hidden && crumbs.offsetParent !== null) {
      const r = crumbs.getBoundingClientRect();
      if (r.width > w * 0.55 && r.height > 2) {
        const top = r.top - cr.top, bot = r.bottom - cr.top + 10;
        ui.push({ l: 0, t: top, r: w, b: bot });
        placed.push([0, top, w, bot]);
      }
    }
    // Portrait phones pack the tower names into one row. Reserve that band so a POI
    // label (the metro chip) is not placed underneath it.
    let towerRowTop = 0;
    if (w < 520) {
      towerRowTop = 8;
      for (const p of ui) {
        if (p.r - p.l > w * 0.7 && p.t < h * 0.4 && p.b < h * 0.55) towerRowTop = Math.max(towerRowTop, p.b + 4);
      }
      const band = { l: 0, t: towerRowTop, r: w, b: towerRowTop + 52 };
      placed.push([band.l, band.t, band.r, band.b]);
    }
    // read phase
    const items = labelItems.filter((it) => !it.el.hidden && it.el.style.display !== 'none').map((it) => {
      v3.copy(it.pos).project(camera);
      const sx = (v3.x * 0.5 + 0.5) * w, sy = (-v3.y * 0.5 + 0.5) * h;
      const onScreen = v3.z < 1 && Math.abs(v3.x) < 1.05 && Math.abs(v3.y) < 1.05;
      const near = v3.z < 1 && Math.abs(v3.x) < 1.8 && Math.abs(v3.y) < 1.8;
      return { it, vis: (v3.z < 1 && it.isTower) || onScreen || (near && it.priority < 13), sx, sy, lw: it.el.offsetWidth, lh: it.el.offsetHeight || 30 };
    }).filter((o) => { if (o.lw > 0) return true; if (o.it.leader) o.it.leader.style.display = 'none'; return false; });
    // write phase: try positions above the anchor, then beside the blocking tower (leader line)
    for (const o of items) {
      const { it } = o; let lx = o.sx, lift = 0, show = o.vis;
      if (it.el.classList.contains('tour-pin')) {
        if (precise) {
          it.el.style.opacity = '0';
          it.el.style.pointerEvents = 'none';
          it.el.setAttribute('aria-hidden', 'true');
        }
        continue;
      }
      const PAD = 12;
      const rectAt = (x, d) => [x - o.lw / 2 - 4, o.sy - 14 - d - o.lh - 4, x + o.lw / 2 + 4, o.sy - 14 - d + 4];
      const clampX = (x) => Math.min(w - PAD - o.lw / 2 - 4, Math.max(PAD + o.lw / 2 + 4, x));
      const inside = (r) => r[1] >= PAD && r[0] >= PAD && r[2] <= w - PAD && r[3] <= h - PAD;
      const clearOf = (r, avoidTowers) => inside(r) && !placed.some((p) => hit(r, p)) && (!avoidTowers || !tRects.some((t) => hit(r, t)));
      if (show) {
        if (it.isTower) {
          let found = false;
          search: for (const d of [0, 32, 64, 96]) {
            for (const s of [0, 1, -1, 2, -2, 3, -3]) {
              const x = clampX(o.sx + s * (o.lw * 0.72 + 8));
              const r = rectAt(x, d);
              if (clearOf(r, false)) { lx = x; lift = d; placed.push(r); found = true; break search; }
            }
          }
          if (!found) {
            lx = clampX(o.sx); lift = 0;
            const r = rectAt(lx, 0);
            if (!panels.some((p) => hit(r, p))) { show = true; placed.push(r); }
            else show = false;
          }
        } else {
          const cands = [];
          for (const d of [0, 36, 72]) {
            cands.push([clampX(o.sx), d]);
            for (const t of tRects) { cands.push([clampX(t[0] - o.lw / 2 - 10), d]); cands.push([clampX(t[2] + o.lw / 2 + 10), d]); }
          }
          cands.sort((p, q) => (Math.abs(p[0] - o.sx) + p[1] * 1.5) - (Math.abs(q[0] - o.sx) + q[1] * 1.5));
          show = false;
          for (const [x, d] of cands) { if (Math.abs(x - o.sx) > 280) continue; const r = rectAt(x, d); if (clearOf(r, true)) { lx = x; lift = d; show = true; placed.push(r); break; } }
          // Last resort stays inside the viewport and off other labels, even if it sits over a tower.
          if (!show && it.priority < 13) {
            const r = rectAt(clampX(o.sx), 0);
            if (clearOf(r, true)) { lx = clampX(o.sx); show = true; placed.push(r); }
          }
        }
      }
      it._sx = o.sx; it._lx = lx; it._sy = o.sy; it._lift = lift; it._lw = o.lw; it._lh = o.lh;
      const off = Math.abs(lx - o.sx) > 1;
      it.el.style.setProperty('--stem', off ? '0px' : `${14 + lift}px`);
      it.el.style.transform = off ? `translate(-50%,-100%) translate(${lx}px,${o.sy - 14 - lift}px)` : `translate(-50%,-100%) translate(${o.sx}px,${o.sy}px)`;
      it.el.classList.toggle('offset', off);
      it.el.style.opacity = show ? '' : '0'; it.el.style.pointerEvents = show ? 'auto' : 'none';
      it.el.setAttribute('aria-hidden', show ? 'false' : 'true');
      if (!it.leader) { it.leader = document.createElement('i'); it.leader.className = 'leader'; it.el.parentNode?.appendChild(it.leader); }
      if (show && off) {
        const x1 = lx, y1 = o.sy - 14 - lift; const dx = x1 - o.sx, dy = y1 - o.sy; const len = Math.hypot(dx, dy);
        Object.assign(it.leader.style, { display: 'block', width: `${len}px`, transform: `translate(${o.sx}px,${o.sy}px) rotate(${Math.atan2(dy, dx)}rad)` });
      } else it.leader.style.display = 'none';
    }
    // Positions after this point are math on the sizes read above. No further layout reads —
    // getBoundingClientRect here used to force a reflow once per label per pass, every frame.
    const PAD = 12;
    const shown = items.filter((o) => o.it.el.style.opacity !== '0');
    const rectOf = (it) => {
      const off = Math.abs(it._lx - it._sx) > 1;
      const y = off ? it._sy - 14 - it._lift : it._sy;
      const l = it._lx - it._lw / 2, t = y - it._lh;
      return { l, t, r: l + it._lw, b: t + it._lh };
    };
    const overlap = (a, b) => {
      const iw = Math.min(a.r, b.r) - Math.max(a.l, b.l);
      const ih = Math.min(a.b, b.b) - Math.max(a.t, b.t);
      return iw > 2 && ih > 2 ? { iw, ih } : null;
    };
    const clampItem = (it) => {
      const b = rectOf(it);
      if (b.l < PAD) it._lx += PAD - b.l;
      else if (b.r > w - PAD) it._lx += (w - PAD) - b.r;
      if (b.t < PAD) it._sy += PAD - b.t;
      else if (b.b > h - PAD) it._sy += (h - PAD) - b.b;
    };
    const pushUi = (it) => {
      for (let n = 0; n < 8; n++) {
        const b = rectOf(it);
        let worst = null;
        for (const p of ui) {
          const o = overlap(b, p);
          if (!o) continue;
          const area = o.iw * o.ih;
          if (!worst || area > worst.area) worst = { p, o, area };
        }
        if (!worst) break;
        const { p, o } = worst;
        if (o.iw < o.ih) it._lx += ((b.l + b.r) < (p.l + p.r) ? -1 : 1) * (o.iw + 6);
        else it._sy += ((b.t + b.b) < (p.t + p.b) ? -1 : 1) * (o.ih + 6);
        clampItem(it);
      }
    };
    const separate = (passes) => {
      for (let pass = 0; pass < passes; pass++) {
        let changed = false;
        for (let i = 0; i < shown.length; i++) {
          for (let j = i + 1; j < shown.length; j++) {
            const A = rectOf(shown[i].it), B = rectOf(shown[j].it);
            const o = overlap(A, B);
            if (!o) continue;
            const moveJ = shown[j].it.priority >= shown[i].it.priority;
            const mover = (moveJ ? shown[j] : shown[i]).it;
            const stay = moveJ ? shown[i].it : shown[j].it;
            const mine = moveJ ? B : A;
            const other = moveJ ? A : B;
            const towers = mover.isTower && stay.isTower;
            if (towers) {
              const dir = (mine.l + mine.r) >= (other.l + other.r) ? 1 : -1;
              const prevLx = mover._lx;
              const prevSy = mover._sy;
              mover._lx += dir * (o.iw + 8);
              clampItem(mover);
              if (overlap(rectOf(mover), rectOf(stay))) {
                mover._lx = prevLx;
                const vdir = (mine.t + mine.b) >= (other.t + other.b) ? 1 : -1;
                mover._sy += vdir * (o.ih + 12);
                clampItem(mover);
                const nb = rectOf(mover);
                if (overlap(nb, rectOf(stay)) || nb.t < PAD || nb.b > h - PAD) {
                  mover._lx = prevLx;
                  mover._sy = prevSy;
                }
              }
            } else {
              const below = (mine.t + mine.b) >= (other.t + other.b);
              const prevSy = mover._sy;
              mover._sy += below ? o.ih + 8 : -(o.ih + 8);
              clampItem(mover);
              if (overlap(rectOf(mover), rectOf(stay))) {
                mover._sy = prevSy;
                const dir = (mine.l + mine.r) >= (other.l + other.r) ? 1 : -1;
                mover._lx += dir * (o.iw + 8);
              }
            }
            clampItem(mover);
            changed = true;
          }
        }
        if (!changed) break;
      }
    };
    for (const o of shown) pushUi(o.it);
    separate(8);
    for (const o of shown) pushUi(o.it);
    separate(4);
    const commit = (it) => {
      const off = Math.abs(it._lx - it._sx) > 1;
      const y = off ? it._sy - 14 - it._lift : it._sy;
      it.el.style.setProperty('--stem', off ? '0px' : `${14 + it._lift}px`);
      it.el.style.transform = `translate(-50%,-100%) translate(${it._lx}px,${y}px)`;
      it.el.classList.toggle('offset', off);
      if (it.leader) {
        if (off && it.el.style.opacity !== '0') {
          const dx = it._lx - it._sx, dy = y - it._sy, len = Math.hypot(dx, dy);
          Object.assign(it.leader.style, { display: 'block', width: `${len}px`, transform: `translate(${it._sx}px,${it._sy}px) rotate(${Math.atan2(dy, dx)}rad)` });
        } else it.leader.style.display = 'none';
      }
    };
    for (const o of shown) commit(o.it);
    // One settling pass reads real boxes. Skipped while the camera is moving so orbit
    // frames stay on the math above and don't reflow the page.
    if (precise) {
      const live = () => shown.filter((o) => o.it.el.style.opacity !== '0').map((o) => {
        const r = o.it.el.getBoundingClientRect();
        return { it: o.it, l: r.left - cr.left, t: r.top - cr.top, r: r.right - cr.left, b: r.bottom - cr.top };
      });
      const fits = (b) => b.l >= PAD && b.t >= PAD && b.r <= w - PAD && b.b <= h - PAD;
      for (let pass = 0; pass < 10; pass++) {
        const boxes = live();
        let acted = false;
        pair: for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            const o = overlap(boxes[i], boxes[j]);
            if (!o) continue;
            const bi = boxes[i], bj = boxes[j];
            const moveJ = bj.it.priority >= bi.it.priority;
            const mover = moveJ ? bj : bi;
            const other = moveJ ? bi : bj;
            const cands = mover.it.isTower && other.it.isTower
              ? [[o.iw + 8, 0], [-(o.iw + 8), 0], [0, -(o.ih + 8)], [0, o.ih + 8]]
              : [[0, o.ih + 8], [0, -(o.ih + 8)], [o.iw + 10, 0], [-(o.iw + 10), 0], [o.iw + 80, 0], [-(o.iw + 80), 0], [0, o.ih + 48], [0, -(o.ih + 48)]];
            let placedOk = false;
            for (const [dx, dy] of cands) {
              const nb = { l: mover.l + dx, t: mover.t + dy, r: mover.r + dx, b: mover.b + dy };
              if (!fits(nb)) continue;
              if (ui.some((p) => overlap(nb, p))) continue;
              if (boxes.some((b) => b.it !== mover.it && overlap(nb, b))) continue;
              mover.it._lx += dx; mover.it._sy += dy; commit(mover.it); placedOk = true; acted = true; break;
            }
            if (!placedOk && !mover.it.isTower) {
              const wdt = mover.r - mover.l, hgt = mover.b - mover.t;
              let found = null;
              scan: for (let y = PAD; y <= h - hgt - PAD; y += 24) {
                for (let x = PAD; x <= w - wdt - PAD; x += 24) {
                  const nb = { l: x, t: y, r: x + wdt, b: y + hgt };
                  if (ui.some((p) => overlap(nb, p))) continue;
                  if (boxes.some((b) => b.it !== mover.it && overlap(nb, b))) continue;
                  found = [x - mover.l, y - mover.t]; break scan;
                }
              }
              if (found) { mover.it._lx += found[0]; mover.it._sy += found[1]; commit(mover.it); }
              else { mover.it.el.style.opacity = '0'; mover.it.el.style.pointerEvents = 'none'; if (mover.it.leader) mover.it.leader.style.display = 'none'; }
              acted = true;
            }
            else if (!placedOk && mover.it.isTower && other.it.isTower) {
              const sign = mover.t >= other.t ? 1 : -1;
              let dy = sign * (o.ih + 12);
              const next = { l: mover.l, t: mover.t + dy, r: mover.r, b: mover.b + dy };
              if (next.t < PAD || next.b > h - PAD) dy = -dy;
              const alt = { l: mover.l, t: mover.t + dy, r: mover.r, b: mover.b + dy };
              if (alt.t >= PAD && alt.b <= h - PAD) {
                mover.it._sy += dy;
                commit(mover.it);
              }
              acted = true;
            }
            break pair;
          }
        }
        if (acted) continue;
        for (const b of boxes) {
          const p = ui.find((u) => overlap(b, u));
          if (!p) continue;
          const o = overlap(b, p);
          const dx = o.iw <= o.ih ? ((b.l + b.r) < (p.l + p.r) ? -1 : 1) * (o.iw + 6) : 0;
          const dy = dx ? 0 : ((b.t + b.b) < (p.t + p.b) ? -1 : 1) * (o.ih + 6);
          b.it._lx += dx; b.it._sy += dy; commit(b.it); acted = true; break;
        }
        if (!acted) break;
      }
    }
    packPhoneTowers();
    function packPhoneTowers() {
      if (w >= 520 || w > h) return;
      const towers = items.filter((o) => o.it.isTower && o.vis);
      if (towers.length < 2) return;
      towers.sort((a, b) => a.it._sx - b.it._sx);
      const gap = 8;
      const widths = towers.map((o) => Math.max(44, o.it._lw || 72));
      const rowWidth = (idxs) => idxs.reduce((s, i) => s + widths[i], 0) + gap * Math.max(0, idxs.length - 1);
      const all = towers.map((_, i) => i);
      const rows = rowWidth(all) <= w - 16
        ? [all]
        : [all.slice(0, Math.ceil(all.length / 2)), all.slice(Math.ceil(all.length / 2))];
      let y = towerRowTop || 8;
      for (const idxs of rows) {
        const total = rowWidth(idxs);
        let x = Math.max(8, (w - total) / 2);
        let rowH = 0;
        for (const i of idxs) {
          const it = towers[i].it;
          it._lx = x + widths[i] / 2;
          it._lift = 0;
          const off = Math.abs(it._lx - it._sx) > 1;
          it._sy = y + it._lh + (off ? 14 : 0);
          it.el.style.opacity = '';
          it.el.style.pointerEvents = 'auto';
          it.el.setAttribute('aria-hidden', 'false');
          x += widths[i] + gap;
          commit(it);
          rowH = Math.max(rowH, rectOf(it).b - y);
        }
        y += rowH + 6;
      }
    }
    settleLabels();
    function settleLabels() {
      let topLimit = PAD;
      for (const p of ui) {
        if (p.r - p.l > w * 0.7 && p.t <= 8 && p.b < h * 0.5) topLimit = Math.max(topLimit, p.b + 4);
      }
      const nudge = (it, dy) => { it._sy += dy; clampItem(it); commit(it); };
      for (const o of shown) {
        const b = rectOf(o.it);
        if (b.t < topLimit) nudge(o.it, topLimit - b.t);
        else { clampItem(o.it); commit(o.it); }
      }
      for (let pass = 0; pass < 8; pass++) {
        let moved = false;
        for (const o of shown) {
          if (o.it.isTower || o.it.el.style.opacity === '0') continue;
          for (const t of shown) {
            if (!t.it.isTower) continue;
            const ovr = overlap(rectOf(o.it), rectOf(t.it));
            if (!ovr) continue;
            const down = rectOf(o.it);
            down.t += ovr.ih + 6; down.b += ovr.ih + 6;
            const hitsUi = ui.some((p) => overlap(down, p));
            if (!hitsUi && down.b <= h - PAD) nudge(o.it, ovr.ih + 6);
            else {
              const side = rectOf(o.it);
              const dx = (side.l + side.r) / 2 < w / 2 ? (ovr.iw + 8) : -(ovr.iw + 8);
              o.it._lx += dx;
              clampItem(o.it);
              commit(o.it);
            }
            moved = true;
          }
        }
        if (!moved) break;
      }
    }
    separateTowers();
    rescueLabels();
    cullUiHits();
    portraitTowerGroup();
    function rankOf(it) {
      if (it.el.classList.contains('metro')) return 0;
      if (it.isTower) return 1;
      if (it.el.classList.contains('poi-on')) return 2;
      if (it.el.classList.contains('school')) return 2;
      if (it.el.classList.contains('bus')) return 3;
      return 9;
    }
    function hideLabel(it) {
      it.el.style.opacity = '0';
      it.el.style.pointerEvents = 'none';
      it.el.setAttribute('aria-hidden', 'true');
      if (it.leader) it.leader.style.display = 'none';
    }
    function reveal(it) {
      it.el.style.opacity = '';
      it.el.style.pointerEvents = 'auto';
      it.el.setAttribute('aria-hidden', 'false');
    }
    function placeBox(it, cx, top) {
      it._lx = cx;
      it._lift = 0;
      const off = Math.abs(cx - it._sx) > 1;
      it._sy = off ? top + it._lh + 14 : top + it._lh;
      reveal(it);
      commit(it);
    }
    function freeBox(box, self) {
      if (box.l < 4 || box.t < 4 || box.r > w - 4 || box.b > h - 4) return false;
      if (panels.some((p) => overlap(box, p))) return false;
      for (const o of items) {
        if (o.it === self || o.it.el.style.opacity === '0') continue;
        if (overlap(box, rectOf(o.it))) return false;
      }
      return true;
    }
    function separateTowers() {
      const towers = items.filter((o) => o.it.isTower && o.it.el.style.opacity !== '0');
      for (let pass = 0; pass < 20; pass++) {
        let moved = false;
        for (let i = 0; i < towers.length; i++) {
          for (let j = i + 1; j < towers.length; j++) {
            const A = rectOf(towers[i].it), B = rectOf(towers[j].it);
            const o = overlap(A, B);
            if (!o) continue;
            const mover = (B.l + B.r >= A.l + A.r ? towers[j] : towers[i]).it;
            const stay = mover === towers[j].it ? towers[i].it : towers[j].it;
            const prevX = mover._lx, prevY = mover._sy;
            const dir = rectOf(mover).l >= rectOf(stay).l ? 1 : -1;
            mover._lx += dir * (o.iw + 10);
            clampItem(mover);
            const blocked = () => overlap(rectOf(mover), rectOf(stay)) || panels.some((p) => overlap(rectOf(mover), p));
            if (blocked()) {
              mover._lx = prevX;
              mover._sy += (rectOf(mover).t >= rectOf(stay).t ? 1 : -1) * (o.ih + 10);
              clampItem(mover);
              if (blocked()) { mover._lx = prevX; mover._sy = prevY; }
            }
            commit(mover);
            moved = true;
          }
        }
        if (!moved) break;
      }
    }
    function rescueLabels() {
      const order = items.filter((o) => o.vis && rankOf(o.it) <= 3).sort((a, b) => rankOf(a.it) - rankOf(b.it));
      for (const o of order) {
        const it = o.it;
        const current = it.el.style.opacity === '0' ? null : rectOf(it);
        const onLabel = current && items.some((q) => q.it !== it && q.it.el.style.opacity !== '0' && rankOf(q.it) < rankOf(it) && overlap(current, rectOf(q.it)));
        if (current && !panels.some((p) => overlap(current, p)) && !onLabel) continue;
        const dxs = [0, 48, -48, 100, -100, 160, -160, 240, -240, 320, -320];
        const dys = [0, 32, 64, 100, 150];
        let best = null;
        let bestD = 1e9;
        for (const dy of dys) {
          for (const dx of dxs) {
            const cx = Math.min(w - 8 - it._lw / 2, Math.max(8 + it._lw / 2, it._sx + dx));
            for (const top of [it._sy - 18 - dy - it._lh, it._sy + 18 + dy]) {
              const box = { l: cx - it._lw / 2, t: top, r: cx + it._lw / 2, b: top + it._lh };
              if (!freeBox(box, it)) continue;
              const d = Math.abs(cx - it._sx) + Math.abs(top - (it._sy - it._lh));
              if (d < bestD) { bestD = d; best = { cx, top }; }
            }
          }
        }
        if (!best && rankOf(it) === 0) {
          for (let top = 64; top < h - it._lh - 16; top += 32) {
            for (let cx = it._lw / 2 + 12; cx < w - it._lw / 2 - 12; cx += 40) {
              const box = { l: cx - it._lw / 2, t: top, r: cx + it._lw / 2, b: top + it._lh };
              if (!freeBox(box, it)) continue;
              const d = Math.abs(cx - it._sx) + Math.abs(top - it._sy);
              if (d < bestD) { bestD = d; best = { cx, top }; }
            }
          }
        }
        if (best) placeBox(it, best.cx, best.top);
        else if (current && panels.some((p) => overlap(current, p))) hideLabel(it);
      }
    }
    function cullUiHits() {
      for (const o of items) {
        if (o.it.el.style.opacity === '0') continue;
        const b = precise ? (() => {
          const r = o.it.el.getBoundingClientRect();
          return { l: r.left - cr.left, t: r.top - cr.top, r: r.right - cr.left, b: r.bottom - cr.top };
        })() : rectOf(o.it);
        const crosses = (p) => b.r > p.l && b.l < p.r && b.b > p.t && b.t < p.b;
        if (panels.some(crosses)) hideLabel(o.it);
        else reveal(o.it);
      }
    }
    function portraitTowerGroup() {
      const places = document.getElementById('places-panel');
      if (places && !places.hidden) return;
      const portrait = h > w && w < 700;
      const landscapeTowers = w > h && w < 1400 && document.documentElement.dataset.view === 'towers';
      if (!portrait && !landscapeTowers) return;
      const group = items.filter((o) => o.it.isTower && o.vis);
      if (group.length < 4) return;
      const visible = group.filter((o) => o.it.el.style.opacity !== '0');
      const clipped = (b) => b.l < 2 || b.t < 2 || b.r > w - 2 || b.b > h - 2;
      let partial = visible.length > 0 && visible.length < group.length;
      if (!partial && visible.length === group.length) {
        for (let i = 0; i < visible.length && !partial; i++) {
          const A = rectOf(visible[i].it);
          if (clipped(A)) partial = true;
          for (let j = i + 1; j < visible.length; j++) if (overlap(A, rectOf(visible[j].it))) partial = true;
        }
      }
      if (partial) group.forEach((o) => hideLabel(o.it));
    }
    placeTowerBadges();
    function placeTowerBadges() {
      const group = items.filter((o) => o.it.isTower && o.it.el.classList.contains('num'));
      if (!group.length) return;
      const view = document.documentElement.dataset.view || 'intro';
      const overview = view === 'intro' || view === 'towers';
      if (view === 'floor') { group.forEach((o) => hideLabel(o.it)); return; }
      const others = items.filter((o) => !o.it.isTower && o.it.el.style.opacity !== '0' && !o.it.el.hidden).map((o) => rectOf(o.it));
      const hitsUi = (box) => panels.some((p) => {
        const small = (p.r - p.l) < 90 && (p.b - p.t) < 90;
        const extra = small ? 14 : 0;
        return overlap(box, { l: p.l - extra, t: p.t - extra, r: p.r + extra, b: p.b + extra });
      });
      const placed = [];
      const short = h < 430;
      const lw = 44;
      const lh = 44;
      const near = (it) => it._sy > -160 && it._sy < h + 160 && it._sx > -160 && it._sx < w + 160;
      for (const o of group) {
        const it = o.it;
        it._lw = lw;
        it._lh = lh;
        if (!o.vis || !near(it)) { hideLabel(it); continue; }
        let found = null;
        const steps = [0, 40, -40, 80, -80, 120, -120];
        const downs = [0, 20, 48, 84, 124];
        search: for (const dy of downs) {
          for (const dx of steps) {
            const cx = Math.min(w - 6 - lw / 2, Math.max(6 + lw / 2, it._sx + dx));
            const top = Math.min(h - 6 - lh, Math.max(6, it._sy - lh - 8 + dy));
            const box = { l: cx - lw / 2, t: top, r: cx + lw / 2, b: top + lh };
            if (box.l < 1 || box.t < 1 || box.r > w - 1 || box.b > h - 1) continue;
            if (hitsUi(box)) continue;
            if (placed.some((p) => overlap(box, p))) continue;
            if (!short && others.some((p) => overlap(box, p))) continue;
            found = box;
            break search;
          }
        }
        if (!found) { hideLabel(it); continue; }
        it._lx = (found.l + found.r) / 2;
        it._lift = 0;
        it._sy = found.b;
        reveal(it);
        commit(it);
        placed.push(found);
      }
      if (short) {
        for (const o of items) {
          if (o.it.isTower || o.it.el.style.opacity === '0' || o.it.el.hidden) continue;
          const b = rectOf(o.it);
          if (placed.some((p) => overlap(b, p))) hideLabel(o.it);
        }
      }
      const placesOpen = !!(document.getElementById('places-panel') && !document.getElementById('places-panel').hidden);
      if (overview && short && !placesOpen) {
        const shown = group.filter((o) => o.vis && o.it.el.style.opacity !== '0');
        if (shown.length < 4) {
          const size = 44;
          let x = Math.max(w * 0.5, 8);
          const top = Math.min(h - size - 8, 112);
          const row = [];
          for (const o of group) {
            const it = o.it;
            const box = { l: x, t: top, r: x + size, b: top + size };
            if (hitsUi(box) || row.some((p) => overlap(box, p))) { hideLabel(it); x += size + 4; continue; }
            it._lw = size;
            it._lh = size;
            it._lx = x + size / 2;
            it._lift = 0;
            it._sy = top + size;
            reveal(it);
            commit(it);
            row.push(box);
            x += size + 4;
          }
          if (row.length > 0 && row.length < 4) group.forEach((o) => hideLabel(o.it));
        }
      } else if (overview && short && placesOpen) {
        const size = 44;
        const row = [];
        for (const o of group) {
          if (!o.vis) continue;
          let box = null;
          for (let y = 56; y <= h - size - 8 && !box; y += 10) {
            for (let x = 8; x <= w - size - 8 && !box; x += 8) {
              const trial = { l: x, t: y, r: x + size, b: y + size };
              if (hitsUi(trial)) continue;
              if (row.some((p) => overlap(trial, { l: p.l - 8, t: p.t - 8, r: p.r + 8, b: p.b + 8 }))) continue;
              box = trial;
            }
          }
          if (!box) continue;
          const it = o.it;
          it._lw = size;
          it._lh = size;
          it._lx = (box.l + box.r) / 2;
          it._lift = 0;
          it._sy = box.b;
          reveal(it);
          commit(it);
          row.push(box);
        }
      } else if (overview && !placesOpen) {
        const wanted = group.filter((o) => o.vis && near(o.it));
        const shown = wanted.filter((o) => o.it.el.style.opacity !== '0');
        if (wanted.length >= 4 && shown.length > 0 && shown.length < wanted.length) wanted.forEach((o) => hideLabel(o.it));
      }
    }
    placePoiMarkers();
    if (precise) placeTourPins();
    function placePoiMarkers() {
      const pois = items.filter((o) => o.it.el.classList.contains('poi-on') && !o.it.el.hidden);
      const grow = (b, n) => ({ l: b.l - n, t: b.t - n, r: b.r + n, b: b.b + n });
      const touches = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
      const towers = items.filter((o) => o.it.isTower && o.it.el.style.opacity !== '0').map((o) => {
        const b = rectOf(o.it);
        const cx = (b.l + b.r) / 2;
        const cy = (b.t + b.b) / 2;
        return { l: cx - 34, t: cy - 34, r: cx + 34, b: cy + 34 };
      });
      const obstacles = panels.map((p) => grow(p, (p.r - p.l) > w * 0.55 && p.t < 90 ? 12 : 8));
      const placed = [];
      const hits = (box) => obstacles.some((p) => touches(box, p)) || towers.some((p) => touches(box, p)) || placed.some((p) => touches(box, grow(p, 4)));
      const seek = (o, lw) => {
        const lh = 44;
        const minTop = obstacles.reduce((m, p) => ((p.r - p.l) > w * 0.55 && p.t < 40 ? Math.max(m, p.b + 2) : m), 8);
        const steps = [0, lw + 10, -(lw + 10), (lw + 10) * 2, -((lw + 10) * 2)];
        const downs = [0, 50, -50, 100, 150];
        for (const dy of downs) {
          for (const dx of steps) {
            const cx = Math.min(w - 8 - lw / 2, Math.max(8 + lw / 2, o.sx + dx));
            const top = Math.min(h - 8 - lh, Math.max(minTop, o.sy - lh - 8 + dy));
            const box = { l: cx - lw / 2, t: top, r: cx + lw / 2, b: top + lh };
            if (box.l < 2 || box.r > w - 2 || box.t < 2 || box.b > h - 2) continue;
            // The 14px stem hangs below the pill and was landing on tower badges.
            if (hits({ l: box.l, t: box.t, r: box.r, b: box.b + 16 })) continue;
            return box;
          }
        }
        return null;
      };
      const ordered = pois.slice().sort((a, b) => (b.it.el.classList.contains('is-hot') - a.it.el.classList.contains('is-hot')) || (a.sy - b.sy));
      for (const o of ordered) {
        const it = o.it;
        const hot = it.el.classList.contains('is-hot');
        const keep = hot || it.el.classList.contains('bus');
        if (!o.vis && !keep) { hideLabel(it); it.el.style.width = ''; continue; }
        const chars = Number(it.el.dataset.len) || 8;
        const fullW = Math.min(w > 800 ? 360 : 300, Math.ceil(150 + chars * (document.documentElement.lang === 'ka' ? 8.4 : document.documentElement.lang === 'ru' ? 7.4 : 6.8)));
        let found = seek(o, fullW);
        let compact = false;
        if (!found) { found = seek(o, 108); compact = true; }
        if (!found) { found = seek(o, 92); compact = true; }
        if (!found) { hideLabel(it); it.el.style.width = ''; it.el.classList.remove('is-icon'); continue; }
        it.el.classList.toggle('is-compact', compact);
        it.el.classList.remove('is-icon');
        it.el.style.width = `${Math.round(found.r - found.l)}px`;
        it._lw = found.r - found.l;
        it._lh = 44;
        it._lx = (found.l + found.r) / 2;
        it._lift = 0;
        it._sx = o.sx;
        it._sy = found.b;
        reveal(it);
        commit(it);
        const shifted = Math.abs(it._lx - it._sx) > 1;
        const visual = shifted ? { l: found.l, t: found.t - 14, r: found.r, b: found.b - 14 } : found;
        placed.push({ l: visual.l - 10, t: visual.t - 10, r: visual.r + 10, b: visual.b + (shifted ? 10 : 22) });
      }
      if (precise) for (const o of ordered) {
        const it = o.it;
        const el = it.el;
        if (el.style.opacity !== '0') continue;
        if (!o.vis && !el.classList.contains('is-hot') && !el.classList.contains('bus')) continue;
        let box = null;
        let best = 1e9;
        let usedW = 100;
        for (const lw of [100, 84, 72]) {
          for (let y = 8; y <= h - 56; y += 10) {
            for (let x = 8; x <= w - lw - 8; x += 10) {
              const trial = { l: x, t: y, r: x + lw, b: y + 44 };
              if (hits({ l: trial.l, t: trial.t, r: trial.r, b: trial.b + 8 })) continue;
              const d = Math.hypot((x + lw / 2) - o.sx, (y + 22) - o.sy);
              if (d < best) { best = d; box = trial; usedW = lw; }
            }
          }
          if (box) break;
        }
        if (!box && el.classList.contains('bus')) {
          const blocked = (trial) => {
            const z = { l: trial.l - 8, t: trial.t - 8, r: trial.r + 8, b: trial.b + 8 };
            if (z.l < 2 || z.t < 2 || z.r > w - 2 || z.b > h - 2) return true;
            if (obstacles.some((p) => touches(z, p))) return true;
            for (const other of items) {
              if (other.it === o.it || other.it.el.style.opacity === '0' || other.it.el.classList.contains('bus')) continue;
              if (touches(z, rectOf(other.it))) return true;
            }
            return false;
          };
          let best = 1e9;
          for (const lw of [72, 44]) {
            for (let y = 8; y <= h - 52; y += 8) {
              for (let x = 8; x <= w - lw - 8; x += 8) {
                const trial = { l: x, t: y, r: x + lw, b: y + 44 };
                if (blocked(trial)) continue;
                const d = Math.hypot((x + lw / 2) - o.sx, (y + 22) - o.sy);
                if (d < best) { best = d; box = trial; usedW = lw; }
              }
            }
            if (box) break;
          }
        }
        if (!box) continue;
        el.classList.add('is-compact');
        el.classList.toggle('is-icon', usedW <= 44);
        el.style.width = `${usedW}px`;
        it._lw = usedW;
        it._lh = 44;
        it._lx = (box.l + box.r) / 2;
        it._lift = 0;
        it._sx = o.sx;
        it._sy = box.b;
        reveal(it);
        commit(it);
        placed.push({ l: box.l - 10, t: box.t - 10, r: box.r + 10, b: box.b + 18 });
      }
    }
    function placeTourPins() {
      const tours = items.filter((o) => o.it.el.classList.contains('tour-pin') && !o.it.el.hidden);
      if (!tours.length) return;
      const overview = (document.documentElement.dataset.view || 'intro') === 'intro';
      if (!overview) { tours.forEach((o) => hideLabel(o.it)); return; }
      const blocks = [];
      const add = (b, pad = 8) => { if (b && b.r > b.l + 2 && b.b > b.t + 2) blocks.push({ l: b.l - pad, t: b.t - pad, r: b.r + pad, b: b.b + pad }); };
      for (const p of panels) add(p, 8);
      for (const o of items) {
        if (o.it.el.classList.contains('tour-pin')) continue;
        if (o.it.el.style.opacity === '0' || o.it.el.hidden) continue;
        add(rectOf(o.it), 22);
      }
      const raw = [];
      for (const p of panels) raw.push({ l: p.l, t: p.t, r: p.r, b: p.b });
      for (const o of items) {
        if (o.it.el.classList.contains('tour-pin')) continue;
        if (o.it.el.style.opacity === '0' || o.it.el.hidden) continue;
        raw.push(rectOf(o.it));
      }
      const hits = (box) => box.l < 4 || box.t < 4 || box.r > w - 4 || box.b > h - 4 || blocks.some((p) => overlap(box, p));
      const clearOfFixed = (box) => {
        const pad = { l: box.l - 12, t: box.t - 12, r: box.r + 12, b: box.b + 12 };
        return pad.l >= 2 && pad.t >= 2 && pad.r <= w - 2 && pad.b <= h - 2 && !raw.some((p) => overlap(pad, p));
      };
      const seek = (o, lw, lh, wide) => {
        const step = lw + 8;
        const steps = wide ? [0, step, -step, step * 2, -step * 2, step * 3, -step * 3] : [0, step, -step];
        const downs = wide ? [0, 48, -48, 96, -96] : [0, 52, -52];
        for (const dy of downs) {
          for (const dx of steps) {
            const cx = Math.min(w - 8 - lw / 2, Math.max(8 + lw / 2, o.sx + dx));
            const top = Math.min(h - 8 - lh, Math.max(8, o.sy - lh - 10 + dy));
            const box = { l: cx - lw / 2, t: top, r: cx + lw / 2, b: top + lh };
            if (hits(box)) continue;
            return box;
          }
        }
        return null;
      };
      const placeFound = (it, o, found, compact) => {
        it.el.classList.toggle('is-compact', compact);
        it.el.style.width = `${Math.round(found.r - found.l)}px`;
        it._lw = found.r - found.l;
        it._lh = 44;
        it._lx = (found.l + found.r) / 2;
        it._lift = 0;
        it._sx = o.sx;
        it._sy = found.b;
        reveal(it);
        commit(it);
        blocks.push({ l: found.l - 12, t: found.t - 12, r: found.r + 12, b: found.b + 16 });
      };
      tours.forEach((o, i) => {
        const it = o.it;
        if (!it.leader) {
          it.leader = document.createElement('i');
          it.leader.className = 'leader';
          it.el.parentNode?.appendChild(it.leader);
        }
        const off = !o.vis || o.sx < 8 || o.sx > w - 8 || o.sy < 8 || o.sy > h - 8;
        if (off) {
          o.sx = Math.min(w - 36, Math.max(120, w * 0.46) + i * 6);
          o.sy = Math.min(h - 36, Math.max(96, h * 0.38));
        }
        const chars = it.el.querySelector('.tour-name')?.textContent.length || 12;
        const fullW = Math.min(w > 800 ? 220 : 176, Math.max(128, chars * (document.documentElement.lang === 'ka' ? 8.6 : document.documentElement.lang === 'ru' ? 7.6 : 7) + 40));
        let found = off ? null : seek(o, fullW, 44, false);
        let compact = false;
        if (!found) { found = seek(o, 44, 44, true); compact = true; }
        if (!found) { hideLabel(it); it.el.classList.remove('is-compact'); it.el.style.width = ''; return; }
        placeFound(it, o, found, compact);
      });
      if (precise) {
        const gap = 8;
        const touch = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
        const cr = container.getBoundingClientRect();
        const live = [];
        for (const el of document.querySelectorAll('.label')) {
          if (el.classList.contains('tour-pin') || el.style.opacity === '0' || el.hidden) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 2) continue;
          live.push({ l: r.left - cr.left, t: r.top - cr.top, r: r.right - cr.left, b: r.bottom - cr.top });
        }
        const avoid = [];
        for (const el of document.querySelectorAll('#intro, #explorer, .sheet, .layers, .tools, .header, #hint, #block-picker, #places-panel, .crumbs, #view-toggle, #back-list')) {
          if (el.hidden) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) continue;
          avoid.push({ l: r.left - cr.left, t: r.top - cr.top, r: r.right - cr.left, b: r.bottom - cr.top });
        }
        const obstacles = avoid.concat(live);
        const taken = [];
        const pinGap = 8;
        const free = (box) => {
          if (box.l < 4 || box.t < 4 || box.r > w - 4 || box.b > h - 4) return false;
          const z = { l: box.l - gap, t: box.t - gap, r: box.r + gap, b: box.b + gap };
          if (obstacles.some((p) => touch(z, p))) return false;
          const zp = { l: box.l - pinGap, t: box.t - pinGap, r: box.r + pinGap, b: box.b + pinGap };
          return !taken.some((p) => touch(zp, p));
        };
        const size = 44;
        for (const o of tours) {
          const cur = o.it.el.style.opacity === '0' ? null : (() => { const r = o.it.el.getBoundingClientRect(); return { l: r.left - cr.left, t: r.top - cr.top, r: r.right - cr.left, b: r.bottom - cr.top }; })();
          if (cur && free(cur)) { taken.push(cur); continue; }
          let spot = null;
          let best = 1e9;
          const drawn = (trial) => {
            const cx = (trial.l + trial.r) / 2;
            if (Math.abs(cx - o.sx) <= 1) return trial;
            return { l: trial.l, t: trial.t - 14, r: trial.r, b: trial.b - 14 };
          };
          for (let y = 8; y <= h - size - 8; y += 8) {
            for (let x = 8; x <= w - size - 8; x += 8) {
              const trial = drawn({ l: x, t: y, r: x + size, b: y + size });
              if (!free(trial)) continue;
              const d = Math.hypot((x + size / 2) - o.sx, (trial.t + size / 2) - o.sy);
              if (d < best) { best = d; spot = { l: x, t: y, r: x + size, b: y + size }; }
            }
          }
          if (!spot) { hideLabel(o.it); o.it.el.classList.remove('is-compact'); continue; }
          placeFound(o.it, o, spot, true);
          const placed = o.it.el.getBoundingClientRect();
          taken.push({ l: placed.left - cr.left, t: placed.top - cr.top, r: placed.right - cr.left, b: placed.bottom - cr.top });
        }
      }
    }
  }

  // render-on-demand loop
  let needs = true, labelsDirty = true, anim = null, autoRotate = false;
  function request() { needs = true; labelsDirty = true; }
  function requestPaint() { needs = true; }
  let shadowNeeds = true; function shadowsDirty() { shadowNeeds = true; }
  controls.addEventListener('change', () => { clampTarget(); request(); });
  function clampTarget() {
    const t = controls.target;
    const r = Math.hypot(t.x, t.z);
    if (r > 520) { t.x *= 520 / r; t.z *= 520 / r; }
    t.y = THREE.MathUtils.clamp(t.y, 0, 150);
    const offset = camera.position.clone().sub(t);
    const dist = offset.length() || 1;
    const max = controls.maxDistance;
    const min = controls.minDistance;
    if (dist > max) camera.position.copy(t).addScaledVector(offset, max / dist);
    else if (dist < min) camera.position.copy(t).addScaledVector(offset, min / dist);
  }
  const clock = new THREE.Clock();
  function loop() {
    requestAnimationFrame(loop);
    const dt = clock.getDelta();
    if (anim) { anim.t = Math.min(1, anim.t + dt / anim.dur); const k = anim.t < 0.5 ? 4 * anim.t ** 3 : 1 - (-2 * anim.t + 2) ** 3 / 2; camera.position.lerpVectors(anim.p0, anim.p1, k); controls.target.lerpVectors(anim.t0, anim.t1, k); if (anim.t >= 1) { anim = null; if (armAfterFly) { armAfterFly = false; armRealLimits(); } } needs = true; labelsDirty = true; }
    if (autoRotate) { controls.autoRotate = true; controls.autoRotateSpeed = 0.6; } else controls.autoRotate = false;
    const moved = controls.update(dt);
    const moving = moved || !!anim || autoRotate;
    if (moving || needs) {
      if (shadowNeeds && renderer.shadowMap.enabled) { renderer.shadowMap.needsUpdate = true; shadowNeeds = false; }
      renderer.render(scene, camera);
      if (moving) { updateLabels(false); labelsDirty = true; }
      else if (labelsDirty) { updateLabels(true); labelsDirty = false; }
      needs = false;
      window.__sakeniStats = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, dpr: renderer.getPixelRatio(), shadows: renderer.shadowMap.enabled };
    } else if (labelsDirty) { updateLabels(true); labelsDirty = false; }
  }
  document.fonts?.ready?.then(() => request());
  setLight('day');
  await step(0.95);
  if (renderer.compileAsync) { try { await renderer.compileAsync(scene, camera); } catch (e) {} }
  await step(1);
  loop();

  function flyTo(pos, target, dur = 1.3) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) dur = 0.01;
    anim = { t: 0, dur, p0: camera.position.clone(), p1: pos.clone(), t0: controls.target.clone(), t1: target.clone() };
  }
  const views = {
    overview: () => {
      if (realCam && realView) {
        flyTo(new THREE.Vector3(...realView.pos), new THREE.Vector3(...realView.look));
        armAfterFly = true;
      }
      else { const h = homeView(); flyTo(new THREE.Vector3(...h.pos), new THREE.Vector3(...h.look)); }
    },
    towers: () => {
      if (camera.aspect < 0.8) { const k = 1.6; flyTo(new THREE.Vector3(-150 * k, 210 * k, 260 * k), new THREE.Vector3(10, 60, 10)); }
      else flyTo(new THREE.Vector3(188, 210, -228), new THREE.Vector3(10, 60, 10));
    },
    neighborhood: () => flyTo(new THREE.Vector3(-520, 620, 700), new THREE.Vector3(30, 0, 0)),
    map: () => flyTo(new THREE.Vector3(0.1, 980, 1), new THREE.Vector3(0, 0, 0)),
  };
  function focusTower(id) {
    const tw = towers.get(id); const p = tw.group.position;
    if (realCam && realView) {
      const eye = new THREE.Vector3(...realView.pos);
      const aim = new THREE.Vector3(p.x, 48, p.z);
      flyTo(eye, aim, 0.8);
      armAfterFly = true;
      return;
    }
    const dir = new THREE.Vector3(-0.55, 0, 1).normalize();
    flyTo(new THREE.Vector3(p.x + dir.x * 270, 175, p.z + dir.z * 270), new THREE.Vector3(p.x, 62, p.z));
  }
  function clearBand() {
    const canvas = renderer.domElement.getBoundingClientRect();
    const inMiddle = (rect) => rect.width > 8 && rect.height > 8 && rect.right > canvas.left + canvas.width * 0.28 && rect.left < canvas.left + canvas.width * 0.72;
    let top = 8;
    for (const sel of ['.header', '#crumbs', '#scene-range', '#scene-legend']) {
      const el = document.querySelector(sel);
      if (!el || el.hidden) continue;
      const r = el.getBoundingClientRect();
      if (r.bottom <= canvas.top || r.top > canvas.top + canvas.height * 0.55) continue;
      if (sel === '#scene-legend') {
        if (r.height > 8) top = Math.max(top, r.bottom - canvas.top + 4);
        continue;
      }
      if (sel !== '.header' && !inMiddle(r)) continue;
      top = Math.max(top, r.bottom - canvas.top + 4);
    }
    let bot = canvas.height - 8;
    for (const sel of ['#explorer', '.layers', 'footer', '.hint']) {
      const el = document.querySelector(sel);
      if (!el || el.hidden) continue;
      const r = el.getBoundingClientRect();
      if (!inMiddle(r) || r.top >= canvas.bottom || r.bottom < canvas.top + canvas.height * 0.4) continue;
      bot = Math.min(bot, r.top - canvas.top - 4);
    }
    if (bot - top < 96) bot = Math.min(canvas.height - 8, top + 96);
    return { top, bot, h: canvas.height, w: canvas.width };
  }
  function screenOf(eye, aim, point, height, aspect) {
    const cam = camera.clone();
    cam.position.copy(eye);
    cam.up.set(0, 1, 0);
    cam.lookAt(aim);
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const v = point.clone().project(cam);
    return { x: (v.x * 0.5 + 0.5) * (height * aspect), y: (1 - v.y) * 0.5 * height };
  }
  function screenYOf(eye, aim, point, height, aspect) {
    return screenOf(eye, aim, point, height, aspect).y;
  }
  function frameTowerSpan(id, yLow, yHigh) {
    const tw = towers.get(id); if (!tw) return;
    const p = tw.group.position;
    const T = tw.T;
    const band = clearBand();
    const aspect = band.w / Math.max(1, band.h);
    const pad = 2;
    const topLimit = band.top + pad;
    const botLimit = Math.max(topLimit + 80, band.bot - pad);
    const avail = botLimit - topLimit;
    const dir = new THREE.Vector3(-0.42, 0.08, 1).normalize();
    const front = dir.clone(); front.y = 0; if (front.lengthSq() > 0) front.normalize();
    const rad = towerRadius(T);
    const high = new THREE.Vector3(p.x, yHigh, p.z).addScaledVector(front, rad * 0.9);
    const low = new THREE.Vector3(p.x, yLow, p.z).addScaledVector(front, rad * 0.9);
    const span = Math.max(FLOOR_H, yHigh - yLow);
    const floors = Math.max(1, Math.round(span / FLOOR_H));
    const fov = THREE.MathUtils.degToRad(camera.fov);
    let aimY = (yLow + yHigh) / 2;
    let dist = (span * band.h / Math.max(48, avail)) / (2 * Math.tan(fov / 2));
    const sample = (d, ay) => {
      const aim = new THREE.Vector3(p.x, ay, p.z);
      const eye = aim.clone().addScaledVector(dir, d);
      return { yTop: screenYOf(eye, aim, high, band.h, aspect), yBot: screenYOf(eye, aim, low, band.h, aspect) };
    };
    for (let i = 0; i < 12; i++) {
      const view = sample(dist, aimY);
      if (!Number.isFinite(view.yTop) || !Number.isFinite(view.yBot) || view.yBot <= view.yTop + 4) { dist *= 1.12; continue; }
      const spanPx = view.yBot - view.yTop;
      const mid = (view.yTop + view.yBot) / 2;
      aimY -= Math.min(22, Math.max(-22, (mid - (topLimit + botLimit) / 2) * (span / spanPx)));
      const target = Math.min(avail, Math.max(floors * 27, avail * 0.78));
      if (view.yTop < topLimit || view.yBot > botLimit || spanPx > avail) dist *= Math.max(1.06, spanPx / Math.max(40, avail - 4));
      else if (spanPx < target - 6) dist *= Math.max(0.94, spanPx / target);
    }
    dist = Math.max(40, Math.min(2400, dist));
    const aim = new THREE.Vector3(p.x, aimY, p.z);
    flyTo(aim.clone().addScaledVector(dir, dist), aim, 0.55);
  }
  function fitBlock(id) {
    if (matchMedia('(min-width: 769px)').matches) return;
    frameTowerSpan(id, PODIUM_H, towers.get(id)?.T.topY ?? TOP_Y);
  }
  function focusFloorSpan(id, lo, hi) {
    frameTowerSpan(id, floorElevation(lo) ?? (lo - 1) * FLOOR_H, floorTop(hi) ?? hi * FLOOR_H);
  }
  function floorScreenPoint(id, floor) {
    const bands = floorBands.filter((b) => b.userData.id === id && b.userData.floor === floor && b.visible);
    if (!bands.length) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector3();
    let best = null;
    let bestD = Infinity;
    const midX = rect.left + rect.width * 0.42;
    for (const band of bands) {
      band.updateWorldMatrix(true, false);
      const pos = band.geometry.attributes.position;
      for (let i = 0; i + 1 < pos.count; i += 2) {
        const a = new THREE.Vector3().fromBufferAttribute(pos, i);
        const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1);
        v.copy(a).add(b).multiplyScalar(0.5);
        band.localToWorld(v);
        const p = v.clone().project(camera);
        if (p.z < -1 || p.z > 1) continue;
        const x = (p.x * 0.5 + 0.5) * rect.width + rect.left;
        const y = (-p.y * 0.5 + 0.5) * rect.height + rect.top;
        if (x < rect.left + 4 || x > rect.right - 4 || y < rect.top + 4 || y > rect.bottom - 4) continue;
        if (document.elementFromPoint(x, y) !== renderer.domElement) continue;
        const hit = pick({ clientX: x, clientY: y });
        if (hit?.kind !== 'floor' || hit.id !== id || hit.floor !== floor) continue;
        const d = Math.abs(x - midX);
        if (d < bestD) { bestD = d; best = { x, y }; }
      }
    }
    return best;
  }
  let savedView = null;
  function rememberView() {
    if (savedView) return;
    savedView = { pos: camera.position.clone(), target: controls.target.clone() };
  }
  function restoreView() {
    if (!savedView) return;
    const s = savedView;
    savedView = null;
    flyTo(s.pos, s.target, 0.7);
  }
  function focusFloor(id, floor) {
    const tw = towers.get(id); if (!tw) return;
    const p = tw.group.position;
    const y = (floorElevation(floor) ?? (floor - 1) * FLOOR_H) + FLOOR_H * 0.4;
    if (realCam && realView) {
      rememberView();
      flyTo(new THREE.Vector3(...realView.pos), new THREE.Vector3(p.x, y, p.z), 0.8);
      armAfterFly = true;
      return;
    }
    rememberView();
    const { T } = tw;
    const rad = towerRadius(T) + 8;
    const band = clearBand();
    const aspect = band.w / Math.max(1, band.h);
    const canvas = renderer.domElement.getBoundingClientRect();
    let left = 28;
    let right = band.w - 84;
    const panel = document.querySelector('#explorer:not([hidden])') || document.querySelector('#intro:not([hidden])');
    if (panel && panel.offsetParent) {
      const r = panel.getBoundingClientRect();
      if (r.width > 80 && r.height > 120 && r.right < canvas.left + canvas.width * 0.62) left = Math.max(left, r.right - canvas.left + 28);
    }
    const availW = Math.max(160, right - left);
    const fov = THREE.MathUtils.degToRad(camera.fov);
    // Sakeni's plate is long (62 m) and is seen across its length, so it needs more room than a compact plate.
    let dist = (rad * 3.0) / (2 * Math.tan(fov / 2));
    dist = Math.max(80, Math.min(300, dist));
    // Sakeni: the long side runs east–west, so the floor view looks from the south-east, more along the plate than across it.
    const dir = new THREE.Vector3(0.36, 1, 0.25).normalize();
    const camRight = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const center = new THREE.Vector3(p.x, y, p.z);
    const aim = center.clone();
    const clearX = left + availW / 2;
    const eyeFor = (a) => a.clone().addScaledVector(dir, dist);
    const c0 = screenOf(eyeFor(aim), aim, center, band.h, aspect);
    const aimR = aim.clone().addScaledVector(camRight, 6);
    const cR = screenOf(eyeFor(aimR), aimR, center, band.h, aspect);
    const per = (cR.x - c0.x) / 6;
    if (Math.abs(per) > 0.05) {
      const shift = Math.max(-1.6 * rad, Math.min(1.6 * rad, (c0.x - clearX) / per));
      aim.addScaledVector(camRight, shift);
    }
    const rim = screenOf(eyeFor(aim), aim, center.clone().add(new THREE.Vector3(rad, 0, 0)), band.h, aspect);
    const c1 = screenOf(eyeFor(aim), aim, center, band.h, aspect);
    const span = Math.abs(rim.x - c1.x) * 2.2;
    if (span > availW * 0.72) dist *= Math.min(1.6, span / (availW * 0.72));
    dist = Math.max(80, Math.min(320, dist));
    flyTo(aim.clone().addScaledVector(dir, dist), aim, 0.85);
  }
  function cutawayState() {
    if (!activeTower || !openFloor) return null;
    const offset = camera.position.clone().sub(controls.target);
    const above = floorBands.filter((b) => b.userData.id === openFloor.id && b.userData.floor > openFloor.floor && b.visible).length;
    return {
      id: openFloor.id,
      floor: openFloor.floor,
      roof: activeTower.roofG.visible,
      ghost: activeTower.ghost.visible,
      apts: aptMeshes.length,
      floorsAbove: above,
      overhead: offset.y > Math.hypot(offset.x, offset.z) * 1.4,
    };
  }
  let highlighted = null;
  function highlightTower(id) { towers.forEach((tw, k) => { tw.ring.visible = k === id; }); highlighted = id; request(); }

  // picking
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  function pick(ev) {
    const r = renderer.domElement.getBoundingClientRect(); ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (aptMeshes.length) { const h = ray.intersectObjects(aptMeshes, false)[0]; if (h) return h.object.userData; }
    const objs = []; towers.forEach((tw) => tw.group.traverse((o) => {
      const kind = o.userData?.kind;
      if (o.isMesh && o.visible && (kind === 'tower' || kind === 'floor' || kind === 'roof')) objs.push(o);
    }));
    const hits = ray.intersectObjects(objs, false).filter((h) => !activeTower || h.object.userData.id !== activeTower.T.id || h.point.y <= activeTower.clip.constant + 0.1);
    return hits[0]?.object.userData || null;
  }
  let down = null;
  let rangeSwipe = false;
  let swipe = null;
  function setRangeSwipe(on) { rangeSwipe = !!on; if (!rangeSwipe) controls.enabled = true; }
  renderer.domElement.addEventListener('pointerdown', (e) => {
    down = [e.clientX, e.clientY];
    swipe = rangeSwipe ? { x: e.clientX, y: e.clientY, vertical: false } : null;
    autoRotate = false;
  }, true);
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!swipe) return;
    const dy = e.clientY - swipe.y;
    const dx = e.clientX - swipe.x;
    if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx)) {
      swipe.vertical = true;
      controls.enabled = false;
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (swipe?.vertical && Math.abs(e.clientY - swipe.y) > 48) {
      const dir = e.clientY < swipe.y ? 1 : -1;
      controls.enabled = true;
      swipe = null;
      down = null;
      onRangeSwipe?.(dir);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    controls.enabled = true;
    swipe = null;
  }, true);
  renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; autoRotate = false; });
  renderer.domElement.addEventListener('pointerup', (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) onPick?.(pick(e)); down = null; });
  let hoverT = 0;
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const now = performance.now();
    if (now - hoverT < 60) return;
    hoverT = now;
    const h = pick(e);
    renderer.domElement.style.cursor = h ? 'pointer' : '';
    const next = h?.kind === 'floor' ? { id: h.id, floor: h.floor } : null;
    if ((next?.id || null) !== (hotFloor?.id || null) || (next?.floor || null) !== (hotFloor?.floor || null)) {
      hotFloor = next;
      toneFloorBands();
      request();
    }
    onHover?.(h, e);
  });

  function frame() { const w = container.clientWidth, h = container.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; if (w < 820 && !realCam) camera.setViewOffset(w, h, 0, h * 0.17, w, h); else camera.clearViewOffset(); camera.updateProjectionMatrix(); request(); }
  frame();
  const ro = new ResizeObserver(frame);
  ro.observe(container);

  function applyRealGrade(view) {
    const el = THREE.MathUtils.degToRad(view.sunEl), az = THREE.MathUtils.degToRad(view.sunAz);
    sun.position.set(Math.sin(az) * Math.cos(el) * 700, Math.sin(el) * 700, -Math.cos(az) * Math.cos(el) * 700);
    sun.target.position.set(0, 0, 0);
    sun.color.setHex(0xfff1d0);
    sun.intensity = 2.7;
    hemi.intensity = 0.45;
    hemi.color.setHex(0xfff4e4);
    hemi.groundColor.setHex(0x8d7964);
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.06;
    scene.background = null;
    scene.fog = new THREE.FogExp2(0xb9c6ce, 0.00115);
    shadowsDirty();
    request();
  }
  function setRealEnv(tex) {
    if (!pmrem) pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(tex).texture;
    if (realEnv) realEnv.dispose();
    realEnv = env;
    scene.environment = env;
  }
  function ensureContactShadows() {
    if (shadowGroup) return;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 6, 64, 64, 64);
    grd.addColorStop(0, 'rgba(0,0,0,0.72)');
    grd.addColorStop(0.42, 'rgba(0,0,0,0.34)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const map = new THREE.CanvasTexture(c);
    shadowGroup = new THREE.Group();
    for (const [, tw] of towers) {
      const T = tw.T;
      const rad = towerRadius(T) + 16;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(rad, 40), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, color: 0x000000, toneMapped: false }));
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(T.x, 0.35, T.z);
      disc.renderOrder = 2;
      shadowGroup.add(disc);
    }
    scene.add(shadowGroup);
  }
  function armRealLimits() {
    const offset = camera.position.clone().sub(controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    controls.minDistance = Math.max(18, sph.radius * 0.82);
    controls.maxDistance = sph.radius * 1.22;
    controls.minPolarAngle = Math.max(0.25, sph.phi - 0.26);
    controls.maxPolarAngle = Math.min(1.35, sph.phi + 0.2);
    controls.minAzimuthAngle = sph.theta - 0.65;
    controls.maxAzimuthAngle = sph.theta + 0.65;
  }
  function restoreRealCamera() {
    controls.minDistance = 25;
    controls.maxDistance = 1100;
    controls.minPolarAngle = 0.05;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minAzimuthAngle = -Infinity;
    controls.maxAzimuthAngle = Infinity;
    camera.fov = 38;
    camera.updateProjectionMatrix();
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    if (realEnv) { realEnv.dispose(); realEnv = null; }
    scene.environment = null;
  }
  return {
    renderer, camera, controls, setLight, views, focusTower, focusFloor, focusFloorSpan, fitBlock, floorScreenPoint, setRangeSwipe, paintFloorBands, highlightTower, buildFloor, clearFloor, cutawayState, recolorApts, addLabel, request,
    tourAnchors: [1, 2, 3].map((id) => ({ id, x: REAL_VIEWS[id].pos[0], y: REAL_VIEWS[id].pos[1], z: REAL_VIEWS[id].pos[2] })),
    focusPoint(x, z) { flyTo(new THREE.Vector3(x - 70, 60, z + 110), new THREE.Vector3(x, 8, z), 0.85); },
    setLayer(name, on) { if (name === 'labels') return; layerWant[name] = on; applyLayerVis(); shadowsDirty(); request(); },
    setRealView(id) {
      if (id === 'standard') {
        panoToken++;
        realOn = false;
        realCam = false;
        realView = null;
        armAfterFly = false;
        if (sky) sky.visible = false;
        restoreRealCamera();
        applyLayerVis();
        setLight(mode);
        return;
      }
      const n = Number(id);
      const view = REAL_VIEWS[n];
      if (!view) return;
      realCam = true;
      realView = view;
      flyTo(new THREE.Vector3(...view.pos), new THREE.Vector3(...view.look));
      armAfterFly = true;
      camera.fov = view.fov;
      camera.updateProjectionMatrix();
      const token = ++panoToken;
      const maxTex = renderer.capabilities.maxTextureSize || 4096;
      const coarse = matchMedia('(pointer: coarse), (max-width: 899px)').matches;
      const hi = coarse ? (maxTex >= 4096 ? '4k' : '2k') : (maxTex >= 8192 ? '8k' : '4k');
      const root = `${import.meta.env.BASE_URL}panos/view${n}-`;
      const loader = new THREE.TextureLoader();
      const prep = (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        return tex;
      };
      const mount = (tex, { env = false } = {}) => {
        if (token !== panoToken) { tex.dispose(); return; }
        prep(tex);
        if (!sky) {
          const res = coarse ? 40 : 72;
          sky = new GroundedSkybox(tex, view.height, 1600, res);
          sky.material.fog = false;
          sky.material.depthWrite = false;
          sky.frustumCulled = false;
          sky.renderOrder = -1;
          sky.raycast = () => {};
          scene.add(sky);
          ensureContactShadows();
        } else if (sky.material.map && sky.material.map !== tex) {
          sky.material.map.dispose();
          sky.material.map = tex;
        }
        sky.position.y = view.height;
        sky.rotation.y = view.yaw;
        sky.visible = true;
        if (env) setRealEnv(tex);
        realOn = true;
        scene.background = null;
        applyRealGrade(view);
        applyLayerVis();
        camera.fov = view.fov;
        camera.updateProjectionMatrix();
        request();
      };
      const load = (size) => new Promise((resolve, reject) => {
        loader.load(`${root}${size}.webp`, resolve, undefined, () => {
          loader.load(`${root}${size}.jpg`, resolve, undefined, reject);
        });
      });
      load('2k').then((tex) => {
        mount(tex, { env: true });
        if (hi === '2k') return null;
        return load(hi).then((big) => mount(big));
      }).catch(() => {});
    },
    zoom(f) { const d = camera.position.clone().sub(controls.target).multiplyScalar(f); if (d.length() > controls.minDistance && d.length() < controls.maxDistance) camera.position.copy(controls.target).add(d); request(); },
    nudge(dTheta, dPhi) {
      const offset = camera.position.clone().sub(controls.target);
      const sph = new THREE.Spherical().setFromVector3(offset);
      sph.theta += dTheta || 0;
      sph.phi = THREE.MathUtils.clamp(sph.phi + (dPhi || 0), 0.25, Math.PI / 2 - 0.08);
      offset.setFromSpherical(sph);
      camera.position.copy(controls.target).add(offset);
      request();
    },
    toggleRotate() { autoRotate = !autoRotate; return autoRotate; },
    stats: () => ({ ...window.__sakeniStats, neighbourTris: nb.tris, trees: tp.length }),
    towerLabelPos: (id) => towers.get(id).label,
  };
}
