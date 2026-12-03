import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scriptUrl = new URL('../../scripts/refresh-inventory.mjs', import.meta.url);
const dataUrl = new URL('../../public/data/apartments.json', import.meta.url);
const source = readFileSync(scriptUrl, 'utf8');

test('the refresh script is a no-op and names no catalog section', () => {
  assert.match(source, /disabled/);
  assert.doesNotMatch(source, /HISNI|SECTION_ID|BITRIX|crm\.biograpi/i);
});

test('running the refresh script does not change the apartment file', () => {
  const before = readFileSync(dataUrl);
  const run = spawnSync(process.execPath, [fileURLToPath(scriptUrl), '--from-bitrix'], { encoding: 'utf8' });
  assert.equal(run.status, 0);
  assert.match(run.stdout, /disabled/);
  assert.equal(readFileSync(dataUrl).equals(before), true);
});
