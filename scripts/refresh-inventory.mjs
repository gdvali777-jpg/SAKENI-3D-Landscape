#!/usr/bin/env node
/*
 * Bitrix24 -> public/data/inventory.json   (READ-ONLY, runs in GitHub Actions, never in the browser)
 *
 * Reads the product catalog of crm.biograpi.ge with the inbound webhook stored in the
 * repository secret BITRIX_WEBHOOK_URL, and writes a small public file with only
 *   [{ "id": "<site apartment id>", "status": "available|reserved|queue|sold|nfs", "price_usd": 123000 }]
 * The webhook is never written to any file, log or page. Prices are kept only for
 * available / queue units (the site hides all others).
 *
 * Reads only catalog products (project, floor, number, status, price): no contacts, deals or client data.
 * Safety:
 *   - only list/get methods are allowed (see ALLOWED); nothing can be changed in Bitrix24;
 *   - if the secret is missing the script does nothing (exit 0) and the site keeps its snapshot;
 *   - if too few apartments match, or Bitrix returns nothing, the file is NOT written (exit 1);
 *   - with the secret set, any failure exits 1: the build stops and the live site stays as it was.
 *
 * Usage: node scripts/refresh-inventory.mjs [--dry] [--fixture file.json]
 */
import fs from 'node:fs';

const cfg = JSON.parse(fs.readFileSync(new URL('./inventory.config.json', import.meta.url), 'utf8'));
const args = process.argv.slice(2);
const DRY = args.includes('--dry');
const fixtureIdx = args.indexOf('--fixture');
const FIXTURE = fixtureIdx >= 0 ? JSON.parse(fs.readFileSync(args[fixtureIdx + 1], 'utf8')) : null;
const HOOK = (process.env.BITRIX_WEBHOOK_URL || '').trim().replace(/\/?$/, '/');
const OUT = 'public/data/inventory.json';
const ALLOWED = new Set(['crm.productsection.list', 'crm.product.list', 'crm.product.property.list', 'crm.product.property.get']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Errors are printed without the webhook URL or any other URL, and always exit 1 (stops the build).
const scrub = (m) => { let t = String(m); if (HOOK.length > 1) t = t.split(HOOK).join('***'); return t.replace(/https?:\/\/\S+/g, '<url>'); };
const fail = (e) => { console.error(`Bitrix24 sync failed: ${scrub(e?.message ?? e)}`); process.exit(1); };
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);

if (!FIXTURE && HOOK === '/') {
  console.log('BITRIX_WEBHOOK_URL is not set: skipping the Bitrix24 sync. The site keeps its snapshot data.');
  process.exit(0);
}

