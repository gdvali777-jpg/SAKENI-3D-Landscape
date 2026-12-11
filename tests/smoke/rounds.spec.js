// Sakeni smoke. Widths come from playwright.smoke.config.js: 1440, 768, 390, 360.
import { test, expect } from '@playwright/test';

const phone = (info) => info.project.name !== 'desktop';

async function openRenderBlock(page, id) {
  await page.goto('/?view=render');
  await page.locator('#block-btn').click();
  await page.locator(`#block-menu button[data-block="${id}"]`).click();
  await page.locator('#render-svg [data-floor="14"]').first().waitFor();
}

async function visibleFloorPoint(page, block, floor) {
  return page.evaluate(({ block, floor }) => {
    const el = document.querySelector(`#render-svg .floor-paint[data-block="${block}"][data-floor="${floor}"]`)
      || document.querySelector(`#render-svg [data-block="${block}"][data-floor="${floor}"]`);
    if (!el?.getScreenCTM) return { missing: true };
    const ctm = el.getScreenCTM();
    const pts = [...el.points].map((p) => new DOMPoint(p.x, p.y).matrixTransform(ctm));
    const face = {
      x: (pts[0].x + pts[1].x + pts[pts.length - 1].x + pts[pts.length - 2].x) / 4,
      y: (pts[0].y + pts[1].y + pts[pts.length - 1].y + pts[pts.length - 2].y) / 4,
    };
    const minx = Math.min(...pts.map((p) => p.x));
    const maxx = Math.max(...pts.map((p) => p.x));
    const miny = Math.min(...pts.map((p) => p.y));
    const maxy = Math.max(...pts.map((p) => p.y));
    const samples = [face];
    for (const t of [0.25, 0.4, 0.55, 0.7]) {
      for (const u of [0.35, 0.55, 0.75]) samples.push({ x: minx + (maxx - minx) * t, y: miny + (maxy - miny) * u });
    }
    for (const s of samples) {
      if (s.x < 0 || s.y < 0 || s.x > innerWidth || s.y > innerHeight) continue;
      const node = document.elementFromPoint(s.x, s.y);
      if (node?.closest?.(`[data-floor="${floor}"]`)) {
        return {
          missing: false,
          x: s.x,
          y: s.y,
          fab: !!node.closest('#call-fab'),
          list: node.id === 'render-floors',
          floor,
          id: node.id || '',
          range: document.querySelector('#app')?.classList.contains('is-render-range') || false,
        };
      }
    }
    const node = document.elementFromPoint(face.x, face.y);
    return {
      missing: false,
      x: face.x,
      y: face.y,
      fab: !!node?.closest?.('#call-fab'),
      list: node?.id === 'render-floors',
      floor: node?.closest?.('[data-floor]')?.dataset?.floor || '',
      id: node?.id || '',
      range: document.querySelector('#app')?.classList.contains('is-render-range') || false,
    };
  }, { block, floor });
}

async function clickFloor(page, floor) {
  const point = await page.locator(`#render-svg .floor-paint[data-floor="${floor}"], #render-svg .floor-band[data-floor="${floor}"]`).first().evaluate((el) => {
    const ctm = el.getScreenCTM();
    const pts = [...el.points].map((p) => new DOMPoint(p.x, p.y).matrixTransform(ctm));
    return {
      x: (pts[0].x + pts[1].x + pts[pts.length - 1].x + pts[pts.length - 2].x) / 4, // inside the first face of a sloped band
      y: (pts[0].y + pts[1].y + pts[pts.length - 1].y + pts[pts.length - 2].y) / 4,
    };
  });
  await page.mouse.click(point.x, point.y);
}

test('commit marker is present', async ({ page }) => {
  await page.goto('/?view=render');
  await expect(page.locator('meta[name="sakeni-commit"]')).toHaveAttribute('content', /.+/);
});

test('invalid quality is dropped from the address', async ({ page }) => {
  await page.goto('/?view=render&quality=%3Cimg%20src=x%20onerror=alert(1)%3E');
  await expect(page).not.toHaveURL(/quality=|onerror/i);
  await expect(page.locator('#render-img')).toHaveAttribute('src', /hero/);
});

test('maps link, places name, and block wording stay', async ({ page }) => {
  await page.goto('/?view=3d');
  const map = page.locator('#map-share a[href="https://www.google.com/maps/search/?api=1&query=41.727351,44.760325"]');
  await expect(map).toHaveAttribute('target', '_blank');
  await expect(map).toHaveAttribute('rel', /noopener/);
  await expect(page.locator('#places-btn')).toHaveText('ინფრასტრუქტურა');
  await page.locator('#places-btn').click();
  await page.locator('#places-list-toggle').click();
  const places = page.locator('#places-list');
  await expect(places).toContainText('№64 საჯარო სკოლა');
  await expect(places).toContainText('მეტრო „სამედიცინო უნივერსიტეტი“');
  await expect(places).not.toContainText('გლდან');
  await expect(places).not.toContainText('ახმეტელ');
  await expect(places).not.toContainText('შენგელიას');
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="SK"]').click();
  await expect(page.locator('#explorer')).toContainText('სართული');
  await expect(page.locator('#explorer')).not.toContainText('გაყიდვები მალე დაიწყება');
  await expect(page.locator('#crumbs')).not.toContainText('თაუერ');
});

test('the block close control stays inside the viewport', async ({ page }) => {
  await page.goto('/?view=render');
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="SK"]').click();
  const x = page.locator('.crumb-x');
  await expect(x).toBeVisible();
  const box = await x.boundingBox();
  const vp = page.viewportSize();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 0.5);
});

test('phone: the apartment close button stays clear of the header', async ({ page }, info) => {
  test.skip(!phone(info), '768 and below');
  await page.goto('/?apt=SK-24-221');
  const close = page.locator('#apt-card [data-close]');
  await expect(close).toBeVisible();
  const place = await page.evaluate(() => {
    const btn = document.querySelector('#apt-card [data-close]');
    const r = btn.getBoundingClientRect();
    const blockers = [...document.querySelectorAll('.header, #map-share, .crumbs, .header-nav')]
      .map((el) => el.getBoundingClientRect().bottom);
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const card = document.querySelector('#apt-card').getBoundingClientRect();
    return {
      w: r.width,
      h: r.height,
      below: r.top >= Math.max(...blockers) - 1,
      hit: hit?.closest?.('[data-close]') ? 'close' : (hit?.id || ''),
      inView: card.bottom <= window.innerHeight + 1 && card.top >= 0,
    };
  });
  expect(place.w).toBeGreaterThanOrEqual(44);
  expect(place.h).toBeGreaterThanOrEqual(44);
  expect(place.below).toBe(true);
  expect(place.hit).toBe('close');
  expect(place.inView).toBe(true);
  const paint = await page.locator('#apt-card').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(paint).toBe('rgb(248, 246, 238)');
  await expect(page.locator('#map-share')).toBeHidden();
  await expect(page.locator('#scene-legend')).toBeHidden();
  await close.click();
  await expect(page.locator('#apt-card')).toBeHidden();
  await expect(page.locator('#map-share')).toBeVisible();
});

test('the floor list stays available', async ({ page }) => {
  await page.goto('/?view=block&tower=A');
  const floor = page.locator('#explorer .floor-grid button[data-floor="14"]');
  await floor.scrollIntoViewIfNeeded();
  await expect(floor).toBeVisible();
});

test('the last apartment row stays inside the list', async ({ page }) => {
  await page.goto('/?view=floor&tower=SK&floor=33');
  const last = page.locator('#explorer .apt-list > *').last();
  await expect(last).toBeAttached();
  await last.scrollIntoViewIfNeeded();
  const box = await last.boundingBox();
  const ex = await page.locator('#explorer').boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(ex.y + ex.height + 2);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
});

