'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');
const { createApp } = require('../server/index');

const WIDTHS = [320, 375, 390, 430, 1280];
const ROUTES = [
  { name: 'home', path: '/' },
  { name: 'create', path: '/create' },
  { name: 'piles', path: '/piles' },
  { name: 'progress', path: '/progress' },
];

function ensureWebExport() {
  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) {
    execSync('npm run export:web', { cwd: path.join(__dirname, '..'), stdio: 'inherit' });
  }
}

function chromeLaunchOptions() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/local/bin/google-chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const executablePath of candidates) {
    if (fs.existsSync(executablePath)) {
      return { executablePath, args: ['--no-sandbox', '--disable-dev-shm-usage'], headless: true };
    }
  }
  return { args: ['--no-sandbox', '--disable-dev-shm-usage'], headless: true };
}

async function listen(app) {
  return new Promise((resolve) => {
    app.server.listen(0, '127.0.0.1', () => {
      const { port } = app.server.address();
      resolve(`http://127.0.0.1:${port}`);
    });
  });
}

async function measure(page) {
  return page.evaluate(() => {
    const iw = window.innerWidth;
    const sw = document.documentElement.scrollWidth;
    const isClickable = (el) => {
      const role = el.getAttribute('role');
      if (role === 'button' || role === 'link' || role === 'tab') return true;
      if (el.tagName === 'A' || el.tagName === 'BUTTON') return true;
      if (el.getAttribute('data-testid')) return true;
      return false;
    };
    const hasClickableAncestor = (el) => {
      let p = el.parentElement;
      while (p) {
        if (isClickable(p)) return true;
        p = p.parentElement;
      }
      return false;
    };
    const small = [];
    for (const el of document.querySelectorAll(
      'a,button,[role="button"],[role="link"],[role="tab"],[data-testid]'
    )) {
      if (hasClickableAncestor(el)) continue;
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') continue;
      if (st.pointerEvents === 'none' || Number(st.opacity) === 0) continue;
      if (r.width < 1 || r.height < 1) continue;
      if (r.width < 43.5 || r.height < 43.5) {
        small.push({
          id:
            el.getAttribute('data-testid') ||
            el.getAttribute('aria-label') ||
            (el.innerText || '').trim().slice(0, 40),
          w: Math.round(r.width * 10) / 10,
          h: Math.round(r.height * 10) / 10,
        });
      }
    }
    return { iw, sw, small, viewport: document.querySelector('meta[name="viewport"]')?.content };
  });
}

describe('web layout under BASE_PATH=/cards', { timeout: 120000 }, () => {
  let tmp;
  let app;
  let origin;
  let browser;

  before(async () => {
    ensureWebExport();
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flash-layout-'));
    app = createApp({
      dataDir: tmp,
      distDir: path.join(__dirname, '..', 'dist'),
      seedPath: path.join(__dirname, '..', 'server', 'seed-known-words.json'),
      dictionaryPath: path.join(__dirname, '..', 'data', 'spanish_english_llm.json'),
      apiToken: undefined,
      basePath: '/cards',
    });
    origin = await listen(app);
    const { chromium } = require('playwright-core');
    browser = await chromium.launch(chromeLaunchOptions());
  });

  after(async () => {
    if (browser) await browser.close();
    if (app) await app.close();
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  });

  for (const width of WIDTHS) {
    it(`has no overflow and 44px tap targets at ${width}px`, async () => {
      const context = await browser.newContext();
      const page = await context.newPage();
      try {
      await page.setViewportSize({ width, height: width >= 1280 ? 800 : 812 });

      page.on('dialog', (dialog) => dialog.dismiss().catch(() => {}));

      for (const route of ROUTES) {
        await page.goto(`${origin}/cards${route.path}`, { waitUntil: 'networkidle', timeout: 45000 });
        await page.waitForSelector('text=← Portfolio', { timeout: 30000 });
        assert.ok(await page.getByTestId('portfolio-link').isVisible());
        assert.ok(await page.getByTestId('home-link').isVisible());
        const report = await measure(page);
        assert.ok(
          report.sw <= report.iw + 1,
          `${route.name}@${width}: scrollWidth ${report.sw} > innerWidth ${report.iw}`
        );
        assert.match(report.viewport || '', /viewport-fit=cover/);
        assert.equal(
          report.small.length,
          0,
          `${route.name}@${width}: tap targets under 44px ${JSON.stringify(report.small)}`
        );
      }

      await page.goto(`${origin}/cards/`, { waitUntil: 'networkidle', timeout: 45000 });
      await page.waitForSelector('text=Known', { timeout: 15000 });
      await page.getByText('Known', { exact: true }).click();
      const start = page.getByText('Start Studying');
      await start.scrollIntoViewIfNeeded();
      await start.click();
      await page.waitForSelector('text=/EN → ES|ES → EN/', { timeout: 15000 });
      const study = await measure(page);
      assert.ok(study.sw <= study.iw + 1, `study@${width}: overflow ${study.sw}>${study.iw}`);
      assert.equal(study.small.length, 0, `study@${width}: ${JSON.stringify(study.small)}`);
      await page.getByText('Tap to flip').click();
      await page.waitForTimeout(400);
      const flipped = await measure(page);
      assert.ok(flipped.sw <= flipped.iw + 1, `study-flipped@${width}: overflow`);
      assert.equal(flipped.small.length, 0, `study-flipped@${width}: ${JSON.stringify(flipped.small)}`);

      await page.goto(`${origin}/cards/piles`, { waitUntil: 'networkidle', timeout: 45000 });
      await page.getByText('New Pile').click();
      await page.waitForSelector('text=Create New Pile', { timeout: 10000 });
      const form = await measure(page);
      assert.ok(form.sw <= form.iw + 1, `piles-form@${width}: overflow`);
      assert.equal(form.small.length, 0, `piles-form@${width}: ${JSON.stringify(form.small)}`);

      await page.goto(`${origin}/cards/progress`, { waitUntil: 'networkidle', timeout: 45000 });
      const card = page.locator('text=after / afterward').first();
      if (await card.count()) {
        await card.click();
        await page.waitForTimeout(400);
      }
      const expanded = await measure(page);
      assert.ok(expanded.sw <= expanded.iw + 1, `progress-expanded@${width}: overflow`);
      assert.equal(expanded.small.length, 0, `progress-expanded@${width}: ${JSON.stringify(expanded.small)}`);
      } finally {
        await context.close();
      }
    });
  }
});
