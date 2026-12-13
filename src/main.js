import './style.css';
import { t, getLang, setLang, STRINGS, LANGS, LANG_NAMES, RTL_LANGS } from './i18n.js';
import { addLangs } from './i18n-rtl.js';
import { loadApartments, CONTACT, whatsappHref } from './data/adapter.js';
import { track } from './analytics.js';
import { mountBlockMenu } from './block-menu.js';
import { apartmentsOnFloor, freeOnFloor, listedOnFloor } from './floor-match.js';
import { photosFor } from './drone-views.js';
import { planFiles, combinedFile } from './plan-pdfs.js';
import { BLOCK_FACT_IDS, BLOCK_FACTS, factLine } from './block-facts.js';
import { LOBBY_SHOTS } from './lobby.js';
import { validAptId, validBlock, validFloor, validLight, validQuality, validView } from './params.js';
import { PROJECT } from './project.config.js';
import { bootAttribution, clickIds, fillAttribution, isMarketingParam, restoreAttribution } from './attribution.js';

const BASE = import.meta.env.BASE_URL;
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
// Desktop and wide tablet: in the render view the infrastructure pill, the floor list and the phone sit
// in one row at the bottom right ("desktop dock" in style.css, measured by measureDesktopDock).
const DESKTOP_DOCK = window.matchMedia('(min-width: 820px) and (min-height: 521px)');
const DOCK_INFRA = '#layers'; // the element that carries the infrastructure pill in the render view
const fmtNum = (n) => n.toLocaleString('en-US');
const m2 = () => ({ en: 'm²', ru: 'м²', he: 'מ"ר', ar: 'م²' }[getLang()] || 'მ²');
const typeCode = (ty) => ty.code;
const srcBadge = (a) => (a.sample ? `<span class="sample-badge">${t('sample')}</span>` : '');
const orientLabel = (o) => (STRINGS[getLang()].dirs || {})[o] || o;
// Whole dollars as before; a price with cents always shows two decimals ($138,720.50, not $138,720.5).
const fmtUsd = (n) => (n == null ? '—' : '$' + fmtNum(Math.round(+n))); // whole dollars, as on Chantan
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CHUNK_KEY = PROJECT.storage.chunk;
let chunkReloading = false;
function isChunkError(reason) {
  const text = `${reason?.name || ''} ${reason?.message || reason || ''}`;
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|ChunkLoadError|Unable to preload CSS|dynamically imported module/i.test(text);
}
function showChunkError() {
  let el = document.querySelector('#chunk-error');
  if (!el) {
    el = document.createElement('p');
    el.id = 'chunk-error';
    el.setAttribute('role', 'alert');
    document.body.appendChild(el);
  }
  el.textContent = t('chunkError');
  el.hidden = false;
}
function recoverChunk() {
  if (chunkReloading) return;
  let seen = false;
  try { seen = sessionStorage.getItem(CHUNK_KEY) === '1'; } catch { seen = true; }
  if (seen) { showChunkError(); return; }
  chunkReloading = true;
  try { sessionStorage.setItem(CHUNK_KEY, '1'); } catch { showChunkError(); return; }
  location.reload();
}
function markChunksReady() {
  try { sessionStorage.removeItem(CHUNK_KEY); } catch { /* private mode */ }
}
window.addEventListener('vite:preloadError', (event) => { event.preventDefault(); recoverChunk(); });
window.addEventListener('unhandledrejection', (event) => {
  if (!isChunkError(event.reason)) return;
  event.preventDefault();
  recoverChunk();
});

// Points of interest near Sakeni. Local metres are x east, z south of PROJECT.map.
// Names, OSM ids, and the walking-time method are in docs/POI-SOURCES.md.
const POI_ICON = {
  metro: '<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="#d9714f"/><path fill="#1a1120" d="M8 20V8h2.4l3.6 6.2L17.6 8H20v12h-2.1v-7.2L14.6 20h-1.2l-3.3-7.2V20H8z"/></svg>',
  school: '<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="#d9714f"/><path fill="#1a1120" d="M14 7 6 11l8 4 8-4-8-4zm-6 6.2V18c0 1.6 2.7 3 6 3s6-1.4 6-3v-4.8l-6 3-6-3z"/></svg>',
  kinder: '<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="#d9714f"/><circle cx="14" cy="11" r="3" fill="#1a1120"/><path fill="#1a1120" d="M8.5 20c.6-2.6 2.8-4 5.5-4s4.9 1.4 5.5 4H8.5z"/></svg>',
  health: '<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="#d9714f"/><path fill="#1a1120" d="M12 8h4v4h4v4h-4v4h-4v-4H8v-4h4V8z"/></svg>',
  bus: '<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="#d9714f"/><path fill="#1a1120" d="M9 9h10a2 2 0 0 1 2 2v7h-1.2a1.8 1.8 0 0 1-3.6 0h-4.4a1.8 1.8 0 0 1-3.6 0H7v-7a2 2 0 0 1 2-2zm1.2 2.2V14h7.6v-2.8H10.2zm8.8 0V14H19v-2.8h-.0z"/></svg>',
  shop: '<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="#d9714f"/><path fill="#1a1120" d="M9 11h10l-1 8H10l-1-8zm2.2-2.2a2.8 2.8 0 0 1 5.6 0V11h-2V8.8a.8.8 0 0 0-1.6 0V11h-2V8.8z"/></svg>',
  park: '<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="#d9714f"/><path fill="#1a1120" d="M14 6c-3 0-5 2.4-5 5.2 0 2.5 1.8 4.4 4 4.8V21h2v-5c2.2-.4 4-2.3 4-4.8C19 8.4 17 6 14 6z"/></svg>',
  church: '<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="#d9714f"/><path fill="#1a1120" d="M13 5h2v3h3v2h-3v2.2l4 2.3V21h-3.5v-3.2a1.5 1.5 0 0 0-3 0V21H9v-6.5l4-2.3V10h-3V8h3V5z"/></svg>',
  bank: '<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="#d9714f"/><path fill="#1a1120" d="M14 7 7 11v1.4h14V11L14 7zm-5.2 4.2V18H11v-6.8H8.8zm4.1 0V18h2.2v-6.8h-2.2zm4.2 0V18H19v-6.8h-2zm-9 7.2h12.2V20H8.1v-1.6z"/></svg>',
};
const POIS = [
  { id: 'bus-chiladze', cat: 'bus', icon: 'B', x: 113, z: 5, ka: 'გაჩერება — ოთარ ჭილაძის ქუჩა', en: 'Bus stop — Otar Chiladze St', ru: 'Остановка — ул. Отара Чиладзе', short: { ka: 'გაჩერება', en: 'Bus stop', ru: 'Остановка' }, m: 113, src: 'osm' },
  { id: 'agrohub', cat: 'shop', icon: 'S', x: 109, z: -113, ka: 'აგროჰაბი', en: 'Agrohub', ru: 'Агрохаб', short: { ka: 'აგროჰაბი', en: 'Agrohub', ru: 'Агрохаб' }, m: 157, src: 'osm' },
  { id: 'bus-hospital', cat: 'bus', icon: 'B', x: -83, z: -140, ka: 'გაჩერება — რესპუბლიკური საავადმყოფო', en: 'Bus stop — Republican Hospital', ru: 'Остановка — Республиканская больница', short: { ka: 'გაჩერება', en: 'Bus stop', ru: 'Остановка' }, m: 163, src: 'osm' },
  { id: 'aversi', cat: 'health', icon: '+', x: -156, z: -166, ka: 'ავერსის კლინიკა', en: 'Aversi Clinic', ru: 'Клиника «Аверси»', short: { ka: 'ავერსი', en: 'Aversi', ru: 'Аверси' }, m: 228, src: 'osm' },
  { id: 'bog', cat: 'bank', icon: '₾', x: 216, z: 135, ka: 'საქართველოს ბანკი', en: 'Bank of Georgia', ru: 'Банк Грузии', short: { ka: 'საქ. ბანკი', en: 'Bank of Georgia', ru: 'Банк Грузии' }, m: 255, src: 'osm' },
  { id: 'metro', cat: 'metro', icon: 'M', x: 292, z: 8, ka: 'მეტრო „სამედიცინო უნივერსიტეტი“', en: 'Medical University metro', ru: 'Метро «Медицинский университет»', short: { ka: 'სამედიცინო', en: 'Medical Univ.', ru: 'Мед. университет' }, m: 292, src: 'osm' },
  { id: 'hospital', cat: 'health', icon: '+', x: -281, z: -84, ka: 'რესპუბლიკური საავადმყოფო', en: 'Republican Hospital', ru: 'Республиканская больница', short: { ka: 'საავადმყოფო', en: 'Hospital', ru: 'Больница' }, m: 293, src: 'osm' },
  { id: 'school64', cat: 'school', icon: '64', x: 429, z: 28, ka: '№64 საჯარო სკოლა', en: 'Public School #64', ru: 'Публичная школа №64', short: { ka: 'სკოლა №64', en: 'School #64', ru: 'Школа №64' }, m: 430, src: 'osm' },
  { id: 'urushadze', cat: 'park', icon: 'P', x: 442, z: -39, ka: 'სანდრო ურუშაძის სკვერი', en: 'Sandro Urushadze Park', ru: 'Сквер Сандро Урушадзе', short: { ka: 'სკვერი', en: 'Park', ru: 'Сквер' }, m: 444, src: 'osm' },
  { id: 'neverland', cat: 'kinder', icon: 'K', x: 151, z: 435, ka: 'საბავშვო ბაღი „ნევერლენდი“', en: 'Neverland kindergarten', ru: 'Детский сад «Неверленд»', short: { ka: 'ნევერლენდი', en: 'Neverland', ru: 'Неверленд' }, m: 460, src: 'osm' },
  { id: 'school52', cat: 'school', icon: '52', x: -473, z: 191, ka: '№52 საჯარო სკოლა', en: 'Public School #52', ru: 'Публичная школа №52', short: { ka: 'სკოლა №52', en: 'School #52', ru: 'Школа №52' }, m: 510, src: 'osm' },
  { id: 'cathedral', cat: 'church', icon: '✝', x: -196, z: 591, ka: 'წმ. გრიგოლ ხანძთელის ტაძარი', en: 'St Grigol Khandzteli Cathedral', ru: 'Собор Св. Григола Хандзтели', short: { ka: 'ტაძარი', en: 'Cathedral', ru: 'Собор' }, m: 623, src: 'osm' },
];
addLangs(POIS);
POIS.forEach((p) => { if (p.min == null) p.min = Math.max(1, Math.round((p.m * 1.3) / 80)); });

const state = { view: 'intro', tower: null, floor: null, apt: null, roof: false, roofKind: null, light: 'day', filters: null, scene: null, doc: null, planTab: '2d', place: null };
let renderMode = false;
let renderApi = null;
let renderLoader = null;
let isoApi = null;
function loadRenderView() {
  renderLoader = renderLoader || import('./render-view.js');
  return renderLoader;
}
function closeRenderSheet() {
  if (!renderMode) return;
  $('#explorer').hidden = true;
  $('#intro').hidden = true;
  $('#apt-card').hidden = true;
  $('#filters').hidden = true;
  $('#place-card').hidden = true;
  app.classList.remove('side-sheet');
}
function clearRenderSelection() {
  state.view = 'intro';
  state.tower = null;
  state.floor = null;
  state.apt = null;
  state.place = null;
  document.documentElement.dataset.view = 'intro';
  closeRenderSheet();
  renderCrumbs();
  syncHistory();
}
let ctxPromise = null;
let histRender = false;
let returnHomeToRender = false;
// Render is the landing. 3D opens only for ?view=3d or a link that names a 3D-only target.
// ?view=render and ?mode=render stay on the render, even when a block or floor is carried along.
function wants3D(p) {
  if (p.get('view') === 'render' || p.get('mode') === 'render') return false;
  if (p.get('view') === '3d') return true;
  if (p.get('apt') || p.get('tower') || p.get('floor')) return true;
  const v = p.get('view');
  if (v === 'block' || v === 'floor' || v === 'towers' || v === 'neighborhood') return true;
  if (p.get('bg') === 'real' || p.get('webgl') === '0' || p.get('filters') === '1') return true;
  if (validQuality(p.get('quality')) || validLight(p.get('light'))) return true;
  return false;
}
const defaultFilters = () => ({ block: null, kinds: new Set(), statuses: new Set(), areaMin: '', areaMax: '', floorMin: '', floorMax: '', priceMin: '', priceMax: '' });
state.filters = defaultFilters();

