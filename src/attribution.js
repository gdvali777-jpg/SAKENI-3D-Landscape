// First-touch marketing attribution for the Bitrix24 lead forms.
// The landing campaign is stored for 90 days and written back onto the URL
// before deep links and before the Bitrix loader reads location.

export const STORAGE_KEY = 'sakeni-attribution';
export const TTL_MS = 90 * 24 * 60 * 60 * 1000;

export const ATTRIBUTION_KEYS = Object.freeze([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'gclid',
  'gbraid',
  'wbraid',
  'fbclid',
]);

const CLICK_IDS = ['gclid', 'gbraid', 'wbraid', 'fbclid'];

let memory = null;

export function isMarketingParam(key) {
  return key.startsWith('utm_') || CLICK_IDS.includes(key);
}

export function paramsFromSearch(search) {
  const params = {};
  const query = new URLSearchParams(typeof search === 'string' ? search : '');
  for (const key of ATTRIBUTION_KEYS) {
    const value = query.get(key);
    if (value == null) continue;
    const trimmed = value.trim();
    if (!trimmed) continue;
    params[key] = trimmed;
  }
  return params;
}

// Google Tag writes `_gcl_aw` as `GCL.<timestamp>.<gclid>` on .biograpi.ge.
export function gclidFromGclAw(cookieString) {
  const raw = cookieString ?? readCookieString();
  if (!raw) return '';
  const match = raw.match(/(?:^|;\s*)_gcl_aw=([^;]*)/);
  if (!match) return '';
  let value = match[1].trim();
  if (!value) return '';
  try { value = decodeURIComponent(value); } catch { /* keep the raw cookie value */ }
  const parts = value.split('.');
  if (parts.length < 3 || parts[0] !== 'GCL') return '';
  return parts.slice(2).join('.').trim();
}

export function isFresh(record, now = Date.now()) {
  if (!record || typeof record !== 'object') return false;
  if (!Number.isFinite(record.at) || record.at > now) return false;
  if (now - record.at >= TTL_MS) return false;
  return !!(record.params && typeof record.params === 'object' && Object.keys(record.params).length);
}

// Adds stored first-touch values, then a cookie gclid, only for keys the URL does not already have.
export function fillParams(params, storedParams, cookieGclid = '') {
  const stored = storedParams || {};
  for (const key of ATTRIBUTION_KEYS) {
    const value = stored[key];
    if (!value || params.has(key)) continue;
    params.set(key, value);
  }
  if (!params.has('gclid') && cookieGclid) params.set('gclid', cookieGclid);
  return params;
}

export function captureFirstTouch(search) {
  const existing = readFresh();
  if (existing) return existing;
  const params = paramsFromSearch(search ?? currentSearch());
  if (!params.gclid) {
    const gclid = gclidFromGclAw();
    if (gclid) params.gclid = gclid;
  }
  if (!Object.keys(params).length) return null;
  const record = { at: Date.now(), params };
  writeRecord(record);
  return record;
}

export function restoreAttribution() {
  if (typeof location === 'undefined' || typeof history === 'undefined') return false;
  const params = new URLSearchParams(location.search);
  const before = params.toString();
  fillAttribution(params);
  const after = params.toString();
  if (after === before) return false;
  const next = location.pathname + (after ? `?${after}` : '') + location.hash;
  history.replaceState(history.state, '', next);
  return true;
}

export function fillAttribution(params) {
  const stored = readFresh()?.params;
  const cookieGclid = params.has('gclid') ? '' : gclidFromGclAw();
  return fillParams(params, stored, cookieGclid);
}

export function clickIds() {
  const record = readFresh();
  const source = record ? record.params : paramsFromSearch(currentSearch());
  const out = {};
  for (const key of CLICK_IDS) {
    if (source[key]) out[key] = source[key];
  }
  if (!out.gclid) {
    const gclid = gclidFromGclAw();
    if (gclid) out.gclid = gclid;
  }
  return out;
}

export function bootAttribution() {
  captureFirstTouch();
  restoreAttribution();
}

function currentSearch() {
  try {
    return typeof location === 'undefined' ? '' : location.search;
  } catch {
    return '';
  }
}

function readCookieString() {
  try {
    if (typeof document === 'undefined') return '';
    return document.cookie || '';
  } catch {
    return '';
  }
}

function bucket(name) {
  try {
    if (typeof window === 'undefined') return null;
    return window[name] || null;
  } catch {
    return null;
  }
}

function parseRecord(raw) {
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || !Number.isFinite(data.at)) return null;
    const source = data.params && typeof data.params === 'object' ? data.params : {};
    const params = {};
    for (const key of ATTRIBUTION_KEYS) {
      const value = source[key];
      if (typeof value !== 'string') continue;
      const trimmed = value.trim();
      if (!trimmed) continue;
      params[key] = trimmed;
    }
    return { at: data.at, params };
  } catch {
    return null;
  }
}

function readStorage(storage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const record = parseRecord(raw);
    if (!record || !isFresh(record)) {
      try { storage.removeItem(STORAGE_KEY); } catch { /* private mode */ }
      return null;
    }
    return record;
  } catch {
    return null;
  }
}

function writeStorage(storage, record) {
  if (!storage) return;
  try { storage.setItem(STORAGE_KEY, JSON.stringify(record)); } catch { /* private mode */ }
}

function sameRecord(a, b) {
  if (!a || !b || a.at !== b.at) return false;
  return JSON.stringify(a.params) === JSON.stringify(b.params);
}

function readFresh() {
  const localStorage = bucket('localStorage');
  const sessionStorage = bucket('sessionStorage');
  const local = readStorage(localStorage);
  if (local) {
    memory = local;
    if (!sameRecord(readStorage(sessionStorage), local)) writeStorage(sessionStorage, local);
    return local;
  }
  const session = readStorage(sessionStorage);
  if (session) {
    memory = session;
    writeStorage(localStorage, session);
    return session;
  }
  if (memory && isFresh(memory)) return memory;
  memory = null;
  return null;
}

function writeRecord(record) {
  memory = record;
  writeStorage(bucket('localStorage'), record);
  writeStorage(bucket('sessionStorage'), record);
}
