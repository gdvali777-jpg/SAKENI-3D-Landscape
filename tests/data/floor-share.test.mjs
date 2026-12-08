import { test } from 'node:test';
import assert from 'node:assert/strict';
import { floorFreeShare, floorShareFill, floorBandArcs, FLOOR_BAND_GREEN, FLOOR_BAND_RED } from '../../src/floor-match.js';

const apt = (floor, status) => ({ block: 'A', floor, status });
const list = [
  apt(2, 'available'), apt(2, 'available'), apt(2, 'available'), apt(2, 'sold'), apt(2, 'reserved'), apt(2, 'queue'), apt(2, 'sold'),
  apt(3, 'sold'), apt(3, 'reserved'),
  apt(4, 'available'), apt(4, 'available'),
];

test('share counts only available apartments', () => {
  assert.deepEqual(floorFreeShare(list, 'A', 2), { free: 3, total: 7, share: 3 / 7 });
});

test('mixed floor gets a hard-stop gradient at the free share', () => {
  const r = floorShareFill(list, 'A', 2);
  assert.equal(r.fill, 'url(#fs-A-2)');
  assert.match(r.def, /offset="42.86%" stop-color="rgba\(139, 155, 70, 0.58\)"/);
  assert.match(r.def, /offset="42.86%" stop-color="rgba\(210, 42, 36, 0.58\)"/);
});

test('nothing free stays solid red, all free stays solid green', () => {
  assert.deepEqual(floorShareFill(list, 'A', 3), { fill: FLOOR_BAND_RED, def: '' });
  assert.deepEqual(floorShareFill(list, 'A', 4), { fill: FLOOR_BAND_GREEN, def: '' });
});

test('a block without inventory has no fill', () => {
  assert.equal(floorShareFill(list, 'XX', 2).fill, null);
});

test('a mixed floor splits the outline at the free share', () => {
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
  const mixed = floorBandArcs(square, 0.25);
  assert.deepEqual(mixed.green, [[0, 0], [10, 0]]);
  assert.deepEqual(mixed.red[0], [10, 0]);
  assert.deepEqual(mixed.red[mixed.red.length - 1], [0, 0]);
  assert.equal(floorBandArcs(square, 0).green, null);
  assert.equal(floorBandArcs(square, 1).red, null);
});
