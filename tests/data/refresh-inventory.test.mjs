// Data refresh: node --test tests/data
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { applyInventory, applyChangesToText, fetchBitrixRows, READ_METHODS } from '../../scripts/refresh-inventory.mjs';

const scriptUrl = new URL('../../scripts/refresh-inventory.mjs', import.meta.url);
const dataUrl = new URL('../../public/data/apartments.json', import.meta.url);
const source = readFileSync(scriptUrl, 'utf8');
const raw = readFileSync(dataUrl, 'utf8');
const doc = JSON.parse(raw);
const LABEL = { available: 'თავისუფალი', reserved: 'დაჯავშნილი', sold: 'გაყიდული', queue: 'ჯავშნის რიგი', nfs: 'NFS' };

const asIs = () => doc.apartments.map((a) => ({ floor: a.floor, number: a.number, status: LABEL[a.status], price: a.price_usd ?? 0 }));

test('the script stays read-only and carries no webhook, key, or deal id', () => {
  assert.deepEqual(READ_METHODS, ['crm.productsection.list', 'crm.product.property.list', 'crm.product.property.get', 'crm.product.list']);
  for (const method of READ_METHODS) assert.match(method, /\.(list|get)$/);
  assert.doesNotMatch(source, /crm\.\w+\.(add|update|delete)/);
  assert.doesNotMatch(source, /AIza|VITE_GOOGLE_MAPS_KEY|\/rest\/\d+\/[A-Za-z0-9]{6,}/);
  assert.match(source, /"deal_id"/); // the writer refuses a file that grows this field; it never adds one
});

test('without the secret the command does nothing', () => {
  const before = readFileSync(dataUrl);
  const run = spawnSync(process.execPath, [fileURLToPath(scriptUrl), '--from-bitrix'], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH },
  });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /BITRIX_WEBHOOK_URL is not set; nothing to do/);
  assert.equal(readFileSync(dataUrl).equals(before), true);
});

test('unchanged catalog: no changes and the file text is not rewritten', () => {
  const rows = asIs();
  const priced = doc.apartments.find((a) => a.price_usd != null && !Number.isInteger(a.price_usd));
  rows.find((r) => r.floor === priced.floor && String(r.number) === String(priced.number)).price = priced.price_usd.toFixed(2);
  const { doc: next, changes, errors } = applyInventory(doc, rows, { date: '2030-01-01' });
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 0);
  assert.equal(JSON.stringify(next), JSON.stringify(doc));
});

test('status and price change; cents stay; no price on sold, reserved, queue or nfs', () => {
  const rows = asIs();
  const sold = rows.find((r) => r.status === LABEL.available);
  sold.status = LABEL.sold;
  const queued = rows.find((r) => r !== sold && r.status === LABEL.available);
  queued.status = LABEL.queue;
  queued.price = 999999;
  const reserved = rows.find((r) => r !== sold && r !== queued && r.status === LABEL.available);
  reserved.status = LABEL.reserved;
  reserved.price = 888888;
  const nfs = rows.find((r) => r.status === LABEL.sold);
  nfs.status = LABEL.nfs;
  nfs.price = 777777;
  const freed = rows.find((r) => r !== nfs && r.status === LABEL.sold);
  freed.status = LABEL.available;
  freed.price = '123456.40';
  const { doc: next, changes, errors, stamp } = applyInventory(doc, rows, { date: '2030-01-01' });
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 5);
  const a = next.apartments.find((x) => x.floor === freed.floor && String(x.number) === String(freed.number));
  assert.equal(a.status, 'available');
  assert.equal(a.price_usd, 123456.4);
  assert.equal(a.price_per_m2_usd, Math.round((123456.4 / a.area_m2) * 100) / 100);
  for (const status of ['sold', 'reserved', 'queue', 'nfs']) {
    assert.equal(next.apartments.some((x) => x.status === status && x.price_usd != null), false, status);
  }
  assert.equal(next.meta.updated, '2030-01-01');
  assert.equal(next.meta.site_snapshot.date, '2030-01-01');
  assert.equal(next.meta.site_snapshot.time, undefined);
  assert.match(next.meta.notes[1], /2030-01-01/);
  assert.equal(stamp.date, '2030-01-01');
  assert.deepEqual(next.apartments.map((x) => [x.id, x.area_m2, x.slot, x.outline, x.type_key]), doc.apartments.map((x) => [x.id, x.area_m2, x.slot, x.outline, x.type_key]));
  const text = applyChangesToText(raw, next, changes, stamp);
  const parsed = JSON.parse(text);
  assert.equal(parsed.apartments.find((x) => x.id === a.id).price_usd, 123456.4);
  assert.equal(text.includes('"axonometric_axes_deg":[28.0,128.0]'), true);
  assert.equal((text.match(/-10\.0/g) || []).length, (raw.match(/-10\.0/g) || []).length);
  assert.equal(text.includes('"deal_id"'), false);
});