test('desktop: a floor tap opens that floor and does not zoom', async ({ page }, info) => {
  test.skip(phone(info), 'desktop only');
  await openRenderBlock(page, 'SK');
  const before = await page.locator('#render-svg .floor-band[data-floor="10"]').evaluate((el) => el.getBoundingClientRect().height);
  expect(before).toBeGreaterThanOrEqual(23.5);
  const stage = page.locator('#render-stage');
  const transform = await stage.evaluate((el) => el.style.transform);
  const box = await stage.boundingBox();
  await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.45);
  await page.mouse.wheel(0, 240);
  expect(await stage.evaluate((el) => el.style.transform)).toBe(transform);
  await clickFloor(page, '10');
  await expect(page.locator('#floor-range')).toBeHidden();
  await expect(page.locator('#explorer .eyebrow')).toContainText('სართული 10');
});

async function scenePoint(page, block, floor) {
  await page.waitForFunction(() => window.__sakeni?.S?.floorScreenPoint, null, { timeout: 50000 });
  return page.evaluate(({ block, floor }) => window.__sakeni.S.floorScreenPoint(block, floor), { block, floor });
}
async function stableScenePoint(page, block, floor) {
  let prev = null;
  for (let i = 0; i < 10; i++) {
    const point = await scenePoint(page, block, floor);
    if (point && prev && Math.hypot(point.x - prev.x, point.y - prev.y) < 3) return point;
    prev = point;
    await page.waitForTimeout(250);
  }
  return prev;
}
async function assertOnCanvas(page, point) {
  const hit = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return { tag: el?.tagName || '', id: el?.id || '', cls: el?.className?.toString?.() || '' };
  }, point);
  expect(hit.tag, `${hit.id} ${hit.cls}`).toBe('CANVAS');
}
async function tapScene(page, point) {
  await page.evaluate(({ x, y }) => {
    const canvas = document.querySelector('#viewport canvas');
    const fire = (type) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse' }));
    fire('pointerdown');
    fire('pointerup');
  }, point);
}
async function tapFloor(page, block, floor) {
  const point = await page.evaluate(({ block, floor }) => {
    const hit = window.__sakeni.S.floorScreenPoint(block, floor);
    if (!hit) return null;
    const canvas = document.querySelector('#viewport canvas');
    const fire = (type) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: hit.x, clientY: hit.y, pointerId: 1, pointerType: 'mouse' }));
    fire('pointerdown');
    fire('pointerup');
    return hit;
  }, { block, floor });
  expect(point, `${block} floor ${floor}`).toBeTruthy();
  return point;
}

test('desktop 3d: the white elevation is gone and a floor tap opens that floor', async ({ page }, info) => {
  test.skip(phone(info), 'desktop only');
  await page.goto('/?view=3d');
  await expect(page.locator('#isometry-view')).toBeHidden();
  await expect(page.locator('#viewport canvas')).toBeVisible();
  const point = await scenePoint(page, 'SK', 10);
  await assertOnCanvas(page, point);
  await tapScene(page, point);
  await expect(page.locator('#explorer .eyebrow')).toContainText('სართული 10');
  await expect(page.locator('#scene-range')).toBeHidden();
  await page.waitForFunction(() => {
    const s = window.__sakeni.S.cutawayState();
    return s && s.id === 'SK' && s.floor === 10 && s.roof === false && s.ghost === false && s.floorsAbove === 0 && s.apts > 0 && s.overhead;
  });
  await page.locator('#crumbs button[data-go="block"]').click();
  await page.waitForFunction(() => window.__sakeni.S.cutawayState() == null);
});

test('phone render: a floor tap opens that floor list', async ({ page }, info) => {
  test.skip(!['390', '360'].includes(info.project.name), '390 and 360');
  await openRenderBlock(page, 'SK');
  await clickFloor(page, '28');
  await expect(page.locator('#explorer')).toBeVisible();
  await expect(page.locator('#explorer .eyebrow')).toContainText('სართული 28');
  await expect(page.locator('#explorer .eyebrow')).not.toContainText('სართული 29');
  const apt = page.locator('#explorer .apt-list button', { hasText: '276' });
  await expect(apt).toBeVisible();
  await apt.click();
  await expect(page.locator('#apt-card h2')).toContainText('276');
});

test('phone render: a downward swipe moves the range to lower floors', async ({ page }, info) => {
  test.skip(info.project.name !== '390', 'one phone width');
  await openRenderBlock(page, 'SK');
  await clickFloor(page, '14');
  await expect(page.locator('#floor-range')).toHaveAttribute('data-lo', '9');
  const start = await page.evaluate(() => {
    const sheet = document.querySelector('#explorer')?.getBoundingClientRect();
    const y = sheet && sheet.height > 8 ? Math.max(80, sheet.top - 36) : window.innerHeight * 0.45;
    return { x: window.innerWidth * 0.5, y };
  });
  const x = start.x;
  const y = start.y;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 160, { steps: 12 });
  await page.mouse.up();
  // From 9–18 one swipe of this length moves the window down to the lowest residential floors.
  await expect(page.locator('#floor-range')).toHaveAttribute('data-lo', '8');
  await expect(page.locator('#floor-range')).toHaveAttribute('data-hi', '17');
});

test('phone 3d: first tap frames a floor range, second tap opens that floor', async ({ page }, info) => {
  test.skip(!['390', '360'].includes(info.project.name), '390 and 360');
  await page.goto('/?view=3d');
  await page.waitForFunction(() => window.__sakeni?.S?.fitBlock, null, { timeout: 50000 });
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="SK"]').click();
  await page.waitForTimeout(1100);
  const point = await stableScenePoint(page, 'SK', 14);
  await assertOnCanvas(page, point);
  await tapFloor(page, 'SK', 14);
  const label = page.locator('#scene-range');
  await expect(label).toBeVisible();
  await expect(label).toHaveAttribute('data-lo', '9');
  await expect(label).toHaveAttribute('data-hi', '18');
  await expect(label).toContainText('სართულები 9–18');
  await expect(page.locator('#explorer')).toHaveClass(/is-collapsed/);
  await stableScenePoint(page, 'SK', 14);
  await tapFloor(page, 'SK', 14);
  await expect(page.locator('#explorer .eyebrow')).toContainText('სართული 14');
  await page.waitForFunction(() => {
    const s = window.__sakeni.S.cutawayState();
    return s && s.floor === 14 && s.roof === false && s.floorsAbove === 0 && s.apts > 0 && s.overhead;
  });
});

async function rangeFit(page, block, lo, hi) {
  return page.evaluate(({ block, lo, hi }) => {
    const points = [];
    for (let floor = lo; floor <= hi; floor++) points.push(window.__sakeni.S.floorScreenPoint(block, floor));
    const explorer = document.querySelector('#explorer')?.getBoundingClientRect();
    const header = document.querySelector('.header')?.getBoundingClientRect();
    const label = document.querySelector('#scene-range');
    const legend = document.querySelector('#scene-legend');
    const labelBox = label && !label.hidden ? label.getBoundingClientRect() : null;
    const legendBox = legend && !legend.hidden ? legend.getBoundingClientRect() : null;
    const ys = points.filter(Boolean).map((p) => p.y);
    const gaps = [];
    for (let i = 1; i < ys.length; i++) gaps.push(Math.abs(ys[i - 1] - ys[i]));
    const overlap = !!(labelBox && legendBox && labelBox.right > legendBox.left && labelBox.left < legendBox.right && labelBox.bottom > legendBox.top && labelBox.top < legendBox.bottom);
    return {
      missing: points.filter((p) => !p).length,
      abovePanel: points.every((p) => p && (!explorer || explorer.height < 8 || p.y < explorer.top - 2)),
      belowHeader: points.every((p) => p && (!header || p.y > header.bottom + 2)),
      minGap: gaps.length ? Math.min(...gaps) : 0,
      overlap,
    };
  }, { block, lo, hi });
}

