import './google3d.css';
import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { TilesRenderer } from '3d-tiles-renderer/three';
import { GoogleCloudAuthPlugin } from '3d-tiles-renderer/core/plugins';
import { GLTFExtensionsPlugin, ReorientationPlugin } from '3d-tiles-renderer/three/plugins';
import { createScene } from './scene.js';
import { loadApartments } from './data/adapter.js';

// Prototype page. Google tiles start only from the button below.
// Never log the Map Tiles key or any request URL that carries it.

const ORIGIN = [41.6858861, 44.8381523];
const LOGO = 'https://maps.gstatic.com/mapfiles/api-3/images/google_white5.png';
const ROOT_PATH = '/v1/3dtiles/root.json';
const CACHE_KEY = 'sakeni-g3d-root-v1';
const THROTTLE_KEY = 'sakeni-g3d-until';
const THROTTLE_MS = 20_000;
const SESSION_MS = 2 * 60 * 60 * 1000;
const BOT = /googlebot|bingbot|baiduspider|yandexbot|duckduckbot|slurp|facebookexternalhit|twitterbot|linkedinbot|semrush|ahrefs|petalbot|bytespider|headlesschrome/i;

const view = document.querySelector('#view');
const button = document.querySelector('#real-map');
const note = document.querySelector('#note');
const card = document.querySelector('#card');
const attrib = document.querySelector('#attrib');
const attribLogo = document.querySelector('#attrib-logo');
const attribText = document.querySelector('#attrib-text');

const stats = { rootRequests: 0, bytes: 0, errorStatus: 0, errorText: '', fps: 0, mode: 'osm', settled: false, hits: 0, visible: 0 };
let frames = 0;
setInterval(() => { stats.fps = frames; frames = 0; }, 1000);
window.__sakeniGoogle3d = stats;

function redact(value) {
  return String(value ?? '').replace(/([?&]key=)[^&\s"'<>]*/gi, '$1REDACTED');
}

const report = console.error.bind(console);
console.error = (...args) => {
  report(...args.map((item) => {
    if (typeof item === 'string') return redact(item);
    if (item instanceof Error) {
      const copy = new Error(redact(item.message));
      copy.stack = redact(item.stack || '');
      return copy;
    }
    return item;
  }));
};

function hostOf(input) {
  try {
    const raw = typeof input === 'string' ? input : input?.url || input?.href || '';
    return new URL(raw, location.href);
  } catch {
    return null;
  }
}

function readRootCache() {
  try {
    const data = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
    if (!data || !data.json || Date.now() - data.at > SESSION_MS) return null;
    return data.json;
  } catch {
    return null;
  }
}

function writeRootCache(json) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), json }));
  } catch { /* a full cache must not start a second root request */ }
}

function clearRootCache() {
  try { sessionStorage.removeItem(CACHE_KEY); } catch { /* ignore */ }
}

const nativeFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = hostOf(input);
  const isRoot = url?.host === 'tile.googleapis.com' && url.pathname === ROOT_PATH;
  if (isRoot) {
    const cached = readRootCache();
    if (cached) {
      return new Response(JSON.stringify(cached), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
  }
  const res = await nativeFetch(input, init);
  if (url?.host === 'tile.googleapis.com') {
    const len = Number(res.headers.get('content-length'));
    if (len > 0) stats.bytes += len;
  }
  if (!isRoot) return res;
  stats.rootRequests += 1;
  if (!res.ok) {
    stats.errorStatus = res.status;
    const body = redact(await res.clone().text());
    stats.errorText = body;
    return res;
  }
  res.clone().json().then((json) => writeRootCache(json)).catch(() => {});
  return res;
};

function showNote(text) {
  note.textContent = redact(text);
  note.hidden = false;
}

function blockedReason() {
  if (navigator.webdriver) return 'webdriver';
  if (BOT.test(navigator.userAgent || '')) return 'bot';
  if (document.hidden) return 'hidden';
  return '';
}

function throttled() {
  try {
    return Date.now() < Number(localStorage.getItem(THROTTLE_KEY) || 0);
  } catch {
    return false;
  }
}

function armThrottle() {
  try { localStorage.setItem(THROTTLE_KEY, String(Date.now() + THROTTLE_MS)); } catch { /* ignore */ }
}

let world = null;
let tiles = null;
let started = false;
let attribTimer = 0;
let attribOn = false;
let settled = false;
const hidden = [];
const raycaster = new THREE.Raycaster();
const rayOrigin = new THREE.Vector3(0, 3000, 0);
const rayDown = new THREE.Vector3(0, -1, 0);

function under(obj, root) {
  for (let n = obj; n; n = n.parent) if (n === root) return true;
  return false;
}

function hideOsm() {
  if (!world || !tiles) return;
  world.traverse((obj) => {
    if (!(obj.isMesh || obj.isInstancedMesh) || !obj.visible) return;
    if (under(obj, tiles.group)) return;
    const kind = obj.userData && obj.userData.kind;
    if (kind === 'tower' || kind === 'apt') return;
    obj.visible = false;
    hidden.push(obj);
  });
}

function showOsm() {
  hidden.forEach((obj) => { obj.visible = true; });
  hidden.length = 0;
}

function maskSite() {
  if (!tiles) return;
  tiles.group.updateWorldMatrix(true, true);
  tiles.group.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
    const sphere = obj.geometry.boundingSphere;
    if (!sphere) return;
    const center = sphere.center.clone().applyMatrix4(obj.matrixWorld);
    if (Math.hypot(center.x, center.z) < 95 && center.y > 6 && sphere.radius < 120) obj.visible = false;
  });
}