test('a one-cent price change is kept and a sub-cent difference is not', () => {
  const target = doc.apartments.find((a) => a.status === 'available' && Number.isInteger(a.price_usd));
  const rows = asIs();
  const row = rows.find((r) => r.floor === target.floor && String(r.number) === String(target.number));
  row.price = target.price_usd + 0.004;
  assert.equal(applyInventory(doc, rows).changes.length, 0);
  row.price = target.price_usd + 0.01;
  const changed = applyInventory(doc, rows);
  assert.deepEqual(changed.errors, []);
  assert.equal(changed.changes.length, 1);
  assert.equal(changed.changes[0].id, target.id);
  assert.equal(changed.changes[0].to.price, Math.round((target.price_usd + 0.01) * 100) / 100);
  assert.equal(changed.changes[0].from.area, changed.changes[0].to.area);
  assert.equal(changed.doc.apartments.find((a) => a.id === target.id).price_per_m2_usd, target.price_per_m2_usd);
});

test('a few cents on the total keeps the stored per-m2 rate', () => {
  // The stored rate is not always price divided by area. Nudge whatever total is
  // on file now: a hardcoded total becomes a no-op once that total is published.
  const target = doc.apartments
    .filter((a) => a.status === 'available' && a.price_usd > 0 && a.price_per_m2_usd > 0)
    .map((a) => ({ a, gap: Math.abs(Math.round((a.price_usd / a.area_m2) * 100) / 100 - a.price_per_m2_usd) }))
    .sort((x, y) => y.gap - x.gap)[0]?.a;
  assert.ok(target, 'need an available apartment with a stored per-m2 rate');
  const rows = asIs();
  const row = rows.find((r) => r.floor === target.floor && String(r.number) === String(target.number));
  const nudged = Math.round((target.price_usd + 0.2) * 100) / 100;
  row.price = nudged.toFixed(2);
  const { doc: next, changes, errors, stamp } = applyInventory(doc, rows);
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 1);
  const a = next.apartments.find((x) => x.id === target.id);
  assert.equal(a.price_usd, nudged);
  assert.equal(a.price_per_m2_usd, target.price_per_m2_usd);
  const text = applyChangesToText(raw, next, changes, stamp);
  assert.equal(JSON.parse(text).apartments.find((x) => x.id === target.id).price_per_m2_usd, target.price_per_m2_usd);
});

test('refuses a missing apartment, and ignores a catalog apartment that is not on the site', () => {
  const missing = applyInventory(doc, asIs().slice(1));
  assert.match(missing.errors.join(), /missing in Bitrix/);
  assert.equal(missing.doc, doc);
  const extra = asIs();
  extra.push({ floor: 36, number: 1, status: LABEL.sold, price: 1 });
  const kept = applyInventory(doc, extra);
  assert.deepEqual(kept.errors, []);
  assert.equal(kept.changes.length, 0);
  assert.deepEqual(kept.ignored, ['36/1']);
});