// ---------- i18n ----------
function publishCommit() {
  const sha = import.meta.env.VITE_COMMIT || 'dev';
  let meta = document.querySelector(`meta[name="${PROJECT.commitMeta}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', PROJECT.commitMeta);
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', sha);
  document.documentElement.dataset.commit = sha;
}
function applyI18n() {
  publishCommit();
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', `${el.textContent.trim()} ${t(el.dataset.i18nAria)}`); el.title = t(el.dataset.i18nAria); });
  $('#lang').textContent = getLang().toUpperCase();
  const brand = document.querySelector('a.brand');
  if (brand) brand.href = `https://biograpi.ge/${RTL_LANGS.includes(getLang()) ? 'en' : getLang()}/sakeni`;
  $('#lang').setAttribute('aria-label', `${t('langMenu')}: ${LANG_NAMES[getLang()]}`);
  $('#about-open')?.setAttribute('aria-label', t('about'));
  $('#hint-ok')?.setAttribute('aria-label', t('close'));
  $('#viewport')?.setAttribute('aria-label', t('viewportAria'));
  $('#bg-switch')?.setAttribute('aria-label', t('bgReal'));
  $('#day-night')?.setAttribute('aria-label', `${t('day')} / ${t('night')}`);
  document.title = t('docTitle');
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.setAttribute('content', t('docDesc'));
  const hintP = $('#hint p');
  if (hintP) hintP.textContent = t(matchMedia('(hover: hover) and (pointer: fine)').matches ? 'hintMouse' : 'hint');
  document.querySelectorAll('[data-call]').forEach(wireCall);
  $('#layers-toggle')?.setAttribute('aria-label', t('layers'));
  paintProjectButton();
  $('#call-fab-btn')?.setAttribute('aria-label', t('call'));
  document.querySelector('.header-nav')?.setAttribute('aria-label', t('navLabel'));
  refreshIntroToggle();
  const collapsed = $('#explorer').classList.contains('is-collapsed');
  $('#explorer-close').setAttribute('aria-label', t('close'));
  $('#explorer-close').title = t('close');
  $('#explorer-handle').setAttribute('aria-label', t(collapsed ? 'sheetExpand' : 'sheetCollapse'));
  document.documentElement.lang = getLang();
  document.documentElement.dir = RTL_LANGS.includes(getLang()) ? 'rtl' : 'ltr';
  $('#explorer')?.setAttribute('aria-label', t('list'));
  $('#apt-card')?.setAttribute('aria-label', t('apartment'));
  $('#filters')?.setAttribute('aria-label', t('filters'));
  $('#place-card')?.setAttribute('aria-label', t('places'));
  document.querySelectorAll('[data-call]').forEach(paintCallLink);
  paintIntro();
  renderCrumbs();
  renderLabels(); renderExplorer(); renderCard(); state.scene?.request(); if (!$('#filters').hidden) renderFilters();
  renderApi?.refresh();
  isoApi?.refresh();
  blockMenu?.refresh();
  paintPlaces();
  syncPoi();
  if (state.place && !$('#place-card').hidden) showPlace(state.place);
  if ($('#about').open) openAbout();
  paintTourChrome();
  paintViewToggle();
  paintBackList();
  paintMapShare();
  paintLeadSending();
  document.querySelectorAll('[data-call]').forEach(wireCall);
}
const MAPS_URL = PROJECT.map.google;
function paintMapShare() {
  const map = $('#map-open');
  if (map) {
    map.href = MAPS_URL;
    map.target = '_blank';
    map.rel = 'noopener';
    map.setAttribute('aria-label', t('googleMaps'));
  }
  $('#map-share-btn')?.setAttribute('aria-label', t('share'));
}
async function shareMap() {
  if (navigator.share) {
    try { await navigator.share({ title: PROJECT.name.en, url: MAPS_URL }); return; }
    catch (err) { if (err && err.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(MAPS_URL); }
  catch {
    const ta = document.createElement('textarea');
    ta.value = MAPS_URL;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast(t('mapCopied'));
}
$('#map-share-btn')?.addEventListener('click', () => { shareMap(); });
function paintBackList() {
  const a = $('#back-list');
  if (!a) return;
  const lang = getLang();
  a.textContent = t('backList');
  a.href = t('backListHref');
  a.dataset.lang = lang;
}
$('#back-list')?.addEventListener('click', () => {
  const lang = $('#back-list').dataset.lang || getLang();
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: 'back_to_list', lang });
});
function paintViewToggle() {
  const toggle = $('#view-toggle');
  if (!toggle) return;
  toggle.hidden = false;
  const to3d = !!renderMode;
  toggle.classList.toggle('to-3d', to3d);
  const label = toggle.querySelector('.view-label');
  const text = to3d ? t('view3d') : t('renderView');
  if (label) label.textContent = text;
  else toggle.textContent = text;
  toggle.setAttribute('aria-label', text);
  toggle.setAttribute('aria-pressed', String(to3d));
}
// Language menu: KA / EN / RU. The chip shows the current language; the menu lists all three.
const langMenu = document.createElement('div');
langMenu.id = 'lang-menu';
langMenu.className = 'lang-menu';
langMenu.hidden = true;
langMenu.setAttribute('role', 'menu');
for (const code of LANGS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.lang = code;
  b.lang = code;
  b.setAttribute('role', 'menuitemradio');
  b.textContent = LANG_NAMES[code];
  langMenu.append(b);
}
document.body.append(langMenu);
function placeLangMenu() {
  const r = $('#lang').getBoundingClientRect();
  langMenu.style.top = `${Math.round(r.bottom + 6)}px`;
  langMenu.style.right = `${Math.max(8, Math.round(window.innerWidth - r.right))}px`;
}
function showLangMenu(open) {
  langMenu.hidden = !open;
  $('#lang').setAttribute('aria-expanded', String(open));
  if (!open) return;
  placeLangMenu();
  langMenu.setAttribute('aria-label', t('langMenu'));
  langMenu.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.lang === getLang())));
  langMenu.querySelector(`[data-lang="${getLang()}"]`)?.focus();
}
$('#lang').setAttribute('aria-haspopup', 'menu');
$('#lang').setAttribute('aria-expanded', 'false');
$('#lang').addEventListener('click', (e) => { e.stopPropagation(); showLangMenu(langMenu.hidden); });
langMenu.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-lang]');
  if (!b) return;
  e.stopPropagation();
  showLangMenu(false);
  $('#lang').focus();
  if (b.dataset.lang === getLang()) return;
  setLang(b.dataset.lang); applyI18n(); syncHistory(); track('language', { lang: getLang() });
});
document.addEventListener('click', (e) => { if (!langMenu.hidden && !langMenu.contains(e.target)) showLangMenu(false); });
document.addEventListener('keydown', (e) => {
  if (langMenu.hidden) return;
  if (e.key === 'Escape') { e.stopImmediatePropagation(); showLangMenu(false); $('#lang').focus(); return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const items = [...langMenu.querySelectorAll('button')];
    const i = items.indexOf(document.activeElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
  }
}, true);
window.addEventListener('resize', () => { if (!langMenu.hidden) placeLangMenu(); });
const INTRO_KEY = 'sakeni-intro';
function introCollapsedDefault() {
  const saved = sessionStorage.getItem(INTRO_KEY);
  if (saved === 'collapsed' || saved === 'open') return saved === 'collapsed';
  return matchMedia('(max-height: 520px)').matches;
}
function applyIntroCollapsed(collapsed, persist) {
  $('#intro').classList.toggle('is-collapsed', collapsed);
  refreshIntroToggle();
  if (persist) sessionStorage.setItem(INTRO_KEY, collapsed ? 'collapsed' : 'open');
  state.scene?.request();
}
function refreshIntroToggle() {
  const btn = $('#intro-toggle'); if (!btn) return;
  const collapsed = $('#intro').classList.contains('is-collapsed');
  btn.setAttribute('aria-expanded', String(!collapsed));
  btn.setAttribute('aria-label', t(collapsed ? 'introExpand' : 'introCollapse'));
  $('#intro-close')?.setAttribute('aria-label', t('close'));
}
applyIntroCollapsed(introCollapsedDefault(), false);
{
  const handle = $('#intro-toggle');
  let py = null, moved = false;
  handle.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    py = e.clientY; moved = false;
    handle.setPointerCapture?.(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => { if (py != null && Math.abs(e.clientY - py) > 8) moved = true; });
  handle.addEventListener('pointerup', (e) => {
    if (py == null) return;
    const dy = e.clientY - py; py = null;
    if (dy > 36) { moved = true; applyIntroCollapsed(true, true); }
    else if (dy < -36) { moved = true; applyIntroCollapsed(false, true); }
  });
  handle.addEventListener('pointercancel', () => { py = null; });
  handle.addEventListener('click', () => {
    if (moved) { moved = false; return; }
    applyIntroCollapsed(!$('#intro').classList.contains('is-collapsed'), true);
  });
}

// ---------- helpers ----------
const kindLabel = (k) => t(k);
const STATUSES = ['available', 'reserved', 'sold'];
const statusLabel = (s) => ({ available: t('avail'), reserved: t('reserved'), sold: t('sold'), nfs: t('nfs'), queue: t('queue') }[s] || s);
const statusColorHex = { available: 0x2f7d4a, reserved: 0xe2a54b, queue: 0x4f6fa8, sold: 0xb5524a, nfs: 0x9a9a9a };
// A dollar amount is shown only for available apartments and for waitlist rows that have a price.
// Sold, reserved, and not-for-sale never show a price.
const showsPrice = (a) => (a.status === 'available' || a.status === 'queue') && a.price_usd != null && a.price_usd !== '';
const priceOf = (a) => (showsPrice(a) ? fmtUsd(a.price_usd) : '');
const aptById = (id) => state.doc.apartments.find((a) => a.id === id);
function matches(a, f = state.filters) {
  if (f.block && a.block !== f.block) return false;
  if (f.kinds.size && !f.kinds.has(a.type.kind)) return false;
  if (f.statuses.size && !f.statuses.has(a.status)) return false;
  const ar = a.area;
  if (f.areaMin !== '' && ar < +f.areaMin) return false; if (f.areaMax !== '' && ar > +f.areaMax) return false;
  if (f.floorMin !== '' && a.floor < +f.floorMin) return false; if (f.floorMax !== '' && a.floor > +f.floorMax) return false;
  if (f.priceMin !== '' || f.priceMax !== '') {
    if (!showsPrice(a)) return false;
    if (f.priceMin !== '' && a.price_usd < +f.priceMin) return false;
    if (f.priceMax !== '' && a.price_usd > +f.priceMax) return false;
  }
  return true;
}
const filtersActive = () => { const f = state.filters; return !!f.block || f.kinds.size || f.statuses.size || ['areaMin', 'areaMax', 'floorMin', 'floorMax', 'priceMin', 'priceMax'].some((k) => f[k] !== ''); };
const statusFilterOn = () => state.filters.statuses.size > 0;
// Floor tiles use the same apartments as the floor panel: free apartments until a status chip is on.
function floorCount(blockId, floor) {
  const rows = state.doc.apartments;
  if (statusFilterOn()) return listedOnFloor(rows, blockId, floor, state.filters.statuses).length;
  return freeOnFloor(rows, blockId, floor).length;
}
function filteredCount(apts) {
  return statusFilterOn() ? apts.filter((a) => matches(a)).length : apts.length;
}
function floorCountLabel(n) {
  if (!statusFilterOn()) return `${n} ${t('avail')}`;
  const sts = [...state.filters.statuses];
  return sts.length === 1 ? `${n} ${statusLabel(sts[0])}` : `${n} ${t('apartments')}`;
}
// A green floor (it has a free apartment) opens on free apartments until the user picks other chips.
function applyFloorStatusDefault() {
  if (state.view !== 'floor' || statusFilterOn() || !state.doc) return;
  // A floor opened from the picture lists its free apartments, including when none are free.
  state.filters.statuses = new Set(['available']);
}
function floorHeading(shown) {
  const sts = STATUSES.filter((s) => state.filters.statuses.has(s));
  if (!sts.length) return `${t('onFloor')}: ${shown} ${t('apartments')}`;
  return `${sts.map(statusLabel).join(', ')}: ${shown} ${t('apartments')}`;
}
function announce(msg) { $('#announce').textContent = msg; }
const towerName = (id) => (PROJECT.blocks.find((b) => b.id === id)?.name?.[getLang()] || `${t('block')} ${id}`);

// ---------- explorer ----------
function basePanel() { return state.view === 'intro' ? 'intro' : 'explorer'; }
function showOnly(panel) {
  $('#intro').hidden = panel !== 'intro';
  $('#explorer').hidden = panel !== 'explorer';
  $('#filters').hidden = panel !== 'filters';
  $('#apt-card').hidden = panel !== 'apt';
  $('#apt-backdrop').hidden = panel !== 'apt';
  $('#place-card').hidden = panel !== 'place';
  if (panel !== 'explorer') $('#explorer').classList.remove('is-collapsed');
  app.classList.toggle('side-sheet', panel === 'apt' || panel === 'filters');
  paintProjectButton();
  state.scene?.request();
}
function paintProjectButton() {
  const btn = $('#project-panel');
  if (!btn) return;
  const open = state.view === 'intro' && !$('#intro').hidden && !document.documentElement.classList.contains('overview-shut');
  btn.setAttribute('aria-expanded', String(open));
}
function setOverviewOpen(open) {
  document.documentElement.classList.toggle('overview-shut', !open);
  try { sessionStorage.setItem(PROJECT.storage.overview, open ? 'open' : 'shut'); } catch { /* private mode */ }
  paintProjectButton();
  state.scene?.request();
}
let fromPop = false, seeded = false, pushed = 0, histDepth = 0, seedDepth = 0, histBlock = '';
let lastViewKey = '';
function viewKey() { return `${state.view}|${state.tower || ''}|${state.floor ?? ''}`; }
function trackViewChange() {
  const key = viewKey();
  if (fromPop || key === lastViewKey) { lastViewKey = key; return; }
  lastViewKey = key;
  track('view_change', { view: state.view, tower: state.tower || '', floor: state.floor ?? '' });
}
let skipFiltersParam = false;
let blockSwallow = false;
let bootQuery = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
let mapMode = null;
function depthNow() { if (state.apt) return 4; return { intro: 0, towers: 1, block: 2, floor: 3 }[state.view] ?? 0; }
function urlForState() {
  const p = new URLSearchParams();
  if (!renderMode && mapMode === 'neighborhood' && state.view === 'intro' && !state.apt) p.set('view', 'neighborhood');
  else if (!renderMode && (!state.view || state.view === 'intro')) p.set('view', '3d');
  else if (state.view && state.view !== 'intro') p.set('view', state.view);
  if (state.tower && (state.view === 'block' || state.view === 'floor' || state.apt)) p.set('tower', state.tower);
  if (state.view === 'floor' && state.floor != null) p.set('floor', String(state.floor));
  if (state.apt) p.set('apt', state.apt);
  if (state.filters?.block) p.set('block', state.filters.block);
  if (getLang() !== 'ka') p.set('lang', getLang());
  if (bootQuery.get('webgl') === '0') p.set('webgl', '0');
  if (bootQuery.get('bg') === 'real') p.set('bg', 'real');
  const quality = validQuality(bootQuery.get('quality')); if (quality) p.set('quality', quality);
  const light = validLight(bootQuery.get('light')); if (light) p.set('light', light);
  if (!$('#filters').hidden && !skipFiltersParam) p.set('filters', '1');
  // A bare render landing needs no mode flag. Add it only when another param would open 3D on reload.
  const view = p.get('view');
  const forces3d = view === '3d' || view === 'block' || view === 'floor' || view === 'towers' || view === 'neighborhood'
    || p.get('apt') || p.get('tower') || p.get('floor') || p.get('filters') === '1'
    || p.get('bg') === 'real' || p.get('webgl') === '0' || p.get('quality') || p.get('light');
  if (renderMode && forces3d) p.set('mode', 'render');
  // Marketing params must stay on the URL. Bitrix reads utm_*, gclid, gbraid, wbraid and fbclid from location.
  for (const [key, value] of bootQuery.entries()) {
    if (isMarketingParam(key)) p.set(key, value);
  }
  // First-touch fills any campaign param this landing URL did not already carry.
  fillAttribution(p);
  const q = p.toString();
  return location.pathname + (q ? `?${q}` : '');
}
function syncHistory() {
  if (fromPop || !state.doc) return;
  const url = urlForState();
  const d = depthNow();
  const here = location.pathname + location.search;
  const blockNow = state.filters?.block || '';
  if (!seeded) { history.replaceState({ sakeni: d, render: renderMode, block: blockNow }, '', url); seeded = true; histDepth = d; seedDepth = d; pushed = 0; histRender = renderMode; histBlock = blockNow; return; }
  if (here === url) { histDepth = d; histRender = renderMode; histBlock = blockNow; return; }
  const crossing = histRender !== renderMode;
  const blockChanged = blockNow !== histBlock;
  // Choosing a block is a step you can go back from. Clearing it replaces this entry so ?block= does not reopen.
  const blockStep = blockChanged && !!blockNow;
  if (crossing || d > histDepth || blockStep) { history.pushState({ sakeni: d, render: renderMode, block: blockNow }, '', url); pushed += 1; }
  else history.replaceState({ sakeni: d, render: renderMode, block: blockNow }, '', url);
  histDepth = d;
  histRender = renderMode;
  histBlock = blockNow;
}
function applyDeepLink(params) {
  const v = validView(params.get('view'));
  mapMode = v === 'neighborhood' ? 'neighborhood' : null;
  const aptId = validAptId(params.get('apt'));
  if (aptId && aptById(aptId)) {
    const a = aptById(aptId);
    Object.assign(state, { view: 'floor', tower: a.block, floor: a.floor, apt: a.id });
    state.filters.block = a.block;
    return;
  }
  const tower = validBlock(params.get('tower'));
  const floor = validFloor(params.get('floor'));
  if (v === 'floor' && tower && floor) Object.assign(state, { view: 'floor', tower, floor, apt: null });
  else if (v === 'floor' && tower) Object.assign(state, { view: 'block', tower, floor: null, apt: null });
  else if (v === 'block') Object.assign(state, { view: 'block', tower: tower || PROJECT.block.id, floor: null, apt: null });
  else if (v === 'towers') Object.assign(state, { view: 'towers', tower: null, floor: null, apt: null });
  else Object.assign(state, { view: 'intro', tower: null, floor: null, apt: null });
  const block = validBlock(params.get('block'));
  const known = !!block;
  // An explicit shallower view wins. Otherwise ?block=I opens that block.
  const explicitView = v === 'towers' || v === 'intro' || mapMode === 'neighborhood';
  if (known && state.tower !== block && !explicitView) {
    state.view = 'block';
    state.tower = block;
    state.floor = null;
    state.apt = null;
  }
  state.filters.block = (state.view === 'block' || state.view === 'floor') ? (state.tower || null) : (known && !explicitView ? block : null);
}
// The landing entry becomes the overview. Each deeper level is pushed on top, so Back
// from a deep link steps up one level instead of leaving the page.
function seedHistory() {
  const target = { view: state.view, tower: state.tower, floor: state.floor, apt: state.apt };
  const savedBlock = state.filters.block;
  const d = depthNow();
  const steps = [];
  // On the aerial, ?block=I is one step above the overview, so the browser Back button
  // steps up to it. The crumb × does not use that stack: history.go can leave for biograpi.ge.
  if (renderMode && target.view === 'block' && target.floor == null && !target.apt) {
    steps.push({ view: 'block', tower: target.tower, floor: null, apt: null, block: target.tower });
  } else {
    if (d >= 1) steps.push({ view: 'towers', tower: null, floor: null, apt: null, block: null });
    if (d >= 2) steps.push({ view: 'block', tower: target.tower, floor: null, apt: null, block: target.tower });
    if (d >= 3) steps.push({ view: 'floor', tower: target.tower, floor: target.floor, apt: null, block: target.tower });
    if (d >= 4) steps.push({ view: 'floor', tower: target.tower, floor: target.floor, apt: target.apt, block: target.tower });
  }
  state.view = 'intro'; state.tower = null; state.floor = null; state.apt = null;
  state.filters.block = null;
  history.replaceState({ sakeni: 0, render: renderMode, block: '' }, '', urlForState());
  for (const step of steps) {
    state.view = step.view; state.tower = step.tower; state.floor = step.floor; state.apt = step.apt;
    state.filters.block = step.block || null;
    history.pushState({ sakeni: depthNow(), render: renderMode, block: step.block || '' }, '', urlForState());
  }
  Object.assign(state, target);
  state.filters.block = savedBlock;
  seeded = true; seedDepth = 0; histDepth = d; pushed = steps.length; histRender = renderMode; histBlock = savedBlock || '';
}
function renderShell() {
  paintIntro();
  if (state.view === 'floor') applyFloorStatusDefault();
  if (state.apt && aptById(state.apt)) { renderCrumbs(); renderExplorer(); renderCard(); }
  else { showOnly(state.view === 'intro' ? 'intro' : 'explorer'); renderCrumbs(); renderExplorer(); }
}
function applyHistoryUrl() {
  const p = new URLSearchParams(location.search);
  const lang = p.get('lang');
  if (LANGS.includes(lang)) setLang(lang);
  const toRender = !wants3D(p);
  if (toRender) {
    applyDeepLink(p);
    if (!renderMode) openRender();
    else {
      const block = state.filters.block;
      if (block && (state.view === 'block' || state.view === 'floor')) renderApi?.setBlock(block);
      else renderApi?.setBlock(null);
      blockMenu?.refresh();
      document.documentElement.dataset.view = state.view;
      if (state.view === 'floor') applyFloorStatusDefault();
      if (state.view === 'intro') closeRenderSheet();
      else if (state.view === 'towers') { showOnly('explorer'); renderExplorer(); }
      else if (state.view === 'floor') { showOnly('explorer'); renderExplorer(); }
      else if (state.view === 'block') closeRenderSheet();
      renderCrumbs();
      if (p.get('filters') === '1') { showOnly('filters'); renderFilters(); }
      else if (!$('#filters').hidden) renderFilters();
    }
    paintViewToggle();
    return;
  }
  if (renderMode) {
    renderMode = false;
    app.classList.remove('is-render');
    document.documentElement.classList.remove('boot-render');
    renderApi?.hide();
  }
  applyDeepLink(p);
  paintViewToggle();
  const show3D = () => {
    if (state.apt && aptById(state.apt)) { setView('floor', { tower: state.tower, floor: state.floor, apt: state.apt }); renderCard(); }
    else if (state.view === 'floor') setView('floor', { tower: state.tower, floor: state.floor });
    else if (state.view === 'block') setView('block', { tower: state.tower });
    else if (state.view === 'towers') setView('towers', { tower: null });
    else setView('intro', { tower: null, floor: null });
    if (p.get('filters') === '1') { showOnly('filters'); renderFilters(); }
    else if (!$('#filters').hidden) renderFilters();
    blockMenu?.refresh();
  };
  const paintRestored = () => {
    document.documentElement.dataset.view = state.view;
    blockMenu?.refresh();
    if (p.get('filters') === '1') { showOnly('filters'); renderFilters(); }
    else if (!$('#filters').hidden) renderFilters();
  };
  if (!state.scene && !app.classList.contains('fallback')) {
    paintRestored();
    const webgl = hasWebGL() && p.get('webgl') !== '0';
    if (!webgl) { startFallback(); return; }
    start3D(p, ctxPromise);
    return;
  }
  show3D();
  paintRestored();
}
window.addEventListener('popstate', () => {
  if (tourOpen || tourClosing) {
    tourOpen = false;
    tourPushed = false;
    tourClosing = false;
    hideTour();
    return;
  }
  fromPop = true;
  applyHistoryUrl();
  histDepth = typeof history.state?.sakeni === 'number' ? history.state.sakeni : depthNow();
  histBlock = state.filters?.block || '';
  histRender = renderMode;
  pushed = Math.max(0, histDepth - seedDepth);
  fromPop = false;
});
let tourOpen = false;
let tourPushed = false;
let tourClosing = false;
let tourView = 1;
let tourMod = null;
let tourReady = false;
let tourChain = Promise.resolve();
function paintTourChrome() {
  const dlg = $('#tour');
  if (!dlg) return;
  dlg.setAttribute('aria-label', t('tour'));
  const close = $('#tour-close');
  if (close) close.textContent = t('close');
  const sw = dlg.querySelector('.tour-switch');
  if (sw) sw.innerHTML = [1, 2].map((n) => `<button type="button" data-tour-switch="${n}" aria-pressed="${n === tourView}">${t('tourScene')} ${n}</button>`).join('');
  const status = dlg.querySelector('.tour-status');
  if (status && !status.hidden && !tourMod) status.textContent = t('tourFail');
}
function hideTour() {
  tourReady = false;
  const dlg = $('#tour');
  if (dlg?.open) dlg.close();
  tourMod?.destroy();
}
function requestCloseTour() {
  if (!tourOpen || tourClosing) return;
  tourOpen = false;
  tourPushed = false;
  tourClosing = false;
  hideTour();
  // Replace the tour entry. history.back() can leave the site when the previous entry is biograpi.ge.
  history.replaceState({ ...(history.state || {}), tour: 0, sakeni: depthNow(), render: renderMode }, '', urlForState());
}
function openTour(n) {
  const view = [1, 2].includes(+n) ? +n : 1;
  tourView = view;
  const dlg = $('#tour');
  paintTourChrome();
  const status = dlg.querySelector('.tour-status');
  if (!tourReady) { status.hidden = false; status.textContent = t('tourLoading'); }
  if (!dlg.open) dlg.showModal();
  if (!tourOpen) {
    tourOpen = true;
    tourClosing = false;
    history.pushState({ ...(history.state || {}), sakeni: typeof histDepth === 'number' ? histDepth : 0, tour: view }, '', location.href);
    tourPushed = true;
  }
  const job = tourChain.then(async () => {
    tourMod = tourMod || await import('./tour.js');
    if (!tourOpen) return;
    await tourMod.mount($('#tour-stage'), tourView);
    if (!tourOpen) { tourMod.destroy(); return; }
    tourReady = true;
    status.hidden = true;
  }).catch((e) => {
    console.warn('[sakeni] 360 tour', e);
    if (!tourOpen) return;
    status.hidden = false;
    status.textContent = t('tourFail');
  });
  tourChain = job.then(() => {}, () => {});
}
$('#tour')?.addEventListener('cancel', (e) => { e.preventDefault(); requestCloseTour(); });
$('#tour-close')?.addEventListener('click', () => requestCloseTour());
$('#tour')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tour-switch]');
  if (!b) return;
  openTour(b.dataset.tourSwitch);
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tour-view]');
  if (!b || b.closest('#tour')) return;
  openTour(b.dataset.tourView);
});
let floorRange = null;
function phoneBands() { return matchMedia('(max-width: 768px)').matches; }
function floorWindow(floor) {
  const min = PROJECT.geometry.residentialFrom, max = PROJECT.geometry.residentialTo, span = 10;
  let hi = Math.min(max, Math.max(floor + 4, min + span - 1));
  let lo = hi - span + 1;
  if (lo < min) { lo = min; hi = Math.min(max, lo + span - 1); }
  if (hi > max) { hi = max; lo = Math.max(min, hi - span + 1); }
  return { lo, hi };
}
function paintSceneRange() {
  let label = document.querySelector('#scene-range');
  if (!label) {
    label = document.createElement('p');
    label.id = 'scene-range';
    label.className = 'floor-range';
    app.appendChild(label);
  }
  const on = !!(floorRange && !renderMode && phoneBands());
  app.classList.toggle('is-range', on);
  if (!on) { label.hidden = true; return; }
  label.hidden = false;
  label.dataset.lo = String(floorRange.lo);
  label.dataset.hi = String(floorRange.hi);
  label.textContent = t('floorSpan').replace('{lo}', floorRange.lo).replace('{hi}', floorRange.hi);
}
function clearSceneRange() {
  floorRange = null;
  state.scene?.setRangeSwipe(false);
  paintSceneRange();
}
function showFloorRange(block, floor) {
  const w = floorWindow(floor);
  floorRange = { block, lo: w.lo, hi: w.hi };
  state.scene?.setRangeSwipe(true);
  if (phoneBands()) collapseSheet();
  paintSceneRange();
  requestAnimationFrame(() => state.scene?.focusFloorSpan(block, w.lo, w.hi));
}
function shiftFloorRange(dir) {
  if (!floorRange) return;
  const span = floorRange.hi - floorRange.lo;
  let lo = floorRange.lo + dir * 5;
  let hi = lo + span;
  if (hi > 36) { hi = 36; lo = hi - span; }
  if (lo < 6) { lo = 6; hi = lo + span; }
  floorRange = { block: floorRange.block, lo, hi };
  state.scene?.focusFloorSpan(floorRange.block, lo, hi);
  paintSceneRange();
}
function setView(v, opts = {}) {
  state.roof = false;
  state.roofKind = null;
  const keepSheet = !!opts.keepSheet;
  const enteringFloor = v === 'floor' && state.view !== 'floor';
  const next = { ...opts };
  delete next.keepSheet;
  expandSheet();
  Object.assign(state, { view: v }, next);
  state.filters.block = (v === 'block' || v === 'floor') ? (state.tower || null) : null;
  if (v === 'floor') applyFloorStatusDefault();
  if (v === 'floor' && state.doc && freeOnFloor(state.doc.apartments, state.tower, state.floor).length === 0) {
    announce(`${t('floor')} ${state.floor}. ${t('floorSold')}`);
  }
  document.documentElement.dataset.view = v;
  const S = state.scene;
  if (S) {
    if (v === 'intro') { clearSceneRange(); S.clearFloor(); S.highlightTower(null); if (mapMode === 'neighborhood') S.views.neighborhood(); else S.views.overview(); }
    if (v === 'towers') { clearSceneRange(); S.clearFloor(); S.highlightTower(null); S.views.towers(); }
    if (v === 'block') { S.clearFloor(); S.highlightTower(state.tower); clearSceneRange(); }
    if (v === 'floor') { clearSceneRange(); S.highlightTower(null); S.buildFloor(state.tower, state.floor, floorApts(), (a) => statusColorHex[a.status] ?? 0x999999); recolor(); S.focusFloor(state.tower, state.floor); }
  }
  if (v !== 'floor') state.apt = null;
  if (renderMode) {
    if (v === 'block' || v === 'floor') renderApi?.setBlock(state.tower || null);
    else renderApi?.setBlock(null);
  }
  if (renderMode && v === 'intro') {
    closeRenderSheet();
    renderCrumbs();
    syncHistory();
    blockMenu?.refresh();
    markTowerBadges();
    trackViewChange();
    return;
  }
  if (keepSheet && !$('#filters').hidden) {
    renderCrumbs();
    renderExplorer();
    const body = $('#explorer-body'); if (body) body.scrollTop = 0;
    syncHistory();
    blockMenu?.refresh();
    markTowerBadges();
    renderFilters();
    recolor();
    renderApi?.refresh();
    trackViewChange();
    return;
  }
  showOnly(v === 'intro' ? 'intro' : 'explorer');
  renderCrumbs(); renderExplorer();
  const body = $('#explorer-body'); if (body) body.scrollTop = 0;
  // On a phone the open floor sheet covers the 3D plan. Start it peeked so the plan is visible.
  if (!renderMode && v === 'floor' && (enteringFloor || fromPop) && matchMedia('(max-width: 819px)').matches) collapseSheet();
  syncHistory();
  blockMenu?.refresh();
  markTowerBadges();
  trackViewChange();
  if (!renderMode && v === 'block' && state.tower && phoneBands()) {
    collapseSheet();
    const id = state.tower;
    setTimeout(() => { if (state.view === 'block' && state.tower === id && !floorRange) state.scene?.fitBlock(id); }, 320);
  }
}
const floorApts = () => apartmentsOnFloor(state.doc?.apartments || [], state.tower, state.floor);
function recolor() {
  if (!state.scene || state.view !== 'floor') return;
  const dim = new Set(floorApts().filter((a) => filtersActive() && !matches(a)).map((a) => a.id));
  state.scene.recolorApts((id) => statusColorHex[aptById(id).status] ?? 0x999999, state.apt, dim);
}

