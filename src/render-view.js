// Frame-sequence spinner. Frames and polygons come from public/data/render-frames.json.
// Floor bands are clipped out of each block silhouette so a later mask pass can replace them.

import { floorBandFill, floorFreeShare } from './floor-match.js';
import { PROJECT } from './project.config.js';
// Render floor bands are clear until hovered (style.css paints the floor under the pointer).
const FLOOR_BAND_NEUTRAL = 'transparent';

const BASE = import.meta.env.BASE_URL;
const GREEN = '#8A9B48';
const CLAY = '#E78E75';

function pts(poly) { return poly.map((p) => p.join(',')).join(' '); }

function blockBadge(id, poly, fit, hasData, lift) {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const y0 = Math.min(...ys);
  const span = Math.max(...ys) - y0;
  // Facade traces stop at the roof. lift is a fraction of the tower height: positive sits
  // the name above the trace, on the slab; the night trace already reaches the roof.
  const cy = Math.max(12, y0 - span * lift);
  const r = fit > 0 ? Math.min(span * 0.09, Math.max(16, 15 / fit)) : 20;
  const fill = hasData ? '#d9714f' : '#1a1120';
  const color = hasData ? '#1a1120' : '#f0ebd4';
  const sw = Math.max(1.2, r * 0.08);
  const font = (r * (id.length > 2 ? 0.62 : id.length > 1 ? 0.78 : 0.92)).toFixed(1);
  return `<g class="block-num" pointer-events="none" aria-hidden="true"><circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="rgba(255,255,255,.92)" stroke-width="${sw}"/><text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" fill="${color}" font-size="${font}" font-weight="700" font-family="Ping Gel, Effra, system-ui, sans-serif">${PROJECT.blocks.find((b) => b.id === id)?.mark || id}</text></g>`;
}

function roofPoly(poly, fit) {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const span = y1 - y0;
  if (!(span > 0)) return null;
  const cap = span * 0.09;
  const gap = fit > 0 ? 6 / fit : 3;
  const bot = Math.max(y0 + span * 0.04, y0 + cap - gap);
  return { poly: [[x0, y0], [x1, y0], [x1, bot], [x0, bot]], y0, y1, yCut: y0 + cap };
}

function belowRoof(bands, roof) {
  const span = roof.y1 - roof.y0;
  const dest = roof.y1 - roof.yCut;
  if (!(span > 0) || !(dest > 0)) return bands;
  return bands.map((band) => ({
    ...band,
    poly: band.poly.map(([x, y]) => [x, roof.yCut + ((y - roof.y0) / span) * dest]),
  }));
}

// A band can be ~10px on a phone and ~16px on a desktop. Grow the hit shape to 24px
// around the same centre. The painted slice stays put, so selecting a block does not
// zoom and a tower that already fits does not start panning.
function expandBand(poly, fit) {
  if (!(fit > 0)) return null;
  const ys = poly.map((p) => p[1]);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const h = y1 - y0;
  if (h <= 0 || h * fit >= 24) return null;
  const mid = (y0 + y1) / 2;
  const half = h / 2;
  const want = 24 / fit / 2;
  return poly.map(([x, y]) => [x, mid + ((y - mid) / half) * want]);
}

function clipHalf(poly, keep, cut) {
  if (!poly.length) return [];
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ain = keep(a);
    const bin = keep(b);
    if (ain && bin) out.push(b);
    else if (ain && !bin) out.push(cut(a, b));
    else if (!ain && bin) { out.push(cut(a, b)); out.push(b); }
  }
  return out;
}

function bandPoly(poly, y0, y1) {
  const at = (y) => (a, b) => {
    const dy = b[1] - a[1] || 1e-6;
    const t = (y - a[1]) / dy;
    return [a[0] + (b[0] - a[0]) * t, y];
  };
  let p = clipHalf(poly, (q) => q[1] >= y0 - 0.01, at(y0));
  p = clipHalf(p, (q) => q[1] <= y1 + 0.01, at(y1));
  return p.length >= 3 ? p : null;
}

