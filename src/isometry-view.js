// Sakeni facade drawing. Floor shapes are the outlines from the public biograpi.ge block page.
// Floors 2–8 span both blocks and are filed under block A. Green and red are ours.

import { floorIsGreen, floorShareFill } from './floor-match.js';
import { PROJECT } from './project.config.js';

const BASE = import.meta.env.BASE_URL;
const GREEN = 'rgba(139, 155, 70, 0.55)';
const RED = 'rgba(210, 42, 36, 0.55)';

export async function createIsometryView(opts) {
  const root = document.querySelector('#isometry-view');
  const svg = document.querySelector('#iso-svg');
  const tip = document.querySelector('#iso-tip');
  if (!root || !svg) return null;
  const cfg = await (await fetch(`${BASE}data/isometry-floors.json`)).json();
  if (cfg.viewBox) svg.setAttribute('viewBox', cfg.viewBox.join(' '));

  function draw() {
    const defs = [];
    const floors = cfg.floors.map((band) => {
      const free = floorIsGreen(opts.apartments(), band.block, band.floor);
      const share = floorShareFill(opts.apartments(), band.block, band.floor, GREEN, RED, 'iso');
      if (share.def) defs.push(share.def);
      const fill = share.fill || (free ? GREEN : RED);
      const label = `${opts.towerName(band.block)} ${opts.t('floor')} ${band.floor}`;
      return `<path class="iso-floor ${free ? 'is-free' : 'is-sold'}" data-block="${band.block}" data-floor="${band.floor}" d="${band.d}" fill="${fill}" tabindex="-1" role="button" aria-label="${label}"/>`;
    });
    const roofs = cfg.roofs.map((r) => {
      const label = opts.t('roofTypes');
      return `<rect class="iso-roof" data-block="${r.block}" data-roof="1" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" tabindex="-1" role="button" aria-label="${label}"/>`;
    });
    const badges = cfg.badges.map((b) => {
      const has = opts.block(b.id)?.has_data;
      const fill = has ? '#d9714f' : '#1a1120';
      const color = has ? '#1a1120' : '#f0ebd4';
      return `<g class="iso-badge" pointer-events="none" aria-hidden="true"><circle cx="${b.x}" cy="${b.y}" r="28" fill="${fill}" stroke="rgba(255,255,255,.92)" stroke-width="3"/><text x="${b.x}" y="${b.y}" text-anchor="middle" dominant-baseline="central" fill="${color}" font-size="${b.id.length > 2 ? 16 : 18}" font-weight="700" font-family="Ping Gel, Effra, system-ui, sans-serif">${b.id}</text></g>`;
    });
    svg.innerHTML = (defs.length ? `<defs>${defs.join('')}</defs>` : '') + floors.join('') + roofs.join('') + badges.join('');
  }

  function tipFor(el, ev) {
    if (!el || !tip) { if (tip) tip.hidden = true; return; }
    tip.hidden = false;
    if (el.dataset.roof) tip.textContent = opts.t('roofTypes');
    else tip.textContent = `${opts.t('floor')} ${el.dataset.floor}`;
    const box = root.getBoundingClientRect();
    tip.style.left = `${Math.min(box.width - 120, Math.max(8, ev.clientX - box.left + 14))}px`;
    tip.style.top = `${Math.min(box.height - 48, Math.max(8, ev.clientY - box.top + 14))}px`;
  }

  // Same mobile rule as the render bands. Desktop still opens the floor on the first tap.
  const FLOOR_MIN = PROJECT.geometry.residentialFrom;
  const FLOOR_MAX = PROJECT.geometry.residentialTo;
  let range = null;
  let suppress = 0;
  function phoneFloors() {
    return matchMedia('(max-width: 768px)').matches;
  }
  function windowFor(floor) {
    const span = 10;
    let hi = Math.min(FLOOR_MAX, Math.max(floor + 4, FLOOR_MIN + span - 1));
    let lo = hi - span + 1;
    if (lo < FLOOR_MIN) { lo = FLOOR_MIN; hi = Math.min(FLOOR_MAX, lo + span - 1); }
    if (hi > FLOOR_MAX) { hi = FLOOR_MAX; lo = Math.max(FLOOR_MIN, hi - span + 1); }
    return { lo, hi };
  }
  function stageEl() { return root.querySelector('.iso-stage'); }
  function paintLabel() {
    let label = root.querySelector('#iso-range');
    if (!label) {
      label = document.createElement('p');
      label.id = 'iso-range';
      label.className = 'floor-range';
      root.appendChild(label);
    }
    if (!range || !phoneFloors()) { label.hidden = true; return; }
    label.hidden = false;
    label.dataset.lo = String(range.lo);
    label.dataset.hi = String(range.hi);
    label.textContent = opts.t('floorSpan').replace('{lo}', range.lo).replace('{hi}', range.hi);
  }
  function clearZoom() {
    range = null;
    const stage = stageEl();
    if (stage) stage.style.transform = '';
    const label = root.querySelector('#iso-range');
    if (label) label.hidden = true;
  }
  function focusRange(block, next) {
    range = { block, lo: next.lo, hi: next.hi };
    const stage = stageEl();
    if (!stage || !phoneFloors()) { paintLabel(); return; }
    stage.style.transform = '';
    const hi = svg.querySelector(`.iso-floor[data-block="${block}"][data-floor="${next.hi}"]`);
    const lo = svg.querySelector(`.iso-floor[data-block="${block}"][data-floor="${next.lo}"]`);
    if (!hi || !lo) { paintLabel(); return; }
    const hr = hi.getBoundingClientRect();
    const lr = lo.getBoundingClientRect();
    const slab = Math.max(4, (hr.height + lr.height) / 2);
    const scale = Math.min(6, Math.max(1, 27 / slab));
    const viewR = root.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    const midX = (hr.left + hr.right) / 2;
    const midY = (hr.top + lr.bottom) / 2;
    stage.style.transformOrigin = `${midX - sr.left}px ${midY - sr.top}px`;
    const destX = viewR.left + viewR.width / 2;
    const count = next.hi - next.lo + 1;
    const destY = viewR.top + Math.min(viewR.height * 0.42, viewR.height - (count * 27) / 2 - 24);
    stage.style.transform = `translate(${destX - midX}px, ${destY - midY}px) scale(${scale})`;
    paintLabel();
  }
  function shiftRange(delta) {
    if (!range) return;
    const span = range.hi - range.lo;
    let lo = range.lo + delta;
    let hi = lo + span;
    if (hi > FLOOR_MAX) { hi = FLOOR_MAX; lo = hi - span; }
    if (lo < FLOOR_MIN) { lo = FLOOR_MIN; hi = lo + span; }
    if (lo === range.lo && hi === range.hi) return;
    focusRange(range.block, { lo, hi });
  }

  svg.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('.iso-roof, .iso-floor');
    tipFor(el, e);
  });
  svg.addEventListener('pointerleave', () => { if (tip) tip.hidden = true; });
  svg.addEventListener('click', (e) => {
    if (performance.now() < suppress) return;
    const floor = e.target.closest?.('.iso-floor');
    if (floor) {
      const f = +floor.dataset.floor;
      const block = floor.dataset.block;
      if (phoneFloors() && (!range || range.block !== block || f < range.lo || f > range.hi)) {
        focusRange(block, windowFor(f));
        return;
      }
      opts.onFloor(block, f);
      return;
    }
    const roof = e.target.closest?.('.iso-roof');
    if (roof) opts.onRoof?.(roof.dataset.block);
  });

  let swipe = null;
  root.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, a, input')) return;
    swipe = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  function endSwipe(e) {
    if (!swipe || swipe.id !== e.pointerId) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    swipe = null;
    if (!phoneFloors() || !range || Math.abs(dy) < 48 || Math.abs(dy) <= Math.abs(dx)) return;
    suppress = performance.now() + 400;
    shiftRange(dy < 0 ? 5 : -5);
  }
  root.addEventListener('pointerup', endSwipe);
  root.addEventListener('pointercancel', endSwipe);

  draw();
  return {
    show() { root.hidden = false; draw(); },
    hide() { root.hidden = true; if (tip) tip.hidden = true; clearZoom(); },
    refresh() { if (!root.hidden) { draw(); paintLabel(); } },
  };
}