test('phone 3d: floors 9–18 stay above the bottom panel', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', '768 and below');
  for (const block of ['SK']) {
    await page.goto('/?view=3d');
    await page.waitForFunction(() => window.__sakeni?.S?.fitBlock, null, { timeout: 50000 });
    await page.locator('#block-btn').click();
    await page.locator(`#block-menu button[data-block="${block}"]`).click();
    await page.waitForTimeout(1100);
    const point = await stableScenePoint(page, block, 14);
    await assertOnCanvas(page, point);
    await tapFloor(page, block, 14);
    await expect(page.locator('#scene-range')).toHaveAttribute('data-lo', '9');
    await expect.poll(async () => {
      const fit = await rangeFit(page, block, 9, 18);
      return fit.missing === 0 && fit.abovePanel && fit.belowHeader && fit.minGap >= 24 && !fit.overlap;
    }, { timeout: 8000 }).toBe(true);
    await page.evaluate((id) => window.__sakeni.S.focusFloorSpan(id, 9, 18), block);
    await expect.poll(async () => {
      const fit = await rangeFit(page, block, 9, 18);
      return fit.missing === 0 && fit.belowHeader;
    }, { timeout: 4000 }).toBe(true);
  }
});

test('available apartments show a price and sold apartments do not', async ({ page }) => {
  await page.goto('/?apt=SK-24-221');
  await expect(page.locator('#apt-card h2')).toContainText('221', { timeout: 20000 });
  await expect(page.locator('#apt-card')).toContainText('100.16');
  await expect(page.locator('#apt-card')).toContainText('274,054');
  await page.goto('/?apt=SK-08-001');
  await expect(page.locator('#apt-card h2')).toContainText('1', { timeout: 20000 });
  await expect(page.locator('#apt-card .apt-price')).toHaveCount(0);
});

// Sakeni has no drone set (nothing in Marketing, Sales & IT), so the card has no floor view.
test.skip('apartment card shows every drone direction for that floor', async ({ page }) => {
  await page.goto('/?apt=SK-24-221');
  const view = page.locator('#apt-card .floor-view');
  await expect(view).toBeVisible({ timeout: 50000 });
  await expect(view).toContainText('ამ სართულის ყველა მხარე');
  await expect(view).not.toContainText('უახლოესი კადრი');
  const imgs = view.locator('img');
  expect(await imgs.count()).toBe(2);
  await expect(imgs.first()).toHaveAttribute('loading', 'lazy');
  const check = await page.evaluate(() => window.__sakeni.droneFor('SK', 14));
  expect(check.nearest).toBe(false);
  expect(check.photos.length).toBe(2);
});

test('apartment card links the official floor and apartment PDFs', async ({ page }) => {
  await page.goto('/?apt=SK-24-221');
  const floor = page.locator('#apt-card a.plan-pdf[data-kind="floor"]');
  const unit = page.locator('#apt-card a.plan-pdf[data-kind="unit"]');
  await expect(floor).toBeVisible({ timeout: 50000 });
  await expect(floor).toHaveAttribute('href', /plans\/sales\/floor-24\.pdf/);
  await expect(unit).toHaveAttribute('href', /plans\/sales\/unit-221\.pdf/);
  await page.goto('/?apt=SK-08-001');
  await expect(page.locator('#apt-card h2')).toContainText('1', { timeout: 20000 });
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="floor"]')).toBeVisible();
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="unit"]')).toHaveAttribute('href', /plans\/sales\/unit-001\.pdf/);
  await page.goto('/?apt=SK-35-386');
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="unit"]')).toHaveAttribute('href', /plans\/sales\/unit-386\.pdf/);
});

test('apartment cards have no combined-plan PDF', async ({ page }) => {
  await page.goto('/?apt=SK-24-221');
  await expect(page.locator('#apt-card h2')).toContainText('221', { timeout: 20000 });
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="floor"]')).toBeVisible();
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="combined"]')).toHaveCount(0);
  await page.goto('/?apt=SK-08-001');
  await expect(page.locator('#apt-card h2')).toContainText('1', { timeout: 20000 });
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="combined"]')).toHaveCount(0);
});

test('apartment card shows illustrative interiors for the type', async ({ page }) => {
  await page.goto('/?apt=SK-24-221');
  const view = page.locator('#apt-card .interior-view');
  await expect(view).toBeVisible({ timeout: 50000 });
  await expect(view).toContainText('სამაგალითო');
  const imgs = view.locator('img');
  expect(await imgs.count()).toBeGreaterThan(0);
  await expect(imgs.first()).toHaveAttribute('loading', 'lazy');
  await page.goto('/?apt=SK-08-001');
  await expect(page.locator('#apt-card .interior-view')).toBeVisible();
  await expect(page.locator('#apt-card .apt-price')).toHaveCount(0);
});

test('tapping an interior photo opens the lightbox', async ({ page }, info) => {
  await page.goto('/?apt=SK-24-221');
  const shot = page.locator('#apt-card .interior-view .floor-shot').first();
  await shot.scrollIntoViewIfNeeded();
  await shot.click();
  const box = page.locator('#shot-lightbox');
  await expect(box).toBeVisible();
  await expect(box.locator('.shot-lightbox-note')).toContainText('სამაგალითო');
  const close = box.locator('.shot-lightbox-x');
  const next = box.locator('.shot-lightbox-next');
  const prev = box.locator('.shot-lightbox-prev');
  for (const button of [close, next, prev]) {
    const size = await button.boundingBox();
    expect(size.width).toBeGreaterThanOrEqual(44);
    expect(size.height).toBeGreaterThanOrEqual(44);
  }
  const first = await box.locator('img').getAttribute('src');
  await next.click();
  await expect(box.locator('img')).not.toHaveAttribute('src', first);
  const stage = box.locator('.shot-lightbox-stage');
  const bounds = await stage.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 40);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 200, { steps: 8 });
  await page.mouse.up();
  await expect(box).toBeHidden();
  await shot.scrollIntoViewIfNeeded();
  await shot.click();
  await expect(box).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  if (info.project.name === '390' || info.project.name === '360') {
    await page.goto('/?lang=en&apt=SK-24-221');
    await page.locator('#apt-card .interior-view .floor-shot').first().click();
    await expect(page.locator('#shot-lightbox .shot-lightbox-note')).toContainText('Illustrative');
    await page.keyboard.press('Escape');
    await page.goto('/?lang=ru&apt=SK-24-221');
    await page.locator('#apt-card .interior-view .floor-shot').first().click();
    await expect(page.locator('#shot-lightbox .shot-lightbox-note')).toContainText('Иллюстрация');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
  }
});

