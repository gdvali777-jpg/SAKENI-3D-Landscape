import { test, expect } from '@playwright/test';
import { walkBuildingHits } from '../lib/walk-clear.mjs';

test('the metro walk does not cross a context building', () => {
  expect(walkBuildingHits()).toEqual([]);
});
