// Data refresh: node --test tests/data
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { applyInventory, applyChangesToText, fetchBitrixRows, READ_METHODS, parsePerM2, findPerM2Property } from '../../scripts/refresh-inventory.mjs';

const scriptUrl = new URL('../../scripts/refresh-inventory.mjs', import.meta.url);
const dataUrl = new URL('../../public/data/apartments.json', import.meta.url);
const source = readFileSync(scriptUrl, 'utf8');
const raw = readFileSync(dataUrl, 'utf8');
const doc = JSON.parse(raw);
const LABEL = { available: 'თავისუფალი', reserved: 'დაჯავშნილი', sold: 'გაყიდული', queue: 'ჯავშნის რიგი', nfs: 'NFS' };

const asIs = (source = doc) => source.apartments.map((a) => ({ floor: a.floor, number: a.number, status: LABEL[a.status], price: a.price_usd ?? 0, area: a.area_m2 }));

// Behavior tests use this fixed catalog. The live file changes as apartments sell,
// and a missing status there must not stop the scheduled refresh.
function fixtureDoc() {
  const apt = (partial) => ({
    id: partial.id, block: 'SK', floor: partial.floor, number: String(partial.number), status: partial.status,
    area_m2: partial.area_m2, slot: 1, outline: [-10], type_key: 't',
    ...(partial.price_usd != null ? { price_usd: partial.price_usd, price_per_m2_usd: partial.price_per_m2_usd } : {}),
  });
  return {
    meta: {
      updated: '2020-01-01',
      notes: ['Status and list price are the Bitrix24 catalog snapshot of 2020-01-01 00:00 Asia/Tbilisi. Prices are stored only for available apartments.'],
      site_snapshot: { date: '2020-01-01', time: '00:00', note: 'Status and available list price from the Bitrix24 catalog.' },
      axonometric_axes_deg: [28, 128],
    },
    apartments: [
      apt({ id: 'T-1', floor: 8, number: 1, status: 'available', area_m2: 50, price_usd: 100000, price_per_m2_usd: 2000 }),
      apt({ id: 'T-2', floor: 8, number: 2, status: 'available', area_m2: 40, price_usd: 100000.5, price_per_m2_usd: 2500 }),
      apt({ id: 'T-3', floor: 8, number: 3, status: 'sold', area_m2: 40 }),
      apt({ id: 'T-4', floor: 8, number: 4, status: 'sold', area_m2: 41 }),
      apt({ id: 'T-5', floor: 9, number: 5, status: 'available', area_m2: 105.21, price_usd: 293470.8, price_per_m2_usd: 3015 }),
    ],
  };
}
const fix = fixtureDoc();
const fixRaw = JSON.stringify(fix)
  .replace('"axonometric_axes_deg":[28,128]', '"axonometric_axes_deg":[28.0,128.0]')
  .replace('"outline":[-10]', '"outline":[-10.0]');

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
  const rows = asIs(fix);
  const priced = fix.apartments.find((a) => a.price_usd != null && !Number.isInteger(a.price_usd));
  rows.find((r) => r.floor === priced.floor && String(r.number) === String(priced.number)).price = priced.price_usd.toFixed(2);
  const { doc: next, changes, errors } = applyInventory(fix, rows, { date: '2030-01-01' });
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 0);
  assert.equal(JSON.stringify(next), JSON.stringify(fix));
});

test('a reserved apartment that becomes available keeps the Bitrix living per-m2 price', () => {
  const rows = asIs(fix);
  const reserved = rows.find((r) => String(r.number) === '4');
  reserved.status = LABEL.available;
  reserved.price = 277058.8;
  reserved.area = 100.16;
  reserved.perM2 = '2990|';
  const { doc: next, changes, errors } = applyInventory(fix, rows, { date: '2030-01-01', maxChange: 1 });
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 1);
  const freed = next.apartments.find((a) => a.id === 'T-4');
  assert.equal(freed.status, 'available');
  assert.equal(freed.price_usd, 277058.8);
  assert.equal(freed.area_m2, 100.16);
  assert.equal(freed.price_per_m2_usd, 2990);
  assert.notEqual(freed.price_per_m2_usd, Math.round((277058.8 / 100.16) * 100) / 100);
});

test('a total-price change still stores the Bitrix living per-m2 price', () => {
  const target = fix.apartments.find((a) => a.id === 'T-5');
  const rows = asIs(fix);
  const row = rows.find((r) => r.floor === target.floor && String(r.number) === String(target.number));
  row.price = 293470.6;
  row.perM2 = 3015;
  const { doc: next, changes, errors } = applyInventory(fix, rows);
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 1);
  const a = next.apartments.find((x) => x.id === target.id);
  assert.equal(a.price_usd, 293470.6);
  assert.equal(a.price_per_m2_usd, 3015);
});