// No drone floor views for Sakeni.
test.skip('tapping a floor-view photo opens the lightbox', async ({ page }, info) => {
  await page.goto('/?apt=SK-24-221');
  await page.waitForFunction(() => window.__sakeni?.S, null, { timeout: 50000 });
  const row = page.locator('#apt-card .floor-view .floor-view-row');
  const shot = row.locator('.floor-shot').first();
  await shot.scrollIntoViewIfNeeded();
  await expect(shot).toBeVisible({ timeout: 50000 });
  const scrolled = await row.evaluate((el) => {
    const wide = el.scrollWidth - el.clientWidth;
    el.scrollLeft = el.scrollWidth;
    const left = el.scrollLeft;
    el.scrollLeft = 0;
    return { wide, left };
  });
  // Sakeni has two drone photos per floor (north, south), so the row only scrolls when it is narrower than both.
  if (scrolled.wide > 8) expect(scrolled.left).toBeGreaterThan(8);
  await shot.scrollIntoViewIfNeeded();
  const start = await shot.boundingBox();
  await page.mouse.move(start.x + 40, start.y + 40);
  await page.mouse.down();
  await page.mouse.move(start.x - 120, start.y + 42, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator('#shot-lightbox')).toBeHidden();
  const caption = (await shot.locator('span').innerText()).trim();
  await shot.click();
  const box = page.locator('#shot-lightbox');
  await expect(box).toBeVisible();
  await expect(box.locator('.shot-lightbox-note')).toHaveText(caption);
  for (const button of [box.locator('.shot-lightbox-x'), box.locator('.shot-lightbox-next'), box.locator('.shot-lightbox-prev')]) {
    const size = await button.boundingBox();
    expect(size.width).toBeGreaterThanOrEqual(44);
    expect(size.height).toBeGreaterThanOrEqual(44);
  }
  const first = await box.locator('img').getAttribute('src');
  await box.locator('.shot-lightbox-next').click();
  await expect(box.locator('img')).not.toHaveAttribute('src', first);
  await expect(box.locator('.shot-lightbox-note')).not.toHaveText(caption);
  await box.locator('.shot-lightbox-x').click();
  await expect(box).toBeHidden();
  // Sakeni apartments have a 2D/3D plan image, so the card keeps it after the lightbox closes.
  await expect(page.locator('#apt-card .plan img')).toHaveCount(1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  if (info.project.name === '390' || info.project.name === '360') {
    await page.goto('/?lang=en&apt=SK-24-221');
    const en = page.locator('#apt-card .floor-view .floor-shot').first();
    await expect(en.locator('span')).toHaveText(/North|East|South|West/, { timeout: 50000 });
    const enCaption = (await en.locator('span').innerText()).trim();
    await en.click();
    await expect(page.locator('#shot-lightbox .shot-lightbox-note')).toHaveText(enCaption);
    await page.keyboard.press('Escape');
    await page.goto('/?lang=ru&apt=SK-24-221');
    const ru = page.locator('#apt-card .floor-view .floor-shot').first();
    await expect(ru.locator('span')).toHaveText(/Север|Восток|Юг|Запад/, { timeout: 50000 });
    const ruCaption = (await ru.locator('span').innerText()).trim();
    await ru.click();
    await expect(page.locator('#shot-lightbox .shot-lightbox-note')).toHaveText(ruCaption);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
  }
});

async function pointerSwipe(page, dx, dy) {
  const bounds = await page.locator('#shot-lightbox .shot-lightbox-stage').boundingBox();
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + Math.min(90, bounds.height / 2);
  await page.evaluate(({ x, y, dx, dy }) => {
    const el = document.elementFromPoint(x, y);
    const fire = (type, cx, cy) => el.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, clientX: cx, clientY: cy, pointerId: 7, pointerType: 'touch',
    }));
    fire('pointerdown', x, y);
    fire('pointerup', x + dx, y + dy);
  }, { x, y, dx, dy });
}

test('a lightbox swipe does not swallow the next tap', async ({ page }) => {
  const check = async (url, shot) => {
    await page.goto(url);
    const thumb = page.locator(shot).first();
    await expect(thumb).toBeVisible({ timeout: 50000 });
    await thumb.click();
    const box = page.locator('#shot-lightbox');
    await expect(box).toBeVisible();
    const before = await box.locator('img').getAttribute('src');
    await pointerSwipe(page, -90, 0);
    const afterSwipe = await box.locator('img').getAttribute('src');
    expect(afterSwipe).not.toBe(before);
    await box.locator('.shot-lightbox-next').click();
    await expect(box.locator('img')).not.toHaveAttribute('src', afterSwipe);
    await pointerSwipe(page, -90, 0);
    await box.locator('.shot-lightbox-x').click();
    await expect(box).toBeHidden();
  };
  await check('/?apt=SK-24-221', '#apt-card .interior-view .floor-shot');
});

test('768 touch: a lightbox swipe does not block the next tap', async ({ page }, info) => {
  test.skip(info.project.name !== 'tablet', '768 touch');
  const client = await page.context().newCDPSession(page);
  const swipe = async () => {
    const bounds = await page.locator('#shot-lightbox .shot-lightbox-stage').boundingBox();
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height * 0.45;
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 140, y, id: 1 }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const check = async (url, shot) => {
    await page.goto(url);
    const thumb = page.locator(shot).first();
    await expect(thumb).toBeVisible({ timeout: 50000 });
    await thumb.tap();
    const box = page.locator('#shot-lightbox');
    await expect(box).toBeVisible();
    const before = await box.locator('img').getAttribute('src');
    await swipe();
    await expect(box.locator('img')).not.toHaveAttribute('src', before);
    const mid = await box.locator('img').getAttribute('src');
    await box.locator('.shot-lightbox-next').tap();
    await expect(box.locator('img')).not.toHaveAttribute('src', mid);
    await swipe();
    await box.locator('.shot-lightbox-x').tap();
    await expect(box).toBeHidden();
  };
  await check('/?apt=SK-24-221', '#apt-card .interior-view .floor-shot');
});

test('visible text and image alts do not say tower', async ({ page }) => {
  await page.goto('/?view=render');
  await page.locator('#render-img').waitFor();
  const hit = await page.evaluate(() => {
    const text = document.body.innerText || '';
    const alts = [...document.images].map((img) => img.alt || '').join('\n');
    const re = /თაუერ|tower/i;
    return { text: re.test(text), alts: re.test(alts), altSample: alts.slice(0, 180) };
  });
  expect(hit.text).toBe(false);
  expect(hit.alts).toBe(false);
  await expect(page.locator('#render-frame-label')).toHaveText('საილუსტრაციო ხედი');
  await expect(page.locator('#render-img')).toHaveAttribute('alt', 'საილუსტრაციო ხედი');
});

test('intro price line has no updated-on date', async ({ page }, info) => {
  test.skip(info.project.name !== '390', 'one phone width');
  await page.goto('/?lang=ru&view=3d');
  const avail = page.locator('#intro-avail');
  await expect(avail).toContainText('от $');
  await expect(avail).not.toContainText('по состоянию на');
  await expect(avail).not.toContainText('from');
  await expect(avail).not.toContainText('as of');
  await page.goto('/?lang=en&view=3d');
  await expect(page.locator('#intro-avail')).toContainText('from $');
  await expect(page.locator('#intro-avail')).not.toContainText('as of');
  await page.goto('/?lang=ka&view=3d');
  await expect(page.locator('#intro-avail')).toContainText('-დან');
  await expect(page.locator('#intro-avail')).not.toContainText('მდგომარეობით');
  await expect(page.locator('#intro-avail')).not.toContainText('from');
  await expect(page.locator('.intro-copy, #stat-src')).toHaveCount(0);
});

test('english and russian range labels', async ({ page }, info) => {
  test.skip(info.project.name !== '390', 'one phone width');
  await page.goto('/?lang=en&view=render');
  await expect(page.locator('#render-frame-label')).toHaveText('Illustrative view');
  await expect(page.locator('#render-img')).toHaveAttribute('alt', 'Illustrative view');
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="SK"]').click();
  await page.locator('#render-svg [data-floor="14"]').first().waitFor();
  await clickFloor(page, '14');
  await expect(page.locator('#floor-range')).toHaveText('Floors 9–18');
  await page.goto('/?lang=ru&view=render');
  await expect(page.locator('#render-frame-label')).toHaveText('Иллюстративный вид');
  await expect(page.locator('#render-img')).toHaveAttribute('alt', 'Иллюстративный вид');
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="SK"]').click();
  await page.locator('#render-svg [data-floor="14"]').first().waitFor();
  await clickFloor(page, '14');
  await expect(page.locator('#floor-range')).toHaveText('Этажи 9–18');
});

