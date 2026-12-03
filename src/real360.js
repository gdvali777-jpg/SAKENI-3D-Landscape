import './real360.css';
import * as THREE from 'three';
import { createScene } from './scene.js';
import { loadApartments } from './data/adapter.js';

// Unlinked test page. The panorama is shown only from the drone that took it:
// the camera stays on that point and can look around and zoom the field, so
// the photo is never stretched. The towers stay at their real size and place.
// The hover is close — about 140 m up and just south of the pit — so the
// complex reads larger than the distant 3D home view. Pulling back would
// leave the plot and put the towers on the city. A wide screen still holds
// all four towers, the pit, and the city. A portrait phone is too narrow for
// all four at a natural field, so it frames their full height and the city
// above, and a drag brings the outer towers in.

const PODIUM_H = 13.8;
const LOOK = 1;

// x east, z south, y up. Heading 0 looks south (+z). Pitch is degrees up.
// One capture point; each photo is rotated so the towers sit on that pit.
const VIEWS = {
  1: { drone: [-16, 142, 118], yaw: 0, heading: 170, pitch: -36, pitchPhone: -22, fov: 74, fovPhone: 82, sunEl: 35, sunAz: -129 },
  2: { drone: [-16, 142, 118], yaw: 0.55, heading: 170, pitch: -36, pitchPhone: -22, fov: 74, fovPhone: 82, sunEl: 32, sunAz: -100 },
  3: { drone: [-16, 142, 118], yaw: -0.7, heading: 170, pitch: -36, pitchPhone: -22, fov: 74, fovPhone: 82, sunEl: 38, sunAz: -145 },
};

const viewEl = document.querySelector('#view');
const note = document.querySelector('#note');
const card = document.querySelector('#card');
const buttons = [...document.querySelectorAll('#views button')];
const params = new URLSearchParams(location.search);

const stats = { fps: 0, view: 1, bytes: 0 };
let frames = 0;
setInterval(() => { stats.fps = frames; frames = 0; }, 1000);
window.__sakeniReal360 = stats;

const nativeFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const res = await nativeFetch(input, init);
  const len = Number(res.headers.get('content-length'));
  if (len > 0) stats.bytes += len;
  return res;
};

let sceneApi = null;
let world = null;
let apartments = [];
let current = 0;
let ourSky = null;
let panoTex = null;
let panoToken = 0;
let forceUntil = 0;
let active = null;
let seated = false;
let shadowMap = null;
const panoLoader = new THREE.TextureLoader();
const look = new THREE.Vector3();

function viewSpec(base) {
  return {
    ...base,
    pitchDesktop: base.pitch,
    pitch: portrait() ? base.pitchPhone : base.pitch,
  };
}

function colorFor(apt) {
  return apt.status === 'available' ? '#2f9e44' : '#8a8f98';
}

function openTower(id) {
  const floor = apartments.filter((apt) => apt.block === id && apt.floor === 19);
  sceneApi.highlightTower(id);
  if (floor.length) sceneApi.buildFloor(id, 19, floor, colorFor);
  const free = floor.filter((apt) => apt.status === 'available').length;
  card.hidden = false;
  card.textContent = `ბლოკი ${id} · სართული 19 · თავისუფალი: ${free}`;
}

function narrow() {
  return window.innerWidth < 700;
}

function portrait() {
  const w = viewEl.clientWidth || window.innerWidth;
  const h = viewEl.clientHeight || window.innerHeight;
  return w / Math.max(1, h) < 0.8;
}

function field(spec) {
  return portrait() ? spec.fovPhone : spec.fov;
}

function droneOf(spec) {
  return new THREE.Vector3(spec.drone[0], spec.drone[1], spec.drone[2]);
}

function aimOf(spec) {
  const pitch = THREE.MathUtils.degToRad(spec.pitch);
  const head = THREE.MathUtils.degToRad(spec.heading);
  const c = Math.cos(pitch);
  return new THREE.Vector3(Math.sin(head) * c, Math.sin(pitch), Math.cos(head) * c);
}

