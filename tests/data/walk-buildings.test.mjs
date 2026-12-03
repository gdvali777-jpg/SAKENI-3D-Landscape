import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walkBuildingHits } from '../lib/walk-clear.mjs';

test('the metro walk does not cross a context building', () => {
  assert.deepEqual(walkBuildingHits(), []);
});