test('infrastructure sits in the bottom bar, after the project name', async ({ page }) => {
  await page.goto('/?view=3d');
  await page.locator('#viewport canvas').waitFor({ timeout: 50000 });
  const order = await page.evaluate(() => {
    const bar = document.querySelector('#layers');
    const ids = [...bar.children].map((el) => el.id || el.querySelector('button')?.id).filter(Boolean);
    const burger = document.querySelector('#layers-toggle').getBoundingClientRect();
    const name = document.querySelector('#project-panel').getBoundingClientRect();
    const infra = document.querySelector('#places-btn').getBoundingClientRect();
    const block = document.querySelector('#block-btn').getBoundingClientRect();
    return {
      ids,
      nameShown: name.width > 0 && name.height > 0,
      nameAfterBurger: name.left >= burger.right - 4 && Math.abs(name.top - burger.top) < 16,
      infraAfterName: infra.left >= name.right - 4 && Math.abs(infra.top - name.top) < 16,
      infraInBar: infra.left >= burger.right - 4 && Math.abs(infra.top - burger.top) < 16,
      blockStaysUp: block.bottom < burger.top - 8,
    };
  });
  expect(order.ids.slice(0, 3)).toEqual(['layers-toggle', 'project-panel', 'places-btn']);
  expect(order.blockStaysUp).toBe(true);
  expect(order.infraInBar).toBe(true);
  if (order.nameShown) expect(order.nameAfterBurger && order.infraAfterName).toBe(true);
  await page.locator('#places-btn').click();
  await expect(page.locator('#places-btn')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#places-panel')).toBeVisible();
});

test('render: infrastructure sits level with the phone (left on phones, in the bottom-right row on desktop)', async ({ page }) => {
  await page.goto('/?view=render');
  await page.locator('#render-img').waitFor();
  const place = await page.evaluate(() => {
    const box = (s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || el.hidden || b.width < 2) return null;
      return { x: b.x, y: b.y, r: b.right, b: b.bottom, cy: b.y + b.height / 2 };
    };
    const infra = box('#layers');
    const phone = box('#call-fab-btn');
    const tools = box('.tools');
    const spin = box('.render-spin');
    const map = box('#map-share');
    const floors = box('#render-floors');
    const panel = box('.render-panel');
    const overlaps = (a, c) => a && c && a.r > c.x + 1 && c.r > a.x + 1 && a.b > c.y + 1 && c.b > a.y + 1;
    return {
      wide: innerWidth >= 820,
      left: infra.x,
      dockOrder: (floors ? infra.r <= floors.x && floors.r <= phone.x : infra.r <= phone.x) && phone.r <= tools.x,
      clearPanel: !overlaps(infra, panel) && !overlaps(floors, panel) && !overlaps(phone, panel),
      row: Math.abs(infra.cy - phone.cy),
      clearTools: !overlaps(infra, tools),
      clearPhone: !overlaps(infra, phone),
      clearSpin: !overlaps(infra, spin),
      clearMap: !overlaps(infra, map),
    };
  });
  if (place.wide) {
    expect(place.dockOrder).toBe(true);
    expect(place.clearPanel).toBe(true);
  } else {
    expect(place.left).toBeLessThanOrEqual(24);
  }
  expect(place.row).toBeLessThanOrEqual(2);
  expect(place.clearTools).toBe(true);
  expect(place.clearPhone).toBe(true);
  expect(place.clearSpin).toBe(true);
  expect(place.clearMap).toBe(true);
  await page.locator('#places-btn').click();
  await expect(page.locator('#places-panel')).toBeVisible();
});

test('the 3D model highlights the nearest place in each default category', async ({ page }) => {
  await page.goto('/?view=3d');
  await page.waitForFunction(() => document.querySelector('#loading')?.classList.contains('done'), null, { timeout: 50000 });
  const ids = await page.locator('#labels .poi.poi-on').evaluateAll((els) => els.map((el) => el.dataset.poi).sort());
  expect(ids).toEqual(['bus-chiladze', 'metro', 'school64']);
});

test('phone: Sakeni sits beside the burger and the overview starts closed', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', '768 and below');
  await page.goto('/?view=3d');
  await page.locator('#viewport canvas').waitFor();
  const btn = page.locator('#project-panel');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveText('საკენი');
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#intro')).toBeHidden();
  const place = await page.evaluate(() => {
    const burger = document.querySelector('#layers-toggle').getBoundingClientRect();
    const panel = document.querySelector('#project-panel').getBoundingClientRect();
    const canvas = document.querySelector('#viewport canvas').getBoundingClientRect();
    const x = Math.round(canvas.left + canvas.width * 0.42);
    const y = Math.round(canvas.bottom - 120);
    const el = document.elementFromPoint(x, y);
    return {
      beside: panel.left >= burger.right - 4 && Math.abs(panel.top - burger.top) < 12,
      covered: !!el?.closest?.('#intro'),
    };
  });
  expect(place.beside).toBe(true);
  expect(place.covered).toBe(false);
  await btn.click();
  await expect(page.locator('#intro')).toBeVisible();
  await expect(page.locator('#intro h1')).toContainText('საკენი');
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  await btn.click();
  await expect(page.locator('#intro')).toBeHidden();
  await page.locator('#layers-toggle').click();
  await expect(page.locator('#layer-options')).toBeVisible();
  await expect(page.locator('#intro')).toBeHidden();
});

test('phone: the Sakeni button follows the language', async ({ page }, info) => {
  test.skip(info.project.name !== '390', 'one phone width');
  await page.goto('/?lang=en&view=3d');
  await expect(page.locator('#project-panel')).toHaveText('Sakeni');
  await page.goto('/?lang=ru&view=3d');
  await expect(page.locator('#project-panel')).toHaveText('Сакени');
});

test('the project card closes with X and reopens from the bar', async ({ page }, info) => {
  await page.goto('/?view=3d');
  if (info.project.name !== 'desktop') await page.locator('#project-panel').click();
  const card = page.locator('#intro');
  const close = page.locator('#intro-close');
  await expect(card).toBeVisible();
  await expect(close).toBeVisible();
  const size = await close.boundingBox();
  expect(size.width).toBeGreaterThanOrEqual(44);
  expect(size.height).toBeGreaterThanOrEqual(44);
  const overlap = await page.evaluate(() => {
    const x = document.querySelector('#intro-close').getBoundingClientRect();
    const intro = document.querySelector('#intro').getBoundingClientRect();
    const inside = x.left >= intro.left - 1 && x.right <= intro.right + 1 && x.top >= intro.top - 1 && x.bottom <= intro.bottom + 1;
    const hit = (sel) => {
      const el = document.querySelector(sel);
      if (!el || el.hidden) return false;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      return x.left < r.right && x.right > r.left && x.top < r.bottom && x.bottom > r.top;
    };
    return { inside, legend: hit('#scene-legend'), tools: hit('.tools'), layers: hit('.layers'), zoom: hit('#zoom-in') };
  });
  expect(overlap.inside).toBe(true);
  expect(overlap.legend).toBe(false);
  expect(overlap.tools).toBe(false);
  expect(overlap.layers).toBe(false);
  expect(overlap.zoom).toBe(false);
  const before = await page.locator('#intro-toggle').getAttribute('aria-expanded');
  await page.locator('#intro-toggle').click();
  await expect(page.locator('#intro-toggle')).not.toHaveAttribute('aria-expanded', before);
  await expect(card).toBeVisible();
  await page.locator('#intro-toggle').click();
  await expect(card).toBeVisible();
  await close.click();
  await expect(card).toBeHidden();
  const bar = page.locator('#project-panel');
  await expect(bar).toBeVisible();
  await bar.click();
  await expect(card).toBeVisible();
  await expect(close).toBeVisible();
  if (info.project.name === '390' || info.project.name === '360') {
    await page.goto('/?lang=en&view=3d');
    await page.locator('#project-panel').click();
    await expect(page.locator('#intro-close')).toHaveAttribute('aria-label', 'Close');
    await page.goto('/?lang=ru&view=3d');
    await page.locator('#project-panel').click();
    await expect(page.locator('#intro-close')).toHaveAttribute('aria-label', 'Закрыть');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
  }
});

test('desktop: the overview stays open and the bar has no Sakeni button', async ({ page }, info) => {
  test.skip(phone(info), 'desktop only');
  await page.goto('/?view=3d');
  await expect(page.locator('#project-panel')).toBeHidden();
  await expect(page.locator('#intro')).toBeVisible();
  await expect(page.locator('#intro h1')).toContainText('საკენი');
  await page.locator('#layers-toggle').click();
  await expect(page.locator('#layer-options')).toBeVisible();
});

