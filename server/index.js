'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const dbLayer = require('./db');
const { loadDictionary } = require('./dictionary');
const {
  normalizeBasePath,
  stripBasePath,
  redirectLocation,
  shouldRewriteText,
  isServiceWorkerFile,
  transformTextAsset,
} = require('./basePath');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

function applyCors(req, res) {
  const origin = req.headers.origin;
  // Echo Origin (including the string "null" from file:// pages) so browsers accept it.
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Token');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (origin && origin !== 'null') {
    res.setHeader('Vary', 'Origin');
  }
}

function isAuthorized(req, apiToken) {
  if (!apiToken) return true;
  const headerAuth = req.headers.authorization || '';
  const bearer = headerAuth.startsWith('Bearer ') ? headerAuth.slice(7) : '';
  const xToken = req.headers['x-api-token'];
  return bearer === apiToken || xToken === apiToken;
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(payload);
}

function sendHealth(res, db) {
  const { cards, piles } = dbLayer.counts(db);
  sendJson(res, 200, { ok: true, cards, piles });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        error.status = 400;
        error.message = 'Invalid JSON body';
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function safeJoin(root, requestPath) {
  const decoded = decodeURIComponent(requestPath.split('?')[0]);
  const cleaned = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const full = path.join(root, cleaned);
  if (!full.startsWith(path.resolve(root))) return null;
  return full;
}

function sendTransformed(res, target, basePath) {
  const ext = path.extname(target).toLowerCase();
  const raw = fs.readFileSync(target);
  const body = shouldRewriteText(ext)
    ? transformTextAsset(target, ext, raw.toString('utf8'), basePath)
    : raw;
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.end(body);
}

function serveStatic(distDir, urlPath, req, res, basePath) {
  if (!distDir || !fs.existsSync(distDir)) {
    sendJson(res, 404, { error: 'Web bundle not found. Run expo export --platform web.' });
    return;
  }

  const pathname = urlPath.split('?')[0] === '/' ? '/index.html' : urlPath.split('?')[0];
  let filePath = safeJoin(distDir, pathname);

  const sendIndex = () => {
    const indexPath = path.join(distDir, 'index.html');
    if (fs.existsSync(indexPath)) {
      sendTransformed(res, indexPath, basePath);
      return true;
    }
    return false;
  };

  if (filePath && isServiceWorkerFile(filePath)) {
    sendJson(res, 404, { error: 'Not found' });
    return;
  }

  if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    sendTransformed(res, filePath, basePath);
    return;
  }

  const ext = path.extname(pathname).toLowerCase();
  if (ext && MIME[ext] && ext !== '.html') {
    sendJson(res, 404, { error: 'Not found' });
    return;
  }

  if (sendIndex()) return;

  sendJson(res, 404, { error: 'Not found' });
}

async function handleApi(pathname, req, res, { db, dictionary, apiToken }) {
  if (!isAuthorized(req, apiToken)) {
    sendJson(res, 401, { error: 'Unauthorized' });
    return;
  }

  if (pathname === '/api/state' && req.method === 'GET') {
    sendJson(res, 200, dbLayer.getState(db));
    return;
  }

  if (pathname === '/api/piles' && req.method === 'POST') {
    const body = await readBody(req);
    const pile = dbLayer.upsertPile(db, body);
    sendJson(res, 200, pile);
    return;
  }

  const pileDelete = pathname.match(/^\/api\/piles\/([^/]+)$/);
  if (pileDelete && req.method === 'DELETE') {
    sendJson(res, 200, dbLayer.deletePile(db, decodeURIComponent(pileDelete[1])));
    return;
  }

  if (pathname === '/api/cards/upsert' && req.method === 'POST') {
    const body = await readBody(req);
    const result = dbLayer.upsertCard(db, body, dictionary);
    sendJson(res, 200, result);
    return;
  }

  if (pathname === '/api/cards/bulk-upsert' && req.method === 'POST') {
    const body = await readBody(req);
    const cardsIn = Array.isArray(body.cards) ? body.cards : [];
    const cards = [];
    for (const item of cardsIn) {
      const result = dbLayer.upsertCard(db, item, dictionary);
      cards.push(result.card);
    }
    sendJson(res, 200, { upserted: cards.length, cards });
    return;
  }

  const attemptMatch = pathname.match(/^\/api\/cards\/([^/]+)\/attempt$/);
  if (attemptMatch && req.method === 'POST') {
    const body = await readBody(req);
    const card = dbLayer.recordAttempt(db, decodeURIComponent(attemptMatch[1]), body);
    sendJson(res, 200, card);
    return;
  }

  const cardMatch = pathname.match(/^\/api\/cards\/([^/]+)$/);
  if (cardMatch && req.method === 'PATCH') {
    const body = await readBody(req);
    const card = dbLayer.patchCard(db, decodeURIComponent(cardMatch[1]), body);
    sendJson(res, 200, card);
    return;
  }
  if (cardMatch && req.method === 'DELETE') {
    sendJson(res, 200, dbLayer.deleteCard(db, decodeURIComponent(cardMatch[1])));
    return;
  }

  sendJson(res, 404, { error: 'Unknown API route' });
}

