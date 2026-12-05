// Sakeni. Every green floor lists at least one available apartment; other floors list none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freeOnFloor, floorIsGreen, floorBandFill, FLOOR_BAND_GREEN, FLOOR_BAND_RED, listedOnFloor } from '../../src/floor-match.js';

const doc = JSON.parse(readFileSync(new URL('../../public/data/apartments.json', import.meta.url), 'utf8'));
const FREE = new Set(['available']);

const RANGE = { SK: [8, 35] };
const MOKVI_FLOORS = [9, 10, 11, 15, 20, 25];

test('one tower, 386 apartments: 14 a floor on 8–35, 13 where plans 1 and 2 are Mokvi', () => {
  assert.deepEqual(doc.blocks.map((b) => b.id), ['SK']);
  assert.equal(doc.apartments.length, 386);
  assert.deepEqual(doc.meta.residential_floors, [8, 35]);
  for (let floor = 1; floor <= 37; floor++) {
    const onFloor = doc.apartments.filter((a) => a.block === 'SK' && a.floor === floor);
    const want = floor < 8 || floor > 35 ? 0 : MOKVI_FLOORS.includes(floor) ? 13 : 14;
    assert.equal(onFloor.length, want, `floor ${floor}`);
  }
  const numbers = doc.apartments.map((a) => Number(a.number)).sort((a, b) => a - b);
  assert.deepEqual(numbers, Array.from({ length: 386 }, (_, i) => i + 1));
});

test('no parking in the data', () => {
  const text = JSON.stringify(doc);
  for (const key of ['პარკინგი', 'parking"', '"P ']) assert.ok(!text.includes(key), key);
});

test('no client names, product ids or deal ids in the data', () => {
  const text = JSON.stringify(doc);
  for (const key of ['client', 'კლიენტი', 'product_id', 'deal_id', 'crm']) assert.ok(!text.includes(`"${key}`), key);
});

test('prices are stored only for available apartments', () => {
  for (const a of doc.apartments) {
    if (a.status === 'available') {
      assert.ok(a.price_usd > 0, a.id);
      assert.ok(a.price_per_m2_usd > 0, a.id);
    } else {
      assert.equal(a.price_usd, undefined, a.id);
      assert.equal(a.price_per_m2_usd, undefined, a.id);
    }
  }
  const counts = {};
  for (const a of doc.apartments) counts[a.status] = (counts[a.status] || 0) + 1;
  // The scheduled catalog refresh changes this mix. The invariant is the whole tower,
  // known statuses only, and a price on every available apartment and nowhere else.
  const known = ['available', 'reserved', 'sold', 'queue', 'nfs'];
  for (const status of Object.keys(counts)) assert.ok(known.includes(status), status);
  assert.equal(Object.values(counts).reduce((sum, n) => sum + n, 0), doc.apartments.length);
  assert.equal(counts.available, doc.apartments.filter((a) => a.price_usd != null).length);
});

test('green floors and the free list are the same predicate', () => {
  let green = 0;
  let freeApts = 0;
  for (const [id, [lo, hi]] of Object.entries(RANGE)) {
    for (let floor = lo; floor <= hi; floor++) {
      const free = freeOnFloor(doc.apartments, id, floor);
      const isGreen = floorIsGreen(doc.apartments, id, floor);
      const listed = listedOnFloor(doc.apartments, id, floor, FREE);
      assert.equal(isGreen, free.length > 0, `${id} floor ${floor}`);
      assert.equal(floorBandFill(doc.apartments, id, floor), isGreen ? FLOOR_BAND_GREEN : FLOOR_BAND_RED);
      assert.equal(listed.length, free.length);
      if (isGreen) { green += 1; freeApts += listed.length; }
    }
  }
  assert.equal(freeApts, doc.apartments.filter((a) => a.status === 'available').length);
});
