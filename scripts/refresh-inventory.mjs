#!/usr/bin/env node
/*
 * Refresh apartment status and price in public/data/apartments.json from the Bitrix24 catalog.
 *
 * `status`, `price_usd`, `price_per_m2_usd` and `area_m2` (plus the snapshot date and time) change.
 * Area is the catalog total area (საერთო ფართი, property 84). The old total (property 479) is not used.
 * Floor 36 is never written. Geometry, plans, types and positions are never touched. The file's existing
 * number spelling is kept (outline values such as -10.0 stay written that way).
 *
 * Sources:
 *   --from-bitrix          read the SAKENI catalog section over Bitrix REST (env BITRIX_WEBHOOK_URL)
 *   --from-file <rows.json> rows: [{ floor, number, status, price }]
 * Options:
 *   --dry-run              print the changes, write nothing
 *   --date YYYY-MM-DD      snapshot date (default: today in Asia/Tbilisi)
 *   --max-change <0..1>    abort when more than this share of statuses changes at once (default 0.25)
 *
 * Catalog rule, same as the 2026-12-05 11:55 snapshot: only products whose type is an
 * apartment (ფართის ტიპი = ბინა), matched by floor and number. Every site apartment must
 * match exactly once. Prices are stored only for available apartments. Sold, reserved,
 * NFS and queue apartments have no price. A stored price per m² stays when only the area changes.
 * List and get methods only.
 * Never call Bitrix from the browser and never commit the webhook URL.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const DATA_FILE = new URL('../public/data/apartments.json', import.meta.url);
export const SECTION_NAMES = ['SAKENI', 'საკენი'];
export const APARTMENT_TYPE = 'ბინა';
export const READ_METHODS = ['crm.productsection.list', 'crm.product.property.list', 'crm.product.property.get', 'crm.product.list'];
export const STATUS = {
  'თავისუფალი': 'available', 'დაჯავშნილი': 'reserved', 'გაყიდული': 'sold', 'ჯავშნის რიგი': 'queue', NFS: 'nfs',
  free: 'available', reserved: 'reserved', sold: 'sold', queue: 'queue', nfs: 'nfs',
};
// Exact catalog labels, then a single broader match if the label omits the final letter.
export const PROPS = {
  status: { exact: 'სტატუსი', pattern: /სტატუს/i },
  floor: { exact: 'სართული', pattern: /სართულ/i },
  number: { exact: 'ბინის ნომერი', pattern: /ბინის\s*ნომერ/i },
  type: { exact: 'ფართის ტიპი', pattern: /ფართის\s*ტიპ/i },
  // Total area. Not "ბინის ძველი საერთო ფართი" (property 479) and not the living-area fields.
  area: { exact: 'საერთო ფართი', id: '84' },
};

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const aptKey = (floor, number) => `${Number(floor)}|${Number(number)}`;
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi' }).format(new Date());
export const tbilisiTime = () => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tbilisi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const pick = (type) => parts.find((p) => p.type === type)?.value ?? '';
  return `${pick('hour').padStart(2, '0')}:${pick('minute').padStart(2, '0')}`;
};

const roundArea = (raw) => {
  if (raw == null || raw === '') return null;
  const n = Number(String(raw).replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || !(n > 0)) return null;
  return Math.round(n * 100) / 100;
};
const roundCents = (raw) => {
  const n = Number(String(raw).replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
};
const sameCents = (stored, raw) => {
  if (stored == null) return raw == null || raw === '';
  const n = roundCents(raw);
  return n != null && Math.abs(stored - n) < 0.005;
};

/** Apply catalog rows to the data document. Returns { doc, changes, errors } and never mutates the input. */
export function applyInventory(input, rows, { date, maxChange = 0.25 } = {}) {
  const doc = structuredClone(input);
  const errors = [];
  const ignored = [];
  const site = new Map();
  for (const a of doc.apartments) {
    const key = aptKey(a.floor, a.number);
    if (!Number.isInteger(Number(a.floor)) || !Number.isInteger(Number(a.number)) || site.has(key)) {
      errors.push(`duplicate on the site: ${a.id}`);
      continue;
    }
    site.set(key, a);
  }
  const matched = new Map();
  const updates = [];
  for (const r of rows) {
    const floor = Number(String(r.floor ?? '').trim());
    const number = Number(String(r.number ?? '').trim());
    if (!Number.isInteger(floor) || !Number.isInteger(number)) {
      errors.push(`bad floor/number ${r.floor}/${r.number}`);
      continue;
    }
    const key = aptKey(floor, number);
    if (floor === 36) { ignored.push(`${floor}/${number}`); continue; }
    const current = site.get(key);
    if (!current) { ignored.push(`${floor}/${number}`); continue; }
    if (matched.has(key)) { errors.push(`duplicate: ${current.id}`); continue; }
    matched.set(key, current.id);
    const status = STATUS[String(r.status ?? '').trim()] || STATUS[norm(r.status)];
    if (!status) { errors.push(`unknown status "${r.status}" for ${current.id}`); continue; }
    const currency = String(r.currency ?? '').trim();
    if (status === 'available' && currency && currency.toUpperCase() !== 'USD') {
      errors.push(`price is not USD: ${current.id}`);
      continue;
    }
    const raw = r.price === '' || r.price == null ? null : r.price;
    const cents = raw == null ? null : roundCents(raw);
    if (status === 'available' && !(cents > 0)) { errors.push(`available without price: ${current.id}`); continue; }
    const area = roundArea(r.area);
    if (area == null) { errors.push(`missing area: ${current.id}`); continue; }
    updates.push({ id: current.id, status, price: cents, raw, area });
  }
  for (const a of site.values()) if (!matched.has(aptKey(a.floor, a.number))) errors.push(`missing in Bitrix: ${a.id}`);
  if (errors.length) return { doc: input, changes: [], errors, ignored };

  const changes = [];
  let statusChanges = 0;
  for (const u of updates) {
    const a = doc.apartments.find((x) => x.id === u.id);
    const before = { status: a.status, price: a.price_usd ?? null, area: a.area_m2 };
    let price = u.status === 'available' ? u.price : null;
    if (price != null && sameCents(before.price, u.raw)) price = before.price;
    const areaSame = before.area != null && Math.abs(before.area - u.area) < 0.005;
    const nextArea = areaSame ? before.area : u.area;
    if (before.status === u.status && before.price === price && areaSame) continue;
    a.status = u.status;
    a.area_m2 = nextArea;
    if (price == null) { delete a.price_usd; delete a.price_per_m2_usd; }
    else {
      const previousRate = a.price_per_m2_usd;
      a.price_usd = price;
      // The stored rate is the catalog figure. It is not always price divided by area,
      // so a cent on the total, or a new area, must not replace it with a recalculated rate.
      if (before.price > 0 && previousRate > 0) {
        const scaled = Math.round((previousRate * (price / before.price)) * 100) / 100;
        a.price_per_m2_usd = Math.abs(scaled - previousRate) < 0.01 ? previousRate : scaled;
      } else {
        a.price_per_m2_usd = Math.round((price / a.area_m2) * 100) / 100;
      }
    }
    if (before.status !== a.status) statusChanges++;
    changes.push({ id: u.id, from: before, to: { status: a.status, price, area: nextArea } });
  }
  if (statusChanges > site.size * maxChange) {
    return {
      doc: input, changes, errors: [`${statusChanges} of ${site.size} statuses changed at once (limit ${Math.round(maxChange * 100)}%); refusing. Re-run with --max-change if this is expected.`], ignored,
    };
  }
  let stamp = null;
  if (changes.length) {
    const d = date || today();
    const time = date ? null : tbilisiTime();
    stamp = { date: d, time };
    doc.meta.updated = d;
    if (doc.meta.site_snapshot) {
      doc.meta.site_snapshot.date = d;
      if (time) doc.meta.site_snapshot.time = time;
      else delete doc.meta.site_snapshot.time;
    }
    if (Array.isArray(doc.meta.notes)) {
      const stampText = time ? `${d} ${time}` : d;
      doc.meta.notes = doc.meta.notes.map((n) => (typeof n === 'string'
        ? n.replace(/Bitrix24 catalog snapshot of \d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?/, `Bitrix24 catalog snapshot of ${stampText}`)
        : n));
    }
  }
  return { doc, changes, errors: [], ignored, stamp };
}