test('a stale blended per-m2 is corrected even when status and total price are unchanged', () => {
  const stale = structuredClone(fix);
  const apt = stale.apartments.find((a) => a.id === 'T-1');
  apt.area_m2 = 100.16;
  apt.price_usd = 277058.8;
  apt.price_per_m2_usd = 2766.16;
  const rows = asIs(stale);
  const row = rows.find((r) => String(r.number) === '1');
  row.perM2 = 2990;
  const { doc: next, changes, errors } = applyInventory(stale, rows, { date: '2030-01-01' });
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 1);
  assert.equal(next.apartments.find((a) => a.id === 'T-1').price_per_m2_usd, 2990);
  assert.equal(next.apartments.find((a) => a.id === 'T-1').price_usd, 277058.8);
});

test('without a Bitrix per-m2 field, an unchanged available price keeps the stored living rate', () => {
  const rows = asIs(fix);
  const { changes, errors, doc: next } = applyInventory(fix, rows);
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 0);
  assert.equal(next.apartments.find((a) => a.id === 'T-1').price_per_m2_usd, 2000);
});

test('parsePerM2 reads Bitrix values and findPerM2Property prefers the living field', () => {
  assert.equal(parsePerM2('2200|'), 2200);
  assert.equal(parsePerM2('2200|1100'), 2200);
  assert.equal(parsePerM2({ value: '2355' }), 2355);
  assert.equal(parsePerM2('2990|'), 2990);
  assert.equal(parsePerM2(''), null);
  const picked = findPerM2Property([
    { ID: 87, NAME: 'საზაფხულო ფასი მ²' },
    { ID: 85, NAME: 'ფასი მ²' },
    { ID: 90, NAME: 'სხვა' },
  ]);
  assert.equal(picked.ID, 85);
  const byName = findPerM2Property([
    { ID: 12, NAME: 'საზაფხულო ფასი მ²' },
    { ID: 13, NAME: 'საცხოვრებელი ფასი მ²' },
  ]);
  assert.equal(byName.ID, 13);
  assert.equal(findPerM2Property([{ ID: 1, NAME: 'სტატუსი' }]), null);
});

test('status and price change; cents stay; no price on sold, reserved, queue or nfs', () => {
  const rows = asIs(fix);
  const byNumber = (n) => rows.find((r) => String(r.number) === String(n));
  const sold = byNumber(1);
  sold.status = LABEL.sold;
  const queued = byNumber(2);
  queued.status = LABEL.queue;
  queued.price = 999999;
  const reserved = byNumber(5);
  reserved.status = LABEL.reserved;
  reserved.price = 888888;
  const nfs = byNumber(3);
  nfs.status = LABEL.nfs;
  nfs.price = 777777;
  const freed = byNumber(4);
  freed.status = LABEL.available;
  freed.price = '123456.40';
  const { doc: next, changes, errors, stamp } = applyInventory(fix, rows, { date: '2030-01-01', maxChange: 1 });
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
  assert.match(next.meta.notes[0], /2030-01-01/);
  assert.equal(stamp.date, '2030-01-01');
  assert.deepEqual(next.apartments.map((x) => [x.id, x.area_m2, x.slot, x.outline, x.type_key]), fix.apartments.map((x) => [x.id, x.area_m2, x.slot, x.outline, x.type_key]));
  const text = applyChangesToText(fixRaw, next, changes, stamp);
  const parsed = JSON.parse(text);
  assert.equal(parsed.apartments.find((x) => x.id === a.id).price_usd, 123456.4);
  assert.equal(text.includes('"axonometric_axes_deg":[28.0,128.0]'), true);
  assert.equal((text.match(/-10\.0/g) || []).length, (fixRaw.match(/-10\.0/g) || []).length);
  assert.equal(text.includes('"deal_id"'), false);
});

test('a one-cent price change is kept and a sub-cent difference is not', () => {
  const target = fix.apartments.find((a) => a.status === 'available' && Number.isInteger(a.price_usd));
  const rows = asIs(fix);
  const row = rows.find((r) => r.floor === target.floor && String(r.number) === String(target.number));
  row.price = target.price_usd + 0.004;
  assert.equal(applyInventory(fix, rows).changes.length, 0);
  row.price = target.price_usd + 0.01;
  const changed = applyInventory(fix, rows);
  assert.deepEqual(changed.errors, []);
  assert.equal(changed.changes.length, 1);
  assert.equal(changed.changes[0].id, target.id);
  assert.equal(changed.changes[0].to.price, Math.round((target.price_usd + 0.01) * 100) / 100);
  assert.equal(changed.changes[0].from.area, changed.changes[0].to.area);
  assert.equal(changed.doc.apartments.find((a) => a.id === target.id).price_per_m2_usd, target.price_per_m2_usd);
});

test('a few cents on the total keeps the stored per-m2 rate', () => {
  const target = fix.apartments.find((a) => a.id === 'T-5');
  const rows = asIs(fix);
  const row = rows.find((r) => r.floor === target.floor && String(r.number) === String(target.number));
  const nudged = Math.round((target.price_usd + 0.2) * 100) / 100;
  row.price = nudged.toFixed(2);
  const { doc: next, changes, errors, stamp } = applyInventory(fix, rows);
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 1);
  const a = next.apartments.find((x) => x.id === target.id);
  assert.equal(a.price_usd, nudged);
  assert.equal(a.price_per_m2_usd, target.price_per_m2_usd);
  const text = applyChangesToText(fixRaw, next, changes, stamp);
  assert.equal(JSON.parse(text).apartments.find((x) => x.id === target.id).price_per_m2_usd, target.price_per_m2_usd);
});

