import { test, expect } from '@playwright/test';
import { georgianInEnRu } from '../lib/en-ru-strings.mjs';

const GEORGIAN = /[\u10A0-\u10FF\u1C90-\u1CBF]/;

test('english and russian copy has no Georgian letters', async ({ page }) => {
  const hits = georgianInEnRu().map((hit) => `${hit.lang} ${hit.path}: ${hit.value}`);
  expect(hits, hits.join('\n')).toEqual([]);

  for (const lang of ['en', 'ru', 'he', 'ar']) {
    await page.goto(`/?view=3d&lang=${lang}`);
    await page.waitForFunction(() => window.__sakeni);
    await page.locator('#labels .poi.school .poi-name').first().waitFor({ state: 'attached' });
    const labels = await page.locator('#labels .poi-name').allTextContents();
    expect(labels.join('\n')).not.toMatch(GEORGIAN);
    await page.locator('#places-btn').click();
    await page.locator('#places-cats button[data-cat="all"]').click();
    await page.locator('#places-list-toggle').click();
    const list = await page.locator('#places-list').innerText();
    expect(list).not.toMatch(GEORGIAN);

    await page.goto(`/?view=render&lang=${lang}`);
    await page.waitForFunction(() => window.__sakeni);
    await expect(page.locator('.view-label')).not.toHaveText(GEORGIAN);
    await page.locator('#places-btn').click();
    // The place chips sit over the category row on a narrow screen, so click the control directly.
    await page.locator('#places-cats button[data-cat="all"]').evaluate((el) => el.click());
    await page.waitForFunction(() => document.querySelectorAll('#render-places .pc-name').length >= 8);
    const chips = await page.locator('#render-places .pc-name').allTextContents();
    expect(chips.join('\n')).not.toMatch(GEORGIAN);
    if (lang === 'ru') {
      expect(labels.join('\n')).toContain('Агрохаб');
      expect(chips.join('\n')).toContain('Агрохаб');
    }
  }
});