function settle() {
  if (settled || !tiles) return;
  raycaster.near = 0;
  raycaster.far = 8000;
  const samples = [];
  for (const radius of [0, 30, 80, 150]) {
    const steps = radius === 0 ? 1 : 8;
    for (let i = 0; i < steps; i += 1) {
      const angle = (i / steps) * Math.PI * 2;
      rayOrigin.set(Math.cos(angle) * radius, 2500, Math.sin(angle) * radius);
      raycaster.set(rayOrigin, rayDown);
      const hit = raycaster.intersectObject(tiles.group, true)[0];
      if (hit) samples.push(hit.point.y);
    }
  }
  stats.hits = samples.length;
  if (!samples.length) return;
  samples.sort((a, b) => a - b);
  const groundY = samples[Math.floor(samples.length / 2)];
  tiles.group.position.y -= groundY;
  tiles.group.updateWorldMatrix(true, true);
  settled = true;
  stats.settled = true;
  hideOsm();
  maskSite();
}

function googleMessage(event) {
  const raw = stats.errorText || '';
  try {
    const data = JSON.parse(raw);
    const message = data?.error?.message || data?.message;
    if (message) return `${stats.errorStatus || ''} ${message}`.trim();
  } catch { /* body is not JSON */ }
  if (raw) return raw;
  return redact(event?.error?.message || 'Google tiles failed');
}

function fallback(message) {
  clearInterval(attribTimer);
  attribOn = false;
  if (tiles) {
    world?.remove(tiles.group);
    tiles.dispose();
    tiles = null;
  }
  showOsm();
  attrib.hidden = true;
  stats.mode = 'fallback';
  showNote(message);
  clearRootCache();
}

function paintAttributions() {
  if (!tiles || stats.mode !== 'google') return;
  const list = [];
  tiles.getAttributions(list);
  const text = list.filter((item) => item.type !== 'image').map((item) => item.value).filter(Boolean).join(' · ');
  if (text || (tiles.visibleTiles && tiles.visibleTiles.size > 0)) attribOn = true;
  if (!attribOn) return;
  attribText.textContent = text || '© Google';
  attribLogo.src = LOGO;
  attribLogo.alt = 'Google';
  attrib.hidden = false;
}

function colorFor(apt) {
  return apt.status === 'available' ? '#2f9e44' : '#8a8f98';
}

let sceneApi = null;
let apartments = [];

function openTower(id) {
  const floor = apartments.filter((apt) => apt.block === id && apt.floor === 19);
  sceneApi.highlightTower(id);
  sceneApi.focusTower(id);
  if (floor.length) sceneApi.buildFloor(id, 19, floor, colorFor);
  const free = floor.filter((apt) => apt.status === 'available').length;
  card.hidden = false;
  card.textContent = `ბლოკი ${id} · სართული 19 · თავისუფალი: ${free}`;
}

