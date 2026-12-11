// The catalogue keeps five statuses; the site shows three. "Not for sale" counts as sold and
// "reservation queue" as reserved, in the filter, the legend and every count.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('the adapter folds "not for sale" into sold and the queue into reserved', () => {
  const src = read('src/data/adapter.js');
  assert.match(src, /STATUS_FOLD = \{ nfs: 'sold', queue: 'reserved' \}/);
  // Both the file rows and the live Bitrix rows go through the fold.
  assert.match(src, /a\.status = foldStatus\(a\.status\); a\.type = types\.get/);
  assert.match(src, /a\.status = foldStatus\(r\.status\);/);
});

test('the filters offer three statuses, never the folded two', () => {
  for (const file of ['src/main.js', 'src/render-view.js']) {
    let src;
    try { src = read(file); } catch { continue; }
    const list = src.match(/const (?:STATUSES|sts) = \[[^\]]*\]/);
    assert.ok(list, `${file} has a status list`);
    assert.equal(list[0].includes('queue'), false, `${file} offers no queue chip`);
    assert.equal(list[0].includes('nfs'), false, `${file} offers no not-for-sale chip`);
    for (const s of ['available', 'reserved', 'sold']) assert.ok(list[0].includes(s), `${file} offers ${s}`);
  }
});
