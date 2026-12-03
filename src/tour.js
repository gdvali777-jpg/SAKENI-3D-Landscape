// Sakeni drone panoramas from SAKENI-360 (view1–view4). Read from that site.
// The tiles are not copied into this repository. Pannellum itself stays local.
const BASE = import.meta.env.BASE_URL;
// The custom domain now serves this site. The panorama tiles stay on the 360 Pages project.
const TOUR_ORIGIN = 'https://gdvali777-jpg.github.io/SAKENI-360/';
export const TOUR_VIEWS = [1, 2, 3, 4];
export const tourThumb = (n) => `${TOUR_ORIGIN}view${n}/fallback/f.jpg`;

let viewer = null;
let sizeWatch = null;
let lib = null;
let pending = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { s.remove(); reject(new Error(src)); };
    document.head.appendChild(s);
  });
}

function ensureLib() {
  if (window.pannellum) return Promise.resolve();
  if (!lib) {
    lib = (async () => {
      // Wait for the stylesheet too. Without it the viewer measures a 300×150 canvas, draws at that
      // size, and the late CSS then stretches it over the whole screen: a blurred, smeared panorama.
      const css = new Promise((resolve) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = `${BASE}tour/pannellum.css`;
        link.onload = () => resolve();
        link.onerror = () => resolve();
        document.head.appendChild(link);
      });
      await Promise.all([css, loadScript(`${BASE}tour/pannellum.js`)]);
      if (!window.pannellum) throw new Error('pannellum');
    })();
  }
  return lib;
}

function scene(n) {
  return {
    type: 'multires',
    multiRes: {
      basePath: `${TOUR_ORIGIN}view${n}`,
      path: '/%l/%s%y_%x',
      fallbackPath: '/fallback/%s',
      extension: 'jpg',
      tileResolution: 512,
      maxLevel: 4,
      cubeResolution: 2600,
    },
    hfov: 100,
  };
}

async function mountNow(container, view) {
  await ensureLib();
  const id = TOUR_VIEWS.includes(view) ? view : 1;
  if (viewer) {
    viewer.loadScene('view' + id);
    return;
  }
  const scenes = {};
  TOUR_VIEWS.forEach((n) => { scenes['view' + n] = scene(n); });
  viewer = window.pannellum.viewer(container, {
    default: {
      firstScene: 'view' + id,
      autoLoad: true,
      sceneFadeDuration: 400,
      showControls: false,
      showZoomCtrl: false,
      showFullscreenCtrl: false,
      compass: false,
      crossOrigin: 'anonymous',
      backgroundColor: [0.549, 0.6, 0.325],
      minHfov: 50,
      maxHfov: 120,
    },
    scenes,
  });
  // Keep the drawing buffer in step with the stage. The viewer only listens to window resize,
  // which misses a dialog that changes size on its own (late CSS, browser UI, zoom).
  const fit = () => { try { viewer?.resize(); } catch { /* viewer not ready */ } };
  viewer.on('load', fit);
  if (window.ResizeObserver) {
    sizeWatch = new ResizeObserver(fit);
    sizeWatch.observe(container);
  }
  requestAnimationFrame(fit);
}
export function mount(container, view) {
  const run = (pending || Promise.resolve()).then(() => mountNow(container, view));
  pending = run.then(() => {}, () => {});
  return run;
}

export function load(view) {
  const id = TOUR_VIEWS.includes(view) ? view : 1;
  if (viewer) viewer.loadScene('view' + id);
}

export function destroy() {
  if (!viewer) return;
  sizeWatch?.disconnect();
  sizeWatch = null;
  viewer.destroy();
  viewer = null;
}
