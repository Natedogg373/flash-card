import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getBasePath, normalizeBasePath } from '../utils/basePath';

describe('normalizeBasePath', () => {
  it('defaults empty and strips trailing slashes', () => {
    assert.equal(normalizeBasePath(undefined), '');
    assert.equal(normalizeBasePath(''), '');
    assert.equal(normalizeBasePath('/'), '');
    assert.equal(normalizeBasePath('/cards'), '/cards');
    assert.equal(normalizeBasePath('/cards/'), '/cards');
    assert.equal(normalizeBasePath('cards'), '/cards');
    assert.equal(normalizeBasePath(' /cards/ '), '/cards');
  });
});

describe('getBasePath', () => {
  it('reads window.__BASE_PATH__ when injected', () => {
    const previous = globalThis.window;
    (globalThis as { window: unknown }).window = {
      __BASE_PATH__: '/cards/',
    };
    try {
      assert.equal(getBasePath(), '/cards');
    } finally {
      if (previous === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window: unknown }).window = previous;
      }
    }
  });
});

describe('portfolio link', () => {
  it('points at same-origin /', () => {
    const src = fs.readFileSync(path.join(__dirname, '../utils/portfolio.ts'), 'utf8');
    assert.match(src, /export const PORTFOLIO_URL = '\/'/);
    assert.match(src, /window\.location\.href = PORTFOLIO_URL/);
  });
});