function prepTex(tex) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function loadPano(id) {
  const token = ++panoToken;
  const size = narrow() ? '2k' : '4k';
  const root = `/panos/view${id}-`;
  const take = (tex) => {
    if (token !== panoToken) { tex.dispose(); return; }
    if (panoTex && panoTex !== tex) panoTex.dispose();
    panoTex = prepTex(tex);
    if (active) hold(active, true);
  };
  panoLoader.load(`${root}${size}.webp`, take, undefined, () => {
    panoLoader.load(`${root}${size}.jpg`, take);
  });
}

function ensureSky(spec, drone) {
  const tex = panoTex;
  if (!tex) return false;
  const res = narrow() ? 48 : 72;
  if (!ourSky || ourSky.material.map !== tex || ourSky.userData.res !== res) {
    if (ourSky) {
      world.remove(ourSky);
      ourSky.geometry.dispose();
      ourSky.material.dispose();
    }
    const geo = new THREE.SphereGeometry(1800, res, Math.round(res * 0.55));
    geo.scale(-1, 1, 1);
    ourSky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      map: tex, depthWrite: false, toneMapped: false, fog: false,
    }));
    ourSky.frustumCulled = false;
    ourSky.renderOrder = -1;
    ourSky.raycast = () => {};
    ourSky.userData.res = res;
    world.add(ourSky);
  }
  // The photo's center stays on the drone. Moving it would stretch the picture.
  ourSky.position.copy(drone);
  ourSky.rotation.y = spec.yaw;
  ourSky.visible = true;
  return true;
}

function armLook(spec) {
  const { controls } = sceneApi;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.minDistance = LOOK;
  controls.maxDistance = LOOK;
  controls.minPolarAngle = 0.28;
  controls.maxPolarAngle = Math.PI - 0.22;
  controls.minAzimuthAngle = -Infinity;
  controls.maxAzimuthAngle = Infinity;
  // Orbit polar 0 is straight down. Elevation pitch is negative when looking down.
  const polar = Math.PI / 2 + THREE.MathUtils.degToRad(spec.pitch);
  controls.minPolarAngle = Math.max(0.12, polar - 0.7);
  controls.maxPolarAngle = Math.min(Math.PI - 0.08, polar + 0.55);
}

function grade(spec) {
  const { renderer } = sceneApi;
  world.fog = null;
  world.background = null;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  const el = THREE.MathUtils.degToRad(spec.sunEl);
  const az = THREE.MathUtils.degToRad(spec.sunAz);
  world.traverse((obj) => {
    if (!obj.isDirectionalLight) return;
    obj.position.set(Math.sin(az) * Math.cos(el) * 700, Math.sin(el) * 700, -Math.cos(az) * Math.cos(el) * 700);
    obj.color.setHex(0xfff1d0);
    obj.intensity = 1.6;
  });
  world.traverse((obj) => {
    if (!obj.isHemisphereLight) return;
    obj.intensity = 0.55;
  });
}

function projectRoot() {
  let mesh = null;
  world.traverse((obj) => {
    if (!mesh && obj.userData?.kind === 'tower' && !obj.userData.realBase) mesh = obj;
  });
  if (!mesh) return null;
  let node = mesh;
  while (node.parent && node.parent !== world) node = node.parent;
  return node;
}

function isInside(obj, root) {
  let node = obj;
  while (node) {
    if (node === root) return true;
    node = node.parent;
  }
  return false;
}

function hideContext() {
  const project = projectRoot();
  world.traverse((obj) => {
    if (obj === ourSky) return;
    if (project && isInside(obj, project)) {
      const kind = obj.userData?.kind;
      if (kind === 'tower' || kind === 'apt' || kind === 'real-base' || kind === 'real-shadow') obj.visible = true;
      else if (obj.isMesh || obj.isInstancedMesh) obj.visible = false;
      return;
    }
    if (obj.userData?.kind === 'real-shadow') return;
    if (obj.isMesh || obj.isInstancedMesh) obj.visible = false;
  });
  if (ourSky) ourSky.visible = true;
}

