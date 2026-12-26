'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../server/index');

const seedPath = path.join(__dirname, '..', 'server', 'seed-known-words.json');
const dictionaryPath = path.join(__dirname, '..', 'data', 'spanish_english_llm.json');

function makeDist(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    '<!doctype html><html><body>Spanish Flash Cards</body></html>'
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
