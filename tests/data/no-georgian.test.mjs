import { test } from 'node:test';
import assert from 'node:assert/strict';
import { georgianInEnRu } from '../lib/en-ru-strings.mjs';

test('english and russian strings contain no Georgian letters', () => {
  const hits = georgianInEnRu();
  assert.deepEqual(hits.map((hit) => `${hit.lang} ${hit.path}: ${hit.value}`), []);
});