// Write status and price back into the original file text so unrelated numbers stay spelled as they are.
export function applyChangesToText(raw, next, changes, stamp) {
  let text = raw;
  if (stamp?.date) {
    const updated = text.match(/"updated":"\d{4}-\d{2}-\d{2}"/g) || [];
    if (updated.length !== 1) throw new Error('snapshot date was not found once');
    text = text.replace(updated[0], `"updated":"${stamp.date}"`);
    const snap = '"site_snapshot":{"date":"';
    if (!text.includes(snap)) throw new Error('site snapshot was not found');
    const snapRe = /"site_snapshot":\{"date":"\d{4}-\d{2}-\d{2}","time":"\d{2}:\d{2}"/;
    if (!snapRe.test(text)) throw new Error('site snapshot date was not found');
    text = text.replace(snapRe, stamp.time
      ? `"site_snapshot":{"date":"${stamp.date}","time":"${stamp.time}"`
      : `"site_snapshot":{"date":"${stamp.date}"`);
    const noteRe = /Bitrix24 catalog snapshot of \d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?/;
    if (!noteRe.test(text)) throw new Error('snapshot note was not found');
    const stampText = stamp.time ? `${stamp.date} ${stamp.time}` : stamp.date;
    text = text.replace(noteRe, `Bitrix24 catalog snapshot of ${stampText}`);
  }
  for (const change of changes) {
    const apartment = next.apartments.find((x) => x.id === change.id);
    const token = `"id":"${change.id}"`;
    const at = text.indexOf(token);
    if (at < 0 || text.indexOf(token, at + token.length) >= 0) throw new Error(`apartment ${change.id} was not found once`);
    const start = text.lastIndexOf('{', at);
    let depth = 0;
    let end = -1;
    for (let p = start; p < text.length; p++) {
      if (text[p] === '{') depth++;
      else if (text[p] === '}') {
        depth--;
        if (depth === 0) { end = p + 1; break; }
      }
    }
    if (end < 0) throw new Error(`apartment ${change.id} is truncated`);
    let slice = text.slice(start, end).replace(/"status":"[a-z]+"/, `"status":"${apartment.status}"`);
    slice = slice.replace(/,"price_usd":-?\d+(?:\.\d+)?/, '').replace(/,"price_per_m2_usd":-?\d+(?:\.\d+)?/, '');
    if (apartment.price_usd != null) {
      slice = `${slice.slice(0, -1)},"price_usd":${JSON.stringify(apartment.price_usd)},"price_per_m2_usd":${JSON.stringify(apartment.price_per_m2_usd)}}`;
    }
    if (change.from.area !== apartment.area_m2) {
      slice = slice.replace(/"area_m2":-?\d+(?:\.\d+)?/, `"area_m2":${JSON.stringify(apartment.area_m2)}`);
    }
    text = text.slice(0, start) + slice + text.slice(end);
  }
  const parsed = JSON.parse(text);
  if (parsed.apartments.length !== next.apartments.length) throw new Error('apartment count changed while writing');
  for (let i = 0; i < next.apartments.length; i++) {
    const want = next.apartments[i];
    const got = parsed.apartments[i];
    if (got.id !== want.id || got.status !== want.status || got.area_m2 !== want.area_m2 || got.floor !== want.floor || String(got.number) !== String(want.number)) {
      throw new Error(`write mismatch for ${want.id}`);
    }
    if ((got.price_usd ?? null) !== (want.price_usd ?? null) || (got.price_per_m2_usd ?? null) !== (want.price_per_m2_usd ?? null)) {
      throw new Error(`price mismatch for ${want.id}`);
    }
    if (JSON.stringify(got.outline) !== JSON.stringify(want.outline) || JSON.stringify(got.slot) !== JSON.stringify(want.slot)) {
      throw new Error(`geometry mismatch for ${want.id}`);
    }
  }
  if (stamp?.date && (parsed.meta.updated !== next.meta.updated || JSON.stringify(parsed.meta.site_snapshot) !== JSON.stringify(next.meta.site_snapshot) || JSON.stringify(parsed.meta.notes) !== JSON.stringify(next.meta.notes))) {
    throw new Error('snapshot was not written');
  }
  if (text.includes('"deal_id"') || text.includes('"product_id"')) throw new Error('refusing to write an identifier field');
  return text;
}

// ---------- Bitrix REST (read-only) ----------
const propValue = (v) => {
  if (v == null) return '';
  if (Array.isArray(v)) return propValue(v[0]);
  if (typeof v === 'object') return v.value ?? v.VALUE ?? '';
  return v;
};
const asList = (result) => (Array.isArray(result) ? result : result && typeof result === 'object' ? Object.values(result) : []);

export function scrub(message, hook) {
  let text = String(message ?? '');
  if (hook) text = text.split(hook).join('<webhook>');
  return text.replace(/https?:\/\/\S+/g, '<url>');
}

async function call(base, method, params, fetchImpl) {
  if (!READ_METHODS.includes(method) || !/\.(list|get)$/.test(method)) throw new Error(`refusing ${method}`);
  const url = base.replace(/\/?$/, '/') + method + '.json';
  let res;
  try {
    res = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params || {}) });
  } catch (e) {
    throw new Error(scrub(`${method}: ${e.message}`, base));
  }
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(scrub(`${method}: ${json.error} ${json.error_description || ''}`.trim(), base));
  return json;
}