function floorEdges(poly, floorMin, floorMax, k = 0.32) {
  const ys = poly.map((p) => p[1]);
  const yT = Math.min(...ys);
  const yB = Math.max(...ys);
  const n = floorMax - floorMin + 1;
  // k > 0: seen from the ground, upper floors look thinner. k < 0: aerial shot, upper floors look taller.
  const yAt = (i) => {
    const u = i / n;
    const s = Math.abs(k) < 1e-3 ? u : (Math.exp(k * u) - 1) / (Math.exp(k) - 1);
    return yT + (yB - yT) * s;
  };
  const bands = [];
  const xs = poly.map((p) => p[0]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  for (let f = floorMax; f >= floorMin; f--) {
    const i = floorMax - f;
    const y0 = yAt(i);
    const y1 = yAt(i + 1);
    let slice = bandPoly(poly, y0, y1);
    // The roof curve clips the top floor down to a few pixels. Give it the tower's width.
    if (slice) {
      const sx = slice.map((p) => p[0]);
      const narrow = Math.max(...sx) - Math.min(...sx) < (x1 - x0) * 0.45;
      if (narrow) slice = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    }
    if (slice) bands.push({ floor: f, poly: slice });
  }
  return bands;
}

// A corner view seen from the street: the floor lines slope with the perspective, so
// horizontal slices miss them. frame.edges[block] gives the facade's vertical edges as
// [[top], [bottom]] pairs from left to right (left edge, near corner, right edge). Each
// floor is the band between the same fractions along every edge.
function edgeBands(edges, floorMin, floorMax, k = 0.32) {
  const n = floorMax - floorMin + 1;
  const s = (u) => (Math.abs(k) < 1e-3 ? u : (Math.exp(k * u) - 1) / (Math.exp(k) - 1));
  const at = ([top, bot], u) => [top[0] + (bot[0] - top[0]) * u, top[1] + (bot[1] - top[1]) * u];
  const bands = [];
  for (let f = floorMax; f >= floorMin; f--) {
    const i = floorMax - f;
    const u0 = s(i / n);
    const u1 = s((i + 1) / n);
    const upper = edges.map((e) => at(e, u0));
    const lower = edges.map((e) => at(e, u1)).reverse();
    bands.push({ floor: f, poly: [...upper, ...lower] });
  }
  return bands;
}

export async function createRenderView(opts) {
  const root = document.querySelector('#render-view');
  const stage = document.querySelector('#render-stage');
  const img = document.querySelector('#render-img');
  const blur = document.querySelector('#render-blur');
  const svg = document.querySelector('#render-svg');
  const tip = document.querySelector('#render-tip');
  if (!root || !stage || !img || !svg) return null;

  const cfg = await (await fetch(`${BASE}data/render-frames.json`)).json();
  const allFrames = cfg.frames;
  let mode = 'day';
  // Same breakpoint as the landing still: phones in portrait, and short landscape phones wider than 819px.
  const narrowScreen = () => matchMedia('(max-width: 819px), (max-height: 520px) and (max-width: 1024px)').matches;
  // Every screen drops the courtyard (ეზო / view-04) and the old phone-only still.
  const pickFrames = () => {
    const list = allFrames.filter((f) => {
      // Night and sunset frames stay in the data file. The site shows the day still only.
      if ((f.mode || 'day') !== 'day') return false;
      if (f.only === 'narrow') return false;
      if (f.id === 'view-04') return false;
      return true;
    });
    return list.length ? list : allFrames.filter((f) => (f.mode || 'day') === 'day' && f.id !== 'view-04' && f.only !== 'narrow');
  };
  let frames = pickFrames();
  const QUICK_KEY = 'sakeni-quick-filter';
  let quickOpen = true;
  try { quickOpen = sessionStorage.getItem(QUICK_KEY) !== 'closed'; } catch { quickOpen = true; }
  const fade = document.querySelector('#render-fade');
  let index = 0;
  let selected = null;
  let hot = null; // "block|floor" under the pointer or last tapped, kept across redraws
  let zoom = null;
  let viewZoom = 1;
  let panX = 0;
  let panY = 0;
  // Mobile only. A first tap stores a 10-floor window; a second tap opens that floor.
  let range = null;
  let animLayout = false;
  let readySrc = '';
  const cache = new Map();

  function hiRes(frame) {
    return `${BASE}${frame.src}`;
  }
  function preload(url) {
    if (cache.has(url)) return cache.get(url);
    const p = new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve(url);
      im.onerror = () => resolve(url);
      im.src = url;
    });
    cache.set(url, p);
    return p;
  }
  function warm(i) {
    const f = frames[(i + frames.length) % frames.length];
    preload(`${BASE}${f.thumb}`);
    preload(hiRes(f));
    const n = frames[(i + 1) % frames.length];
    preload(`${BASE}${n.thumb}`);
    preload(hiRes(n));
  }

  const fileOf = (s) => (s || '').split('?')[0].split('/').pop();
  function setImage(src) {
    // The boot image and the module URL are the same file with different prefixes.
    // Crossfading that pair painted a second copy late and became the LCP element.
    if (fileOf(img.getAttribute('src')) === fileOf(src)) return;
    const prev = img.getAttribute('src');
    if (fade && prev) {
      fade.src = prev;
      fade.style.transition = 'none';
      fade.style.opacity = '1';
      void fade.offsetWidth;
      fade.style.transition = '';
      fade.style.opacity = '0';
    }
    img.src = src;
    if (blur) blur.src = src;
  }
  function towerFocus(frame) {
    const polys = Object.values(frame.blocks || {}).filter((p) => p && p.length);
    if (!polys.length) return frame.focal || [0.5, 0.45];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const poly of polys) for (const [x, y] of poly) {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y);
      x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    return [(x0 + x1) / 2 / frame.w, (y0 + y1) / 2 / frame.h];
  }
  function frameBase(frame, box) {
    const contain = Math.min(box.width / frame.w, box.height / frame.h);
    if (!narrowScreen()) return contain;
    const cover = Math.max(box.width / frame.w, box.height / frame.h);
    const polys = Object.values(frame.blocks || {}).filter((p) => p && p.length);
    let span = frame.w;
    if (polys.length) {
      let x0 = Infinity, x1 = -Infinity;
      for (const poly of polys) for (const [x] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
      span = Math.max(1, (x1 - x0) * 1.04);
    }
    // Full-height cover would hide the outer towers. Stop at the scale that still shows all four, and never smaller than the screen width.
    return Math.min(cover, Math.max(box.width / span, box.width / frame.w));
  }
  function layout() {
    const frame = frames[index];
    const box = root.getBoundingClientRect();
    if (!box.width || !box.height) return;
    stage.classList.toggle('is-anim', animLayout);
    const phone = narrowScreen();
    const base = frameBase(frame, box);
    let fit = base * viewZoom * (zoom?.scale || 1);
    let w = frame.w * fit;
    let h = frame.h * fit;
    const aim = zoom ? [zoom.x / frame.w, zoom.y / frame.h] : (phone ? towerFocus(frame) : (frame.focal || [0.5, 0.42]));
    const [fx, fy] = aim;
    const anchorY = phone ? 0.5 : (zoom ? 0.46 : 0.42);
    let left = box.width * 0.5 - fx * w + panX;
    let top = box.height * anchorY - fy * h + panY;
    if (w >= box.width) left = Math.min(0, Math.max(box.width - w, left));
    else left = (box.width - w) / 2;
    // A phone range zoom has to bring the chosen block back into the frame.
    // The overview clamp keeps the picture's left edge on screen, which hides blocks II and III.
    if (range && frame.blocks?.[selected]) {
      const xs = frame.blocks[selected].map((p) => p[0]);
      const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
      left = box.width / 2 - mid * fit;
    }
    if (h >= box.height) top = Math.min(0, Math.max(box.height - h, top));
    else top = (box.height - h) / 2;
    const edges = towerEdges();
    // The street still is cropped at the roof, so the top floor starts at the
    // top of the picture and lands under the header. Drop the overview until
    // that floor clears the header. A range zoom positions itself separately.
    if (phone && edges && !zoom && viewZoom <= 1.001) {
      const safeTop = obstructionTop() + 8;
      const safeBot = obstructionBottom() - 8;
      const room = Math.max(80, safeBot - safeTop);
      const facadePx = Math.max(1, edges.y6bot - edges.y36);
      if (facadePx * fit > room) {
        fit = room / facadePx;
        w = frame.w * fit;
        h = frame.h * fit;
        const focus = towerFocus(frame);
        left = box.width * 0.5 - focus[0] * w;
        if (w >= box.width) left = Math.min(0, Math.max(box.width - w, left));
        else left = (box.width - w) / 2;
      }
      top = safeTop - edges.y36 * fit;
    }
    // Only a manual zoom may shift the picture. Selecting a block stays on the overview.
    if (edges && (viewZoom > 1.001 || zoom)) {
      // Safe area: under the crumbs, above the frame-arrows bar.
      // Floor 36 stops at the crumbs; floor 6 stops above the bar.
      // The unpanned view stays inside the range, so a reverse gesture can always return.
      const safeTop = obstructionTop() + 8;
      const safeBot = obstructionBottom() - 8;
      const restTop = box.height * anchorY - fy * h;
      const topFor36 = safeTop - edges.y36 * fit;
      const topFor6 = safeBot - edges.y6bot * fit;
      const lo = Math.min(topFor36, topFor6, restTop);
      const hi = Math.max(topFor36, topFor6, restTop);
      top = Math.min(hi, Math.max(lo, top));
    }
    // Store the clamped pan so a reverse drag or wheel moves on the first pixel.
    panX = left - (box.width * 0.5 - fx * w);
    panY = top - (box.height * anchorY - fy * h);
    stage.classList.add('fitted');
    stage.style.width = `${w}px`;
    stage.style.height = `${h}px`;
    stage.style.transform = `translate(${left}px, ${top}px)`;
  }
  // Blocks can stop lower than the tallest one (cfg.blockFloorMax, e.g. Sakeni block B ends at floor 8).
  const maxOf = (id) => cfg.blockFloorMax?.[id] ?? cfg.floorMax ?? 36;
  function towerEdges() {
    if (!selected) return null;
    const frame = frames[index];
    const poly = frame?.blocks?.[selected];
    if (!poly?.length) return null;
    const slices = frame.edges?.[selected]
      ? edgeBands(frame.edges[selected], cfg.floorMin ?? 6, maxOf(selected), frame.floorK ?? 0.32)
      : floorEdges(poly, cfg.floorMin ?? 6, maxOf(selected), frame.floorK ?? 0.32);
    const topSlice = slices.find((s) => s.floor === maxOf(selected));
    const botSlice = slices.find((s) => s.floor === (cfg.floorMin ?? 6));
    if (!topSlice || !botSlice) return null;
    const ys = (slice) => slice.poly.map((p) => p[1]);
    return {
      y36: Math.min(...ys(topSlice)),
      y6bot: Math.max(...ys(botSlice)),
    };
  }
  function chromeBox(el, box) {
    if (!el || el.hidden) return null;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return null;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    if (r.right < box.left + 8 || r.left > box.right - 8) return null;
    if (r.bottom < box.top + 2 || r.top > box.bottom - 2) return null;
    return r;
  }
  function hitsTowerX(r, tower) {
    if (!tower) return true;
    return r.right > tower.left + 1 && r.left < tower.right - 1;
  }
  function obstructionTop(tower) {
    const box = root.getBoundingClientRect();
    let y = 0;
    for (const el of [document.querySelector('.header'), document.querySelector('#crumbs')]) {
      const r = chromeBox(el, box);
      // A crumb row on the left does not cover a tower in the middle of the frame.
      if (r && hitsTowerX(r, tower)) y = Math.max(y, r.bottom - box.top);
    }
    return Math.max(0, y);
  }
  function obstructionBottom(tower) {
    const box = root.getBoundingClientRect();
    let y = box.height;
    const r = chromeBox(root.querySelector('.render-spin'), box);
    if (r && hitsTowerX(r, tower)) y = Math.min(y, r.top - box.top);
    const fab = chromeBox(document.querySelector('#call-fab'), box);
    if (fab && hitsTowerX(fab, tower)) y = Math.min(y, fab.top - box.top);
    const list = chromeBox(document.querySelector('#render-floors'), box);
    if (list && hitsTowerX(list, tower)) y = Math.min(y, list.top - box.top);
    return y;
  }
  // Vertical pan only when some of the tower is outside the clear area,
  // or the picture has already left the default so the user can come back.
  // On a desktop the whole facade fits, so the wheel must not move it.
  function canPanY() {
    // Zoomed overview used to pan vertically. A fitted tower at the default zoom still does not.
    if (viewZoom > 1.001) return true;
    if (!selected) return false;
    const hi = root.querySelector('[data-floor="36"]');
    const lo = root.querySelector('[data-floor="6"]');
    if (!hi || !lo) return Math.abs(panY) > 0.5;
    const top = hi.getBoundingClientRect();
    const bot = lo.getBoundingClientRect();
    const tower = {
      left: Math.min(top.left, bot.left),
      right: Math.max(top.right, bot.right),
    };
    const box = root.getBoundingClientRect();
    const safeTop = box.top + obstructionTop(tower);
    const safeBot = box.top + obstructionBottom(tower);
    const needsRoom = bot.bottom > safeBot - 4 || top.top < safeTop + 4;
    // Desktop lock first. A stored pan from the clamp must not unlock a tower that fits.
    if (!narrowScreen() && !needsRoom) return false;
    if (Math.abs(panY) > 0.5) return true;
    return needsRoom;
  }
  function setZoom(next) {
    viewZoom = Math.min(3, Math.max(1, next));
    if (viewZoom <= 1.001) { viewZoom = 1; panX = 0; panY = 0; }
    layout();
  }

  // Phone widths still frame a 10-floor window so the bands are large enough to hit.
  // The tap also opens that floor's list, the same panel the 3D view opens.
  function phoneBands() {
    return matchMedia('(max-width: 768px)').matches;
  }
  function windowFor(floor) {
    const min = cfg.floorMin ?? 6;
    const max = maxOf(selected);
    const span = 10;
    let hi = Math.min(max, Math.max(floor + 4, min + span - 1));
    let lo = hi - span + 1;
    if (lo < min) { lo = min; hi = Math.min(max, lo + span - 1); }
    if (hi > max) { hi = max; lo = Math.max(min, hi - span + 1); }
    return { lo, hi };
  }
  function paintRangeLabel() {
    let label = root.querySelector('#floor-range');
    if (!label) {
      label = document.createElement('p');
      label.id = 'floor-range';
      label.className = 'floor-range';
      root.appendChild(label);
    }
    const on = !!(range && phoneBands() && selected);
    document.querySelector('#app')?.classList.toggle('is-render-range', on);
    if (!on) { label.hidden = true; return; }
    label.hidden = false;
    label.dataset.lo = String(range.lo);
    label.dataset.hi = String(range.hi);
    label.textContent = opts.t('floorSpan').replace('{lo}', range.lo).replace('{hi}', range.hi);
  }
  function focusRange(next) {
    range = { block: next.block, lo: next.lo, hi: next.hi };
    const count = range.hi - range.lo + 1;
    const topEl = svg.querySelector(`.floor-paint[data-floor="${range.hi}"]`) || svg.querySelector(`[data-floor="${range.hi}"]`);
    const botEl = svg.querySelector(`.floor-paint[data-floor="${range.lo}"]`) || svg.querySelector(`[data-floor="${range.lo}"]`);
    if (topEl && botEl) {
      const spanNow = Math.max(1, botEl.getBoundingClientRect().bottom - topEl.getBoundingClientRect().top);
      const spanAt1 = spanNow / (viewZoom || 1);
      const box = root.getBoundingClientRect();
      const sheet = document.querySelector('#explorer');
      let safeBot = obstructionBottom() - 8;
      if (sheet && !sheet.hidden) {
        const sr = sheet.getBoundingClientRect();
        if (sr.top > box.top + 80 && sr.top < box.bottom - 20) safeBot = Math.min(safeBot, sr.top - box.top - 8);
      }
      const safeTop = obstructionTop() + 36;
      const room = Math.max(count * 18, safeBot - safeTop);
      const band = room / count >= 27 ? 27 : Math.max(22, room / count);
      viewZoom = Math.min(8, Math.max(1, (count * band) / spanAt1));
    }
    layout();
    draw();
    const a = svg.querySelector(`.floor-paint[data-floor="${range.hi}"]`) || svg.querySelector(`[data-floor="${range.hi}"]`);
    const b = svg.querySelector(`.floor-paint[data-floor="${range.lo}"]`) || svg.querySelector(`[data-floor="${range.lo}"]`);
    if (a && b) {
      const box = root.getBoundingClientRect();
      const mid = (a.getBoundingClientRect().top + b.getBoundingClientRect().bottom) / 2 - box.top;
      const sheet = document.querySelector('#explorer');
      let safeBot = obstructionBottom() - 8;
      if (sheet && !sheet.hidden) {
        const sr = sheet.getBoundingClientRect();
        if (sr.top > box.top + 80 && sr.top < box.bottom - 20) safeBot = Math.min(safeBot, sr.top - box.top - 8);
      }
      const safeTop = obstructionTop() + 36;
      const dest = (safeTop + safeBot) / 2;
      panY += dest - mid;
      layout();
    }
    paintRangeLabel();
  }
  function shiftRange(delta) {
    if (!range) return;
    const span = range.hi - range.lo;
    const min = cfg.floorMin ?? 6;
    const max = maxOf(selected);
    let lo = range.lo + delta;
    let hi = lo + span;
    if (hi > max) { hi = max; lo = hi - span; }
    if (lo < min) { lo = min; hi = lo + span; }
    if (lo === range.lo && hi === range.hi) return;
    focusRange({ block: range.block, lo, hi });
  }
  function openFloor(block, floor) {
    // setBlock, which onFloor calls, clears a phone range. Frame the floors after that,
    // and always open the floor list. A tap must not stop at the block.
    const frame = phoneBands() && (!range || range.block !== block || floor < range.lo || floor > range.hi);
    const window = frame ? windowFor(floor) : null;
    opts.onFloor(block, floor);
    if (frame) focusRange({ block, ...window });
  }

  function bandFill(block, floor) {
    // null only for a block without inventory (no floor bands there); the colour itself is neutral.
    return floorBandFill(opts.apartments(), block, floor);
  }
  // "5 თავისუფალი" / "0 თავისუფალი": free apartments left on the floor, whatever the filters.
  function floorFreeLabel(block, floor) {
    return `${floorFreeShare(opts.apartments(), block, floor).free} ${opts.t('avail')}`;
  }

  function chipText(rawId, compact) {
    const b = opts.block(rawId);
    const id = PROJECT.blocks.find((x) => x.id === rawId)?.name?.[opts.lang()] || rawId;
    if (!b?.has_data) return compact ? id : `${id} ${opts.t('soon')}`;
    const n = opts.freeCount(rawId);
    return compact ? `${id} ${n}` : `${id} ${n} ${opts.t('avail')}`;
  }

  function paintModes() {
    const day = document.querySelector('#day-mode');
    const night = document.querySelector('#night-mode');
    if (day) { day.textContent = opts.t('day'); day.setAttribute('aria-pressed', String(mode === 'day')); day.setAttribute('aria-label', opts.t('day')); }
    if (night) { night.textContent = opts.t('night'); night.setAttribute('aria-pressed', String(mode === 'night')); night.setAttribute('aria-label', opts.t('night')); }
  }
  function paintChrome() {
    const dots = document.querySelector('#render-dots');
    const label = document.querySelector('#render-frame-label');
    const ph = document.querySelector('#render-ph');
    const frame = frames[index];
    paintModes();
    const spin = document.querySelector('.render-spin');
    const single = frames.length < 2;
    spin?.classList.toggle('is-single', single);
    spin?.querySelectorAll('[data-spin]').forEach((b) => { b.hidden = single; });
    if (dots) {
      dots.hidden = single;
      if (!single) dots.innerHTML = frames.map((f, i) => `<button type="button" data-frame="${i}" class="${i === index ? 'is-on' : ''} ${f.stop ? 'is-stop' : ''}" aria-label="${f.label?.[opts.lang()] || f.id}" aria-current="${i === index ? 'true' : 'false'}"></button>`).join('');
    }
    if (label) label.textContent = frame.label?.[opts.lang()] || '';
    if (ph) { ph.hidden = !frame.placeholder; ph.textContent = opts.t('placeholderFrame'); }
    const floorsBtn = document.querySelector('#render-floors');
    if (floorsBtn) {
      floorsBtn.hidden = !(selected && opts.block(selected)?.has_data);
      floorsBtn.textContent = opts.t('floorList');
    }
    const legend = document.querySelector('#floor-legend');
    if (legend) {
      // Floors are no longer coloured by status, so the green / red key stays hidden.
      legend.hidden = true;
      const green = legend.querySelector('[data-lg]');
      const red = legend.querySelector('[data-lr]');
      if (green) green.textContent = opts.t('floorLegendGreen');
      if (red) red.textContent = opts.t('floorLegendRed');
    }
    paintQuick();
    const form = document.querySelector('#render-filters');
    if (form && document.activeElement && form.contains(document.activeElement)) { paintCount(); return; }
    paintFilterForm();
  }

  // Result count for the quick filter, the same numbers the full filter sheet shows.
  function paintCount() {
    const form = document.querySelector('#render-filters');
    if (!form) return;
    const c = opts.counts();
    const n = form.querySelector('[data-rf-n]');
    const list = form.querySelector('[data-rf-list]');
    if (n) n.textContent = String(c.total);
    if (list) { list.textContent = `${opts.t('showList')} (${c.view})`; list.disabled = !c.total; }
  }
  function paintQuick() {
    const form = document.querySelector('#render-filters');
    const open = document.querySelector('#render-filters-open');
    if (form) form.hidden = !quickOpen;
    if (open) { open.hidden = quickOpen; open.textContent = opts.t('quickFilter'); }
  }
  function setQuick(on) {
    quickOpen = !!on;
    try { sessionStorage.setItem(QUICK_KEY, quickOpen ? 'open' : 'closed'); } catch { /* private mode */ }
    paintQuick();
    if (quickOpen) { paintFilterForm(); document.querySelector('#render-filters input')?.focus({ preventScroll: true }); }
    else document.querySelector('#render-filters-open')?.focus({ preventScroll: true });
  }

  function paintFilterForm() {
    const form = document.querySelector('#render-filters');
    if (!form) return;
    const f = opts.filters();
    const kinds = ['studio', '1br', '2br', '3br'];
    const sts = ['available', 'reserved', 'queue', 'sold', 'nfs'];
    form.innerHTML = `
      <div class="rf-head"><strong>${opts.t('quickFilter')}</strong><button type="button" class="x" data-rf-close aria-label="${opts.t('close')}" title="${opts.t('close')}">×</button></div>
      <fieldset><legend>${opts.t('rooms')}</legend><div class="seg">${kinds.map((k) => `<label><input type="checkbox" name="kind" value="${k}" ${f.kinds.has(k) ? 'checked' : ''}/><span>${opts.t(k)}</span></label>`).join('')}</div></fieldset>
      <fieldset><legend>${opts.t('status')}</legend><div class="seg">${sts.map((k) => `<label><input type="checkbox" name="status" value="${k}" ${f.statuses.has(k) ? 'checked' : ''}/><span>${opts.statusLabel(k)}</span></label>`).join('')}</div></fieldset>
      <fieldset><legend>${opts.t('floorRange')}</legend><div class="range"><input name="floorMin" inputmode="numeric" placeholder="${PROJECT.geometry.residentialFrom}" value="${f.floorMin}" aria-label="${opts.t('floorRange')} min"/><input name="floorMax" inputmode="numeric" placeholder="${PROJECT.geometry.residentialTo}" value="${f.floorMax}" aria-label="${opts.t('floorRange')} max"/></div></fieldset>
      <fieldset><legend>${opts.t('areaRange')}</legend><div class="range"><input name="areaMin" inputmode="decimal" placeholder="${opts.t('min')}" value="${f.areaMin}" aria-label="${opts.t('areaRange')} min"/><input name="areaMax" inputmode="decimal" placeholder="${opts.t('max')}" value="${f.areaMax}" aria-label="${opts.t('areaRange')} max"/></div></fieldset>
      <p class="rf-count" role="status"><b data-rf-n></b> ${opts.t('results')}</p>
      <button type="button" class="primary" data-rf-list></button>
      <button type="button" class="btn-ghost" data-reset>${opts.t('reset')}</button>
      ${opts.callButtons()}`;
    paintCount();
  }

  function draw() {
    const frame = frames[index];
    svg.setAttribute('viewBox', `0 0 ${frame.w} ${frame.h}`);
    const parts = [];
    const badges = [];
    const defs = [];
    const order = Object.keys(frame.blocks || {});
    const boxNow = root.getBoundingClientRect();
    const fitNow = boxNow.width ? frameBase(frame, boxNow) * viewZoom * (zoom?.scale || 1) : 0;
    for (const id of order) {
      const poly = frame.blocks[id];
      if (!poly) continue;
      badges.push(blockBadge(id, poly, fitNow, !!opts.block(id)?.has_data, frame.roofLift ?? 0.055));
      const active = selected === id;
      if (active && opts.block(id)?.has_data) {
        const box = root.getBoundingClientRect();
        const fit = box.width ? frameBase(frame, box) * viewZoom * (zoom?.scale || 1) : 0;
        const edges = frame.edges?.[id];
        const roof = edges ? null : roofPoly(poly, fit);
        const slices = edges ? edgeBands(edges, cfg.floorMin, maxOf(id), frame.floorK ?? 0.32) : roof ? belowRoof(floorEdges(poly, cfg.floorMin, maxOf(id), frame.floorK ?? 0.32), roof) : floorEdges(poly, cfg.floorMin, maxOf(id), frame.floorK ?? 0.32);
        for (const band of slices) {
          // One neutral tone for every floor (no red / green). The hover tip and the label say how many are free.
          if (!bandFill(id, band.floor)) continue;
          const tone = hot === `${id}|${band.floor}` ? 'is-neutral is-hot' : 'is-neutral';
          const label = `${opts.towerName(id)} ${opts.t('floor')} ${band.floor}, ${floorFreeLabel(id, band.floor)}`;
          const fill = FLOOR_BAND_NEUTRAL;
          const grown = expandBand(band.poly, fit)?.map(([x, y]) => [x, roof ? Math.max(y, roof.yCut) : y]);
          if (!grown) {
            parts.push(`<polygon class="floor-band ${tone}" data-block="${id}" data-floor="${band.floor}" points="${pts(band.poly)}" fill="${fill}" tabindex="-1" role="button" aria-label="${label}"/>`);
          } else {
            // The painted slice stays the measured edge for pan. The clear shape on top is the 24px target.
            parts.push(`<g class="floor-row"><polygon class="floor-paint ${tone}" data-block="${id}" data-floor="${band.floor}" points="${pts(band.poly)}" fill="${fill}" tabindex="-1" role="button" aria-label="${label}"/><polygon class="floor-band" data-block="${id}" data-floor="${band.floor}" points="${pts(grown)}" fill="transparent" aria-hidden="true"/></g>`);
          }
        }
        if (roof) parts.push(`<polygon class="tower-roof" data-block="${id}" data-roof="1" points="${pts(roof.poly)}" tabindex="-1" role="button" aria-label="${opts.t('roofTypes')}"/>`);
      } else {
        parts.push(`<polygon class="block-hit ${active ? 'is-on' : ''}" data-block="${id}" points="${pts(poly)}" tabindex="-1" role="button" aria-label="${chipText(id)}"/>`);
      }
    }
    svg.innerHTML = (defs.length ? `<defs>${defs.join('')}</defs>` : '') + parts.join('') + badges.join('');
    paintChrome();
    layout();
    paintRangeLabel();
  }

  async function showFrame(i, { immediate = false } = {}) {
    index = (i + frames.length) % frames.length;
    const frame = frames[index];
    const thumb = `${BASE}${frame.thumb}`;
    const full = hiRes(frame);
    const showing = img.currentSrc || img.src || '';
    const already = showing.includes(frame.src) || (frame.small && showing.includes(frame.small));
    if (!already && readySrc !== full) setImage(thumb);
    draw();
    warm(index);
    await preload(full);
    if (frames[index] !== frame) return;
    setImage(full);
    readySrc = full;
    img.alt = frame.label?.[opts.lang()] || 'Sakeni';
  }

  function selectBlock(id, { toggle = true, notify = false, soon = true } = {}) {
    if (id && !frames[index]?.blocks?.[id]) return;
    if (!id) selected = null;
    else if (toggle && selected === id) selected = null;
    else selected = id;
    // A chosen block is highlighted in place. It does not zoom or pan the picture.
    zoom = null;
    // Phone range zoom belongs to a floor tap, not to picking the block.
    if (phoneBands()) {
      range = null;
      viewZoom = 1;
      panX = 0;
      panY = 0;
    } else if (!(viewZoom > 1.001)) { panX = 0; panY = 0; }
    animLayout = true;
    draw();
    animLayout = false;
    if (notify) opts.onBlock?.(selected);
    // Filter and header picks apply the block even when it has no inventory. The polygon tap still explains that.
    if (soon && selected && !opts.block(selected)?.has_data) opts.onSoon(selected);
  }

  // The floor under the pointer (or the last tap) is painted; touch has no lasting hover.
  function markHot(el) {
    svg.querySelectorAll('.is-hot').forEach((h) => h.classList.remove('is-hot'));
    hot = el?.dataset?.floor ? `${el.dataset.block}|${el.dataset.floor}` : null;
    if (!hot) return;
    const paint = svg.querySelector(`.floor-paint[data-block="${el.dataset.block}"][data-floor="${el.dataset.floor}"]`) || el;
    paint.classList.add('is-hot');
  }
  function hoverTip(el, ev) {
    markHot(el);
    if (!el) { tip.hidden = true; return; }
    const id = el.dataset.block;
    const floor = el.dataset.floor;
    tip.hidden = false;
    if (el.dataset.roof) tip.textContent = opts.t('roofTypes');
    else if (floor) tip.textContent = `${opts.t('floor')} ${floor} · ${floorFreeLabel(id, +floor)}`;
    else tip.textContent = chipText(id);
    const box = root.getBoundingClientRect();
    const x = Math.min(box.width - 160, Math.max(8, (ev?.clientX || 0) - box.left + 12));
    // A finger covers the point it taps, so on touch the tip goes above it.
    const dy = ev?.pointerType === 'touch' ? -52 : 12;
    const y = Math.min(box.height - 48, Math.max(8, (ev?.clientY || 0) - box.top + dy));
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }

  svg.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('.tower-roof') || floorAtPoint(e.clientX, e.clientY) || e.target.closest?.('[data-block]');
    hoverTip(el, e);
  });
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') { tip.hidden = true; markHot(null); } });
  function insidePoly(el, x, y) {
    if (!el.isPointInFill || !el.ownerSVGElement) return false;
    const p = el.ownerSVGElement.createSVGPoint();
    p.x = x;
    p.y = y;
    const ctm = el.getScreenCTM();
    if (!ctm) return false;
    try { return el.isPointInFill(p.matrixTransform(ctm.inverse())); } catch { return false; }
  }
  function floorAtPoint(x, y) {
    // On a phone the expanded hit of floor 36 covers the painted stripe of floor 35.
    // A point inside the painted stripe wins. The desktop test is unchanged.
    if (phoneBands()) {
      const paint = [...svg.querySelectorAll('.floor-paint')].find((el) => insidePoly(el, x, y));
      if (paint) return paint;
      const band = [...svg.querySelectorAll('.floor-band')].find((el) => insidePoly(el, x, y));
      if (band) return band;
    }
    const stack = document.elementsFromPoint(x, y);
    const paint = stack.find((el) => el.classList?.contains('floor-paint'));
    if (paint) {
      const r = paint.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return paint;
    }
    if (stack.some((el) => el.classList?.contains('tower-roof'))) return null;
    // Sloped bands (a corner view) have tall boxes, so a point inside a band's own shape wins first.
    const inside = [...svg.querySelectorAll('.floor-band')].find((el) => insidePoly(el, x, y));
    if (inside) return inside;
    const bands = [...svg.querySelectorAll('.floor-band')];
    let best = null;
    let bestD = Infinity;
    for (const el of bands) {
      const r = el.getBoundingClientRect();
      if (x < r.left - 12 || x > r.right + 12) continue;
      const d = Math.abs(y - (r.top + r.height / 2));
      const reach = r.height / 2 + 0.5;
      if (d <= reach && d < bestD) { best = el; bestD = d; }
    }
    return best;
  }
  svg.addEventListener('click', (e) => {
    if (performance.now() < suppressUntil) return;
    // Overlapping 24px targets: the nearer band centre wins, including when a neighbour is painted on top.
    const floor = floorAtPoint(e.clientX, e.clientY) || e.target.closest?.('[data-floor]');
    if (floor) { openFloor(floor.dataset.block, +floor.dataset.floor); return; }
    const roof = e.target.closest?.('.tower-roof');
    if (roof) { opts.onRoof?.(roof.dataset.block); return; }
    const block = e.target.closest?.('[data-block]');
    if (block) selectBlock(block.dataset.block, { toggle: true, notify: true });
  });
  svg.addEventListener('keydown', (e) => {
    const el = e.target.closest?.('[data-block]');
    if (!el || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    if (el.classList.contains('tower-roof')) opts.onRoof?.(el.dataset.block);
    else if (el.dataset.floor) openFloor(el.dataset.block, +el.dataset.floor);
    else selectBlock(el.dataset.block, { toggle: true, notify: true });
  });

  const pointers = new Map();
  let dragX = 0; let dragY = 0; let dragAt = 0; let dragged = false; let pinchDist = 0; let suppressUntil = 0;
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.render-panel, .render-spin, .render-places, .tools, a, input, button')) return;
    // A new press is a new gesture. The previous drag must not swallow this tap.
    suppressUntil = 0;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // No pointer capture on press: Chromium sends the click to the capturing element,
    // so a captured press never reached the tower and floor polygons. Capture once a drag starts.
    dragX = e.clientX;
    dragY = e.clientY;
    dragAt = index;
    dragged = false;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      setZoom(viewZoom * (dist / (pinchDist || dist)));
      pinchDist = dist;
      dragged = true;
      return;
    }
    const dx = e.clientX - dragX;
    const dy = e.clientY - dragY;
    // A finger tap jitters. Only a clearer slide is a drag, so the click still opens the floor.
    if (!dragged && Math.hypot(dx, dy) > 24) { dragged = true; try { stage.setPointerCapture?.(e.pointerId); } catch { /* pointer already gone */ } }
    if (!dragged) return;
    // A vertical swipe moves the 10-floor window. It does not pan the picture.
    if (phoneBands() && range && Math.abs(dy) > Math.abs(dx)) return;
    // A sideways drag on a phone moves the covered picture. A tap still reaches the tower polygons.
    // Vertical drag also scrolls a tower that is taller than the screen, even at the default zoom.
    if (viewZoom > 1 || narrowScreen()) {
      panX += e.clientX - prev.x;
      if (canPanY()) panY += e.clientY - prev.y;
      layout();
      return;
    }
    if (frames.length < 2) return;
    const step = Math.round(-dx / 90);
    const next = dragAt + step;
    if (next !== index) showFrame(next, { immediate: true });
  });
  function endDrag(e) {
    if (!pointers.has(e.pointerId)) return;
    const dy = e.clientY - dragY;
    const dx = e.clientX - dragX;
    pointers.delete(e.pointerId);
    pinchDist = 0;
    if (phoneBands() && range && Math.abs(dy) > 48 && Math.abs(dy) > Math.abs(dx)) {
      shiftRange(dy < 0 ? 5 : -5);
      suppressUntil = performance.now() + 400;
      dragged = false;
      return;
    }
    // Only the click that ends a real drag is ignored, and only for a moment.
    if (dragged) suppressUntil = performance.now() + 250;
    dragged = false;
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  // An uncaptured press can be released outside the stage; forget it there too.
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  root.addEventListener('click', (e) => {
    const prev = e.target.closest('[data-spin="-1"]');
    const next = e.target.closest('[data-spin="1"]');
    if (prev || next) { if (frames.length > 1) showFrame(index + (prev ? -1 : 1)); return; }
    const dot = e.target.closest('[data-frame]');
    if (dot) { selected = null; zoom = null; opts.onBlock?.(null); showFrame(+dot.dataset.frame); return; }
    if (e.target.closest('[data-reset]')) { opts.resetFilters(); paintFilterForm(); draw(); return; }
    if (e.target.closest('[data-rf-close]')) { setQuick(false); return; }
    if (e.target.closest('#render-filters-open')) { setQuick(true); return; }
    if (e.target.closest('#render-floors')) { opts.showFloors?.(); return; }
    if (e.target.closest('[data-rf-list]')) opts.showList();
  });
  root.addEventListener('wheel', (e) => {
    if (root.hidden || !canPanY()) return;
    if (e.target.closest('input, textarea, .render-filters, .render-panel')) return;
    e.preventDefault();
    panY -= e.deltaY;
    panX -= e.deltaX;
    layout();
  }, { passive: false });
  root.addEventListener('input', (e) => {
    if (!e.target.closest('#render-filters')) return;
    const fd = new FormData(document.querySelector('#render-filters'));
    opts.readFilters(fd);
    draw();
  });

  window.addEventListener('keydown', (e) => {
    if (root.hidden) return;
    if (e.target.matches('input, textarea')) return;
    if (e.target.closest('#block-menu, #places-panel, #block-picker')) return;
    if (frames.length > 1 && e.key === 'ArrowLeft') { e.preventDefault(); showFrame(index - 1); }
    if (frames.length > 1 && e.key === 'ArrowRight') { e.preventDefault(); showFrame(index + 1); }
    if (e.key === 'Escape' && phoneBands() && range) {
      range = null; viewZoom = 1; panX = 0; panY = 0; draw();
      return;
    }
    if (e.key === 'Escape' && selected) { selected = null; zoom = null; opts.onBlock?.(null); draw(); }
  });
  const applyScreenFrames = () => {
    if (root.hidden) return;
    const id = frames[index]?.id;
    const nextList = pickFrames();
    const same = nextList.length === frames.length && nextList.every((f, i) => f.id === frames[i]?.id);
    if (same) { layout(); return; }
    frames = nextList;
    const next = frames.findIndex((f) => f.id === id);
    showFrame(next >= 0 ? next : 0, { immediate: true });
  };
  new ResizeObserver(() => { if (!root.hidden) applyScreenFrames(); }).observe(root);
  matchMedia('(max-width: 819px), (max-height: 520px) and (max-width: 1024px)').addEventListener?.('change', applyScreenFrames);

  return {
    frames: frames.length,
    async show() {
      root.hidden = false;
      document.documentElement.classList.add('boot-render');
      await showFrame(index, { immediate: true });
      const dropBoot = () => { root.style.backgroundImage = 'none'; };
      if (img.decode) img.decode().then(() => requestAnimationFrame(dropBoot)).catch(dropBoot);
      else dropBoot();
    },
    hide() {
      root.hidden = true;
      tip.hidden = true;
      document.querySelector('#app')?.classList.remove('is-render-range');
      // boot-render hides #labels (tower badges and place pills) for the first paint.
      // Leaving the render must drop it or those overlays stay display:none.
      document.documentElement.classList.remove('boot-render');
    },
    refresh() { if (!root.hidden) { paintFilterForm(); draw(); } },
    zoomBy(f) { setZoom(viewZoom * f); },
    closeQuick() { setQuick(false); },
    block() { return selected; },
    setBlock(id) { selectBlock(id || null, { toggle: false, notify: false, soon: false }); },
    mode() { return mode; },
    home() {
      viewZoom = 1; panX = 0; panY = 0; selected = null; zoom = null; range = null;
      opts.onBlock?.(null);
      animLayout = true;
      showFrame(0, { immediate: true }).then(() => { animLayout = false; });
    },
  };
}
