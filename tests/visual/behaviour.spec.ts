// What the demo site and the charts on it do, where only a browser can tell, in Chromium and in
// Safari's engine. How it looks: charts.spec.ts. Every route and the rest of the site: pages.spec.ts.
import { expect, test } from '@playwright/test';

import type { Page } from '@playwright/test';

const CHARTS = [
  { slug: 'line', mark: 'circle' },
  { slug: 'bar', mark: 'rect' },
  { slug: 'donut', mark: 'path' },
  { slug: 'radar', mark: 'path' },
  { slug: 'scatter', mark: 'path' },
  { slug: 'heatmap', mark: 'rect' },
  { slug: 'candlestick', mark: 'g' },
  { slug: 'treemap', mark: 'path' },
  { slug: 'sankey', mark: 'path' },
  { slug: 'timeline', mark: 'path' },
];

const stage = (page: Page) => page.locator('.site-play__frame');
const marks = (page: Page) => stage(page).locator('[data-item]');
const tooltip = (page: Page) => stage(page).locator('.cyber-chart-tooltip');

async function openChart(page: Page, slug: string) {
  await page.goto(`charts/${slug}/`);
  await expect(marks(page).first()).toBeAttached();
}

async function openSearch(page: Page) {
  await page.getByRole('banner').getByRole('button', { name: 'Search' }).click();
  return page.getByRole('combobox', { name: 'Search charts, options and docs' });
}

test.describe('keyboard on a chart', () => {
  for (const { slug, mark } of CHARTS) {
    test(`${slug}: one tab stop, a tooltip per mark, Escape`, async ({ page }) => {
      await openChart(page, slug);
      // By number: a chart may raise the active mark, which moves it in the document
      const at = (index: number) => stage(page).locator(`[data-item="${index}"]`);
      const last = (await marks(page).count()) - 1;
      const tabStop = stage(page).locator('[tabindex="0"]');
      await expect(tabStop).toHaveCount(1);
      await tabStop.focus();
      await expect(at(0)).toBeFocused();
      expect(await at(0).evaluate((el) => el.tagName)).toBe(mark);
      await expect(tooltip(page)).toHaveCSS('opacity', '1');

      await page.keyboard.press('End');
      await expect(at(last)).toBeFocused();
      await page.keyboard.press('Home');
      await expect(at(0)).toBeFocused();
      await page.keyboard.press('ArrowRight');
      const focused = stage(page).locator('[data-item]:focus');
      await expect(focused).not.toHaveAttribute('data-item', '0');
      // The ring is drawn by the chart, so it is the same in every browser
      await expect(focused).toHaveCSS('stroke-width', '2px');
      await expect(tooltip(page)).toHaveCSS('opacity', '1');

      await page.keyboard.press('Escape');
      await expect(tooltip(page)).toHaveCSS('opacity', '0');
      await expect(focused).toBeAttached();
      await expect(tabStop).toHaveCount(1);
    });
  }

  test('Tab closes the tooltip, unless the pointer is on its mark', async ({ page }) => {
    await openChart(page, 'bar');
    const [first, second] = [marks(page).nth(0), marks(page).nth(1)];
    const leave = () =>
      page.evaluate(() => {
        (document.activeElement as SVGElement).blur();
      });
    await first.focus();
    await second.dispatchEvent('click');
    await expect(tooltip(page)).toHaveCSS('opacity', '1');
    await leave();
    await expect(tooltip(page)).toHaveCSS('opacity', '0');

    await first.focus();
    await second.hover();
    await leave();
    await page.waitForTimeout(500); // longer than the tooltip takes to fade
    await expect(tooltip(page)).toHaveCSS('opacity', '1');
    await page.getByRole('heading', { level: 1 }).hover();
    await expect(tooltip(page)).toHaveCSS('opacity', '0');
  });

  test('focus stays on its chart while data streams in', async ({ page }) => {
    await page.goto('dashboard/');
    const chart = page.locator('.cyber-chart:has([data-item])').first();
    await chart.locator('[tabindex="0"]').focus();
    const clock = page.locator('.site-mc__clock');
    const start = (await clock.textContent()) ?? '';
    await page.getByRole('switch', { name: 'Live data' }).evaluate((feed) => {
      (feed as HTMLElement).click();
    });
    await expect(clock).not.toHaveText(start);
    await page.waitForTimeout(1500);
    await expect(chart.locator('[data-item]:focus')).toBeAttached();
    await page.keyboard.press('ArrowRight');
    await expect(chart.locator('[data-item]:focus')).toBeAttached();
  });
});