async function expectWhatsApp(locator, text) {
  const href = await locator.getAttribute('href');
  const url = new URL(href);
  expect(url.origin + url.pathname).toBe('https://api.whatsapp.com/send');
  expect(url.searchParams.get('phone')).toBe('995577353581');
  expect(url.searchParams.get('text')).toBe(text);
  expect(text).not.toMatch(/\$|\b[AB]-\d{2}-/);
  expect(href.startsWith('tel:')).toBe(false);
}

async function openCallFab(page) {
  const links = page.locator('#call-fab-links');
  if (await links.isHidden()) await page.locator('#call-fab-btn').click();
  await expect(links).toBeVisible();
}

test('phone: the call circle sits above the caption and opens WhatsApp and the office number', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', '768 and below');
  await page.goto('/?view=render');
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="SK"]').click();
  await page.locator('#render-svg [data-block="SK"][data-floor="8"]').first().waitFor();
  await page.locator('#render-frame-label').waitFor();
  const fab = page.locator('#call-fab-btn');
  await expect(fab).toBeVisible();
  await expect(page.locator('#call-fab-links')).toBeHidden();
  const place = await page.evaluate(() => {
    const circle = document.querySelector('#call-fab-btn').getBoundingClientRect();
    const caption = document.querySelector('.render-spin').getBoundingClientRect();
    const zoom = document.querySelector('#zoom-in').getBoundingClientRect();
    const hit = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return circle.left < r.right && circle.right > r.left && circle.top < r.bottom && circle.bottom > r.top;
    };
    const floors = [...document.querySelectorAll('#render-svg [data-block="SK"][data-floor]')].filter((el) => {
      const n = Number(el.dataset.floor);
      return n >= 6 && n <= 10;
    });
    return {
      above: circle.bottom <= caption.top + 8,
      clearZoom: circle.right < zoom.left - 4 || circle.left > zoom.right + 4 || circle.bottom < zoom.top - 4,
      clearFloors: floors.every((el) => !hit(el)),
      clearList: !hit(document.querySelector('#render-floors')),
    };
  });
  expect(place.above).toBe(true);
  expect(place.clearZoom).toBe(true);
  expect(place.clearFloors).toBe(true);
  expect(place.clearList).toBe(true);
  await fab.click();
  await expect(page.locator('#call-fab-wa')).toBeVisible();
  await expectWhatsApp(page.locator('#call-fab-wa'), 'გამარჯობა, Sakeni 3D ტურიდან გწერთ. [SAKENI-3D]');
  await expect(page.locator('#call-fab-tel')).toHaveAttribute('href', 'tel:+995322500505');
  await expect(page.locator('#call-fab-tel')).toHaveText('0322 500 505');
  await expect(page.locator('#lead')).toBeHidden();
  await page.locator('#call-fab-wa').evaluate((a) => a.addEventListener('click', (e) => e.preventDefault(), { once: true }));
  await page.locator('#call-fab-wa').click();
  const events = await page.evaluate(() => (window.dataLayer || []).filter((e) => e.event === 'call_click'));
  expect(events.some((e) => e.via === 'whatsapp')).toBe(true);
});

test('render range: floors 9 and 10 are clear of the call circle', async ({ page }, info) => {
  test.skip(!['390', '360'].includes(info.project.name), '390 and 360');
  for (const block of ['SK']) {
    await openRenderBlock(page, block);
    await clickFloor(page, '8');
    await expect(page.locator('#floor-range')).toHaveAttribute('data-lo', '8');
    await expect(page.locator('#floor-range')).toHaveAttribute('data-hi', '17');
    for (const floor of ['9', '10']) {
      const hit = await visibleFloorPoint(page, block, floor);
      expect(hit.missing, `${block} floor ${floor}`).toBe(false);
      expect(hit.range, `${block} floor ${floor}`).toBe(true);
      const clear = await page.evaluate(({ x, y }) => {
        const fab = document.querySelector('#call-fab-btn')?.getBoundingClientRect();
        if (!fab || fab.width < 1) return true;
        return x < fab.left || x > fab.right || y < fab.top || y > fab.bottom;
      }, { x: hit.x, y: hit.y });
      expect(clear, `${block} floor ${floor}`).toBe(true);
    }
  }
});

test('render range: the second tap on floor 9 opens that floor', async ({ page }, info) => {
  test.skip(!['390', '360'].includes(info.project.name), '390 and 360');
  const blocks = ['SK'];
  for (const block of blocks) {
    await openRenderBlock(page, block);
    await clickFloor(page, '9');
    await expect(page.locator('#floor-range')).toHaveAttribute('data-lo', '8');
    await expect(page.locator('#floor-range')).toHaveAttribute('data-hi', '17');
    await expect(page.locator('#explorer .eyebrow')).toContainText('სართული 9');
  }
});

test('360 render: tapping Sakeni floor 8 selects that floor', async ({ page }, info) => {
  test.skip(info.project.name !== '360', '360 only');
  await openRenderBlock(page, 'SK');
  await clickFloor(page, '8');
  await expect(page.locator('#call-fab-links')).toBeHidden();
  await expect(page.locator('#floor-range')).toHaveAttribute('data-lo', '8');
  await expect(page.locator('#floor-range')).toHaveAttribute('data-hi', '17');
  await expect(page.locator('#explorer .eyebrow')).toContainText('სართული 8');
});

test('the call circle stays off open cards and panels', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', '768 and below');
  await page.goto('/?apt=SK-24-221');
  const callBtn = page.locator('#apt-card .call-btn').first();
  await expect(page.locator('#apt-card h2')).toBeVisible({ timeout: 50000 });
  await callBtn.scrollIntoViewIfNeeded();
  const card = await page.evaluate(() => {
    const call = document.querySelector('#apt-card .call-btn').getBoundingClientRect();
    const circle = document.querySelector('#call-fab-btn').getBoundingClientRect();
    const x = call.left + call.width / 2;
    const y = call.top + call.height / 2;
    const hit = document.elementFromPoint(x, y);
    return {
      covered: !!hit?.closest?.('#call-fab'),
      overlap: circle.left < call.right && circle.right > call.left && circle.top < call.bottom && circle.bottom > call.top,
      hit: hit?.closest?.('.call-btn') ? 'call-btn' : (hit?.id || hit?.className?.toString?.() || hit?.tagName || ''),
    };
  });
  expect(card.covered).toBe(false);
  expect(card.overlap).toBe(false);
  if (info.project.name === '390') expect(card.hit).toBe('call-btn');
  if (info.project.name === 'tablet') {
    await page.goto('/?view=3d');
    await page.locator('#project-panel').click();
    await expect(page.locator('#intro-about')).toBeVisible();
    await page.locator('#intro-about').scrollIntoViewIfNeeded();
    const about = await page.evaluate(() => {
      const link = document.querySelector('#intro-about').getBoundingClientRect();
      const circle = document.querySelector('#call-fab-btn').getBoundingClientRect();
      return circle.left < link.right && circle.right > link.left && circle.top < link.bottom && circle.bottom > link.top;
    });
    expect(about).toBe(false);
  }
});

test('phone 3d: floor 10 in a range is clear of the call circle', async ({ page }, info) => {
  test.skip(!['390', '360'].includes(info.project.name), '390 and 360');
  await page.goto('/?view=3d');
  await page.waitForFunction(() => window.__sakeni?.S?.fitBlock, null, { timeout: 50000 });
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="SK"]').click();
  await page.waitForTimeout(1100);
  await stableScenePoint(page, 'SK', 10);
  await tapFloor(page, 'SK', 10);
  await expect(page.locator('#scene-range')).toHaveAttribute('data-lo', '8');
  await expect(page.locator('#scene-range')).toHaveAttribute('data-hi', '17');
  await expect.poll(async () => page.evaluate(() => {
    const p = window.__sakeni.S.floorScreenPoint('SK', 10);
    if (!p) return '';
    const el = document.elementFromPoint(p.x, p.y);
    if (el?.closest?.('#call-fab')) return 'call';
    return el?.tagName || '';
  }), { timeout: 8000 }).toBe('CANVAS');
  await expect(page.locator('#call-fab-links')).toBeHidden();
});