function renderCrumbs() {
  const c = $('#crumbs'); c.hidden = state.view === 'intro'; if (c.hidden) { c.innerHTML = ''; return; }
  const items = [['intro', t('neighborhood')]];
  if (state.tower) items.push(['block', towerName(state.tower)]);
  if (state.view === 'floor') items.push(['floor', `${t('floor')} ${state.floor}`]);
  const cut = state.view === 'towers' ? 0 : items.findIndex(([k]) => k === state.view);
  const close = renderMode && state.tower && $('#explorer').hidden
    ? `<button type="button" class="crumb-x" data-close-block aria-label="${esc(t('close'))}">×</button>`
    : '';
  c.innerHTML = items.slice(0, cut + 1).map(([k, l], i, arr) => `<button data-go="${k}" ${i === arr.length - 1 ? 'aria-current="step"' : ''}>${esc(l)}</button>`).join('') + close;
}
$('#crumbs').addEventListener('click', (e) => {
  if (e.target.closest('[data-close-block]')) {
    e.preventDefault();
    e.stopPropagation();
    // Stay on this site. history.go() walks into biograpi.ge when the block link was opened from there.
    setView('intro', { tower: null, floor: null });
    return;
  }
  const b = e.target.closest('[data-go]'); if (!b) return; const k = b.dataset.go; if (k === 'intro') setView('intro', { tower: null }); else if (k === 'towers') setView('towers', { tower: null }); else if (k === 'block') setView('block');
});

function blockOf(id) { return state.doc.blocks.find((x) => x.id === id); }
function blockSource(id) { return blockOf(id)?.source; }
function freeCount(id) { return state.doc.apartments.filter((a) => a.block === id && a.status === 'available').length; }
function paintIntro() {
  const el = $('#intro-avail'); if (!el || !state.doc) return;
  const free = state.doc.apartments.filter((a) => a.status === 'available');
  const prices = free.filter(showsPrice).map((a) => a.price_usd);
  const min = prices.length ? Math.min(...prices) : null;
  const lang = getLang();
  const from = min == null ? '' : (lang === 'ka' ? ` · ${fmtUsd(min)}-დან` : lang === 'ru' ? ` · от ${fmtUsd(min)}` : lang === 'he' ? ` · החל מ-${fmtUsd(min)}` : lang === 'ar' ? ` · ابتداءً من ${fmtUsd(min)}` : ` · from ${fmtUsd(min)}`);
  el.textContent = `${free.length} ${t('freeApts')}${from}`;
}
function legend(id) {
  const present = new Set(state.doc.apartments.filter((a) => a.block === id).map((a) => a.status));
  const src = blockSource(id);
  const chips = STATUSES.filter((s) => present.has(s) || state.filters.statuses.has(s)).map((s) => {
    const on = state.filters.statuses.has(s);
    return `<button type="button" class="legend-chip ${s}" data-status="${s}" aria-pressed="${on}"><i class="dot ${s}" aria-hidden="true"></i>${statusLabel(s)}</button>`;
  }).join('');
  const badge = ''; void src;
  return `<div class="legend" role="group" aria-label="${esc(t('status'))}">${chips}${badge}</div>`;
}
function toggleStatus(s) {
  const set = state.filters.statuses;
  if (set.has(s)) set.delete(s); else set.add(s);
  renderExplorer();
  recolor();
  renderApi?.refresh();
  if (!$('#filters').hidden) renderFilters();
  $(`#explorer [data-status="${s}"]`)?.focus();
}

// Boot paints the card and the floor list, then the render view paints them again.
// Assigning the same markup detaches the call button and the last apartment row
// while a tap or a smoke check is still using them.
const paintedHtml = new WeakMap();
function writeHtml(el, html) {
  if (paintedHtml.get(el) === html) return;
  paintedHtml.set(el, html);
  el.innerHTML = html;
}
function renderExplorer() {
  const el = $('#explorer-body'); if (!state.doc || !el) return;
  if (state.view === 'intro') { writeHtml(el, ''); return; }
  if (state.view === 'towers') {
    const hint = t('chooseTowerHint');
    const sub = hint && hint !== t('chooseTower') ? `<p>${hint}</p>` : '';
    writeHtml(el, `<p class="eyebrow">${t('towers')}</p><h2>${t('chooseTower')}</h2>${sub}
      <div class="tower-list">${state.doc.blocks.map((b) => `<button data-tower="${b.id}" class="${b.has_data ? 'has-data' : 'is-soon'}"><strong>${esc(towerName(b.id))}</strong><small>${b.has_data ? `${freeCount(b.id)}<br>${t('avail')}` : t('soon')}</small></button>`).join('')}</div>`);
  } else if (state.view === 'block' && state.roof) {
    writeHtml(el, roofPanel());
  } else if (state.view === 'block') {
    const b = state.doc.blocks.find((x) => x.id === state.tower);
    if (!b.has_data) { writeHtml(el, `<p class="eyebrow">${towerName(b.id)}</p><h2>${towerName(b.id)} · ${b.floors} ${t('floorsN')}</h2><p>${t('noData')}</p>`); return; }
    const [f0, f1] = b.residential_floors || state.doc.meta.residential_floors; const floors = []; for (let f = f1; f >= f0; f--) floors.push(f);
    const blockApts = state.doc.apartments.filter((a) => a.block === b.id);
    const sts = [...state.filters.statuses];
    const countClass = !statusFilterOn() ? '' : sts.length === 1 ? `count-${sts[0]}` : 'count-mixed';
    writeHtml(el, `<p class="eyebrow">${towerName(b.id)}</p><h2>${t('chooseFloor')}</h2><p>${t('residentialFloors')} · ${filteredCount(blockApts)} ${t('apartments')}</p>${legend(b.id)}
      <div class="floor-grid ${countClass}" role="group" aria-label="${t('chooseFloor')}">${floors.map((f) => { const n = floorCount(b.id, f); return `<button data-floor="${f}" class="${n ? '' : 'none'}" aria-label="${esc(t('floor'))} ${f}, ${esc(floorCountLabel(n))}"><b>${f}</b><small>${n}</small></button>`; }).join('')}</div>
      ${b.typical_floor_plan ? `<p class="note"><a href="${BASE}${b.typical_floor_plan}" target="_blank" rel="noopener">${t('typeL')} ↗</a></p>` : ''}`);
  } else if (state.view === 'floor') {
    const block = blockOf(state.tower);
    if (block && !block.has_data) {
      writeHtml(el, `<p class="eyebrow">${esc(towerName(block.id))}</p><h2>${esc(towerName(block.id))}</h2><p>${t('noData')}</p>`);
      return;
    }
    const all = floorApts();
    const listed = listedOnFloor(state.doc.apartments, state.tower, state.floor, statusFilterOn() ? state.filters.statuses : null);
    const totalLine = listed.length !== all.length ? `<p class="floor-total">${esc(t('floorAll'))} ${all.length} ${esc(t('apartments'))}</p>` : '';
    const freeHere = freeOnFloor(state.doc.apartments, state.tower, state.floor).length;
    const showingFree = !statusFilterOn() || (state.filters.statuses.size === 1 && state.filters.statuses.has('available'));
    const soldOut = freeHere === 0 && showingFree;
    const list = listed.length
      ? `<ul class="apt-list">${listed.map((a) => `<li><button data-apt="${a.id}" ${a.id === state.apt ? 'aria-current="true"' : ''} style="${filtersActive() && !matches(a) ? 'opacity:.45' : ''}"><i class="dot ${a.status}"></i><span><b>№ ${a.number}</b> · ${kindLabel(a.type.kind)}<br/><span class="meta">${a.area} ${m2()} · ${statusLabel(a.status)}</span></span>${showsPrice(a) ? `<span class="pr">${priceOf(a)}</span>` : ''}</button></li>`).join('')}</ul>`
      : (soldOut
        ? `<p class="floor-sold" role="status">${esc(t('floorSold'))}</p>`
        : `<p class="floor-empty">${esc(t('floorNone'))}</p>`);
    writeHtml(el, `<p class="eyebrow">${esc(towerName(state.tower))} · ${esc(t('floor'))} ${esc(state.floor)}</p><h2>${esc(floorHeading(listed.length))}</h2>${totalLine}<p>${renderMode ? t('selectAptList') : t('selectApt')}</p>${legend(state.tower)}
      ${list}
      <div class="floor-grid" style="margin-top:10px;grid-template-columns:repeat(2,1fr)">${state.floor < (block?.residential_floors?.[1] ?? 18) ? `<button data-floor="${state.floor + 1}">↑ ${state.floor + 1}</button>` : '<span></span>'}${state.floor > (block?.residential_floors?.[0] ?? 2) ? `<button data-floor="${state.floor - 1}">↓ ${state.floor - 1}</button>` : ''}</div>`);
  }
}
const ROOF_KINDS = ['studio', '1br', '2br', '3br', 'penthouse'];
function roofApts(blockId, kind) {
  return (state.doc?.apartments || []).filter((a) => a.block === blockId && (!kind || a.type?.kind === kind));
}
function roofPanel() {
  const id = state.tower;
  const all = roofApts(id);
  if (!all.length) return `<p class="eyebrow">${esc(towerName(id))}</p><h2>${esc(t('roofTypes'))}</h2><p>${t('noData')}</p>`;
  if (!state.roofKind) {
    const present = ROOF_KINDS.filter((k) => all.some((a) => a.type?.kind === k));
    const rows = present.map((k) => {
      const free = all.filter((a) => a.type?.kind === k && a.status === 'available').length;
      return `<li><button type="button" data-roof-kind="${k}"><span><b>${esc(kindLabel(k))}</b><br/><span class="meta">${free} ${esc(t('avail'))}</span></span></button></li>`;
    }).join('');
    return `<p class="eyebrow">${esc(towerName(id))}</p><h2>${esc(t('roofTypes'))}</h2><p>${esc(t('roofHint'))}</p><ul class="apt-list">${rows}</ul>`;
  }
  const kind = state.roofKind;
  const listed = all.filter((a) => a.type?.kind === kind && a.status === 'available');
  const list = listed.length
    ? `<ul class="apt-list">${listed.map((a) => `<li><button data-apt="${a.id}"><i class="dot ${a.status}"></i><span><b>№ ${a.number}</b> · ${esc(t('floor'))} ${a.floor}<br/><span class="meta">${a.area} ${m2()} · ${statusLabel(a.status)}</span></span>${showsPrice(a) ? `<span class="pr">${priceOf(a)}</span>` : ''}</button></li>`).join('')}</ul>`
    : `<p class="floor-empty">${esc(t('floorNone'))}</p>`;
  return `<button type="button" class="back" data-roof-back>${esc(t('roofBack'))}</button><p class="eyebrow">${esc(towerName(id))}</p><h2>${esc(kindLabel(kind))}</h2><p>${esc(t('avail'))}: ${listed.length}</p>${list}`;
}
function openRoof(id) {
  if (!id) return;
  state.roof = true;
  state.roofKind = null;
  state.view = 'block';
  state.tower = id;
  state.floor = null;
  state.apt = null;
  state.filters.block = id;
  state.filters.statuses = new Set(['available']);
  state.filters.kinds = new Set();
  document.documentElement.dataset.view = 'block';
  showOnly('explorer');
  renderCrumbs();
  renderExplorer();
  const body = $('#explorer-body'); if (body) body.scrollTop = 0;
  syncHistory();
  blockMenu?.refresh();
}
$('#explorer').addEventListener('click', (e) => {
  if (e.target.closest('#explorer-bar, #explorer-handle, #explorer-close')) return;
  if (e.target.closest('[data-roof-back]')) { state.roofKind = null; renderExplorer(); return; }
  const rk = e.target.closest('[data-roof-kind]');
  if (rk) { state.roofKind = rk.dataset.roofKind; renderExplorer(); const body = $('#explorer-body'); if (body) body.scrollTop = 0; return; }
  const sb = e.target.closest('[data-status]'); if (sb) { toggleStatus(sb.dataset.status); return; }
  const tb = e.target.closest('[data-tower]'); if (tb) return setView('block', { tower: tb.dataset.tower });
  const fb = e.target.closest('[data-floor]');
  if (fb) {
    setView('floor', { floor: +fb.dataset.floor });
    if (freeOnFloor(state.doc.apartments, state.tower, state.floor).length > 0) announce(`${t('floor')} ${fb.dataset.floor}`);
    return;
  }
  const ab = e.target.closest('[data-apt]'); if (ab) selectApt(ab.dataset.apt);
});