test.describe('touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  for (const slug of ['line', 'bar', 'treemap']) {
    test(`${slug}: a tap shows the tooltip, a tap beside the chart hides it`, async ({
      page,
      browserName,
    }) => {
      // Chromium moves its mouse, which a phone does not have, back to the corner after each tap.
      test.skip(browserName === 'chromium', 'the emulated mouse ends the hover');
      await openChart(page, slug);
      const mark = marks(page).nth(1);
      for (let round = 0; round < 2; round += 1) {
        await mark.tap();
        await expect(tooltip(page)).toHaveCSS('opacity', '1');
        await page.getByRole('heading', { level: 1 }).tap();
        await expect(tooltip(page)).toHaveCSS('opacity', '0');
      }
    });
  }
});

// A chart that measures its texts makes the browser lay out the finished look first. Unit tests have
// no layout, so only here can that undo the animation.
test.describe('new data plays the entry animation', () => {
  test.use({ reducedMotion: 'no-preference' });

  /** Opacity of the faintest mark */
  const faintest = (page: Page) =>
    marks(page).evaluateAll((all) =>
      Math.min(...all.map((mark) => Number(getComputedStyle(mark).opacity)))
    );
  const names = (page: Page) =>
    marks(page).evaluateAll((all) => all.map((mark) => mark.getAttribute('aria-label')));

  for (const slug of ['sankey', 'timeline']) {
    test(slug, async ({ page }) => {
      await openChart(page, slug);
      // The first animation is over, or it would pass for the one of the new data
      await expect.poll(() => faintest(page)).toBe(1);
      const before = await names(page);

      const preset = page
        .getByRole('group', { name: /presets$/ })
        .getByRole('button')
        .nth(1);
      const lowest = await preset.evaluate(async (button) => {
        const seen: number[] = [];
        (button as HTMLElement).click();
        for (const start = performance.now(); performance.now() - start < 1000;) {
          await new Promise(requestAnimationFrame);
          const drawn = document.querySelectorAll('.site-play__frame [data-item]');
          seen.push(...[...drawn].map((mark) => Number(getComputedStyle(mark).opacity)));
        }
        return Math.min(...seen);
      });
      expect(await names(page)).not.toEqual(before);
      expect(lowest).toBeLessThan(0.2);
      await expect.poll(() => faintest(page)).toBe(1);
    });
  }
});

test('charts whose code failed to load say so, and come back with one click', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/AnyChart*', (route) => route.abort());
  await page.goto('./');
  const said = page.getByText('This chart did not load.');
  await expect(said.nth(1)).toBeAttached();
  const again = page.getByRole('button', { name: 'Try again' });
  await again.first().click();
  // The network is still away
  await expect(again.first()).toBeFocused();
  await expect(said.nth(1)).toBeAttached();

  const charts = page.locator('svg.cyber-chart');
  const before = await charts.count();
  await page.unroute('**/AnyChart*');
  await again.first().click();
  await expect(said).toHaveCount(0);
  await expect.poll(() => charts.count()).toBeGreaterThan(before + 1);
  expect(errors).toEqual([]);
});

// The charts set their colours on the elements, where a rule of a stylesheet does not reach: only
// the tokens behind them change in print.
test('the points of a sparkline print dark', async ({ page }) => {
  await page.goto('charts/');
  const points = page.locator('.cyber-sparkline__point');
  await points.first().scrollIntoViewIfNeeded();
  await expect(page.locator('.cyber-sparkline__point--max').first()).toBeAttached();
  await page.emulateMedia({ media: 'print' });
  const contrasts = await points.evaluateAll((elements) =>
    elements.map((element) => {
      const [r = 0, g = 0, b = 0] = (getComputedStyle(element).fill.match(/[\d.]+/g) ?? [])
        .slice(0, 3)
        .map((value) => {
          const part = Number(value) / 255;
          return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
        });
      return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
    })
  );
  expect(contrasts.length).toBeGreaterThanOrEqual(3);
  expect(Math.min(...contrasts)).toBeGreaterThan(4.5);
});