function createApp(options = {}) {
  const dataDir = options.dataDir;
  const distDir = options.distDir || path.join(__dirname, '..', 'dist');
  const seedPath = options.seedPath || path.join(__dirname, 'seed-known-words.json');
  const dictionaryPath = options.dictionaryPath;
  const apiToken =
    options.apiToken !== undefined ? options.apiToken : process.env.FLASHCARD_API_TOKEN;
  const basePath = normalizeBasePath(
    options.basePath !== undefined ? options.basePath : process.env.BASE_PATH
  );

  const { db, dbPath, dataDir: resolvedDataDir } = dbLayer.openDatabase(dataDir);
  const dictionary = loadDictionary(dictionaryPath);
  const seedResult = dbLayer.seedKnownWords(db, seedPath);

  const server = http.createServer(async (req, res) => {
    try {
      applyCors(req, res);

      if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        res.end();
        return;
      }

      const url = new URL(req.url, 'http://localhost');
      const pathname = url.pathname;

      // Coolify / Docker HEALTHCHECK always hits GET /health at the container root.
      if (pathname === '/health' && req.method === 'GET') {
        sendHealth(res, db);
        return;
      }

      const { inBase, rest, isExactBase } = stripBasePath(pathname, basePath);

      if (basePath && isExactBase && (req.method === 'GET' || req.method === 'HEAD')) {
        const location = redirectLocation(req, `${basePath}/${url.search}`);
        res.statusCode = 308;
        res.setHeader('Location', location);
        res.end();
        return;
      }

      if (!inBase) {
        sendJson(res, 404, { error: 'Not found' });
        return;
      }

      if (rest === '/health' && req.method === 'GET') {
        sendHealth(res, db);
        return;
      }

      if (rest.startsWith('/api/')) {
        await handleApi(rest, req, res, { db, dictionary, apiToken });
        return;
      }

      if (req.method === 'GET' || req.method === 'HEAD') {
        serveStatic(distDir, rest, req, res, basePath);
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (error) {
      const status = error.status || 500;
      if (status >= 500) console.error(error);
      sendJson(res, status, { error: error.message || 'Server error' });
    }
  });

  return {
    server,
    db,
    dbPath,
    dataDir: resolvedDataDir,
    seedResult,
    basePath,
    close() {
      return new Promise((resolve) => {
        server.close(() => {
          try {
            db.close();
          } catch {
            // already closed
          }
          resolve();
        });
      });
    },
  };
}

function start() {
  const port = Number(process.env.PORT || 3004);
  const app = createApp();
  app.server.listen(port, '0.0.0.0', () => {
    const suffix = app.basePath || '';
    console.log(`Flashcard server listening on http://0.0.0.0:${port}${suffix || '/'}`);
    console.log(`SQLite: ${app.dbPath}`);
    console.log(
      `Seeded known words: inserted ${app.seedResult.inserted}, skipped ${app.seedResult.skipped}`
    );
    if (app.basePath) {
      console.log(`BASE_PATH=${app.basePath} (health: GET /health and GET ${app.basePath}/health)`);
    }
  });
  return app;
}

if (require.main === module) {
  start();
}

module.exports = { createApp, start, normalizeBasePath };