test('a same-day status change still writes the snapshot clock', () => {
  const rows = asIs(fix);
  const row = rows.find((r) => r.status === LABEL.sold);
  row.status = LABEL.available;
  row.price = '150000';
  const { doc: next, changes, stamp } = applyInventory(fix, rows);
  assert.equal(changes.length, 1);
  assert.match(stamp.time, /^\d{2}:\d{2}$/);
  assert.equal(next.meta.site_snapshot.date, stamp.date);
  assert.equal(next.meta.site_snapshot.time, stamp.time);
  assert.match(next.meta.notes[0], new RegExp(`${stamp.date} ${stamp.time}`));
});

test('total area updates and the stored per-m2 rate stays', () => {
  const rows = asIs(fix);
  const row = rows.find((r) => String(r.number) === '1');
  row.area = 55;
  const { doc: next, changes, errors } = applyInventory(fix, rows);
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].from.area, 50);
  assert.equal(changes[0].to.area, 55);
  const a = next.apartments.find((x) => x.id === 'T-1');
  assert.equal(a.area_m2, 55);
  assert.equal(a.price_usd, 100000);
  assert.equal(a.price_per_m2_usd, 2000);
});

test('floor 36 penthouses are not added', () => {
  const rows = asIs(fix);
  rows.push({ floor: 36, number: 388, status: LABEL.sold, price: 1, area: 178.09 });
  rows.push({ floor: 36, number: 392, status: LABEL.available, price: 100000, area: 133.91 });
  const kept = applyInventory(fix, rows);
  assert.deepEqual(kept.errors, []);
  assert.equal(kept.changes.length, 0);
  assert.equal(kept.doc.apartments.some((a) => a.floor === 36 || Number(a.number) === 388 || Number(a.number) === 392), false);
  assert.deepEqual(kept.ignored, ['36/388', '36/392']);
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
  const rows = asIs(fix);
  rows[0].status = 'რაღაც';
  rows.push({ ...rows[1] });
  const av = rows.find((r) => r.status === LABEL.available);
  av.price = '';
  const r = applyInventory(fix, rows);
  const e = r.errors.join('\n');
  assert.match(e, /unknown status/);
  assert.match(e, /duplicate/);
  assert.match(e, /available without price/);
  assert.equal(r.doc, fix);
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
    { ID: 84, NAME: 'საერთო ფართი', PROPERTY_TYPE: 'N' },
    { ID: 85, NAME: 'ფასი მ²', PROPERTY_TYPE: 'N' },
    { ID: 87, NAME: 'საზაფხულო ფასი მ²', PROPERTY_TYPE: 'N' },
    { ID: 479, NAME: 'ბინის ძველი საერთო ფართი', PROPERTY_TYPE: 'S' },
  ];
  const products = [
    { ID: 1, PRICE: '130620.50', CURRENCY_ID: 'USD', PROPERTY_76: { value: '301' }, PROPERTY_79: { value: '8' }, PROPERTY_82: { value: '1' }, PROPERTY_90: { value: '401' }, PROPERTY_84: { value: '50.50' }, PROPERTY_85: { value: '2990|' }, PROPERTY_87: { value: '2310|' }, PROPERTY_479: { value: '51' } },
    { ID: 2, PRICE: '10', CURRENCY_ID: 'USD', PROPERTY_76: { value: '302' }, PROPERTY_79: { value: '8' }, PROPERTY_82: { value: '1' }, PROPERTY_90: { value: '402' }, PROPERTY_84: { value: '13' } },
    { ID: 3, PRICE: '872670', CURRENCY_ID: 'USD', PROPERTY_76: { value: '301' }, PROPERTY_79: { value: '36' }, PROPERTY_82: { value: '388' }, PROPERTY_90: { value: '401' }, PROPERTY_84: { value: '178.09' } },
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
      else result = { result: [products[1], products[2]] };
    } else {
      throw new Error(`unexpected ${method}`);
    }
    return { ok: true, json: async () => result };
  };
  const rows = await fetchBitrixRows('https://crm.biograpi.ge/rest/1/secret/', { fetchImpl });
  assert.deepEqual(rows.map(({ floor, number, status, price, type, area, perM2 }) => ({ floor, number, status, price, type, area, perM2 })), [
    { floor: '8', number: '1', status: 'თავისუფალი', price: '130620.50', type: 'ბინა', area: '50.50', perM2: 2990 },
  ]);
  assert.equal(rows.stats.skippedType, 1);
  assert.equal(rows.stats.skippedFloor, 1);
  assert.ok(calls.every((m) => /\.(list|get)$/.test(m)), `only read calls: ${calls}`);
  assert.equal(calls.includes('crm.product.add'), false);
});

test('Bitrix REST rejects a webhook outside crm.biograpi.ge', async () => {
  await assert.rejects(fetchBitrixRows('https://example.com/rest/1/x/'), /crm\.biograpi\.ge/);
});