async function allPages(base, method, params, fetchImpl) {
  const rows = [];
  let start = 0;
  for (let guard = 0; guard < 200; guard++) {
    const page = await call(base, method, { ...params, start }, fetchImpl);
    rows.push(...asList(page.result));
    if (page.next == null) return rows;
    start = page.next;
  }
  throw new Error(`${method}: too many pages`);
}

function findProp(props, spec) {
  const exact = props.find((p) => String(p.NAME).trim() === spec.exact);
  if (exact) return exact;
  const hits = props.filter((p) => spec.pattern.test(String(p.NAME).trim()));
  if (hits.length === 1) return hits[0];
  if (!hits.length) throw new Error(`Bitrix property "${spec.exact}" not found`);
  throw new Error(`Bitrix property "${spec.exact}" is ambiguous`);
}

/** Read the SAKENI catalog section. Only list/get methods are called. Returns apartment rows. */
export async function fetchBitrixRows(webhook, { fetchImpl = fetch, sectionNames = SECTION_NAMES } = {}) {
  if (!/^https:\/\/crm\.biograpi\.ge\/rest\//.test(webhook || '')) throw new Error('BITRIX_WEBHOOK_URL must be an inbound webhook on crm.biograpi.ge');
  const sections = await allPages(webhook, 'crm.productsection.list', { order: { ID: 'ASC' }, select: ['ID', 'NAME', 'SECTION_ID', 'CATALOG_ID'] }, fetchImpl);
  const wanted = new Set(sectionNames.map(norm));
  const roots = sections.filter((s) => wanted.has(norm(s.NAME)));
  const root = roots.find((s) => norm(s.NAME) === 'sakeni') || roots[0];
  if (!root) throw new Error('Bitrix catalog section SAKENI was not found');
  const ids = new Set([String(root.ID)]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const s of sections) {
      if (!ids.has(String(s.ID)) && ids.has(String(s.SECTION_ID))) { ids.add(String(s.ID)); grew = true; }
    }
  }
  const attempts = root.CATALOG_ID ? [{ filter: { CATALOG_ID: root.CATALOG_ID } }, {}] : [{}];
  let byName = null;
  let lastError = null;
  for (const extra of attempts) {
    const props = await allPages(webhook, 'crm.product.property.list', { order: { SORT: 'ASC' }, ...extra }, fetchImpl);
    try {
      const found = {};
      for (const [field, spec] of Object.entries(PROPS)) {
        const p = findProp(props, spec);
        if (spec.id && String(p.ID) !== String(spec.id)) throw new Error(`Bitrix property "${spec.exact}" is ${p.ID}, expected ${spec.id}`);
        let values = p.VALUES;
        if (p.PROPERTY_TYPE === 'L' && !values) values = (await call(webhook, 'crm.product.property.get', { id: p.ID }, fetchImpl)).result?.VALUES;
        found[field] = { key: `PROPERTY_${p.ID}`, values };
      }
      byName = found;
      break;
    } catch (e) { lastError = e; }
  }
  if (!byName) throw lastError;
  const select = ['ID', 'PRICE', 'CURRENCY_ID', 'SECTION_ID', ...Object.values(byName).map((p) => p.key)];
  const seen = new Set();
  const rows = [];
  let products = 0;
  let skippedType = 0;
  let skippedFloor = 0;
  for (const sectionId of ids) {
    const pageRows = await allPages(webhook, 'crm.product.list', { order: { ID: 'ASC' }, filter: { SECTION_ID: sectionId }, select }, fetchImpl);
    for (const item of pageRows) {
      if (seen.has(String(item.ID))) continue;
      seen.add(String(item.ID));
      products++;
      const row = { price: item.PRICE, currency: item.CURRENCY_ID || '' };
      for (const [field, p] of Object.entries(byName)) {
        let v = propValue(item[p.key]);
        if (p.values && v !== '' && p.values[v]) v = p.values[v].VALUE ?? p.values[v];
        row[field] = v;
      }
      if (norm(row.type) !== norm(APARTMENT_TYPE)) { skippedType++; continue; }
      if (Number(row.floor) === 36) { skippedFloor++; continue; }
      rows.push(row);
    }
  }
  if (!rows.length) throw new Error(`no apartments (type ${APARTMENT_TYPE}) in the SAKENI catalog section`);
  rows.stats = { products, apartments: rows.length, skippedType, skippedFloor };
  return rows;
}