test('phone 3d: the call circle stays clear of the bottom bar', async ({ page }, info) => {
  test.skip(!['390', '360'].includes(info.project.name), '390 and 360');
  await page.goto('/?view=3d');
  await page.locator('#viewport canvas').waitFor();
  const fab = page.locator('#call-fab-btn');
  await expect(fab).toBeVisible();
  const place = await page.evaluate(() => {
    const circle = document.querySelector('#call-fab-btn').getBoundingClientRect();
    const bar = document.querySelector('#layers').getBoundingClientRect();
    const zoom = document.querySelector('#zoom-in').getBoundingClientRect();
    return { above: circle.bottom <= bar.top + 4, left: circle.left <= bar.left + 8, clearZoom: circle.right < zoom.left - 8 };
  });
  expect(place.above).toBe(true);
  expect(place.left).toBe(true);
  expect(place.clearZoom).toBe(true);
});

test('desktop: the call circle opens the same two links and leaves the overview', async ({ page }, info) => {
  test.skip(phone(info), 'desktop only');
  await page.goto('/?view=3d');
  await expect(page.locator('#intro')).toBeVisible();
  await expect(page.locator('#call-fab-btn')).toBeVisible();
  await page.locator('#call-fab-btn').click();
  await expect(page.locator('#call-fab-tel')).toHaveAttribute('href', 'tel:+995322500505');
  await expectWhatsApp(page.locator('#call-fab-wa'), 'გამარჯობა, Sakeni 3D ტურიდან გწერთ. [SAKENI-3D]');
  await expect(page.locator('#intro')).toBeVisible();
  await expect(page.locator('#lead')).toBeHidden();
});

test('whatsapp text names the apartment and follows the language', async ({ page }) => {
  await page.goto('/?view=render&apt=SK-24-221');
  await expect(page.locator('#apt-card h2')).toBeVisible();
  const card = page.locator('#apt-card a[data-via="whatsapp"]');
  await expectWhatsApp(card, 'გამარჯობა, Sakeni 3D ტურიდან გწერთ (სართული 24, ბინა 221). [SAKENI-3D]');
  await expect(page.locator('#apt-card a[data-via="tel"]')).toHaveAttribute('href', 'tel:+995322500505');
  await page.locator('#apt-card [data-lead]').click();
  await expectWhatsApp(page.locator('#lead a[data-via="whatsapp"]'), 'გამარჯობა, Sakeni 3D ტურიდან გწერთ (სართული 24, ბინა 221). [SAKENI-3D]');
  await expect(page.locator('#lead a[data-via="tel"]')).toHaveAttribute('href', 'tel:+995322500505');
  await page.locator('#lead [data-close]').click();
  await page.locator('#render-filters-open').evaluate((el) => el.click());
  const render = page.locator('#render-filters a[data-via="whatsapp"]');
  await expect(render).toHaveCount(1);
  await expectWhatsApp(render, 'გამარჯობა, Sakeni 3D ტურიდან გწერთ (სართული 24, ბინა 221). [SAKENI-3D]');
  await page.locator('#call-fab-btn').click();
  await expectWhatsApp(page.locator('#call-fab-wa'), 'გამარჯობა, Sakeni 3D ტურიდან გწერთ. [SAKENI-3D]');

  await page.goto('/?lang=en&apt=SK-24-221');
  await expect(page.locator('#apt-card h2')).toBeVisible();
  await expectWhatsApp(page.locator('#apt-card a[data-via="whatsapp"]'), "Hello, I'm writing from the Sakeni 3D tour (floor 24, apt 221). [SAKENI-3D]");
  await page.locator('#lang').click();
  await page.locator('#lang-menu [data-lang="ka"]').click();
  await expectWhatsApp(page.locator('#apt-card a[data-via="whatsapp"]'), 'გამარჯობა, Sakeni 3D ტურიდან გწერთ (სართული 24, ბინა 221). [SAKENI-3D]');
  await expect(page.locator('#apt-card a[data-via="tel"]')).toHaveAttribute('href', 'tel:+995322500505');

  await page.goto('/?lang=ru&apt=SK-24-221');
  await expect(page.locator('#apt-card h2')).toBeVisible();
  await expectWhatsApp(page.locator('#apt-card a[data-via="whatsapp"]'), 'Здравствуйте, пишу из 3D-тура Sakeni (этаж 24, кв. 221). [SAKENI-3D]');
  await expect(page.locator('#apt-card a[data-via="tel"]')).toHaveAttribute('href', 'tel:+995322500505');
});

test('the project panel has no call button and the 360 button fills the row', async ({ page }, info) => {
  const phoneView = info.project.name !== 'desktop';
  await page.goto('/?view=3d');
  if (phoneView) await page.locator('#project-panel').click();
  await expect(page.locator('#intro-call')).toHaveCount(0);
  await expect(page.locator('#intro-tour')).toBeVisible();
  await expect(page.locator('#call-fab-btn')).toBeVisible();
  const widths = await page.evaluate(() => {
    const start = document.querySelector('#start').getBoundingClientRect().width;
    const tour = document.querySelector('#intro-tour').getBoundingClientRect().width;
    return { start, tour, text: document.querySelector('#intro').innerText };
  });
  expect(Math.abs(widths.start - widths.tour)).toBeLessThanOrEqual(1);
  expect(widths.text).not.toMatch(/დარეკვა/);
});

// No exterior film for Sakeni.
test.skip('closing the project dialog stops the exterior video', async ({ page }) => {
  await page.goto('/?view=3d');
  await page.locator('#about-open').click();
  const play = page.locator('#about .video-play');
  const video = page.locator('#about video');
  await play.scrollIntoViewIfNeeded();
  await expect(play).toBeVisible();
  const box = await play.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await play.click();
  await expect(video).toHaveJSProperty('paused', false);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect.poll(() => video.evaluate((node) => node.paused)).toBe(true);
  await expect.poll(() => video.evaluate((node) => node.currentTime)).toBe(0);
  await play.click();
  await expect(video).toHaveJSProperty('paused', false);
  await page.locator('#about [data-close]').click();
  await expect(page.locator('#about')).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.querySelector('#about video').paused)).toBe(true);
  await expect.poll(() => page.evaluate(() => document.querySelector('#about video').currentTime)).toBe(0);
});

test.skip('about dialog plays the exterior video only after a tap', async ({ page }) => {
  await page.goto('/?view=3d');
  await page.locator('#about-open').click();
  const video = page.locator('#about .exterior-video video');
  await expect(video).toBeVisible();
  await expect(page.locator('#about .exterior-video')).toContainText('ხმა ირთვება დაკვრისას');
  expect(await video.getAttribute('autoplay')).toBeNull();
  await expect(video).toHaveAttribute('poster', /video\/exterior-poster\.webp/);
  await expect(video.locator('source')).toHaveAttribute('src', /video\/exterior\.mp4/);
  await expect(video).toHaveJSProperty('paused', true);
  await page.goto('/?lang=en&view=3d');
  await page.locator('#about-open').click();
  await expect(page.locator('#about .exterior-video')).toContainText('Sound plays when you start it.');
  await page.goto('/?lang=ru&view=3d');
  await page.locator('#about-open').click();
  await expect(page.locator('#about .exterior-video')).toContainText('Звук включается при воспроизведении.');
});

