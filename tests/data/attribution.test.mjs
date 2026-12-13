// First-touch rules that do not need a browser: cookie shape, TTL, and URL merge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TTL_MS, fillParams, gclidFromGclAw, isFresh, isMarketingParam, paramsFromSearch } from '../../src/attribution.js';

test('gclid is taken from a GCL._gcl_aw cookie and ignored when the cookie is not that shape', () => {
  assert.equal(gclidFromGclAw('_gcl_aw=GCL.1700000000.CLICK1'), 'CLICK1');
  assert.equal(gclidFromGclAw('_ga=1; _gcl_aw=GCL.1700000000.CjwKCAjw; _gcl_dc=1'), 'CjwKCAjw');
  assert.equal(gclidFromGclAw('_gcl_aw=' + encodeURIComponent('GCL.5.abc.def')), 'abc.def');
  assert.equal(gclidFromGclAw('_gcl_aw=GCL.1700000000.'), '');
  assert.equal(gclidFromGclAw('_gcl_aw=not-a-gclid'), '');
  assert.equal(gclidFromGclAw(''), '');
});

test('search parsing keeps only attribution keys', () => {
  const params = paramsFromSearch('?lang=en&apt=SK-24-221&utm_source=google&gclid=G1&gbraid=GB&wbraid=WB&fbclid=FB&utm_term=');
  assert.deepEqual(params, { utm_source: 'google', gclid: 'G1', gbraid: 'GB', wbraid: 'WB', fbclid: 'FB' });
  assert.equal(isMarketingParam('utm_campaign'), true);
  assert.equal(isMarketingParam('gbraid'), true);
  assert.equal(isMarketingParam('wbraid'), true);
  assert.equal(isMarketingParam('lang'), false);
  assert.equal(isMarketingParam('apt'), false);
});

test('a stored campaign fills gaps and does not replace params already on the URL', () => {
  const current = new URLSearchParams('lang=en&apt=SK-24-221&utm_source=facebook&gclid=SECOND');
  fillParams(current, {
    utm_source: 'google',
    utm_medium: 'cpc',
    gclid: 'FIRST',
    gbraid: 'GB',
    fbclid: 'FB',
  }, 'FROMCOOKIE');
  assert.equal(current.get('lang'), 'en');
  assert.equal(current.get('apt'), 'SK-24-221');
  assert.equal(current.get('utm_source'), 'facebook');
  assert.equal(current.get('gclid'), 'SECOND');
  assert.equal(current.get('utm_medium'), 'cpc');
  assert.equal(current.get('gbraid'), 'GB');
  assert.equal(current.get('fbclid'), 'FB');
});

test('cookie gclid is used only when the URL and the stored record have none', () => {
  const open = new URLSearchParams('lang=ru&apt=SK-08-001&utm_source=google');
  fillParams(open, { utm_source: 'google' }, 'COOKIECLICK');
  assert.equal(open.get('lang'), 'ru');
  assert.equal(open.get('apt'), 'SK-08-001');
  assert.equal(open.get('utm_source'), 'google');
  assert.equal(open.get('gclid'), 'COOKIECLICK');

  const named = new URLSearchParams('gclid=FROMURL');
  fillParams(named, {}, 'COOKIECLICK');
  assert.equal(named.get('gclid'), 'FROMURL');
});

test('first-touch stays fresh for 90 days and expires on that boundary', () => {
  const now = 1_700_000_000_000;
  const record = { at: now - TTL_MS + 1, params: { gclid: 'G1' } };
  assert.equal(isFresh(record, now), true);
  assert.equal(isFresh({ at: now - TTL_MS, params: { gclid: 'G1' } }, now), false);
  assert.equal(isFresh({ at: now + 1, params: { gclid: 'G1' } }, now), false);
  assert.equal(isFresh({ at: now, params: {} }, now), false);
  assert.equal(TTL_MS, 90 * 24 * 60 * 60 * 1000);
});