function shadowTexture() {
  if (shadowMap) return shadowMap;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)');
  grd.addColorStop(0.45, 'rgba(0,0,0,0.28)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  shadowMap = new THREE.CanvasTexture(c);
  return shadowMap;
}

function seatBases() {
  if (seated || !world) return;
  const bodies = [];
  world.traverse((obj) => {
    if (obj.userData?.kind === 'tower' && obj.isMesh && !obj.isInstancedMesh && !obj.userData.realBase && !Array.isArray(obj.material)) bodies.push(obj);
  });
  if (!bodies.length) return;
  const chosen = new Map();
  for (const body of bodies) {
    const group = body.parent;
    if (!group || group.userData.realSeated) continue;
    body.geometry.computeBoundingBox();
    const bb = body.geometry.boundingBox;
    const h = bb.max.y - bb.min.y;
    if (h < 40) continue;
    const prev = chosen.get(group);
    if (!prev || h > prev.h) chosen.set(group, { body, h, bb });
  }
  if (!chosen.size) return;
  const mat = new THREE.MeshBasicMaterial({ color: 0xb7b2a4, toneMapped: false });
  const map = shadowTexture();
  for (const [group, { body, bb }] of chosen) {
    const rx = Math.max(6, (bb.max.x - bb.min.x) / 2) * 1.04;
    const rz = Math.max(6, (bb.max.z - bb.min.z) / 2) * 1.04;
    const shaftH = PODIUM_H + 0.6;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, shaftH, 40), mat);
    shaft.scale.set(rx, 1, rz);
    shaft.position.y = shaftH / 2;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    shaft.userData = { kind: 'tower', id: body.userData.id, realBase: true };
    group.add(shaft);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(Math.max(rx, rz) + 18, 40),
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, color: 0x000000, toneMapped: false }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.55;
    disc.renderOrder = 2;
    disc.raycast = () => {};
    disc.userData = { kind: 'real-shadow' };
    group.add(disc);
    group.userData.realSeated = true;
  }
  seated = true;
}

// The camera stays on the drone. Aim comes from this page, not from OrbitControls:
// the shared scene clamps the orbit target into y = 0..150 and that pulls a
// high viewpoint straight down.
function stick(spec, resetLook) {
  const { camera, controls } = sceneApi;
  const drone = droneOf(spec);
  if (resetLook) look.copy(aimOf(spec));
  camera.position.copy(drone);
  controls.target.copy(drone).addScaledVector(look, LOOK);
  camera.lookAt(controls.target);
  if (resetLook) {
    camera.fov = field(spec);
    camera.updateProjectionMatrix();
  }
  ensureSky(spec, drone);
}

function hold(spec, resetLook) {
  if (!world) return;
  seatBases();
  hideContext();
  stick(spec, resetLook);
  armLook(spec);
  grade(spec);
  if (panoTex && note.textContent === 'იტვირთება…') note.hidden = true;
}

function showView(n) {
  const id = String(n);
  if (!sceneApi || !VIEWS[id]) return;
  current = Number(id);
  stats.view = current;
  card.hidden = true;
  note.hidden = false;
  note.textContent = 'იტვირთება…';
  buttons.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.view === id)));
  active = viewSpec(VIEWS[id]);
  layoutKey = layoutNow();
  forceUntil = performance.now() + 700;
  loadPano(id);
  hold(active, true);
}