async function boot() {
  const ctx = await (await fetch('/data/context.json')).json();
  try { apartments = (await loadApartments('/')).apartments || []; } catch { apartments = []; }
  const narrow = matchMedia('(max-width: 700px)').matches;
  sceneApi = await createScene(view, ctx, {
    weak: narrow,
    onPick(hit) {
      if (!hit) { card.hidden = true; return; }
      if (hit.kind === 'tower') openTower(hit.id);
      if (hit.kind === 'apt') {
        const apt = apartments.find((item) => item.id === hit.id);
        card.hidden = false;
        card.textContent = apt ? `ბინა ${apt.number ?? apt.no ?? apt.id}` : `ბინა ${hit.id}`;
      }
    },
  });
  sceneApi.setLight('day');
  const renderer = sceneApi.renderer;
  const render = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    world = scene;
    frames += 1;
    if (tiles) {
      try {
        tiles.setCamera(camera);
        tiles.setResolutionFromRenderer(camera, renderer);
        tiles.update();
        stats.visible = tiles.visibleTiles ? tiles.visibleTiles.size : 0;
        if (!settled) settle();
      } catch (error) {
        fallback(redact(error?.message || 'Google tiles failed'));
      }
    }
    render(scene, camera);
  };
  // The main scene draws only while the camera moves. Tile streaming needs a frame every tick.
  (function pump() {
    requestAnimationFrame(pump);
    if (tiles) sceneApi.request();
  }());
}

async function startGoogle() {
  // Deep links do not start tiles. Only this click does.
  if (started) return;
  const reason = blockedReason();
  if (reason) {
    showNote(reason === 'hidden' ? 'ჩანართი ფონურია — რუკა არ ჩაიტვირთა.' : 'ეს გარემო რუკას არ ტვირთავს.');
    return;
  }
  if (!readRootCache() && throttled()) {
    showNote('რუკა ცოტა ხნის წინ უკვე მოითხოვა. სცადეთ თავიდან.');
    return;
  }
  if (!world) {
    showNote('სცენა ჯერ იტვირთება.');
    return;
  }
  const token = String(import.meta.env.VITE_GOOGLE_MAPS_KEY || '').trim();
  if (!token) {
    stats.mode = 'fallback';
    showNote('Google Map Tiles key is not set for this build.');
    return;
  }
  started = true;
  button.disabled = true;
  if (!readRootCache()) armThrottle();
  try { await MeshoptDecoder.ready; } catch { /* the glTF plugin still tries the other decoders */ }

  const lat = ORIGIN[0] * Math.PI / 180;
  const lon = ORIGIN[1] * Math.PI / 180;
  tiles = new TilesRenderer();
  tiles.accelerateRaycast = false;
  tiles.registerPlugin(new GoogleCloudAuthPlugin({
    apiToken: token,
    autoRefreshToken: false,
    logoUrl: LOGO,
    useRecommendedSettings: true,
  }));
  const draco = new DRACOLoader();
  draco.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
  const ktx2 = new KTX2Loader();
  ktx2.setTranscoderPath(`${import.meta.env.BASE_URL}basis/`);
  ktx2.detectSupport(sceneApi.renderer);
  tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco, ktxLoader: ktx2, meshoptDecoder: MeshoptDecoder }));
  // Our scene is +X east, +Z south. The plugin's default frame is +X west, +Z north.
  tiles.registerPlugin(new ReorientationPlugin({ lat, lon, height: 0, azimuth: Math.PI, recenter: true }));
  sceneApi.camera.far = 8000;
  sceneApi.camera.updateProjectionMatrix();
  // The wide north-east home angle never keeps a tile on screen. The south-west
  // aerial, already used for portrait, is the one that shows the photogrammetry.
  if (sceneApi.camera.aspect >= 0.8) {
    sceneApi.camera.position.set(-330 * 1.75, 260 * 1.75, 420 * 1.75);
    sceneApi.controls.target.set(-20, 22, -5);
    sceneApi.controls.update();
    tiles.errorTarget = 28;
  }
  world.add(tiles.group);
  tiles.addEventListener('load-model', () => {
    if (stats.mode !== 'google') return;
    hideOsm();
    settle();
    maskSite();
  });
  tiles.addEventListener('load-error', (event) => {
    const status = stats.errorStatus;
    const rootFailed = !event.tile;
    if (rootFailed || status === 401 || status === 403 || status === 429) fallback(googleMessage(event));
  });
  stats.mode = 'google';
  sceneApi.request();
  attribTimer = setInterval(() => { if (tiles && stats.mode === 'google') paintAttributions(); }, 1000);
}

button.addEventListener('click', () => { startGoogle(); });

boot().catch((error) => {
  showNote(redact(error?.message || 'scene failed'));
});