test.describe('search', () => {
  // Safari has `isComposing` false on the Enter that takes a word from the input method, and
  // keyCode 229.
  test('an Enter that belongs to the input method opens no result', async ({ page }) => {
    await page.goto('charts/');
    const input = await openSearch(page);
    await input.fill('radar chart');
    await input.dispatchEvent('keydown', {
      key: 'Enter',
      keyCode: 229,
      bubbles: true,
      cancelable: true,
    });
    await expect(input).toBeVisible();
    expect(new URL(page.url()).pathname).toMatch(/\/charts\/$/);
  });

  test('works again after its code failed to load once', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/CommandPalette*.js', (route) => route.abort());
    await page.goto('charts/');
    const button = page.getByRole('banner').getByRole('button', { name: /search/i });
    await button.click();
    await expect(page.getByRole('banner').getByRole('status')).toContainText('did not load');
    await page.unroute('**/CommandPalette*.js');
    await button.click();
    await expect(page.getByRole('combobox', { name: /^Search charts/ })).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('a changed search starts at the top of its results', async ({ page }) => {
    await page.goto('charts/');
    const input = await openSearch(page);
    await input.fill('a');
    await page.keyboard.press('ArrowUp');
    const options = page.getByRole('dialog').getByRole('option');
    await expect(options.last()).toBeInViewport();
    await input.press('x');
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');
    await expect(options.first()).toBeInViewport({ ratio: 0.9 });
  });

  test('an option chosen a second time scrolls back to it', async ({ page }) => {
    await page.goto('docs/options/');
    const row = page.locator('[id="ScatterChartOptions.showTrendLine"]');
    for (let visit = 0; visit < 2; visit += 1) {
      await (await openSearch(page)).fill('trend line');
      await page.keyboard.press('Enter');
      await expect(row).toBeInViewport();
      await page.evaluate(() => {
        window.scrollTo(0, 0);
      });
      await expect(row).not.toBeInViewport();
    }
  });
});

test('Escape closes the mobile menu and goes back to its button', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('docs/');
  const toggle = page.getByRole('button', { name: 'Menu', exact: true });
  await toggle.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
});

test('a new page starts at its top, with the focus in its content', async ({ page }) => {
  await page.goto('docs/options/');
  await expect(page.locator('main h1')).toBeVisible();
  await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
  await page.getByRole('banner').getByRole('link', { name: 'Gallery' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Gallery' })).toBeVisible();
  await expect(page.locator('#main')).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('the arrow keys of the code tabs follow the writing direction', async ({ page }) => {
  await page.goto('charts/line/');
  const tabs = page.getByRole('tablist').first().getByRole('tab');
  await tabs.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(tabs.first()).toBeFocused();
  await page.locator('html').evaluate((root) => {
    root.setAttribute('dir', 'rtl');
  });
  await page.keyboard.press('ArrowLeft');
  await expect(tabs.nth(1)).toBeFocused();
});

for (const [width, height] of [
  [1280, 800],
  [640, 400],
  [390, 844],
] as const) {
  test(`no focused control is hidden at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const hidden: string[] = [];
    for (const path of ['', 'charts/bar/', 'gallery/', 'dashboard/', 'docs/theming/']) {
      await page.goto(path);
      await expect(page.locator('main h1')).toBeVisible();
      for (let stop = 0; stop < 45; stop += 1) {
        await page.keyboard.press('Tab');
        const covered = await page.evaluate(async () => {
          const focused = document.activeElement;
          if (!focused || focused === document.body) return null;
          // Safari scrolls to it some frames after the key press
          for (let frame = 0; frame < 30; frame += 1) {
            const box = focused.getBoundingClientRect();
            const x = Math.min(Math.max(box.x + box.width / 2, 1), innerWidth - 1);
            const y = Math.min(Math.max(box.y + box.height / 2, 1), innerHeight - 1);
            const cover = document.elementFromPoint(x, y)?.closest('header');
            if (!cover || focused.contains(cover) || cover.contains(focused)) return '';
            await new Promise(requestAnimationFrame);
          }
          return focused.outerHTML.slice(0, 90);
        });
        if (covered === null) break;
        if (covered) hidden.push(`/${path} ${covered}`);
      }
    }
    expect(hidden).toEqual([]);
  });
}