buttons.forEach((btn) => btn.addEventListener('click', () => showView(btn.dataset.view)));
let layoutKey = '';
function layoutNow() {
  return `${portrait() ? 'p' : 'w'}${narrow() ? 'n' : 'd'}`;
}
window.addEventListener('resize', () => {
  if (!active || !sceneApi) return;
  const key = layoutNow();
  if (key === layoutKey) {
    sceneApi.camera.fov = field(active);
    sceneApi.camera.updateProjectionMatrix();
    return;
  }
  const texChanged = layoutKey && key.endsWith('n') !== layoutKey.endsWith('n');
  const crossed = layoutKey && key[0] !== layoutKey[0];
  layoutKey = key;
  if (crossed) active.pitch = portrait() ? active.pitchPhone : active.pitchDesktop;
  sceneApi.camera.fov = field(active);
  sceneApi.camera.updateProjectionMatrix();
  if (texChanged) loadPano(current);
  hold(active, crossed);
});

let drag = null;
viewEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('button, input, textarea')) return;
  drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
  forceUntil = 0;
  viewEl.setPointerCapture(e.pointerId);
});
viewEl.addEventListener('pointermove', (e) => {
  if (!drag || !active || e.pointerId !== drag.id) return;
  const h = viewEl.clientHeight || 1;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  drag.x = e.clientX;
  drag.y = e.clientY;
  active.heading -= dx / h * 360;
  active.pitch = THREE.MathUtils.clamp(active.pitch - dy / h * 360, -75, 28);
  look.copy(aimOf(active));
});
function endDrag(e) {
  if (drag && e.pointerId === drag.id) drag = null;
}
viewEl.addEventListener('pointerup', endDrag);
viewEl.addEventListener('pointercancel', endDrag);

let pinch = 0;
viewEl.addEventListener('touchmove', (e) => {
  if (!sceneApi || !active || e.touches.length !== 2) { pinch = 0; return; }
  const a = e.touches[0];
  const b = e.touches[1];
  const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  if (pinch > 0) {
    const base = field(active);
    const cam = sceneApi.camera;
    cam.fov = THREE.MathUtils.clamp(cam.fov * (pinch / dist), base * 0.72, Math.min(110, base * 1.28));
    cam.updateProjectionMatrix();
  }
  pinch = dist;
  e.preventDefault();
}, { passive: false });
viewEl.addEventListener('touchend', () => { pinch = 0; });

viewEl.addEventListener('wheel', (e) => {
  if (!sceneApi || !active) return;
  if (e.target.closest('button, input, textarea')) return;
  e.preventDefault();
  const base = field(active);
  const cam = sceneApi.camera;
  cam.fov = THREE.MathUtils.clamp(cam.fov * Math.exp(e.deltaY * 0.0011), base * 0.72, Math.min(110, base * 1.28));
  cam.updateProjectionMatrix();
}, { passive: false });

async function boot() {
  const ctx = await (await fetch('/data/context.json')).json();
  try { apartments = (await loadApartments('/')).apartments || []; } catch { apartments = []; }
  sceneApi = await createScene(viewEl, ctx, {
    weak: narrow(),
    onPick(hit) {
      if (!hit) { card.hidden = true; return; }
      if (hit.kind === 'tower' || hit.kind === 'real-base') openTower(hit.id);
      if (hit.kind === 'apt') {
        const apt = apartments.find((item) => item.id === hit.id);
        card.hidden = false;
        card.textContent = apt ? `ბინა ${apt.number ?? apt.no ?? apt.id}` : `ბინა ${hit.id}`;
      }
    },
  });
  sceneApi.setLight('day');
  sceneApi.controls.enabled = false;
  const renderer = sceneApi.renderer;
  const render = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    world = scene;
    frames += 1;
    if (active) {
      const reset = performance.now() < forceUntil;
      hold(active, reset);
    }
    render(scene, camera);
    if (active) requestAnimationFrame(() => sceneApi?.request());
  };
  const asked = params.get('view');
  showView(asked === '2' || asked === '3' ? asked : '1');
}

boot().catch((error) => {
  note.hidden = false;
  note.textContent = error?.message || 'scene failed';
});
