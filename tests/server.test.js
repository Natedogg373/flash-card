'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../server/index');

const seedPath = path.join(__dirname, '..', 'server', 'seed-known-words.json');
const dictionaryPath = path.join(__dirname, '..', 'data', 'spanish_english_llm.json');

function makeDist(dir, { placeholder = false } = {}) {
  fs.mkdirSync(path.join(dir, '_expo', 'static', 'js', 'web'), { recursive: true });
  const prefix = placeholder ? '/__FLASH_BASE__' : '';
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    `<!doctype html><html><head>
      <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
      <link rel="icon" href="${prefix}/favicon.ico">
      <script src="${prefix}/_expo/static/js/web/entry.js"></script>
    </head><body>Spanish Flash Cards</body></html>`
  );
  fs.writeFileSync(
    path.join(dir, '_expo', 'static', 'js', 'web', 'entry.js'),
    `window.EXPO_BASE_URL=${JSON.stringify(placeholder ? '/__FLASH_BASE__' : '')};`
  );
  fs.writeFileSync(path.join(dir, 'favicon.ico'), 'ico');
  fs.writeFileSync(
    path.join(dir, 'manifest.json'),
    JSON.stringify({
      name: 'Spanish Flashcard',
      start_url: placeholder ? '/__FLASH_BASE__/' : '/',
      scope: '/',
    })
  );
}

async function listen(app) {
  return new Promise((resolve) => {
    app.server.listen(0, '127.0.0.1', () => {
      const { port } = app.server.address();
      resolve(`http://127.0.0.1:${port}`);
    });
  });
}