function expandSheet() {
  const el = $('#explorer');
  el.classList.remove('is-collapsed');
  $('#explorer-handle')?.setAttribute('aria-expanded', 'true');
  $('#explorer-handle')?.setAttribute('aria-label', t('sheetCollapse'));
}
function collapseSheet() {
  const el = $('#explorer');
  if (el.hidden) return;
  el.classList.add('is-collapsed');
  $('#explorer-handle')?.setAttribute('aria-expanded', 'false');
  $('#explorer-handle')?.setAttribute('aria-label', t('sheetExpand'));
}
function closeApt() {
  if (!state.apt && $('#apt-card').hidden) return;
  const id = state.apt;
  state.apt = null;
  renderCard();
  renderExplorer();
  recolor();
  syncHistory();
  // Hiding the focused card moves focus to the body on the next frame. Put it back after that.
  if (id) requestAnimationFrame(() => document.querySelector(`#explorer [data-apt="${CSS.escape(id)}"]`)?.focus());
}
function stepBack() {
  if (!$('#apt-card').hidden) { closeApt(); return; }
  if (!$('#filters').hidden || !$('#place-card').hidden) { showOnly(basePanel()); syncHistory(); return; }
  // Step up inside the site. history.back() can exit to biograpi.ge from a deep link.
  if (state.view === 'floor') setView('block');
  else if (state.view === 'block') setView(renderMode ? 'intro' : 'towers', { tower: null, floor: null });
  else if (state.view === 'towers') setView('intro', { tower: null, floor: null });
  else showOnly('intro');
}
$('#explorer-close').addEventListener('click', (e) => { e.stopPropagation(); stepBack(); });
// Swipe the grip to collapse; a tap (no travel) toggles. pointer events fire on iOS touch.
{
  const handle = $('#explorer-handle');
  let py = null, moved = false;
  handle.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    py = e.clientY; moved = false;
    handle.setPointerCapture?.(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => {
    if (py == null) return;
    if (Math.abs(e.clientY - py) > 8) moved = true;
  });
  handle.addEventListener('pointerup', (e) => {
    if (py == null) return;
    const dy = e.clientY - py;
    py = null;
    if (dy > 40) { moved = true; collapseSheet(); return; }
    if (dy < -40) { moved = true; expandSheet(); return; }
  });
  handle.addEventListener('pointercancel', () => { py = null; });
  handle.addEventListener('click', () => { if (moved) { moved = false; return; } $('#explorer').classList.contains('is-collapsed') ? expandSheet() : collapseSheet(); });
}

function selectApt(id, { fromList } = {}) {
  const a = aptById(id); if (!a) return;
  if (state.roof) { state.apt = id; state.tower = a.block; renderCard(); syncHistory(); announce(`№ ${a.number}`); const card = $('#apt-card'); if (!card.hidden) { card.tabIndex = -1; card.focus(); } track('apartment_open', { apartment_id: id }); return; }
  if (state.view !== 'floor' || state.floor !== a.floor || state.tower !== a.block) { state.apt = null; state.tower = a.block; setView('floor', { floor: a.floor }); }
  state.apt = id; renderCard(); renderExplorer(); recolor(); syncHistory(); announce(`№ ${a.number}`);
  const card = $('#apt-card');
  if (!card.hidden) { card.tabIndex = -1; card.focus(); }
  track('apartment_open', { apartment_id: id });
}

function aptActions(a) {
  if (a.status === 'available') return `<button class="primary accent" data-lead><span class="cta-full">${t('cta')}</span><span class="cta-short">${t('ctaShort')}</span></button>${callLink('card')}`;
  if (a.status === 'reserved' || a.status === 'queue') return `<button class="btn-ghost" data-similar><span class="cta-full">${t('similarFree')}</span><span class="cta-short">${t('similarShort')}</span></button><button class="primary accent" data-notify><span class="cta-full">${t('notifyMe')}</span><span class="cta-short">${t('notifyShort')}</span></button>`;
  return `<button class="primary" data-similar>${t('similarFree')}</button>`;
}
let droneIndex = null;
function floorViewHtml(a) {
  if (!a || a.block === 'IV') return '';
  const pack = photosFor(droneIndex, a.block, a.floor);
  if (!pack?.photos.length) return '';
  const nearest = pack.nearest ? `<p class="note">${esc(t('droneNearest').replace('{floor}', pack.floor))}</p>` : '';
  const shots = pack.photos.map((p, i) => {
    const { label, alt } = floorShotText(p, pack.floor);
    const src = BASE + p.file;
    return `<button type="button" class="floor-shot" data-floor-shot="${i}"><img src="${esc(src)}" alt="${esc(alt)}" width="1100" height="619" loading="lazy" decoding="async" draggable="false"><span>${esc(label)}</span></button>`;
  }).join('');
  return `<section class="floor-view" aria-label="${esc(t('droneTitle'))}"><h3>${esc(t('droneTitle'))}</h3><p class="note">${esc(t('droneAll'))}</p>${nearest}<div class="floor-view-row">${shots}</div></section>`;
}
let interiorIndex = null;
function interiorHtml(a) {
  if (!a || a.block === 'IV' || !interiorIndex) return '';
  const files = interiorIndex[a.block]?.[a.type?.kind] || [];
  if (!files.length) return '';
  const kind = kindLabel(a.type.kind);
  const shots = files.map((file, i) => {
    const src = BASE + file;
    const alt = `${t('interiorTitle')}, ${kind}, ${i + 1}`;
    return `<button type="button" class="floor-shot" data-interior="${i}"><img src="${esc(src)}" alt="${esc(alt)}" width="1200" height="800" loading="lazy" decoding="async" draggable="false"><span>${esc(kind)}</span></button>`;
  }).join('');
  const kuula = interiorIndex.kuula?.[a.type?.kind];
  const tour = kuula ? `<iframe class="kuula-frame" title="360°" src="${esc(kuula)}" loading="lazy" referrerpolicy="no-referrer" allow="fullscreen; xr-spatial-tracking" allowfullscreen></iframe>` : '';
  return `<section class="interior-view" aria-label="${esc(t('interiorTitle'))}"><h3>${esc(t('interiorTitle'))}</h3><p class="note">${esc(t('interiorNote'))}</p><div class="floor-view-row">${shots}</div>${tour}</section>`;
}
let planPdfIndex = null;
function planPdfHtml(a) {
  const files = planFiles(planPdfIndex, a) || {};
  const link = (file, kind, label) => (file ? `<a class="plan-pdf" data-kind="${kind}" href="${esc(BASE + file)}" download>${esc(label)}</a>` : '');
  const html = `${link(files.floor, 'floor', t('pdfFloor'))}${link(files.unit, 'unit', t('pdfUnit'))}${link(combinedFile(a), 'combined', t('pdfCombined'))}`;
  return html ? `<div class="plan-pdfs">${html}</div>` : '';
}
function renderCard() {
  const el = $('#apt-card'); const a = state.apt && aptById(state.apt);
  if (!a) { if (!$('#apt-card').hidden) showOnly(basePanel()); return; }
  showOnly('apt');
  const ty = a.type; const tab = !ty.plan_2d ? (ty.plan_3d ? '3d' : 'none') : !ty.plan_3d ? '2d' : state.planTab; const img = tab === '3d' ? ty.plan_3d : tab === '2d' ? ty.plan_2d : ''; const src = img && /^https?:/.test(img) ? img : (img ? BASE + img : '');
  // The official tour publishes three site-wide drone views and no apartment, floor, or block map. Open view 1.
  writeHtml(el, `<div class="sheet-head"><div><p class="eyebrow">${towerName(a.block)} · ${t('floor')} ${a.floor}</p><h2>${t('apartment')} № ${a.number}</h2><p class="apt-head-meta">${showsPrice(a) ? `<b class="apt-price">${priceOf(a)}</b>` : ''}<span class="status-pill"><i class="dot ${a.status}"></i>${statusLabel(a.status)}</span></p></div><div class="head-actions"><button class="x" data-copy type="button" aria-label="${t('copyLink')}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 7a3 3 0 0 1 3-3h7a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-2v2a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3h2V7Zm2 2v2H6a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-3V9Zm2-2a1 1 0 0 0-1 1v7h3a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-2Z"/></svg></button><button class="x" data-close aria-label="${t('close')}">×</button></div></div>
    <div class="apt-body">
    <div class="tabs" role="group">${ty.plan_2d ? `<button data-tab="2d" aria-pressed="${tab === '2d'}">${t('plan2d')}</button>` : ''}${ty.plan_3d ? `<button data-tab="3d" aria-pressed="${tab === '3d'}">${t('plan3d')}</button>` : ''}<button type="button" data-tour-view="1">${t('tourView')}</button></div>
    ${src ? `<div class="plan"><img src="${src}" alt="${kindLabel(ty.kind)}, ${a.area} ${m2()}" loading="lazy" referrerpolicy="no-referrer" /></div>` : ''}
    ${floorViewHtml(a)}
    ${interiorHtml(a)}
    ${planPdfHtml(a)}
    <div class="facts">
      <div><small>${t('area')}</small><b>${a.area} ${m2()}</b></div>
      <div><small>${t('rooms')}</small><b>${kindLabel(ty.kind)}</b></div>
      <div><small>${t('orientation')}</small><b>${a.facing ? orientLabel(a.facing) : '—'}</b></div>
      ${showsPrice(a) && a.price_per_m2_usd ? `<div><small>${t('price')}</small><b>${fmtUsd(a.price_per_m2_usd)} / ${m2()}</b></div>` : ''}
    </div>
    </div>
    <div class="cta-row">${aptActions(a)}</div>`);
  document.querySelectorAll('[data-call="render"][data-via="whatsapp"]').forEach(wireCall);
}
function showSimilar(a) {
  state.filters = defaultFilters();
  state.filters.statuses = new Set(['available']);
  if (a?.type?.kind) state.filters.kinds = new Set([a.type.kind]);
  filterLimit = 40;
  state.apt = null;
  showOnly('filters');
  renderFilters();
  renderExplorer();
  recolor();
  syncHistory();
  announce(t('similarFree'));
}
async function copyLink() {
  const url = location.href;
  try { await navigator.clipboard.writeText(url); }
  catch { const ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
  announce(t('linkCopied'));
  toast(t('linkCopied'));
  track('copy_link', { view: state.view });
}
function toast(msg) {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); app.appendChild(el); }
  el.textContent = msg; el.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { el.hidden = true; }, 2200);
}
function floorShotText(p, floor) {
  const side = p.side === 'L' ? ` · ${t('droneLeft')}` : p.side === 'R' ? ` · ${t('droneRight')}` : '';
  const label = `${orientLabel(p.dir)}${side}`;
  return { label, alt: `${label}, ${t('floor')} ${floor}` };
}
function floorSlides(a) {
  const pack = photosFor(droneIndex, a?.block, a?.floor);
  if (!pack?.photos.length) return [];
  return pack.photos.map((p) => {
    const { label, alt } = floorShotText(p, pack.floor);
    return { src: BASE + p.file, alt, caption: label };
  });
}
function interiorSlides(a) {
  const files = interiorIndex?.[a?.block]?.[a?.type?.kind] || [];
  const kind = a?.type ? kindLabel(a.type.kind) : '';
  return files.map((file, i) => ({
    src: BASE + file,
    alt: `${t('interiorTitle')}, ${kind}, ${i + 1}`,
    caption: t('interiorNote'),
  }));
}
let interiorViewer = null;
let shotPress = null;
let suppressShotClick = false;
let headSwipe = null;
$('#apt-card').addEventListener('pointerdown', (e) => {
  headSwipe = null;
  if (matchMedia('(max-width: 768px)').matches && e.target.closest('.sheet-head') && !e.target.closest('button, a')) {
    headSwipe = { x: e.clientX, y: e.clientY };
  }
  suppressShotClick = false;
  if (!e.target.closest('.floor-view .floor-shot, .interior-view .floor-shot')) { shotPress = null; return; }
  shotPress = { x: e.clientX, y: e.clientY, dragged: false };
});
$('#apt-card').addEventListener('pointermove', (e) => {
  if (!shotPress) return;
  if (Math.hypot(e.clientX - shotPress.x, e.clientY - shotPress.y) > 10) shotPress.dragged = true;
});
$('#apt-card').addEventListener('pointerup', (e) => {
  if (headSwipe) {
    const dy = e.clientY - headSwipe.y;
    const dx = e.clientX - headSwipe.x;
    headSwipe = null;
    if (dy > 56 && Math.abs(dy) > Math.abs(dx)) { closeApt(); return; }
  }
  if (shotPress?.dragged) suppressShotClick = true;
  shotPress = null;
});
$('#apt-card').addEventListener('pointercancel', () => { shotPress = null; headSwipe = null; });
$('#apt-backdrop')?.addEventListener('click', () => closeApt());
function shotWasDrag() {
  const dragged = suppressShotClick;
  suppressShotClick = false;
  return dragged;
}
function ensureInteriorViewer() {
  let box = $('#shot-lightbox');
  if (box) return box;
  box = document.createElement('div');
  box.id = 'shot-lightbox';
  box.hidden = true;
  box.setAttribute('role', 'dialog');
  box.innerHTML = `<div class="shot-lightbox-bar"><p class="shot-lightbox-note"></p><button type="button" class="shot-lightbox-x" aria-label="${esc(t('close'))}">×</button></div><div class="shot-lightbox-stage"><button type="button" class="shot-lightbox-prev" aria-label="${esc(t('interiorPrev'))}">‹</button><img alt="" draggable="false"><button type="button" class="shot-lightbox-next" aria-label="${esc(t('interiorNext'))}">›</button></div>`;
  document.body.appendChild(box);
  for (const [sel, act] of [
    ['.shot-lightbox-x', () => closeInteriorViewer()],
    ['.shot-lightbox-prev', () => stepInterior(-1)],
    ['.shot-lightbox-next', () => stepInterior(1)],
  ]) {
    const btn = box.querySelector(sel);
    let start = null;
    let handled = false;
    btn.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY }; handled = false; });
    btn.addEventListener('pointerup', (e) => {
      if (!start) return;
      const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10;
      start = null;
      if (moved) return;
      // Touch can drop the click that follows a drag. Act on the release itself.
      handled = true;
      act();
    });
    btn.addEventListener('click', (e) => {
      if (!handled) { act(); return; }
      handled = false;
      e.preventDefault();
      e.stopPropagation();
    });
  }
  const stage = box.querySelector('.shot-lightbox-stage');
  let swipe = null;
  let swallowClick = false;
  let swallowTimer = 0;
  const clearSwallow = () => { swallowClick = false; clearTimeout(swallowTimer); };
  const armSwallow = () => {
    swallowClick = true;
    clearTimeout(swallowTimer);
    // Only the click that belongs to this drag. A later tap must not wait out a long guard.
    swallowTimer = setTimeout(clearSwallow, 32);
  };
  document.addEventListener('pointerdown', clearSwallow, true);
  document.addEventListener('click', (e) => {
    if (!swallowClick) return;
    clearSwallow();
    if (e.target.closest?.('.shot-lightbox-x, .shot-lightbox-prev, .shot-lightbox-next')) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    // A desktop drag would otherwise start on the image and swallow the swipe.
    e.preventDefault();
    swipe = { x: e.clientX, y: e.clientY };
  });
  stage.addEventListener('pointerup', (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    swipe = null;
    if (dy > 72 && Math.abs(dy) > Math.abs(dx)) { armSwallow(); closeInteriorViewer(); return; }
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) { armSwallow(); stepInterior(dx < 0 ? 1 : -1); }
  });
  return box;
}
function paintInteriorViewer() {
  if (!interiorViewer) return;
  const box = ensureInteriorViewer();
  // A modal dialog sits in the top layer and swallows clicks on a lightbox left on the body.
  const about = $('#about');
  const host = about?.open ? about : document.body;
  if (box.parentElement !== host) host.appendChild(box);
  const slide = interiorViewer.slides[interiorViewer.index];
  const img = box.querySelector('img');
  img.src = slide.src;
  img.alt = slide.alt;
  box.querySelector('.shot-lightbox-note').textContent = slide.caption;
  box.querySelector('.shot-lightbox-x').setAttribute('aria-label', t('close'));
  box.querySelector('.shot-lightbox-prev').setAttribute('aria-label', t('interiorPrev'));
  box.querySelector('.shot-lightbox-next').setAttribute('aria-label', t('interiorNext'));
  box.hidden = false;
}
function openInteriorViewer(slides, index) {
  if (!slides.length) return;
  interiorViewer = { slides, index: Math.max(0, Math.min(index, slides.length - 1)) };
  paintInteriorViewer();
}
function closeInteriorViewer() {
  interiorViewer = null;
  const box = $('#shot-lightbox');
  if (box) box.hidden = true;
}
function stepInterior(delta) {
  if (!interiorViewer?.slides.length) return;
  const n = interiorViewer.slides.length;
  interiorViewer.index = (interiorViewer.index + delta + n) % n;
  paintInteriorViewer();
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !interiorViewer) return;
  e.preventDefault();
  e.stopPropagation();
  closeInteriorViewer();
});
$('#apt-card').addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) { closeApt(); return; }
  if (e.target.closest('[data-copy]')) { copyLink(); return; }
  if (e.target.closest('[data-similar]')) { const a = aptById(state.apt); showSimilar(a); return; }
  if (e.target.closest('[data-notify]')) { openLead(state.apt, { notify: true }); return; }
  const tab = e.target.closest('[data-tab]'); if (tab) { state.planTab = tab.dataset.tab; renderCard(); return; }
  const interior = e.target.closest('[data-interior]');
  if (interior) {
    if (shotWasDrag()) return;
    openInteriorViewer(interiorSlides(aptById(state.apt)), Number(interior.dataset.interior) || 0);
    return;
  }
  const floorShot = e.target.closest('[data-floor-shot]');
  if (floorShot) {
    if (shotWasDrag()) return;
    openInteriorViewer(floorSlides(aptById(state.apt)), Number(floorShot.dataset.floorShot) || 0);
    return;
  }
  if (e.target.closest('[data-lead]')) openLead(state.apt);
});
$('#apt-card').addEventListener('error', (e) => {
  const img = e.target;
  if (img?.tagName !== 'IMG' || img.dataset.broken || img.closest('.floor-view, .interior-view')) return;
  img.dataset.broken = '1';
  const box = document.createElement('div');
  box.className = 'plan-fallback';
  box.setAttribute('role', 'status');
  box.textContent = t('planError');
  img.replaceWith(box);
}, true);

