// Language menu: KA / EN / RU from the header chip, and Russian browsers land on Russian.
import { test, expect } from '@playwright/test';

async function open(page, query = 'view=3d') {
  await page.route(/googletagmanager|bitrix24|b24-/, (r) => r.abort());
  await page.goto(`/?${query}`);
  await page.waitForFunction(() => document.querySelector('#loading')?.classList.contains('done'), null, { timeout: 60_000 });
}

test('the language chip opens a menu with Georgian, English and Russian', async ({ page }) => {
  await open(page);
  await expect(page.locator('#lang')).toHaveText('KA');
  await page.locator('#lang').click();
  const menu = page.locator('#lang-menu');
  await expect(menu).toBeVisible();
  await expect(menu.locator('button')).toHaveText(['ქართული', 'English', 'Русский', 'עברית', 'العربية']);
  const box = await menu.boundingBox();
  const vp = page.viewportSize();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  await menu.locator('[data-lang="ru"]').click();
  await expect(menu).toBeHidden();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('#lang')).toHaveText('RU');
  await expect(page.locator('#start')).toHaveText('Выбрать квартиру');
  await page.locator('#lang').click();
  await menu.locator('[data-lang="en"]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#start')).toHaveText('Find an apartment');
  await page.locator('#lang').click();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test.describe('a browser set to Russian', () => {
  test.use({ locale: 'ru-RU' });
  test('opens in Russian, and a saved choice wins after that', async ({ page }) => {
    await open(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.locator('#start')).toHaveText('Выбрать квартиру');
    await page.locator('#lang').click();
    await page.locator('#lang-menu [data-lang="ka"]').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ka');
    await open(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ka');
  });
  test('the render view opens in Russian too', async ({ page }) => {
    await page.route(/googletagmanager|bitrix24|b24-/, (r) => r.abort());
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.locator('[data-i18n="explore"]').first()).toHaveText('Выбрать квартиру');
  });
});

test('Hebrew and Arabic read right to left', async ({ page }) => {
  await open(page, 'view=3d&lang=he');
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('#lang')).toHaveText('HE');
  await expect(page.locator('#start')).toHaveText('מצאו דירה');
  await page.locator('#lang').click();
  await page.locator('#lang-menu [data-lang="ar"]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('#start')).toHaveText('ابحث عن شقة');
  await page.locator('#lang').click();
  await page.locator('#lang-menu [data-lang="ka"]').click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});

test.describe('a browser set to Hebrew', () => {
  test.use({ locale: 'he-IL' });
  test('opens in Hebrew', async ({ page }) => {
    await open(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'he');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  });
});

test.describe('a browser set to Arabic', () => {
  test.use({ locale: 'ar' });
  test('opens in Arabic', async ({ page }) => {
    await open(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('#start')).toHaveText('ابحث عن شقة');
  });
});