describe('flashcard API server', () => {
  let tmp;
  let app;
  let base;

  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flash-card-'));
    const distDir = path.join(tmp, 'dist');
    makeDist(distDir);
    app = createApp({
      dataDir: tmp,
      distDir,
      seedPath,
      dictionaryPath,
      apiToken: undefined,
    });
    base = await listen(app);
  });

  after(async () => {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('GET /health returns 200 with card and pile counts', async () => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.cards, 59);
    assert.ok(body.piles >= 1);
  });

  it('idempotently seeds 59 known words into the Known pile', async () => {
    const state = await (await fetch(`${base}/api/state`)).json();
    const known = state.piles.find((p) => p.name === 'Known');
    assert.ok(known);
    const seeded = state.flashcards.filter(
      (c) => c.pileId === known.id && c.markedKnown && c.source === 'seed'
    );
    assert.equal(seeded.length, 59);

    const seedResult = app.db
      ? require('../server/db').seedKnownWords(app.db, seedPath)
      : { inserted: 0 };
    assert.equal(seedResult.inserted, 0);

    const again = await (await fetch(`${base}/api/state`)).json();
    assert.equal(again.flashcards.length, state.flashcards.length);
    const tener = again.flashcards.find((c) => c.spanishWord.toLowerCase() === 'tener');
    assert.equal(tener.englishWord, 'to have');
    assert.equal(tener.markedKnown, true);
  });

  it('POST /api/cards/upsert reverse-looks-up ES→EN and deduplicates', async () => {
    const first = await fetch(`${base}/api/cards/upsert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ es: 'hola' }),
    });
    assert.equal(first.status, 200);
    const created = await first.json();
    assert.ok(created.card);
    assert.equal(created.card.spanishWord.toLowerCase(), 'hola');
    assert.ok(created.card.englishWord);
    assert.equal(created.pile.name, 'From Homework');

    const duplicate = await fetch(`${base}/api/cards/upsert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ es: 'HOLA', en: created.card.englishWord }),
    });
    const dupBody = await duplicate.json();
    assert.equal(dupBody.card.id, created.card.id);

    const state = await (await fetch(`${base}/api/state`)).json();
    const holas = state.flashcards.filter(
      (c) => c.spanishWord.toLowerCase() === 'hola'
    );
    assert.equal(holas.length, 1);
  });

  it('POST /api/cards/bulk-upsert flushes a homework queue', async () => {
    const res = await fetch(`${base}/api/cards/bulk-upsert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cards: [
          { es: 'gato', en: 'cat', pileName: 'From Homework' },
          { es: 'perro', en: 'dog', source: 'homework' },
        ],
      }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.upserted, 2);
    assert.equal(body.cards.length, 2);
  });

  it('POST /api/cards/:id/attempt records SRS schedule', async () => {
    const upserted = await (
      await fetch(`${base}/api/cards/upsert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ es: 'casa', en: 'house' }),
      })
    ).json();
    const id = upserted.card.id;

    const correct = await fetch(`${base}/api/cards/${id}/attempt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: true, direction: 'en-to-es' }),
    });
    const afterCorrect = await correct.json();
    assert.equal(afterCorrect.intervalDays, 1);
    assert.ok(afterCorrect.nextReviewAt);
    assert.equal(afterCorrect.attempts.at(-1).success, true);

    const again = await (
      await fetch(`${base}/api/cards/${id}/attempt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ success: true, direction: 'en-to-es' }),
      })
    ).json();
    assert.equal(again.intervalDays, 3);

    const wrong = await (
      await fetch(`${base}/api/cards/${id}/attempt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ success: false, direction: 'es-to-en' }),
      })
    ).json();
    assert.equal(wrong.intervalDays, 1);
    assert.equal(wrong.attempts.filter((a) => a.direction === 'es-to-en').length, 1);
  });

  it('sets CORS headers for null origin and nates-portfolio', async () => {
    const nullRes = await fetch(`${base}/api/state`, {
      headers: { Origin: 'null' },
    });
    assert.equal(nullRes.headers.get('access-control-allow-origin'), 'null');
    assert.ok(
      (nullRes.headers.get('access-control-allow-headers') || '')
        .toLowerCase()
        .includes('x-api-token')
    );

    const portfolio = await fetch(`${base}/api/state`, {
      headers: { Origin: 'https://nates-portfolio.pages.dev' },
    });
    assert.equal(
      portfolio.headers.get('access-control-allow-origin'),
      'https://nates-portfolio.pages.dev'
    );

    const preflight = await fetch(`${base}/api/cards/upsert`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://nates-portfolio.pages.dev',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type,x-api-token',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(
      preflight.headers.get('access-control-allow-origin'),
      'https://nates-portfolio.pages.dev'
    );
  });

  it('serves the web bundle at /', async () => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /Spanish Flash Cards/);
    assert.match(html, /window\.__BASE_PATH__=""/);
    assert.equal(res.headers.get('set-cookie'), null);
  });

  it('does not set cookies', async () => {
    const health = await fetch(`${base}/health`);
    const api = await fetch(`${base}/api/state`);
    assert.equal(health.headers.get('set-cookie'), null);
    assert.equal(api.headers.get('set-cookie'), null);
  });

  it('requires a token on /api/* when FLASHCARD_API_TOKEN is set, but /health stays public', async () => {
    const tokenTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flash-card-auth-'));
    const distDir = path.join(tokenTmp, 'dist');
    makeDist(distDir);
    const authed = createApp({
      dataDir: tokenTmp,
      distDir,
      seedPath,
      dictionaryPath,
      apiToken: 'secret-token',
    });
    const authedBase = await listen(authed);
    try {
      const health = await fetch(`${authedBase}/health`);
      assert.equal(health.status, 200);

      const denied = await fetch(`${authedBase}/api/state`);
      assert.equal(denied.status, 401);

      const allowed = await fetch(`${authedBase}/api/state`, {
        headers: { Authorization: 'Bearer secret-token' },
      });
      assert.equal(allowed.status, 200);

      const allowedHeader = await fetch(`${authedBase}/api/state`, {
        headers: { 'X-API-Token': 'secret-token' },
      });
      assert.equal(allowedHeader.status, 200);
    } finally {
      await authed.close();
      fs.rmSync(tokenTmp, { recursive: true, force: true });
    }
  });
});

describe('flashcard API server under BASE_PATH=/cards', () => {
  let tmp;
  let app;
  let base;

  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flash-card-prefix-'));
    const distDir = path.join(tmp, 'dist');
    makeDist(distDir, { placeholder: true });
    app = createApp({
      dataDir: tmp,
      distDir,
      seedPath,
      dictionaryPath,
      apiToken: undefined,
      basePath: '/cards/',
    });
    assert.equal(app.basePath, '/cards');
    base = await listen(app);
  });

  after(async () => {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('GET /health at root still works for the container healthcheck', async () => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.cards, 59);
  });

  it('GET /cards/health is served under the prefix', async () => {
    const res = await fetch(`${base}/cards/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.cards, 59);
  });

  it('serves the API under the prefix', async () => {
    const res = await fetch(`${base}/cards/api/state`);
    assert.equal(res.status, 200);
    const state = await res.json();
    assert.ok(Array.isArray(state.flashcards));
    assert.equal(state.flashcards.length, 59);

    const upsert = await fetch(`${base}/cards/api/cards/upsert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ es: 'mesa', en: 'table' }),
    });
    assert.equal(upsert.status, 200);
    const created = await upsert.json();
    assert.equal(created.card.spanishWord.toLowerCase(), 'mesa');
  });

  it('keeps CORS working on prefixed /api/*', async () => {
    const nullRes = await fetch(`${base}/cards/api/state`, {
      headers: { Origin: 'null' },
    });
    assert.equal(nullRes.headers.get('access-control-allow-origin'), 'null');

    const sameOrigin = await fetch(`${base}/cards/api/state`, {
      headers: { Origin: 'http://127.0.0.1:3004' },
    });
    assert.equal(sameOrigin.headers.get('access-control-allow-origin'), 'http://127.0.0.1:3004');

    const portfolio = await fetch(`${base}/cards/api/state`, {
      headers: { Origin: 'https://nates-portfolio.pages.dev' },
    });
    assert.equal(
      portfolio.headers.get('access-control-allow-origin'),
      'https://nates-portfolio.pages.dev'
    );
  });

  it('injects BASE_PATH into index.html and rewrites asset URLs', async () => {
    const res = await fetch(`${base}/cards/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /Spanish Flash Cards/);
    assert.match(html, /window\.__BASE_PATH__="\/cards"/);
    assert.match(html, /<base href="\/cards\/">/);
    assert.match(html, /src="\/cards\/_expo\/static\/js\/web\/entry\.js"/);
    assert.match(html, /viewport-fit=cover/);
    assert.match(html, /id="flash-layout"/);
    assert.match(html, /safe-area-inset-top/);
    assert.doesNotMatch(html, /__FLASH_BASE__/);
    assert.doesNotMatch(html, /src="\/_expo\//);
  });

  it('rewrites JS bundle placeholder and serves assets under the prefix', async () => {
    const res = await fetch(`${base}/cards/_expo/static/js/web/entry.js`);
    assert.equal(res.status, 200);
    const js = await res.text();
    assert.match(js, /window\.EXPO_BASE_URL="\/cards"/);
    assert.doesNotMatch(js, /__FLASH_BASE__/);
  });

  it('rewrites the web manifest scope and start_url away from /', async () => {
    const res = await fetch(`${base}/cards/manifest.json`);
    assert.equal(res.status, 200);
    const manifest = await res.json();
    assert.equal(manifest.scope, '/cards/');
    assert.equal(manifest.start_url, '/cards/');
  });

  it('SPA-fallbacks nested routes under the prefix', async () => {
    const res = await fetch(`${base}/cards/progress`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /Spanish Flash Cards/);
    assert.match(html, /window\.__BASE_PATH__="\/cards"/);
  });

  it('does not serve the app at / when prefixed', async () => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 404);
  });

  it('redirects /cards to /cards/ using X-Forwarded proto and host', async () => {
    const res = await fetch(`${base}/cards`, {
      redirect: 'manual',
      headers: {
        'X-Forwarded-Proto': 'https',
        'X-Forwarded-Host': 'projectserver.tail6f8e33.ts.net',
        'X-Forwarded-Prefix': '/cards',
      },
    });
    assert.equal(res.status, 308);
    assert.equal(res.headers.get('location'), 'https://projectserver.tail6f8e33.ts.net/cards/');
    assert.notEqual(res.headers.get('location'), '/');
  });

  it('uses a prefixed relative Location when forwarded headers are absent', async () => {
    const res = await fetch(`${base}/cards`, { redirect: 'manual' });
    assert.equal(res.status, 308);
    assert.equal(res.headers.get('location'), '/cards/');
  });
});