let lastCall = 0;
async function call(method, params = {}) {
  if (!ALLOWED.has(method)) throw new Error(`method not allowed: ${method}`);
  if (FIXTURE) return FIXTURE[method];
  for (let attempt = 1; attempt <= 4; attempt++) {
    const wait = 600 - (Date.now() - lastCall); if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    try {
      const res = await fetch(`${HOOK}${method}.json`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && !json.error) return json;
      if (res.status === 401 || res.status === 403 || json.error === 'INVALID_CREDENTIALS' || json.error === 'insufficient_scope') {
        throw Object.assign(new Error(`Bitrix24 refused ${method}: ${json.error || res.status}`), { fatal: true });
      }
      if (attempt === 4) throw new Error(`Bitrix24 ${method}: ${json.error || res.status}`);
    } catch (e) { if (e.fatal || attempt === 4) throw e; }
    await sleep(1500 * attempt);
  }
}
async function all(method, params) {
  const rows = []; let start = 0;
  for (;;) {
    const j = await call(method, { ...params, start });
    const r = j.result; rows.push(...(Array.isArray(r) ? r : Object.values(r || {})));
    if (j.next == null) break; start = j.next;
  }
  return rows;
}

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const STATUS = new Map(Object.entries(cfg.statusMap).map(([k, v]) => [norm(k), v]));
const num = (v) => { const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const flat = (v) => { const x = Array.isArray(v) ? v[0] : v; return x && typeof x === 'object' ? x.value : x; };

// 1. sections: find the project section and all of its sub-sections
const sections = await all('crm.productsection.list', { select: ['ID', 'CATALOG_ID', 'SECTION_ID', 'NAME'] });
const root = sections.find((s) => norm(s.NAME) === norm(cfg.section));
if (!root) throw new Error(`Bitrix section "${cfg.section}" not found. Sections: ${sections.filter((s) => !+s.SECTION_ID).map((s) => s.NAME).join(', ')}`);
const ids = new Set([String(root.ID)]);
for (let grew = true; grew;) { grew = false; for (const s of sections) if (!ids.has(String(s.ID)) && ids.has(String(s.SECTION_ID))) { ids.add(String(s.ID)); grew = true; } }

// 2. properties by name (status / floor / number / block), with enumeration texts
const props = await all('crm.product.property.list', { filter: { CATALOG_ID: root.CATALOG_ID } });
const find = (re) => props.find((p) => new RegExp(re, 'i').test(p.NAME || ''));
const P = { status: find(cfg.props.status), floor: find(cfg.props.floor), number: find(cfg.props.number), block: cfg.props.block ? find(cfg.props.block) : null, type: cfg.props.type ? find(cfg.props.type) : null };
for (const k of ['status', 'floor', 'number', ...(cfg.props.type ? ['type'] : [])]) if (!P[k]) throw new Error(`Bitrix property for "${k}" not found. Properties: ${props.map((p) => `${p.ID}:${p.NAME}`).join(' | ')}`);
const enums = {};
for (const [k, p] of Object.entries(P)) {
  if (!p || p.PROPERTY_TYPE !== 'L') continue;
  const g = (await call('crm.product.property.get', { id: p.ID })).result || {};
  const vals = g.VALUES || {}; enums[k] = {};
  for (const v of Array.isArray(vals) ? vals : Object.values(vals)) enums[k][String(v.ID)] = v.VALUE;
}
const read = (prod, k) => { const raw = flat(prod[`PROPERTY_${P[k].ID}`]); return enums[k]?.[String(raw)] ?? raw; };

// 3. products of the project
let products = [];
for (const id of ids) products.push(...await all('crm.product.list', { filter: { SECTION_ID: id }, select: ['ID', 'PRICE', 'CURRENCY_ID', 'SECTION_ID', 'PROPERTY_*'] }));
if (!products.length) throw new Error(`Bitrix returned no products for ${cfg.section}`);
// Parking, penthouses and commercial space share the project section: keep apartments only.
const allProducts = products.length;
if (P.type) products = products.filter((p) => norm(read(p, 'type')) === norm(cfg.apartmentType));
if (!products.length) throw new Error(`no products with ${P.type?.NAME} = "${cfg.apartmentType}" in ${cfg.section}`);

// 4. match against the site's apartments
const site = JSON.parse(fs.readFileSync('public/data/apartments.json', 'utf8')).apartments;
const blocks = new Set(site.map((a) => a.block));
const key = (block, floor, number) => `${block}|${parseInt(floor, 10)}|${String(number).trim().replace(/^0+(?=\d)/, '')}`;
// matchBlock: false when floor + number is unique across the site's blocks (Chantan: one Bitrix block, two site blocks).
const byBlock = blocks.size > 1 && cfg.matchBlock !== false;
const siteBy = new Map(site.map((a) => [key(byBlock ? a.block : '-', a.floor, a.number), a]));
const blockMap = Object.fromEntries(Object.entries(cfg.blockMap || {}).map(([k, v]) => [norm(k), v]));
const out = []; const unmatched = []; const duplicates = []; const seen = new Set(); let nonUsd = 0, unknownStatus = 0;
for (const p of products) {
  let block = '-';
  if (byBlock) {
    const raw = P.block ? read(p, 'block') : null;
    block = blockMap[norm(raw)] ?? (blocks.has(String(raw).trim()) ? String(raw).trim() : null);
    if (!block) { unmatched.push(`block "${raw}"`); continue; }
  }
  const a = siteBy.get(key(block, read(p, 'floor'), read(p, 'number')));
  if (!a) { unmatched.push(`${block} fl ${read(p, 'floor')} no ${read(p, 'number')}`); continue; }
  if (seen.has(a.id)) { duplicates.push(a.id); continue; }
  const status = STATUS.get(norm(read(p, 'status')));
  if (!status) { unknownStatus++; continue; }
  const row = { id: a.id, status };
  if (status === 'available') { // prices only for available apartments, as in apartments.json
    if (p.CURRENCY_ID && p.CURRENCY_ID !== 'USD') nonUsd++;
    else if (num(p.PRICE) > 0) row.price_usd = Math.round(num(p.PRICE));
  }
  seen.add(a.id); out.push(row);
}

const ratio = seen.size / site.length;
console.log(`${cfg.section}: Bitrix products ${allProducts} (apartments ${products.length}), matched ${seen.size}/${site.length} site apartments (${(ratio * 100).toFixed(1)}%), unmatched Bitrix ${unmatched.length}, unknown status ${unknownStatus}, non-USD price ${nonUsd}`);
if (unmatched.length) console.log('unmatched sample:', unmatched.slice(0, 8).join(' ; '));
const counts = out.reduce((m, r) => (m[r.status] = (m[r.status] || 0) + 1, m), {});
console.log('statuses:', JSON.stringify(counts));
if (duplicates.length) throw new Error(`${duplicates.length} site apartments matched more than one Bitrix product (e.g. ${duplicates.slice(0, 5).join(', ')}): not writing inventory.json`);
if (ratio < (cfg.minMatch ?? 0.9)) throw new Error(`only ${(ratio * 100).toFixed(1)}% of site apartments matched (need ${((cfg.minMatch ?? 0.9) * 100)}%): not writing inventory.json`);
if (DRY) { console.log('dry run: nothing written'); process.exit(0); }
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${OUT} (${out.length} rows)`);
