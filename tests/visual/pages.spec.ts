// The demo site as people use it: every route, the command palette, the gallery, the
// playgrounds and the streaming dashboard. charts.spec.ts holds the screenshots of the first
// nine pages; the pages added since are shot at the end of this file.
//
// The config emulates prefers-reduced-motion. That keeps every feed paused at the state its
// seeded simulation starts in, so nothing on these pages depends on the time of the run.
import { expect, test } from '@playwright/test';

import type { Page } from '@playwright/test';

/** Collects what a page complains about: console errors, warnings and uncaught exceptions. */
function complaints(page: Page): string[] {
  const found: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      found.push(message.text());
    }
  });
  page.on('pageerror', (error) => found.push(error.message));
  return found;
}

async function settle(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.locator('main h1').waitFor();
  await page.evaluate(() => document.fonts.ready);
  // Charts below the fold mount one by one while the browser is idle.
  await expect(page.locator('.site-deferred')).toHaveCount(0);
  await page.waitForLoadState('networkidle');
}

const CHARTS = [
  'line',
  'bar',
  'donut',
  'gauge',
  'sparkline',
  'radar',
  'scatter',
  'heatmap',
  'candlestick',
  'treemap',
  'sankey',
  'timeline',
];

// Relative to the baseURL (the site's /cybercore-charts/ base).
const PATHS = [
  '',
  'charts/',
  ...CHARTS.map((slug) => `charts/${slug}/`),
  'gallery/',
  'dashboard/',
  'docs/',
  'docs/features/',
  'docs/options/',
  'docs/theming/',
  'docs/accessibility/',
  'docs/performance/',
];

test('the list above is the whole site', async ({ request, baseURL }) => {
  const sitemap = await (await request.get('sitemap.xml')).text();
  const base = new URL(baseURL ?? '').pathname;
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) =>
    new URL(url ?? '').pathname.slice(base.length)
  );
  expect(listed.sort()).toEqual([...PATHS].sort());
});

// The preview server answers a page that was not built with the home page, and the app then renders
// the route all the same. GitHub Pages answers 404. So each page has to say which one it is.
test('every page is in the build', async ({ request, baseURL }) => {
  const base = new URL(baseURL ?? '').pathname;
  const served = await Promise.all(
    PATHS.map(async (path) => {
      const html = await (await request.get(path)).text();
      const canonical = /<link\s+rel="canonical"\s+href="([^"]+)"/.exec(html)?.[1];
      return canonical && new URL(canonical).pathname.slice(base.length);
    })
  );
  expect(served).toEqual(PATHS);
});

for (const width of [1440, 390]) {
  test.describe(`every page at ${width}`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const path of PATHS) {
      test(`/${path}`, async ({ page }) => {
        const found = complaints(page);
        await settle(page, path);

        await expect(page.locator('h1')).toHaveCount(1);
        expect(found).toEqual([]);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        expect(overflow).toBe(0);
      });
    }
  });
}