// ---------- filters ----------
let blockDropOpen = false;
function chooseBlock(id) {
  const next = id && state.doc.blocks.some((b) => b.id === id) ? id : null;
  const keep = !$('#filters').hidden;
  if (renderMode) {
    // A floor opened earlier belongs to another block now; drop it so the crumbs and list do not go stale.
    if (state.view !== 'intro' && next !== state.tower) {
      state.view = 'intro'; state.tower = null; state.floor = null; state.apt = null;
      document.documentElement.dataset.view = 'intro';
      $('#explorer').hidden = true;
      renderCrumbs();
    }
    state.filters.block = next;
    renderApi?.setBlock(next);
    blockMenu?.refresh();
    if (keep) renderFilters();
    renderExplorer();
    recolor();
    renderApi?.refresh();
    syncHistory();
    return;
  }
  if (!next) setView('intro', { tower: null, floor: null, keepSheet: keep });
  else setView('block', { tower: next, floor: null, keepSheet: keep });
}
function blockFilterField(f) {
  const blocks = state.doc.blocks;
  const current = f.block && blocks.some((b) => b.id === f.block) ? f.block : null;
  const label = current || t('allBlocks');
  const opt = (id, text, on) => `<button type="button" role="option" data-filter-block="${id}" aria-selected="${on}"><span>${text}</span>${on ? '<i class="tick" aria-hidden="true">✓</i>' : ''}</button>`;
  return `<fieldset class="block-filter"><legend>${t('block')}</legend>
    <button type="button" class="block-drop" aria-expanded="${blockDropOpen}" aria-controls="block-filter-menu">${esc(label)} <span aria-hidden="true">▾</span></button>
    ${blockDropOpen ? '<div class="block-drop-backdrop" data-block-backdrop></div>' : ''}
    <div id="block-filter-menu" class="block-drop-menu" role="listbox" aria-label="${esc(t('block'))}" ${blockDropOpen ? '' : 'hidden'}>
      ${opt('', t('allBlocks'), !current)}
      ${blocks.map((b) => opt(b.id, b.id, current === b.id)).join('')}
    </div></fieldset>`;
}
function renderFilters() {
  document.querySelectorAll('body > .block-drop-menu, body > .block-drop-backdrop').forEach((n) => n.remove());
  const el = $('#filters'); const f = state.filters;
  const scroll = el.scrollTop;
  const group = (a) => (a.status === 'available' ? 0 : a.status === 'reserved' ? 1 : a.status === 'sold' ? 2 : 3);
  const priceKey = (a) => (showsPrice(a) ? Number(a.price_usd) : Number.POSITIVE_INFINITY);
  const res = state.doc.apartments.filter((a) => matches(a)).sort((x, y) => group(x) - group(y) || priceKey(x) - priceKey(y) || x.block.localeCompare(y.block) || x.floor - y.floor);
  const rangeOn = ['areaMin', 'areaMax', 'floorMin', 'floorMax', 'priceMin', 'priceMax'].some((k) => f[k] !== '');
  // A status chip or a range uses the full result list. Otherwise a chosen block counts available homes of that block and type.
  const viewCount = (f.statuses.size || rangeOn)
    ? res.length
    : state.doc.apartments.filter((a) => a.status === 'available' && (!f.block || a.block === f.block) && (!f.kinds.size || f.kinds.has(a.type.kind))).length;
  const shown = (f.block && !f.statuses.size && !rangeOn)
    ? res.filter((a) => a.status === 'available' && (!f.kinds.size || f.kinds.has(a.type.kind)))
    : res;
  const shownCount = f.block ? viewCount : shown.length;
  const kinds = ['studio', '1br', '2br', '3br'], sts = STATUSES;
  el.innerHTML = `<div class="sheet-head"><h2>${t('filters')}</h2><button class="x" data-close aria-label="${t('close')}">×</button></div>
    <form id="ff">
      ${blockFilterField(f)}
      <fieldset><legend>${t('rooms')}</legend><div class="seg">${kinds.map((k) => `<label><input type="checkbox" name="kind" value="${k}" ${f.kinds.has(k) ? 'checked' : ''}/><span>${kindLabel(k)}</span></label>`).join('')}</div></fieldset>
      <fieldset><legend>${t('status')}</legend><div class="seg">${sts.map((k) => `<label><input type="checkbox" name="status" value="${k}" ${f.statuses.has(k) ? 'checked' : ''}/><span><i class="dot ${k}"></i>${statusLabel(k)}</span></label>`).join('')}</div></fieldset>
      <fieldset><legend>${t('areaRange')}</legend><div class="range"><input name="areaMin" inputmode="decimal" placeholder="${t('min')} ${Math.floor(Math.min(...state.doc.apartments.map((x) => x.area)))}" value="${f.areaMin}" aria-label="${t('areaRange')} min"/><input name="areaMax" inputmode="decimal" placeholder="${t('max')} ${Math.ceil(Math.max(...state.doc.apartments.map((x) => x.area)))}" value="${f.areaMax}" aria-label="${t('areaRange')} max"/></div></fieldset>
      <fieldset><legend>${t('floorRange')}</legend><div class="range"><input name="floorMin" inputmode="numeric" placeholder="${PROJECT.geometry.residentialFrom}" value="${f.floorMin}" aria-label="${t('floorRange')} min"/><input name="floorMax" inputmode="numeric" placeholder="${PROJECT.geometry.residentialTo}" value="${f.floorMax}" aria-label="${t('floorRange')} max"/></div></fieldset>
      <fieldset><legend>${t('priceRange')}</legend><div class="range"><input name="priceMin" inputmode="numeric" placeholder="${t('min')}" value="${f.priceMin}" aria-label="${t('priceRange')} min"/><input name="priceMax" inputmode="numeric" placeholder="${t('max')}" value="${f.priceMax}" aria-label="${t('priceRange')} max"/></div></fieldset>
    </form>
    <p><b>${shownCount}</b> ${t('results')}</p>
    <ul class="apt-list results" aria-label="${t('list')}">${shown.slice(0, filterLimit).map((a) => `<li><button data-apt="${a.id}"><i class="dot ${a.status}"></i><span><b>№ ${a.number}</b> · ${towerName(a.block)} · ${t('floor')} ${a.floor}<br/><span class="meta">${kindLabel(a.type.kind)} · ${a.area} ${m2()} · ${statusLabel(a.status)}</span></span>${showsPrice(a) ? `<span class="pr">${priceOf(a)}</span>` : ''}</button></li>`).join('') || `<li>${t('noResults')}</li>`}</ul>
    ${shown.length > filterLimit ? `<button type="button" class="btn-ghost more" data-more>${t('showMore')} (+${Math.min(40, shown.length - filterLimit)})</button>` : ''}
    <div class="filter-foot"><button class="btn-ghost" data-reset>${t('reset')}</button><button class="primary" data-close>${t('showList')} (${shownCount})</button></div>`;
  el.scrollTop = scroll;
  placeBlockMenu();
}
function placeBlockMenu() {
  const btn = document.querySelector('#filters .block-drop');
  const menu = document.getElementById('block-filter-menu');
  const backdrop = document.querySelector('#filters [data-block-backdrop]');
  if (!btn || !menu || menu.hidden) return;
  if (backdrop) document.body.append(backdrop);
  document.body.append(menu);
  const r = btn.getBoundingClientRect();
  const gap = 6;
  const height = menu.offsetHeight;
  const below = window.innerHeight - r.bottom;
  const top = below >= height + gap + 8 ? r.bottom + gap : Math.max(8, r.top - height - gap);
  menu.style.top = `${Math.round(top)}px`;
  menu.style.left = `${Math.round(Math.max(8, r.left))}px`;
  menu.style.width = `${Math.round(Math.min(r.width, window.innerWidth - 16))}px`;
}
function swallowBlockEvent() {
  blockSwallow = performance.now();
}
function closeBlockMenu() {
  blockDropOpen = false;
  document.querySelectorAll('body > .block-drop-menu, body > .block-drop-backdrop').forEach((n) => n.remove());
  const menu = document.getElementById('block-filter-menu');
  if (menu) menu.hidden = true;
  document.querySelector('#filters .block-drop')?.setAttribute('aria-expanded', 'false');
}
function pickFilterBlock(id) {
  const next = !id || id === state.filters.block ? null : id;
  closeBlockMenu();
  swallowBlockEvent();
  chooseBlock(next);
}
function readFilters() {
  const fd = new FormData($('#ff')); const f = state.filters;
  f.kinds = new Set(fd.getAll('kind')); f.statuses = new Set(fd.getAll('status'));
  for (const k of ['areaMin', 'areaMax', 'floorMin', 'floorMax', 'priceMin', 'priceMax']) f[k] = String(fd.get(k) || '').replace(/[^\d.]/g, '');
  filterLimit = 40;
}
let fT; let filterLimit = 40;
$('#filters').addEventListener('input', () => { clearTimeout(fT); fT = setTimeout(() => { readFilters(); const foc = document.activeElement?.name; renderFilters(); if (foc) $(`#filters [name="${foc}"]`)?.focus(); renderExplorer(); recolor(); renderApi?.refresh(); }, 250); });
document.addEventListener('pointerdown', (e) => {
  const backdrop = e.target.closest('[data-block-backdrop]');
  const blockOpt = e.target.closest('[data-filter-block]');
  if (!backdrop && !blockOpt) return;
  e.preventDefault();
  e.stopPropagation();
  if (backdrop) { closeBlockMenu(); renderFilters(); swallowBlockEvent(); return; }
  pickFilterBlock(blockOpt.dataset.filterBlock);
}, true);
const blockClickStale = () => typeof blockSwallow === 'number' && performance.now() - blockSwallow < 500;
document.addEventListener('click', (e) => {
  if (blockClickStale() && e.target.closest('.block-drop, [data-filter-block], [data-block-backdrop]')) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  const blockOpt = e.target.closest('[data-filter-block]');
  if (!blockOpt) return;
  e.preventDefault();
  e.stopPropagation();
  pickFilterBlock(blockOpt.dataset.filterBlock);
}, true);
$('#filters').addEventListener('click', (e) => {
  if (blockClickStale() && e.target.closest('.block-drop')) { e.preventDefault(); e.stopPropagation(); return; }
  if (e.target.closest('.block-drop')) { e.preventDefault(); e.stopPropagation(); blockDropOpen = !blockDropOpen; renderFilters(); return; }
  if (e.target.closest('[data-filter-block]') || e.target.closest('[data-block-backdrop]')) { e.preventDefault(); e.stopPropagation(); return; }
  if (e.target.closest('[data-reset]')) {
    blockDropOpen = false;
    state.filters = defaultFilters();
    filterLimit = 40;
    const keep = true;
    skipFiltersParam = true;
    if (renderMode) { renderApi?.setBlock(null); blockMenu?.refresh(); renderFilters(); renderExplorer(); recolor(); renderApi?.refresh(); syncHistory(); skipFiltersParam = false; return; }
    if (state.view === 'block' || state.view === 'floor') { setView('intro', { tower: null, floor: null, keepSheet: keep }); skipFiltersParam = false; return; }
    renderFilters(); renderExplorer(); recolor(); renderApi?.refresh(); syncHistory(); skipFiltersParam = false;
    return;
  }
  if (e.target.closest('[data-more]')) { filterLimit += 40; renderFilters(); return; }
  if (e.target.closest('[data-close]')) { showOnly(basePanel()); syncHistory(); return; }
  const ab = e.target.closest('[data-apt]'); if (ab) { showOnly(basePanel()); selectApt(ab.dataset.apt); }
});
// The numbers the filter sheet prints: every match, and what its View button counts.
function filterCounts() {
  const f = state.filters;
  if (!state.doc) return { total: 0, view: 0 };
  const total = state.doc.apartments.filter((a) => matches(a)).length;
  const rangeOn = ['areaMin', 'areaMax', 'floorMin', 'floorMax', 'priceMin', 'priceMax'].some((k) => f[k] !== '');
  if (!f.block || f.statuses.size || rangeOn) return { total, view: total };
  const view = state.doc.apartments.filter((a) => a.status === 'available' && a.block === f.block && (!f.kinds.size || f.kinds.has(a.type.kind))).length;
  return { total: view, view };
}
function openFilterSheet() {
  filterLimit = 40;
  blockDropOpen = false;
  showOnly('filters');
  const sheet = $('#filters');
  sheet.scrollTop = 0;
  renderFilters();
  sheet.scrollTop = 0;
  $('#filters input')?.focus({ preventScroll: true });
  requestAnimationFrame(() => { sheet.scrollTop = 0; });
}
$('#filter-open').addEventListener('click', () => {
  if ($('#filters').hidden) openFilterSheet();
  else showOnly(basePanel());
});