test('refuses an unknown status, a duplicate, and an available apartment without a price', () => {
  const rows = asIs();
  rows[0].status = 'რაღაც';
  rows.push({ ...rows[1] });
  const av = rows.find((r) => r.status === LABEL.available);
  av.price = '';
  const r = applyInventory(doc, rows);
  const e = r.errors.join('\n');
  assert.match(e, /unknown status/);
  assert.match(e, /duplicate/);
  assert.match(e, /available without price/);
  assert.equal(r.doc, doc);
});

test('refuses a mass status change above the limit', () => {
  const rows = asIs().map((r) => ({ ...r, status: LABEL.available, price: r.price > 0 ? r.price : 100000 }));
  const r = applyInventory(doc, rows);
  assert.match(r.errors.join(), /refusing/);
  assert.equal(r.doc, doc);
});

test('Bitrix REST keeps apartments only, follows pages, and calls list/get methods only', async () => {
  const calls = [];
  const props = [
    { ID: 76, NAME: 'სტატუსი', PROPERTY_TYPE: 'L' },
    { ID: 79, NAME: 'სართული', PROPERTY_TYPE: 'N' },
    { ID: 82, NAME: 'ბინის ნომერი', PROPERTY_TYPE: 'S' },
    { ID: 90, NAME: 'ფართის ტიპი', PROPERTY_TYPE: 'L' },
  ];
  const products = [
    { ID: 1, PRICE: '130620.50', CURRENCY_ID: 'USD', PROPERTY_76: { value: '301' }, PROPERTY_79: { value: '8' }, PROPERTY_82: { value: '1' }, PROPERTY_90: { value: '401' } },
    { ID: 2, PRICE: '10', CURRENCY_ID: 'USD', PROPERTY_76: { value: '302' }, PROPERTY_79: { value: '8' }, PROPERTY_82: { value: '1' }, PROPERTY_90: { value: '402' } },
  ];
  const fetchImpl = async (url, init) => {
    const method = url.split('/').pop().replace('.json', '');
    calls.push(method);
    const body = JSON.parse(init.body);
    let result;
    if (method === 'crm.productsection.list') {
      result = { result: [{ ID: '70', NAME: 'SAKENI', SECTION_ID: '0', CATALOG_ID: '1' }, { ID: '71', NAME: 'SAKENI floors', SECTION_ID: '70', CATALOG_ID: '1' }] };
    } else if (method === 'crm.product.property.list') {
      assert.equal(body.filter.CATALOG_ID, '1');
      result = { result: props };
    } else if (method === 'crm.product.property.get') {
      result = { result: { VALUES: { 301: { VALUE: 'თავისუფალი' }, 302: { VALUE: 'გაყიდული' }, 401: { VALUE: 'ბინა' }, 402: { VALUE: 'პარკინგი' } } } };
    } else if (method === 'crm.product.list') {
      assert.ok(body.filter.SECTION_ID === '70' || body.filter.SECTION_ID === '71');
      if (body.filter.SECTION_ID === '70') result = { result: [] };
      else if (!body.start) result = { result: [products[0]], next: 50 };
      else result = { result: [products[1]] };
    } else {
      throw new Error(`unexpected ${method}`);
    }
    return { ok: true, json: async () => result };
  };
  const rows = await fetchBitrixRows('https://crm.biograpi.ge/rest/1/secret/', { fetchImpl });
  assert.deepEqual(rows.map(({ floor, number, status, price, type }) => ({ floor, number, status, price, type })), [
    { floor: '8', number: '1', status: 'თავისუფალი', price: '130620.50', type: 'ბინა' },
  ]);
  assert.equal(rows.stats.skippedType, 1);
  assert.ok(calls.every((m) => /\.(list|get)$/.test(m)), `only read calls: ${calls}`);
  assert.equal(calls.includes('crm.product.add'), false);
});

test('Bitrix REST rejects a webhook outside crm.biograpi.ge', async () => {
  await assert.rejects(fetchBitrixRows('https://example.com/rest/1/x/'), /crm\.biograpi\.ge/);
});