test.describe('command palette', () => {
  test('finds an option and lands on its row', async ({ page }) => {
    await settle(page, '');
    await page.keyboard.press('Control+k');
    const search = page.getByRole('combobox', { name: 'Search charts, options and docs' });
    await expect(search).toBeFocused();

    // Fields of nested options count too: this one is AxisConfig's.
    await search.fill('grid');
    await expect(page.getByRole('dialog').getByRole('option', { name: 'showGrid' })).toBeVisible();

    await search.fill('trend line');
    await expect(page.getByRole('dialog').getByRole('option', { selected: true })).toContainText(
      'showTrendLine'
    );
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/docs\/options#ScatterChartOptions\.showTrendLine$/);
    const row = page.locator('[id="ScatterChartOptions.showTrendLine"]');
    await expect(row).toBeFocused();
    await expect(row).toBeInViewport();
  });

  test('moves with the arrow keys, closes with Escape and gives focus back', async ({ page }) => {
    await settle(page, 'charts/');
    const button = page.getByRole('button', { name: 'Search' });
    await button.focus();
    await page.keyboard.press('Enter');

    // Not the theme select of the header, whose options have the same role.
    const options = page.getByRole('dialog').getByRole('option');
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowUp');
    await expect(options.last()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowDown');
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  // Zoomed in or on a phone the search button is inside the closed menu.
  test('opens in a narrow window, and from the menu', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await settle(page, 'charts/');
    const search = page.getByRole('combobox', { name: 'Search charts, options and docs' });
    await page.keyboard.press('Control+k');
    await expect(search).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(search).toHaveCount(0);

    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Search' }).click();
    await search.fill('radar chart');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/charts\/radar$/);
    await expect(page.getByRole('button', { name: 'Menu' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });

  test('switches the theme of the site', async ({ page }) => {
    await settle(page, 'charts/');
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: /Search charts/ }).fill('theme amber');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'amber');
  });
});

test.describe('gallery', () => {
  test('a recipe opens its code, has a link of its own, and closes', async ({ page }) => {
    await settle(page, 'gallery/');
    const opener = page.getByRole('button', { name: 'Code for Price and volume' });
    await opener.click();

    const dialog = page.getByRole('dialog', { name: 'Price and volume' });
    await expect(page).toHaveURL(/#price-history$/);
    await expect(dialog.getByRole('tabpanel')).toContainText('new CandlestickChart(');
    await dialog.getByRole('tab', { name: 'Element' }).click();
    await expect(dialog.getByRole('tabpanel')).toContainText('<cyber-chart id="chart"');

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page).not.toHaveURL(/#/);
    await expect(opener).toBeFocused();

    await page.goto('gallery/#bundle-size');
    await expect(page.getByRole('dialog', { name: 'What is in the bundle' })).toBeVisible();
  });

  test('shows one chart type at a time', async ({ page }) => {
    await settle(page, 'gallery/');
    await page.getByRole('button', { name: 'Radar', exact: true }).click();
    await expect(page.locator('.site-recipe')).toHaveCount(1);
  });
});

test.describe('playground', () => {
  test('controls and data drive the chart and its code', async ({ page }) => {
    await settle(page, 'charts/heatmap/');
    const stage = page.locator('.site-play__frame svg');
    const code = page.getByRole('tabpanel');

    await page.getByRole('button', { name: 'Correlation' }).click();
    await expect(code).toContainText("scale: 'diverging'");
    await expect(stage.locator('title').first()).toHaveText('Correlation between service metrics');

    await page.getByRole('switch', { name: 'Cell values' }).press('Space');
    await expect(code).not.toContainText('showValues');

    const data = page.getByRole('textbox', { name: 'Data', exact: true });
    await data.fill('[{ "x": "a", "y": "b" }]');
    await expect(page.getByText(/Cell 1 needs "value"/)).toBeVisible();
    await expect(code).toContainText('CPU');
    await data.fill('[{ "x": "a", "y": "b", "value": 3 }]');
    await expect(code).toContainText("{ x: 'a', y: 'b', value: 3 }");
  });

  test('the arrow keys walk through the marks of a chart', async ({ page }) => {
    await settle(page, 'charts/candlestick/');
    const marks = page.locator('.site-play__frame [data-item]');
    await marks.first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(marks.nth(1)).toBeFocused();
    await page.keyboard.press('End');
    await expect(marks.last()).toBeFocused();
  });
});

test.describe('dashboard', () => {
  const clock = '.site-mc__clock';

  test('stays paused under reduced motion until it is switched on', async ({ page }) => {
    await settle(page, 'dashboard/');
    const feed = page.getByRole('switch', { name: 'Live data' });
    await expect(feed).not.toBeChecked();
    const start = await page.locator(clock).textContent();
    await page.waitForTimeout(1500);
    await expect(page.locator(clock)).toHaveText(start ?? '');

    await feed.press('Space');
    await expect(page.locator(clock)).not.toHaveText(start ?? '');
  });

  test('stops while the tab is hidden', async ({ page }) => {
    await settle(page, 'dashboard/');
    await page.getByRole('switch', { name: 'Live data' }).press('Space');
    const setHidden = (hidden: boolean) =>
      page.evaluate((value) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);

    await setHidden(true);
    // A readout already on its way may still land.
    await page.waitForTimeout(300);
    const stopped = await page.locator(clock).textContent();
    await page.waitForTimeout(1500);
    await expect(page.locator(clock)).toHaveText(stopped ?? '');
    await setHidden(false);
    await expect(page.locator(clock)).not.toHaveText(stopped ?? '');
  });

  test('an injected fault reaches the log', async ({ page }) => {
    await settle(page, 'dashboard/');
    // One incident is still running when the page opens; the next one can start after it.
    await page.getByLabel('Samples per second').selectOption('10');
    await page.getByRole('switch', { name: 'Live data' }).press('Space');
    const log = page.locator('.site-mc__entries li').first();
    await expect(log).toContainText('passed', { timeout: 15_000 });
    await page.getByRole('button', { name: 'Inject a fault' }).click();
    await expect(log).toContainText('link degraded');
  });
});

test.describe('screenshots', () => {
  const NEW_PAGES = [
    ...['radar', 'scatter', 'heatmap', 'candlestick', 'treemap', 'sankey', 'timeline'].map(
      (slug) => ({
        name: slug,
        path: `charts/${slug}/`,
      })
    ),
    { name: 'gallery', path: 'gallery/' },
    { name: 'docs-features', path: 'docs/features/' },
    { name: 'docs-options', path: 'docs/options/' },
    { name: 'docs-theming', path: 'docs/theming/' },
    { name: 'docs-accessibility', path: 'docs/accessibility/' },
    { name: 'docs-performance', path: 'docs/performance/' },
  ];

  for (const { name, path } of NEW_PAGES) {
    test(`${name} page`, async ({ page }) => {
      await settle(page, path);
      await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
    });
  }

  test('command palette', async ({ page }) => {
    await settle(page, 'charts/');
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: /Search charts/ }).fill('grid');
    await expect(page.getByRole('dialog').getByRole('option').first()).toBeVisible();
    await expect(page).toHaveScreenshot('palette.png');
  });
});