// ---------- lead form (Bitrix CRM forms 8/9) ----------
let leadApartmentId = '';
let leadComment = '';
let bitrixLeadForm = null;
let leadSending = false;
let leadSubmitSent = false;
// One Bitrix CRM form per site language. A language without its own form uses the Georgian one.
const BITRIX_FORMS = { ka: { id: 8, key: 'mzzt03' }, en: { id: 9, key: 'o69fq0' } };
let bitrixFormAttr = '';
// No Russian form exists in Bitrix yet, so Russian visitors get the English one rather than the Georgian.
function bitrixFormFor(lang) { return BITRIX_FORMS[lang] || (lang === 'ka' ? BITRIX_FORMS.ka : BITRIX_FORMS.en); }
function apartmentComment(a) {
  return `${towerName(a.block)} · ${t('floor')} ${a.floor} · ${t('apartment')} ${a.number} · 3D Tour`;
}
function applyBitrixComment(form) {
  if (!form || !leadComment || typeof form.setValues !== 'function') return false;
  try {
    form.setValues({ DEAL_COMMENTS: leadComment });
    return true;
  } catch {
    return false;
  }
}
function ownBitrixForm(event) {
  const form = event.detail?.object;
  return !(bitrixLeadForm && form && form !== bitrixLeadForm);
}
function paintLeadSending() {
  const note = document.querySelector('#lead-sending');
  if (!note) return;
  note.textContent = t('formSending');
  note.hidden = !leadSending;
}
function showLeadToast() {
  let el = $('#lead-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'lead-toast';
    el.setAttribute('role', 'status');
    el.innerHTML = `<p></p><button type="button" class="x" aria-label="${t('close')}">×</button>`;
    el.querySelector('button').onclick = () => { el.hidden = true; clearTimeout(showLeadToast._t); };
    app.appendChild(el);
  }
  el.querySelector('p').textContent = t('formSentToast');
  el.querySelector('button').setAttribute('aria-label', t('close'));
  el.hidden = false;
  clearTimeout(showLeadToast._t);
  showLeadToast._t = setTimeout(() => { el.hidden = true; }, 6000);
}
window.addEventListener('b24:form:init', (event) => {
  const form = event.detail?.object;
  if (!form) return;
  bitrixLeadForm = form;
  applyBitrixComment(form);
  // Hidden click-id fields are optional until Bitrix admin adds them to forms 8 and 9.
  if (typeof form?.setValues !== 'function') return;
  const values = clickIds();
  if (!Object.keys(values).length) return;
  try { form.setValues(values); } catch { /* hidden fields may not exist yet */ }
});
window.addEventListener('b24:form:submit', (event) => {
  if (!ownBitrixForm(event)) return;
  leadSubmitSent = false;
  leadSending = true;
  paintLeadSending();
});
window.addEventListener('b24:form:send:success', (event) => {
  if (!ownBitrixForm(event)) return;
  leadSending = false;
  paintLeadSending();
  if (!leadSubmitSent) {
    leadSubmitSent = true;
    track('lead_submit', { result: 'ok', apartment_id: leadApartmentId, form: 'bitrix' + bitrixFormFor(getLang()).id });
  }
  const d = $('#lead');
  if (d && !d.open) showLeadToast();
});
window.addEventListener('b24:form:send:error', (event) => {
  if (!ownBitrixForm(event)) return;
  leadSending = false;
  paintLeadSending();
});
function mountBitrixForm(slot) {
  const f = bitrixFormFor(getLang());
  const attr = `inline/${f.id}/${f.key}`;
  if (bitrixFormAttr === attr && slot.querySelector('script[data-b24-form]')) return;
  // The language changed since the form was mounted: swap in that language's form.
  // Never while a send is running, so a submit in progress can finish.
  if (leadSending) return;
  [...slot.children].forEach((el) => { if (el.id !== 'lead-sending') el.remove(); });
  bitrixLeadForm = null;
  bitrixFormAttr = attr;
  // The loader reads location as soon as it runs. Restore first-touch params first,
  // and leave any attribution value already on this URL alone.
  restoreAttribution();
  const s = document.createElement('script');
  s.async = true;
  s.setAttribute('data-b24-form', attr);
  s.setAttribute('data-skip-moving', 'true');
  s.src = `https://crm.biograpi.ge/upload/crm/form/loader_${f.id}_${f.key}.js?${Date.now() / 180000 | 0}`;
  slot.appendChild(s);
}
// The agreement window is appended to body. A modal <dialog> paints in the top layer,
// above any z-index, so the window has to live inside #lead while that dialog is open.
function liftBitrixWindow() {
  const lead = document.querySelector('#lead');
  if (!lead?.open) return;
  const mount = document.querySelector('body > .b24-window-mounts');
  if (mount) lead.appendChild(mount);
}
new MutationObserver(liftBitrixWindow).observe(document.body, { childList: true });
// Call is always the office line. WhatsApp is a separate button beside it.
function waUnitFor(place) {
  if (place === 'fab') return null;
  const id = place === 'form' ? leadApartmentId : state.apt;
  const apt = id ? aptById(id) : null;
  if (apt) return { block: apt.block || '', floor: apt.floor, number: String(apt.number) };
  if (place === 'render' && state.tower && state.floor != null) return { block: state.tower, floor: state.floor };
  return null;
}
function waUnitFromLink(a) {
  if (a.dataset.call === 'fab') return null;
  if (a.dataset.call === 'render') return waUnitFor('render');
  if (a.dataset.waBlock || a.dataset.waFloor || a.dataset.waNum) {
    return {
      block: a.dataset.waBlock || '',
      floor: a.dataset.waFloor || '',
      number: a.dataset.waNum || '',
    };
  }
  return waUnitFor(a.dataset.call);
}
function wireCall(a) {
  if (a.dataset.via === 'whatsapp') {
    a.href = whatsappHref(getLang(), waUnitFromLink(a));
    a.target = '_blank';
    a.rel = 'noopener';
    return;
  }
  a.href = CONTACT.tel;
  a.removeAttribute('target');
  a.removeAttribute('rel');
}
// The number stays on the link and in the accessible name. The button shows only the word.
function callName() { return `${t('call')}, ${CONTACT.phone}`; }
function paintCallLink(a) {
  if (a.dataset.via === 'whatsapp') { a.textContent = t('whatsapp'); return; }
  if ('keepLabel' in a.dataset) {
    a.setAttribute('aria-label', `${a.textContent.trim()}, ${CONTACT.phone}`);
    return;
  }
  a.textContent = t('call');
  a.setAttribute('aria-label', callName());
}
function callLink(place) {
  const unit = waUnitFor(place);
  const href = whatsappHref(getLang(), unit);
  const attrs = unit
    ? ` data-wa-block="${esc(unit.block || '')}" data-wa-floor="${esc(unit.floor)}"${unit.number != null && unit.number !== '' ? ` data-wa-num="${esc(unit.number)}"` : ''}`
    : '';
  return `<span class="call-pair"><a class="call-btn" href="${CONTACT.tel}" data-call="${place}" data-via="tel" aria-label="${esc(callName())}">${esc(t('call'))}</a><a class="call-btn wa" href="${esc(href)}" target="_blank" rel="noopener" data-call="${place}" data-via="whatsapp"${attrs}>${esc(t('whatsapp'))}</a></span>`;
}
function openLead(id, { notify = false } = {}) {
  const a = aptById(id); const d = $('#lead');
  track(notify ? 'notify_open' : 'lead_open', { apartment_id: a.id });
  leadApartmentId = a.id;
  leadComment = apartmentComment(a);
  let slot = d.querySelector('#b24-form-slot');
  if (!slot) {
    d.innerHTML = `<div class="dlg lead"><div class="dlg-head"><h2>${notify ? t('notifyMe') : t('formTitle')}</h2><button class="x" data-close aria-label="${t('close')}">×</button></div>
      <div id="b24-form-slot" class="b24-slot"><p id="lead-sending" class="lead-sending" hidden></p></div>
      <div class="lead-fallback">${callLink('form', true)}</div></div>`;
    slot = d.querySelector('#b24-form-slot');
    mountBitrixForm(slot);
  } else {
    const title = d.querySelector('h2');
    if (title) title.textContent = notify ? t('notifyMe') : t('formTitle');
    mountBitrixForm(slot);
    applyBitrixComment(bitrixLeadForm);
  }
  paintLeadSending();
  d.querySelectorAll('[data-call="form"]').forEach((el) => {
    const unit = waUnitFor('form');
    if (unit) {
      el.dataset.waBlock = unit.block || '';
      el.dataset.waFloor = String(unit.floor);
      if (unit.number != null && unit.number !== '') el.dataset.waNum = String(unit.number);
      else delete el.dataset.waNum;
    }
    wireCall(el);
  });
  d.showModal();
  // Closing only hides the dialog. The Bitrix form stays mounted so a send can finish.
  d.querySelector('[data-close]').onclick = () => d.close();
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-call]');
  if (a) track('call_click', { place: a.dataset.call, via: a.dataset.via || 'tel' });
});

// ---------- about ----------
function tourCards() {
  return `<h3>${t('tour')}</h3><p class="note">${esc(t('tourNote'))}</p><div class="tour-cards">${[1, 2].map((n) => `<button type="button" class="tour-card" data-tour-view="${n}"><span class="tour-badge">360°</span><span class="tour-card-name">${esc(t('tourScene'))} ${n}</span></button>`).join('')}</div>`;
}
let factsBlock = PROJECT.block.id;
function factsHtml() {
  const lang = getLang();
  const text = (line) => esc(factLine(line, lang));
  const tabs = BLOCK_FACT_IDS.map((id) => `<button type="button" data-facts="${id}" aria-pressed="${id === factsBlock}">${esc(towerName(id))}</button>`).join('');
  const body = (BLOCK_FACTS[factsBlock] || []).map((section) => `<h4>${text(section.title)}</h4><dl>${section.rows.map((item) => `<div><dt>${text(item.label)}</dt><dd>${item.lines.map((line) => (line.href ? `<a href="${esc(line.href)}" target="_blank" rel="noopener">${text(line)}</a>` : text(line))).join('<br>')}</dd></div>`).join('')}</dl>`).join('');
  return `<section class="block-facts" id="block-facts"><h3>${esc(t('factsTitle'))}</h3><div class="fact-switch" role="group" aria-label="${esc(t('factsTitle'))}">${tabs}</div>${body}<p class="note">${esc(t('factsSource'))}</p></section>`;
}
function bindFacts(root) {
  root.querySelector('.fact-switch').onclick = (e) => {
    const btn = e.target.closest('[data-facts]');
    if (!btn || !BLOCK_FACTS[btn.dataset.facts]) return;
    factsBlock = btn.dataset.facts;
    const host = root.querySelector('#block-facts');
    host.outerHTML = factsHtml();
    bindFacts(root);
  };
}
let exteriorHold = false;
function haltExteriorVideo() {
  document.querySelectorAll('#about video').forEach((video) => {
    video.pause();
    if (Number.isFinite(video.currentTime) && video.currentTime !== 0) video.currentTime = 0;
    video.removeAttribute('controls');
    video.closest('.exterior-video')?.classList.remove('is-playing');
  });
}
function stopExteriorVideo() {
  exteriorHold = true;
  haltExteriorVideo();
  // A play() that is still starting ignores pause() until the next turn.
  setTimeout(haltExteriorVideo, 0);
}
function bindExteriorVideo(root) {
  const video = root.querySelector('.exterior-video video');
  const play = root.querySelector('.exterior-video .video-play');
  if (!video || !play) return;
  play.addEventListener('click', () => {
    exteriorHold = false;
    video.setAttribute('controls', '');
    const started = video.play();
    if (started && started.catch) started.catch(() => video.removeAttribute('controls'));
  });
  video.addEventListener('play', () => {
    if (exteriorHold || !$('#about').open || document.hidden) { setTimeout(stopExteriorVideo, 0); return; }
    video.closest('.exterior-video')?.classList.add('is-playing');
  });
}
const GALLERY_RENDERS = [
  { file: 'renders/hero.webp', thumb: 'renders/hero-thumb.webp' },
  { file: 'renders/ext-01.webp', thumb: 'renders/ext-01-thumb.webp' },
  { file: 'renders/ext-02.webp', thumb: 'renders/ext-02-thumb.webp' },
  { file: 'renders/ext-03.webp', thumb: 'renders/ext-03-thumb.webp' },
  { file: 'renders/ext-04.webp', thumb: 'renders/ext-04-thumb.webp' },
  { file: 'renders/ext-05.webp', thumb: 'renders/ext-05-thumb.webp' },
  { file: 'renders/ext-06.webp', thumb: 'renders/ext-06-thumb.webp' },
  { file: 'renders/ext-08.webp', thumb: 'renders/ext-08-thumb.webp' },
];
function lobbySlides() {
  return LOBBY_SHOTS.map((shot) => {
    const label = t(shot.key);
    const alt = shot.n ? `${label} ${shot.n}` : label;
    return { src: BASE + shot.file, alt, caption: alt };
  });
}
function gallerySlides() {
  return GALLERY_RENDERS.map((shot) => ({ src: BASE + shot.file, alt: t('projectName'), caption: t('gallery') }));
}
function lobbyHtml() {
  const shots = LOBBY_SHOTS.map((shot, i) => {
    const label = t(shot.key);
    const alt = shot.n ? `${label} ${shot.n}` : label;
    const src = BASE + shot.file;
    return `<button type="button" class="floor-shot" data-lobby-shot="${i}"><img src="${esc(src)}" alt="${esc(alt)}" width="${shot.w}" height="${shot.h}" loading="lazy" decoding="async" draggable="false"><span>${esc(label)}</span></button>`;
  }).join('');
  return `<section class="lobby-view" aria-label="${esc(t('lobbyTitle'))}"><h3>${esc(t('lobbyTitle'))}</h3><p class="note">${esc(t('lobbyNote'))}</p><div class="floor-view-row">${shots}</div></section>`;
}
function openAbout() {
  const d = $('#about'); const L = STRINGS[getLang()];
  d.innerHTML = `<div class="dlg"><div class="dlg-head"><div><p class="eyebrow">${t('brandGroup')}</p><h2>${t('aboutTitle')}</h2></div><button class="x" data-close aria-label="${t('close')}">×</button></div>
    ${lobbyHtml()}
    ${factsHtml()}
    ${tourCards()}
    ${L.aboutBody.map((p) => `<p>${esc(p)}</p>`).join('')}
    ${L.aboutOffer ? `<p>${esc(L.aboutOffer)}</p>` : ''}
    ${L.aboutSchedule ? `<p>${esc(L.aboutSchedule)}</p>` : ''}
    <p class="note"><a href="${t('investSrcUrl')}" target="_blank" rel="noopener">* ${esc(t('investSrc'))}</a></p>
    <h3>${t('gallery')}</h3><div class="gallery">${GALLERY_RENDERS.map((shot, i) => `<button type="button" data-render-shot="${i}"><img src="${esc(BASE + shot.thumb)}" alt="${esc(t('projectName'))}" loading="lazy" draggable="false"/></button>`).join('')}</div>
    <h3>${t('method')}</h3><p style="font-size:13px;color:var(--muted)">${t('methodBody')}</p>
    <p style="font-size:13px;color:var(--muted)">${t('address')}</p></div>`;
  d.showModal(); d.querySelector('[data-close]').onclick = () => d.close();
  bindFacts(d);
  bindExteriorVideo(d);
}
$('#about').addEventListener('click', (e) => {
  const lobby = e.target.closest('[data-lobby-shot]');
  if (lobby) { openInteriorViewer(lobbySlides(), Number(lobby.dataset.lobbyShot) || 0); return; }
  const render = e.target.closest('[data-render-shot]');
  if (render) openInteriorViewer(gallerySlides(), Number(render.dataset.renderShot) || 0);
});
$('#about').addEventListener('close', () => {
  stopExteriorVideo();
  const box = $('#shot-lightbox');
  if (box) document.body.appendChild(box);
  closeInteriorViewer();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) stopExteriorVideo(); });
window.addEventListener('pagehide', stopExteriorVideo);
$('#about-open').addEventListener('click', openAbout);
$('#intro-about')?.addEventListener('click', openAbout);
document.querySelectorAll('dialog').forEach((d) => {
  if (d.id === 'tour') return;
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
});