// ---------- CLI ----------
async function main(argv) {
  const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const dry = argv.includes('--dry-run');
  let rows;
  if (argv.includes('--from-bitrix')) {
    const hook = process.env.BITRIX_WEBHOOK_URL;
    if (!hook) { console.log('BITRIX_WEBHOOK_URL is not set; nothing to do.'); return 0; }
    rows = await fetchBitrixRows(hook);
    const stats = rows.stats || {};
    console.log(`Catalog products: ${stats.products ?? rows.length}. Apartments: ${stats.apartments ?? rows.length}. Skipped other types: ${stats.skippedType ?? 0}.`);
  } else if (arg('--from-file')) {
    rows = JSON.parse(await readFile(arg('--from-file'), 'utf8'));
  } else {
    console.error('Use --from-bitrix or --from-file <rows.json>'); return 2;
  }
  const raw = await readFile(DATA_FILE, 'utf8');
  const doc = JSON.parse(raw);
  const { doc: next, changes, errors, ignored, stamp } = applyInventory(doc, rows, { date: arg('--date'), maxChange: arg('--max-change') ? Number(arg('--max-change')) : undefined });
  if (errors.length) { console.error(`Not updated (${errors.length} problems):\n- ` + errors.slice(0, 30).join('\n- ')); return 1; }
  const statusN = changes.filter((c) => c.from.status !== c.to.status).length;
  const priceN = changes.filter((c) => c.from.price !== c.to.price).length;
  const areaN = changes.filter((c) => c.from.area !== c.to.area).length;
  console.log(`Rows: ${rows.length}. Not on the site: ${ignored.length}. Changes: ${changes.length}. Status: ${statusN}. Price: ${priceN}. Area: ${areaN}.`);
  if (ignored.length) console.log(`Not on the site (floor/number): ${ignored.slice(0, 20).join(', ')}${ignored.length > 20 ? ' …' : ''}`);
  for (const c of changes) {
    const price = (p) => (p == null ? 'none' : `$${p}`);
    console.log(`CHANGE ${c.id} status ${c.from.status} -> ${c.to.status} price ${price(c.from.price)} -> ${price(c.to.price)} area ${c.from.area} -> ${c.to.area}`);
  }
  console.log(`SUMMARY changes=${changes.length} status=${statusN} price=${priceN} area=${areaN}`);
  if (!changes.length || dry) return 0;
  const text = applyChangesToText(raw, next, changes, stamp);
  await writeFile(DATA_FILE, text);
  console.log('Updated public/data/apartments.json');
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e) => { console.error(scrub(e.message, process.env.BITRIX_WEBHOOK_URL)); process.exit(1); });
}