test('about dialog shows the Sakeni lobby', async ({ page }) => {
  await page.goto('/?view=3d');
  await page.locator('#about-open').click();
  const view = page.locator('#about .lobby-view');
  await expect(view).toBeVisible();
  await expect(view).toContainText('საილუსტრაციო რენდერი');
  await expect(view).toContainText('ლობი');
  const imgs = view.locator('img');
  await expect(imgs).toHaveCount(13);
  await expect(imgs.first()).toHaveAttribute('loading', 'lazy');
  await expect(imgs.first()).toHaveAttribute('src', /lobby\/01\.webp/);
  await expect(view.locator('button').nth(4)).toHaveAttribute('data-lobby-shot', '4');
  await expect(view).toContainText('დერეფანი');
  await view.locator('button').first().click();
  await expect(page.locator('#shot-lightbox')).toBeVisible();
  await expect(page.locator('#shot-lightbox img')).toHaveAttribute('src', /lobby\/01\.webp/);
  await expect(page).toHaveURL(/view=3d/);
  await page.locator('.shot-lightbox-x').click();
  await expect(page.locator('#shot-lightbox')).toBeHidden();
  await page.locator('#about .gallery button').first().click();
  await expect(page.locator('#shot-lightbox img')).toHaveAttribute('src', /renders\/hero\.webp/);
  await page.locator('.shot-lightbox-x').click();
  await page.goto('/?lang=en&view=3d');
  await page.locator('#about-open').click();
  await expect(page.locator('#about .lobby-view')).toContainText('Lobby');
  await expect(page.locator('#about .lobby-view')).toContainText('Illustrative render.');
  await page.goto('/?lang=ru&view=3d');
  await page.locator('#about-open').click();
  await expect(page.locator('#about .lobby-view')).toContainText('Лобби');
});

test('about dialog shows official facts, location first, no parking', async ({ page }) => {
  await page.goto('/?view=3d');
  await page.locator('#about-open').click();
  const facts = page.locator('#about .block-facts');
  await expect(facts).toBeVisible();
  await expect(page.locator('#about .eyebrow')).toHaveText('ბიოგრაფი ლივინგ');
  await expect(facts.locator('[data-facts="SK"]')).toHaveCount(1);
  await expect(facts).toContainText('386 ბინა');
  await expect(facts).toContainText('სართულები 8–35');
  await expect(facts).toContainText('3,00 მ');
  await expect(facts).toContainText('სართულზე 13 ან 14 ბინა');
  await expect(facts).not.toContainText('პარკინგ');
  const text = await facts.innerText();
  expect(text.indexOf('მდებარეობა')).toBeLessThan(text.indexOf('სართულიანობა'));
  expect(text.indexOf('ინფრასტრუქტურა')).toBeLessThan(text.indexOf('სართულიანობა'));
  const map = facts.locator('a[href="https://www.google.com/maps/search/?api=1&query=41.727351,44.760325"]');
  await expect(map).toHaveAttribute('target', '_blank');
  await expect(map).toHaveAttribute('rel', /noopener/);
  await page.goto('/?lang=en&view=3d');
  await page.locator('#about-open').click();
  await expect(page.locator('#about .block-facts')).toContainText('386 in all');
  await expect(page.locator('#about .block-facts')).toContainText('label only');
  await expect(page.locator('#about .block-facts')).not.toContainText('Parking');
  await page.goto('/?lang=ru&view=3d');
  await page.locator('#about-open').click();
  await expect(page.locator('#about .block-facts')).toContainText('всего 386');
  await expect(page.locator('#about .block-facts')).toContainText('только подпись');
  await expect(page.locator('#about .block-facts')).not.toContainText('Парковка');
});

test('english and russian project panels have no call button', async ({ page }, info) => {
  test.skip(info.project.name !== '390', 'one phone width');
  await page.goto('/?lang=en&view=3d');
  await page.locator('#project-panel').click();
  await expect(page.locator('#intro-call')).toHaveCount(0);
  await expect(page.locator('#intro-tour')).toHaveText('360° View');
  await expect(page.locator('#intro')).not.toContainText('Call');
  await page.goto('/?lang=ru&view=3d');
  await page.locator('#project-panel').click();
  await expect(page.locator('#intro-call')).toHaveCount(0);
  await expect(page.locator('#intro-tour')).toHaveText('Вид 360°');
  await expect(page.locator('#intro')).not.toContainText('Позвонить');
});

test('a missing chunk reloads once, then explains', async ({ page }, info) => {
  await page.goto('/?view=3d&block=SK');
  await page.waitForFunction(() => window.__sakeni?.state, null, { timeout: 50000 });
  await page.evaluate(() => sessionStorage.removeItem('sakeni-chunk-reload'));
  const reloaded = page.waitForURL(/view=block/);
  await page.evaluate(() => window.dispatchEvent(new Event('vite:preloadError')));
  await reloaded;
  await expect(page).toHaveURL(/block=SK/);
  await page.waitForFunction(() => window.__sakeni?.state, null, { timeout: 50000 });
  await page.evaluate(() => {
    sessionStorage.setItem('sakeni-chunk-reload', '1');
    window.dispatchEvent(new Event('vite:preloadError'));
  });
  const note = page.locator('#chunk-error');
  await expect(note).toBeVisible();
  await expect(note).toContainText('გვერდი ვერ ჩაიტვირთა');
  await expect(page).toHaveURL(/tower=SK|block=SK/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  if (info.project.name === '390' || info.project.name === '360') {
    await page.goto('/?lang=en&view=3d');
    await page.waitForFunction(() => window.__sakeni?.state, null, { timeout: 50000 });
    await page.evaluate(() => {
      sessionStorage.setItem('sakeni-chunk-reload', '1');
      window.dispatchEvent(new Event('vite:preloadError'));
    });
    await expect(page.locator('#chunk-error')).toContainText('could not load');
    await page.goto('/?lang=ru&view=3d');
    await page.waitForFunction(() => window.__sakeni?.state, null, { timeout: 50000 });
    await page.evaluate(() => {
      sessionStorage.setItem('sakeni-chunk-reload', '1');
      window.dispatchEvent(new Event('vite:preloadError'));
    });
    await expect(page.locator('#chunk-error')).toContainText('не загрузилась');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
  }
});

test('render: floors are clear until hovered and the hover tip says how many are free', async ({ page }, info) => {
  test.skip(phone(info), 'desktop hover');
  const fs = await import('node:fs');
  const raw = JSON.parse(fs.readFileSync(new URL('../../public/data/apartments.json', import.meta.url), 'utf8'));
  const apts = Array.isArray(raw) ? raw : raw.apartments;
  const block = apts[0].block;
  const onFloor = (f) => apts.filter((a) => a.block === block && Number(a.floor) === f);
  const freeOn = (f) => onFloor(f).filter((a) => a.status === 'available').length;
  await openRenderBlock(page, block);
  const fills = await page.$$eval('#render-svg .is-neutral', (els) => [...new Set(els.map((e) => e.getAttribute('fill')))]);
  expect(fills).toEqual(['transparent']);
  await expect(page.locator('#render-svg .is-free, #render-svg .is-sold')).toHaveCount(0);
  await expect(page.locator('#floor-legend')).toBeHidden();
  const shown = await page.$$eval(`#render-svg .is-neutral[data-block="${block}"]`, (els) => [...new Set(els.map((e) => Number(e.dataset.floor)))]);
  const empty = shown.find((f) => onFloor(f).length && freeOn(f) === 0);
  for (const floor of [14, empty].filter((f) => f != null)) {
    const pt = await page.locator(`#render-svg .floor-paint.is-neutral[data-block="${block}"][data-floor="${floor}"], #render-svg .floor-band.is-neutral[data-block="${block}"][data-floor="${floor}"]`).first().evaluate((el) => {
      const ctm = el.getScreenCTM();
      const pts = [...el.points].map((p) => new DOMPoint(p.x, p.y).matrixTransform(ctm));
      return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
    });
    await page.mouse.move(pt.x, pt.y);
    await expect(page.locator('#render-tip')).toHaveText(`სართული ${floor} · ${freeOn(floor)} თავისუფალი`);
    await expect(page.locator(`#render-svg .is-hot[data-floor="${floor}"]`)).toHaveCount(1);
  }
});