// ---------- labels ----------
const labelEls = [];
function renderLabels() {
  const L = getLang();
  labelEls.forEach(({ el, poi, tower }) => {
    if (poi) {
      const shown = poi.short?.[L] || poi[L] || poi.short?.en || poi.en || poi.ka || '';
      el.dataset.len = String(shown.length);
      el.querySelector('.poi-name').textContent = shown;
      el.querySelector('.poi-min').textContent = `${poi.min} ${t('walk')}`;
      el.querySelector('button').setAttribute('aria-label', `${poi[L]}, ${poi.min} ${t('walk')}`);
    }
    if (el.dataset.tour) {
      const name = `${t('tourView')} ${el.dataset.tour}`;
      el.querySelector('.tour-name').textContent = name;
      el.querySelector('button').setAttribute('aria-label', name);
    }
    if (tower) { el.querySelector('span').textContent = PROJECT.blocks.find((b) => b.id === tower)?.mark || tower; el.querySelector('button').setAttribute('aria-label', towerName(tower)); }
    if (el.classList.contains('project')) el.querySelector('span').textContent = t('projectName');
  });
  paintIsoPois();
}
function makeLabels(S) {
  const root = $('#labels');
  for (const p of POIS) {
    const el = document.createElement('div'); el.className = `label poi ${p.cat}`; el.dataset.poi = p.id; el.dataset.len = '12';
    el.innerHTML = `<button type="button"><i class="poi-ico">${POI_ICON[p.cat] || ''}</i><span class="poi-name"></span><span class="poi-min"></span></button>`;
    el.querySelector('button').addEventListener('click', () => focusPoi(p)); root.appendChild(el); labelEls.push({ el, poi: p });
    S.addLabel(el, { x: p.x, y: 6, z: p.z }, 4, false);
  }
  // 360 pins on the towers are off. The intro button and the rail 360° button still open the tour.
  // Set this true to put the pins back; the markup and tourAnchors are unchanged.
  const showTowerTourPins = false;
  if (showTowerTourPins) {
    for (const spot of S.tourAnchors || []) {
      const el = document.createElement('div');
      el.className = 'label tour-pin';
      el.dataset.tour = String(spot.id);
      el.dataset.view = String(spot.id);
      el.style.opacity = '0';
      el.innerHTML = `<button type="button" data-tour-view="${spot.id}"><i class="tour-dot" aria-hidden="true"></i><span class="tour-name"></span><span class="tour-short">360°</span></button>`;
      root.appendChild(el);
      labelEls.push({ el });
      S.addLabel(el, { x: spot.x, y: spot.y, z: spot.z }, 30, false);
    }
  }
  for (const b of state.doc.blocks) {
    const el = document.createElement('div'); el.className = `label tower num ${b.has_data ? 'data' : ''}`; el.innerHTML = '<button><span></span></button>';
    el.querySelector('button').addEventListener('click', () => setView('block', { tower: b.id })); root.appendChild(el); labelEls.push({ el, tower: b.id });
    S.addLabel(el, S.towerLabelPos(b.id), 1, true);
  }
  renderLabels();
  syncPoi();
  markTowerBadges();
  // Scene labels sit before the header in the DOM. Keep them out of the first Tab pass.
  root.querySelectorAll('button').forEach((b) => { b.tabIndex = -1; });
}
let poiPop = null;
function closePoiPop() {
  poiPop?.remove();
  poiPop = null;
  document.querySelectorAll('#iso-pois button.is-on').forEach((b) => { b.classList.remove('is-on'); b.setAttribute('aria-expanded', 'false'); });
}
function placePoiPop(btn) {
  if (!poiPop || !btn) return;
  const r = btn.getBoundingClientRect();
  poiPop.style.left = '0px';
  poiPop.style.top = '0px';
  const w = poiPop.offsetWidth;
  const h = poiPop.offsetHeight;
  let left = r.left - w - 8;
  if (left < 8) left = Math.min(r.right + 8, window.innerWidth - w - 8);
  left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
  let top = r.top + r.height / 2 - h / 2;
  top = Math.max(8, Math.min(window.innerHeight - h - 8, top));
  poiPop.style.left = `${left}px`;
  poiPop.style.top = `${top}px`;
}
function openPoiPop(p, btn) {
  closePoiPop();
  const pop = document.createElement('div');
  pop.className = 'poi-pop';
  pop.dataset.id = p.id;
  const L = getLang();
  pop.innerHTML = `<p class="poi-pop-name">${esc(p[L])}</p><p class="poi-pop-min">${p.min} ${esc(t('walk'))}</p>`;
  app.appendChild(pop);
  poiPop = pop;
  if (btn) {
    btn.classList.add('is-on');
    btn.setAttribute('aria-expanded', 'true');
    placePoiPop(btn);
  }
  state.hotPoi = p.id;
}
function paintIsoPois() {
  const box = $('#iso-pois');
  const root = $('#isometry-view');
  if (!box || !root) return;
  const hideAll = app.classList.contains('hide-labels') || app.classList.contains('is-render') || renderMode;
  const rows = mapPlaces();
  box.hidden = hideAll || !rows.length;
  if (box.hidden) { closePoiPop(); return; }
  const L = getLang();
  const openId = poiPop?.dataset.id || '';
  box.innerHTML = rows.map((p) => {
    const label = `${p[L]}, ${p.min} ${t('walk')}`;
    const on = openId === p.id;
    return `<button type="button" data-poi="${esc(p.id)}" aria-expanded="${on}" aria-label="${esc(label)}" class="${on ? 'is-on' : ''}"><i class="poi-ico">${POI_ICON[p.cat] || ''}</i></button>`;
  }).join('');
  if (openId && !rows.some((p) => p.id === openId)) closePoiPop();
  else if (openId) {
    const btn = box.querySelector(`[data-poi="${openId}"]`);
    if (btn) placePoiPop(btn);
  }
}
function focusPoi(p) {
  state.hotPoi = p.id;
  if (!renderMode) syncPoi();
  labelEls.forEach(({ el, poi }) => { if (poi) el.classList.toggle('is-hot', poi.id === p.id); });
  if (renderMode) { showPlace(p); return; }
  const btn = document.querySelector(`#iso-pois [data-poi="${p.id}"]`);
  if (btn) openPoiPop(p, btn);
}
$('#iso-pois')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-poi]');
  if (!b) return;
  const p = POIS.find((x) => x.id === b.dataset.poi);
  if (!p) return;
  if (poiPop?.dataset.id === p.id) closePoiPop();
  else openPoiPop(p, b);
});
document.addEventListener('pointerdown', (e) => {
  if (!poiPop || e.target.closest('.poi-pop, #iso-pois')) return;
  closePoiPop();
});
window.addEventListener('resize', () => {
  placeRenderInfra();
  if (!poiPop) return;
  const btn = document.querySelector(`#iso-pois [data-poi="${poiPop.dataset.id}"]`);
  if (btn) placePoiPop(btn);
});
function showPlace(p) {
  state.place = p;
  const el = $('#place-card'); const L = getLang();
  el.innerHTML = `<div class="sheet-head"><div><p class="eyebrow">${t('poiCat')[p.cat]}</p><h3>${esc(p[L])}</h3><p>${p.min} ${t('walk')}${p.src === 'client' ? '' : ' (' + t('approx') + ')'}</p></div><button class="x" aria-label="${t('close')}">×</button></div>`;
  showOnly('place');
  el.querySelector('.x').onclick = () => { state.place = null; showOnly(basePanel()); };
}

// ---------- controls ----------
$('#start').addEventListener('click', () => setView('towers'));
$('#layers-toggle').addEventListener('click', (e) => { const o = $('#layer-options'); o.hidden = !o.hidden; e.currentTarget.setAttribute('aria-expanded', String(!o.hidden)); });
function setCallFab(open) {
  const root = $('#call-fab');
  const links = $('#call-fab-links');
  const btn = $('#call-fab-btn');
  if (!root || !links || !btn) return;
  root.classList.toggle('is-open', open);
  links.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  placeRenderInfra();
}
// Render view only: the infrastructure pill sits in the bottom-left corner,
// on the same row as the phone button (same vertical center). The 3D bar is untouched.
function placeRenderInfra() {
  const bar = $('#layers');
  const phone = $('#call-fab-btn');
  const fab = $('#call-fab');
  if (!bar) return;
  const clear = () => {
    bar.style.left = ''; bar.style.right = ''; bar.style.bottom = ''; bar.style.top = ''; bar.style.transform = '';
    if (fab) { fab.style.left = ''; fab.style.right = ''; }
    const spin = document.querySelector('.render-spin');
    if (spin) spin.style.marginLeft = '';
  };
  if (DESKTOP_DOCK.matches) { clear(); return; } // desktop: the CSS dock places the row
  if (!app.classList.contains('is-render') || !phone || !fab || getComputedStyle(fab).display === 'none' || phone.getBoundingClientRect().width < 8) {
    clear();
    return;
  }
  const edge = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--edge')) || 8;
  fab.style.left = '';
  fab.style.right = '';
  const phoneBox = phone.getBoundingClientRect();
  const height = bar.offsetHeight;
  const centerY = phoneBox.top + phoneBox.height / 2;
  bar.style.right = 'auto';
  bar.style.transform = 'none';
  bar.style.left = `${Math.round(edge)}px`;
  bar.style.top = `${Math.round(centerY - height / 2)}px`;
  bar.style.bottom = 'auto';
  const placed = bar.getBoundingClientRect();
  const phoneNow = phone.getBoundingClientRect();
  const overlapsPhone = placed.right > phoneNow.left + 1 && phoneNow.right > placed.left + 1 && placed.bottom > phoneNow.top + 1 && phoneNow.bottom > placed.top + 1;
  if (overlapsPhone) {
    fab.style.left = `${Math.round(placed.right + 8)}px`;
    fab.style.right = 'auto';
  }
  const spin = document.querySelector('.render-spin');
  if (spin) {
    const again = bar.getBoundingClientRect();
    const spinBox = spin.getBoundingClientRect();
    const overlaps = again.right > spinBox.left + 1 && spinBox.right > again.left + 1 && again.bottom > spinBox.top + 1 && spinBox.bottom > again.top + 1;
    spin.style.marginLeft = overlaps ? `${Math.round(again.right - spinBox.left + 8)}px` : '';
  }
}
document.fonts?.ready?.then(() => placeRenderInfra());
$('#call-fab-btn')?.addEventListener('click', () => setCallFab(!$('#call-fab')?.classList.contains('is-open')));
document.addEventListener('click', (e) => { if (!e.target.closest('#call-fab')) setCallFab(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setCallFab(false); });
// Desktop dock: give the CSS the widths of the row (they change with the language and with what is
// shown), and lift the caption above the row when it no longer fits beside it.
function measureDesktopDock() {
  const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().width > 1;
  const fab = $('#call-fab');
  const floors = $('#render-floors');
  const infra = document.querySelector(DOCK_INFRA);
  const pill = $('#places-btn');
  const infraOn = shown(infra) && shown(pill);
  app.style.setProperty('--dock-phone-w', `${shown(fab) ? 70 : 0}px`);
  app.style.setProperty('--dock-floors-w', `${shown(floors) ? Math.ceil(floors.getBoundingClientRect().width) + 10 : 0}px`);
  app.style.setProperty('--dock-infra-w', `${infraOn ? Math.ceil(pill.getBoundingClientRect().width) + 10 : 0}px`);
  if (infraOn) {
    const box = infra.getBoundingClientRect();
    app.style.setProperty('--dock-infra-h', `${Math.round(box.height)}px`);
    app.style.setProperty('--dock-infra-pad', `${Math.max(0, Math.round(box.right - pill.getBoundingClientRect().right))}px`);
  }
  const spin = document.querySelector('.render-spin');
  let lift = false;
  if (DESKTOP_DOCK.matches && app.classList.contains('is-render') && shown(spin)) {
    const edge = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--edge')) || 20;
    const row = [infraOn ? pill : null, floors, $('#call-fab-btn')].filter(shown).map((el) => el.getBoundingClientRect().left);
    if (row.length) {
      const label = $('#render-frame-label');
      const natural = spin.getBoundingClientRect().width - (label?.clientWidth || 0) + (label?.scrollWidth || 0);
      lift = natural > Math.min(...row) - (edge + 300 + 16) - 16;
    }
  }
  if (app.classList.contains('dock-lift') !== lift) app.classList.toggle('dock-lift', lift);
}
if ('ResizeObserver' in window) {
  const dockSizes = new ResizeObserver(() => measureDesktopDock());
  for (const el of [$('#call-fab'), $('#render-floors'), $('#places-btn'), document.querySelector('.render-spin')]) if (el) dockSizes.observe(el);
}
new MutationObserver(() => measureDesktopDock()).observe(app, { attributes: true, attributeFilter: ['class'] });
window.addEventListener('resize', () => measureDesktopDock());
DESKTOP_DOCK.addEventListener?.('change', () => measureDesktopDock());
document.fonts?.ready?.then(() => measureDesktopDock());
measureDesktopDock();
$('#intro-close')?.addEventListener('click', () => setOverviewOpen(false));
$('#project-panel')?.addEventListener('click', () => {
  const open = state.view === 'intro' && !document.documentElement.classList.contains('overview-shut');
  if (open) { setOverviewOpen(false); return; }
  setOverviewOpen(true);
  if (state.view !== 'intro') setView('intro', { tower: null, floor: null });
});
matchMedia('(max-width: 768px)').addEventListener('change', (e) => {
  if (!e.matches) { paintProjectButton(); return; }
  let saved = null;
  try { saved = sessionStorage.getItem(PROJECT.storage.overview); } catch { /* private mode */ }
  if (saved !== 'open') document.documentElement.classList.add('overview-shut');
  paintProjectButton();
  state.scene?.request();
});
document.querySelectorAll('[data-layer]').forEach((i) => i.addEventListener('change', () => {
  if (i.dataset.layer === 'labels') {
    app.classList.toggle('hide-labels', !i.checked);
    if (!i.checked) enabledCats.clear();
    else placeCats().forEach((c) => { if (['metro', 'school', 'bus'].includes(c)) enabledCats.add(c); });
    paintPlaces();
    syncPoi();
  } else state.scene?.setLayer(i.dataset.layer, i.checked);
}));
document.querySelectorAll('[data-light]').forEach((b) => b.addEventListener('click', () => setLight(b.dataset.light)));
function setLight(m) {
  const next = validLight(m) || 'day';
  state.light = next;
  document.querySelectorAll('[data-light]').forEach((x) => { x.classList.toggle('active', x.dataset.light === next); x.setAttribute('aria-pressed', String(x.dataset.light === next)); });
  app.classList.toggle('night', next === 'night');
  state.scene?.setLight(next);
}
function zoomIn() { if (renderMode) renderApi?.zoomBy(1.25); else state.scene?.zoom(0.8); }
function zoomOut() { if (renderMode) renderApi?.zoomBy(0.8); else state.scene?.zoom(1.25); }
$('#zoom-in').addEventListener('click', zoomIn);
$('#zoom-out').addEventListener('click', zoomOut);
$('#rotate').addEventListener('click', (e) => { const on = state.scene?.toggleRotate(); e.currentTarget.setAttribute('aria-pressed', String(!!on)); });
function goHome() {
  if (renderMode) { renderApi?.home(); return; }
  if (returnHomeToRender) {
    openRender().then(() => { renderApi?.home(); syncHistory(); });
    return;
  }
  setView('intro', { tower: null, floor: null });
}
let homeAt = 0;
function onHome(e) {
  e?.preventDefault?.();
  const now = performance.now();
  if (now - homeAt < 400) return;
  homeAt = now;
  goHome();
}
$('#reset').addEventListener('click', onHome);
$('#reset').addEventListener('touchend', onHome, { passive: false });
$('#reset').addEventListener('pointerup', (e) => { if (e.pointerType === 'touch') return; onHome(e); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && tourOpen) { e.preventDefault(); requestCloseTour(); return; }
  if (e.key === 'Escape' && poiPop) { e.preventDefault(); closePoiPop(); return; }
  if (e.target.closest('input, dialog, #render-block-menu')) return;
  if (e.key === 'Escape') { if (!$('#apt-card').hidden) closeApt(); else if (!$('#filters').hidden || !$('#place-card').hidden) { showOnly(basePanel()); syncHistory(); } else if (renderMode) { /* render view clears its own selection */ } else if (state.view === 'floor') setView('block'); else if (state.view === 'block') setView('towers', { tower: null }); else if (state.view === 'towers') setView('intro'); }
  if (renderMode) {
    if (e.key === 'Home') { e.preventDefault(); $('#reset').click(); }
    if (e.key === '+' || e.key === '=') zoomIn();
    if (e.key === '-' || e.key === '_') zoomOut();
    return;
  }
  if (e.key === 'Home') $('#reset').click();
  if (e.key === '+' || e.key === '=') zoomIn();
  if (e.key === '-') zoomOut();
  if (e.key === 'ArrowLeft') { e.preventDefault(); state.scene?.nudge(0.18, 0); }
  if (e.key === 'ArrowRight') { e.preventDefault(); state.scene?.nudge(-0.18, 0); }
  if (e.key === 'ArrowUp') { e.preventDefault(); state.scene?.nudge(0, -0.08); }
  if (e.key === 'ArrowDown') { e.preventDefault(); state.scene?.nudge(0, 0.08); }
});

function showHint() {
  if (localStorage.getItem('sakeni-hint')) return;
  const h = $('#hint'); h.hidden = false;
  state.scene?.request();
  let closed = false;
  const done = () => {
    if (closed) return;
    closed = true;
    h.hidden = true;
    localStorage.setItem('sakeni-hint', '1');
    state.scene?.request();
    document.removeEventListener('pointerdown', onDoc, true);
  };
  // Only the close button takes the tap. The rest of the hint lets the click through.
  $('#hint-ok')?.addEventListener('click', (e) => { e.stopPropagation(); done(); });
  const onDoc = (e) => { if (e.target.closest?.('#hint-ok')) return; done(); };
  document.addEventListener('pointerdown', onDoc, true);
}

// cheap capability check; real context creation failure is handled in boot()
function hasWebGL() { return !!(window.WebGL2RenderingContext || window.WebGLRenderingContext); }

const PLACE_ORDER = ['school', 'park', 'kinder', 'health', 'shop', 'bus', 'metro', 'bank', 'church'];
const enabledCats = new Set(['metro', 'school', 'bus']);
// On the 3D model, each enabled category shows its nearest existing place.
// The default set is metro, school and bus, so three places are highlighted.
function mapPlaces() {
  const best = new Map();
  for (const p of POIS) {
    if (!enabledCats.has(p.cat)) continue;
    const cur = best.get(p.cat);
    if (!cur || p.m < cur.m) best.set(p.cat, p);
  }
  const rows = [...best.values()];
  if (state.hotPoi) {
    const extra = POIS.find((p) => p.id === state.hotPoi && enabledCats.has(p.cat));
    if (extra && !rows.some((p) => p.id === extra.id)) rows.push(extra);
  }
  return rows;
}
let placesOpen = false;
let placesListOpen = false;
// Render view has no map to pin places on, so the chosen categories show as cards over the still.
let placeCardsOn = false;
let introHold = null;
const placesPhone = () => matchMedia('(max-width: 500px), (max-height: 500px) and (max-width: 960px)').matches;
function placeCats() {
  const present = new Set(POIS.map((p) => p.cat));
  return PLACE_ORDER.filter((c) => present.has(c));
}
function paintPlaces() {
  const btn = $('#places-btn');
  const panel = $('#places-panel');
  const cats = $('#places-cats');
  const list = $('#places-list');
  if (!btn || !panel || !cats || !list) return;
  const allOn = placeCats().every((c) => enabledCats.has(c));
  btn.textContent = t('places');
  btn.setAttribute('aria-expanded', String(placesOpen));
  btn.setAttribute('aria-label', t('places'));
  const title = $('#places-title');
  if (title) title.textContent = t('places');
  panel.hidden = !placesOpen;
  $('#places-panel')?.setAttribute('aria-label', t('places'));
  const buttons = [`<button type="button" data-cat="all" aria-pressed="${allOn}">${t('placesAll')}</button>`];
  const catIds = placeCats();
  const lead = ['school', 'park', 'kinder'].filter((c) => catIds.includes(c));
  for (const c of [...lead, ...catIds.filter((c) => !lead.includes(c))]) {
    buttons.push(`<button type="button" data-cat="${c}" aria-pressed="${enabledCats.has(c)}">${t('poiCat')[c]}</button>`);
  }
  cats.innerHTML = buttons.join('');
  const listBtn = $('#places-list-toggle');
  if (listBtn) {
    listBtn.textContent = placesListOpen ? t('placesHide') : t('placesList');
    listBtn.setAttribute('aria-expanded', String(placesListOpen));
  }
  list.hidden = !placesListOpen;
  const L = getLang();
  const rows = POIS.filter((p) => enabledCats.has(p.cat));
  list.innerHTML = rows.map((p) => `<li><button type="button" data-poi="${p.id}"><i class="poi-ico">${POI_ICON[p.cat] || ''}</i><span>${esc(p[L])}</span><small>${p.min} ${esc(t('walk'))}</small></button></li>`).join('');
  paintPlaceCards();
  placeRenderInfra();
}
function paintPlaceCards() {
  const box = $('#render-places');
  if (!box) return;
  const rows = POIS.filter((p) => enabledCats.has(p.cat));
  const show = renderMode && placeCardsOn && rows.length > 0;
  box.hidden = !show;
  if (!show) { box.innerHTML = ''; return; }
  const L = getLang();
  box.setAttribute('aria-label', t('places'));
  box.innerHTML = rows.map((p) => `<div class="place-chip ${p.cat}" role="listitem" title="${esc(p[L])}"><i class="poi-ico">${POI_ICON[p.cat] || ''}</i><span class="pc-name">${esc(p.short?.[L] || p[L])}</span><small>${p.min} ${esc(t('walk'))}</small></div>`).join('')
    + `<button type="button" class="place-chip-x" data-places-hide aria-label="${esc(t('placesCardsHide'))}" title="${esc(t('placesCardsHide'))}">×</button>`;
}
$('#render-places')?.addEventListener('click', (e) => {
  if (!e.target.closest('[data-places-hide]')) return;
  placeCardsOn = false;
  paintPlaceCards();
});
function syncPoi() {
  const hideAll = app.classList.contains('hide-labels');
  labelEls.forEach(({ el, poi }) => {
    if (!poi) return;
    const on = mapPlaces().some((p) => p.id === poi.id) && !hideAll;
    el.hidden = !on;
    el.classList.toggle('poi-on', on);
  });
  const box = document.querySelector('[data-layer="labels"]');
  if (box) box.checked = enabledCats.size > 0 && !hideAll;
  state.scene?.request();
  paintIsoPois();
}
function markTowerBadges() {
  labelEls.forEach(({ el, tower }) => {
    if (!tower) return;
    el.classList.toggle('is-on', !!tower && tower === state.tower && (state.view === 'block' || state.view === 'floor'));
  });
}
function pickedBlock() {
  if (renderMode) return renderApi?.block() || null;
  if (state.view === 'block' || state.view === 'floor') return state.tower || null;
  return null;
}
function rememberBlock(id) {
  state.filters.block = id || null;
  if (!id) {
    if (renderMode) clearRenderSelection();
    return;
  }
  state.view = 'block';
  state.tower = id;
  state.floor = null;
  state.apt = null;
  document.documentElement.dataset.view = 'block';
  renderCrumbs();
  if (renderMode && blockOf(id)?.has_data) closeRenderSheet();
  blockMenu?.refresh();
  syncHistory();
}
const blockMenu = mountBlockMenu($('#block-menu-root'), {
  t,
  lang: getLang,
  blocks: () => state.doc?.blocks || [],
  freeCount,
  optionLabel: (id) => {
    const b = blockOf(id);
    if (!b?.has_data) return `${towerName(id)} ${t('soon')}`;
    return `${towerName(id)} ${freeCount(id)} ${t('avail')}`;
  },
  selected: pickedBlock,
  onSelect(id) {
    if (renderMode) {
      renderApi?.setBlock(id);
      rememberBlock(id);
      if (!$('#filters').hidden) renderFilters();
      renderApi?.refresh();
      return;
    }
    state.filters.block = id || null;
    if (!id) setView('intro', { tower: null, floor: null });
    else setView('block', { tower: id });
  },
});
function restoreIntroAfterPlaces() {
  if (introHold == null) return;
  applyIntroCollapsed(introHold, false);
  introHold = null;
}
function closePlaces() {
  if (!placesOpen) return;
  placesOpen = false;
  placesListOpen = false;
  restoreIntroAfterPlaces();
  paintPlaces();
  state.scene?.request();
}
$('#places-btn')?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (placesOpen) { closePlaces(); return; }
  placesOpen = true;
  placeCardsOn = true;
  if (placesPhone()) {
    if (introHold == null) introHold = $('#intro').classList.contains('is-collapsed');
    placesListOpen = false;
    applyIntroCollapsed(true, false);
  }
  blockMenu?.close();
  paintPlaces();
  state.scene?.request();
});
$('#places-list-toggle')?.addEventListener('click', () => {
  placesListOpen = !placesListOpen;
  paintPlaces();
  state.scene?.request();
});
$('#places-list')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-poi]');
  if (!b) return;
  const p = POIS.find((x) => x.id === b.dataset.poi);
  if (!p) return;
  if (placesPhone()) {
    placesListOpen = false;
    paintPlaces();
  }
  focusPoi(p);
});
$('#places-cats')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-cat]');
  if (!b) return;
  const cat = b.dataset.cat;
  if (cat === 'all') {
    const cats = placeCats();
    const allOn = cats.every((c) => enabledCats.has(c));
    enabledCats.clear();
    if (!allOn) cats.forEach((c) => enabledCats.add(c));
  } else if (enabledCats.has(cat)) enabledCats.delete(cat);
  else enabledCats.add(cat);
  if (enabledCats.size) app.classList.remove('hide-labels');
  else app.classList.add('hide-labels');
  placeCardsOn = true;
  paintPlaces();
  syncPoi();
});
document.addEventListener('pointerdown', (e) => {
  if (!placesOpen || e.target.closest('.places-wrap')) return;
  closePlaces();
});
function renderHooks() {
  return {
    t, lang: getLang, callButtons: () => callLink('render'), towerName, statusLabel,
    counts: filterCounts,
    showList: openFilterSheet,
    apartments: () => state.doc.apartments,
    blockIds: () => state.doc.blocks.map((b) => b.id),
    block: blockOf,
    freeCount, floorCount, floorCountLabel, matches, filtersActive,
    filters: () => state.filters,
    readFilters(fd) {
      const f = state.filters;
      f.kinds = new Set(fd.getAll('kind'));
      f.statuses = new Set(fd.getAll('status'));
      for (const k of ['areaMin', 'areaMax', 'floorMin', 'floorMax']) f[k] = String(fd.get(k) || '').replace(/[^\d.]/g, '');
      renderExplorer(); recolor();
      if (!$('#filters').hidden) renderFilters();
    },
    resetFilters() { state.filters = defaultFilters(); renderExplorer(); recolor(); if (!$('#filters').hidden) renderFilters(); },
    onFloor(id, floor) { setView('floor', { tower: id, floor }); },
    onRoof(id) { openRoof(id); },
    onSoon(id) { setView('block', { tower: id }); },
    showFloors() { $('#explorer').hidden = false; renderExplorer(); },
    onBlock(id) {
      rememberBlock(id);
      if (!$('#filters').hidden) renderFilters();
    },
  };
}
async function openRender() {
  renderMode = true;
  app.classList.add('is-render', 'render-armed');
  closePoiPop();
  paintIsoPois();
  $('#viewport').tabIndex = -1;
  paintViewToggle();
  closeRenderSheet();
  if (!renderApi) {
    const { createRenderView } = await loadRenderView();
    renderApi = await createRenderView(renderHooks());
  }
  const carry = (state.view === 'block' || state.view === 'floor') ? state.tower : null;
  await renderApi?.show();
  if (carry) renderApi?.setBlock(carry);
  renderCrumbs();
  // A shared apartment link must open the card. Render startup otherwise hides it and leaves the quick filter.
  if (state.apt && aptById(state.apt)) {
    renderApi?.closeQuick();
    showOnly('apt');
    renderCard();
    renderExplorer();
  } else if (state.view === 'floor') {
    renderApi?.closeQuick();
    showOnly('explorer');
    renderExplorer();
    renderCrumbs();
  }
  blockMenu?.refresh();
  paintPlaceCards();
  $('#loading').classList.add('done');
  placeRenderInfra();
}
async function leaveRender() {
  returnHomeToRender = true;
  renderMode = false;
  $('#viewport').tabIndex = 0;
  app.classList.remove('is-render');
  app.classList.add('render-armed');
  document.documentElement.classList.remove('boot-render');
  const carried = renderApi?.block() || state.tower || null;
  const keptFloor = state.floor;
  const keptApt = state.apt && aptById(state.apt) ? state.apt : null;
  renderApi?.hide();
  paintViewToggle();
  paintPlaceCards();
  if (keptApt && carried) {
    const a = aptById(keptApt);
    state.view = 'floor';
    state.tower = a.block;
    state.floor = a.floor;
    state.apt = keptApt;
  } else if (carried && state.view === 'floor' && keptFloor != null) {
    state.view = 'floor';
    state.tower = carried;
    state.floor = keptFloor;
    state.apt = null;
  } else if (carried) {
    state.view = 'block';
    state.tower = carried;
    state.floor = null;
    state.apt = null;
  } else {
    state.view = 'intro';
    state.tower = null;
    state.floor = null;
    state.apt = null;
  }
  document.documentElement.dataset.view = state.view;
  const hadScene = !!state.scene;
  if (!state.scene) await start3D(bootQuery, ctxPromise);
  else paintIsoPois();
  showOnly(state.view === 'intro' ? 'intro' : 'explorer');
  // The first 3D build already focuses the floor, then the line above hides the card.
  // Open it again. A scene that was already running still needs setView to aim the camera.
  if (state.apt) {
    if (hadScene) setView('floor', { tower: state.tower, floor: state.floor, apt: state.apt });
    renderCard();
  } else if (hadScene && state.view === 'floor') setView('floor', { tower: state.tower, floor: state.floor });
  else if (hadScene && state.view === 'block') setView('block', { tower: state.tower });
  else if (hadScene && state.view === 'intro') setView('intro', { tower: null, floor: null });
  blockMenu?.refresh();
  syncHistory();
  paintIsoPois();
  placeRenderInfra();
}
$('#view-toggle')?.addEventListener('click', () => { if (renderMode) leaveRender(); else openRender().then(() => syncHistory()); });

// ---------- boot ----------
async function boot() {
  // Before deep-link parsing and before seedHistory rewrites the address.
  bootAttribution();
  const params = new URLSearchParams(location.search);
  bootQuery = params;
  const lang = params.get('lang');
  if (LANGS.includes(lang)) setLang(lang);
  renderMode = !wants3D(params);
  app.classList.add('render-armed');
  if (renderMode) app.classList.add('is-render');
  applyI18n();
  ctxPromise = fetch(`${BASE}data/context.json`).then((r) => r.json());
  state.doc = await loadApartments(BASE);
  try {
    const droneRes = await fetch(`${BASE}data/drone-views.json`, { cache: 'no-cache' });
    if (droneRes.ok) droneIndex = await droneRes.json();
    const interiorRes = await fetch(`${BASE}data/interiors.json`, { cache: 'no-cache' });
    if (interiorRes.ok) interiorIndex = await interiorRes.json();
    const pdfRes = await fetch(`${BASE}data/plan-pdfs.json`, { cache: 'no-cache' });
    if (pdfRes.ok) planPdfIndex = await pdfRes.json();
  } catch { /* the card still opens without the floor photos */ }
  blockMenu?.refresh();
  paintPlaces();
  syncPoi();
  // Parse the landing URL before any history write. syncHistory used to replaceState
  // the overview while the query string was still unread, which wiped every deep link.
  applyDeepLink(params);
  seedHistory();
  document.documentElement.dataset.view = state.view;
  renderShell();
  if (params.get('filters') === '1') {
    showOnly('filters'); renderFilters();
    history.replaceState({ sakeni: histDepth }, '', urlForState());
  }
  window.__sakeni = window.__sakeni || { state };
  window.__sakeni.droneFor = (block, floor) => photosFor(droneIndex, block, floor);
  track('page_view', { view: renderMode ? 'render' : state.view, lang: getLang() });
  lastViewKey = viewKey();
  try {
    if (renderMode) await openRender();
    else await start3D(params, ctxPromise);
    markChunksReady();
  } catch (e) {
    if (isChunkError(e)) { recoverChunk(); return; }
    if (!renderMode) { console.warn('[sakeni] 3d unavailable', e); startFallback(); }
  }
}
async function startIsometry() {
  if (!isoApi) {
    const { createIsometryView } = await import('./isometry-view.js');
    isoApi = await createIsometryView({
      t, towerName,
      apartments: () => state.doc.apartments,
      block: blockOf,
      onFloor(id, floor) { setView('floor', { tower: id, floor }); },
      onRoof(id) { openRoof(id); },
    });
  }
  isoApi.show();
  $('#loading').classList.add('done');
  app.classList.remove('scene-loading');
  paintIsoPois();
}
function startFallback() {
    app.classList.add('fallback'); app.classList.remove('scene-loading'); $('#loading').classList.add('done');
    state.view = 'block'; state.tower = PROJECT.block.id; showOnly('explorer'); renderCrumbs(); renderExplorer();
    $('#explorer-body').insertAdjacentHTML('afterbegin', `<p class="placeholder">${t('webglOff')}</p>`);
}
async function start3D(params, ctxP) {
  const quality = validQuality(params.get('quality'));
  const weak = quality === 'low' || (quality !== 'high' && (matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4));
  $('#loading').classList.add('mini');
  // The aerial render fills the screen while the model builds. The 3D home view opens on the same angle.
  const poster = $('#poster-3d');
  if (poster) { poster.style.backgroundImage = `url("${BASE}renders/hero.webp")`; app.classList.add('scene-loading'); }
  const [{ createScene }, ctx] = await Promise.all([import('./scene.js'), ctxP]);
  let tip = null;
  const S = await createScene($('#viewport'), ctx, {
    onProgress: (p) => { $('#loading i').style.width = Math.round(p * 100) + '%'; },
    weak,
    apartments: state.doc?.apartments || [],
    onRangeSwipe: (dir) => shiftFloorRange(dir),
    onPick: (hit) => {
      if (state.apt) {
        if (hit && hit.kind === 'apt') return selectApt(hit.id);
        closeApt();
        return;
      }
      if (!hit) {
        if (state.view === 'floor' && state.tower) setView('block', { tower: state.tower });
        return;
      }
      if (hit.kind === 'apt') return selectApt(hit.id);
      if (hit.kind === 'roof') return openRoof(hit.id);
      if (hit.kind === 'floor') {
        if (!blockOf(hit.id)?.has_data) return setView('block', { tower: hit.id });
        if (phoneBands() && (!floorRange || floorRange.block !== hit.id || hit.floor < floorRange.lo || hit.floor > floorRange.hi)) {
          showFloorRange(hit.id, hit.floor);
          return;
        }
        return setView('floor', { tower: hit.id, floor: hit.floor });
      }
      if (hit.kind === 'tower') {
        if (state.view === 'floor' && hit.id === state.tower) return setView('block', { tower: state.tower });
        setView('block', { tower: hit.id });
      }
    },
    onHover: (hit, e) => {
      if (!tip) { tip = document.createElement('div'); tip.className = 'tooltip'; app.appendChild(tip); }
      if (!hit) { tip.hidden = true; if (state.view === 'towers') S.highlightTower(null); return; }
      tip.hidden = false;
      tip.style.left = `${Math.max(8, e.clientX - 28)}px`;
      tip.style.top = `${Math.max(8, e.clientY - 42)}px`;
      if (hit.kind === 'floor') tip.textContent = `${t('floor')} ${hit.floor}`;
      else if (hit.kind === 'roof') tip.textContent = t('roofTypes');
      else if (hit.kind === 'apt') { const a = aptById(hit.id); tip.textContent = `№ ${a.number} · ${kindLabel(a.type.kind)} · ${a.area} ${m2()}${showsPrice(a) ? ` · ${priceOf(a)}` : ''} · ${statusLabel(a.status)}`; }
      else { tip.textContent = towerName(hit.id); if (state.view === 'towers' || state.view === 'intro') S.highlightTower(hit.id); }
    },
  });
  state.scene = S; window.__sakeni = { S, state, droneFor: (block, floor) => photosFor(droneIndex, block, floor) };
  paintIsoPois();
  makeLabels(S);
  const needle = $('#needle');
  S.controls.addEventListener('change', () => { needle.style.transform = `rotate(${(S.controls.getAzimuthalAngle() * 180) / Math.PI}deg)`; });
  setLight(params.get('light') || 'day');
  requestAnimationFrame(() => {
    $('#loading').classList.add('done'); app.classList.remove('scene-loading'); showHint();
    if (params.get('bg') === 'real') {
      const bar = $('#bg-switch');
      if (bar) bar.hidden = false;
      selectPano('1');
    }
  });
  // Camera follows the state parsed in boot(). fromPop keeps this from pushing another entry.
  const prevPop = fromPop; fromPop = true;
  if (state.apt) { setView('floor', { tower: state.tower, floor: state.floor, apt: state.apt }); renderCard(); }
  else if (state.view !== 'intro') setView(state.view, { tower: state.tower, floor: state.floor });
  else if (mapMode === 'neighborhood') S.views.neighborhood();
  if (params.get('filters') === '1') { showOnly('filters'); renderFilters(); }
  fromPop = prevPop;
}
let panoId = null;
function selectPano(id) {
  const prev = panoId;
  panoId = id;
  state.scene?.setRealView(id);
  document.querySelectorAll('#bg-switch [data-pano]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pano === id)));
  if (state.view === 'intro' && !state.apt && (id === 'standard' || prev === 'standard' || prev == null)) state.scene?.views.overview();
}
$('#bg-switch')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pano]');
  if (!b) return;
  selectPano(b.dataset.pano);
});
boot();
