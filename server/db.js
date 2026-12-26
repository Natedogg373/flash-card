'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const { applySpacedRepetition, computeStats } = require('./srs');
const { normalize } = require('./dictionary');

function resolveDataDir(preferred) {
  const candidates = [
    preferred,
    process.env.DATA_DIR,
    '/data',
    path.join(__dirname, '..', 'data'),
  ].filter(Boolean);

  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      return dir;
    } catch {
      // try next
    }
  }
  const fallback = path.join(process.cwd(), 'data');
  fs.mkdirSync(fallback, { recursive: true });
  return fallback;
}

function openDatabase(dataDir) {
  const dir = resolveDataDir(dataDir);
  const dbPath = path.join(dir, 'flashcards.db');
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS piles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT DEFAULT 'general',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS flashcards (
      id TEXT PRIMARY KEY,
      english_word TEXT NOT NULL,
      spanish_word TEXT NOT NULL,
      spanish_normalized TEXT NOT NULL,
      pile_id TEXT NOT NULL,
      marked_known INTEGER DEFAULT 0,
      source TEXT,
      example_es TEXT,
      example_en TEXT,
      next_review_at TEXT,
      interval_days INTEGER,
      ease_factor REAL,
      created_at TEXT NOT NULL,
      updated_at TEXT,
      FOREIGN KEY (pile_id) REFERENCES piles(id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_flashcards_spanish_normalized
      ON flashcards(spanish_normalized);
    CREATE TABLE IF NOT EXISTS attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      flashcard_id TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      success INTEGER NOT NULL,
      direction TEXT NOT NULL,
      FOREIGN KEY (flashcard_id) REFERENCES flashcards(id) ON DELETE CASCADE
    );
  `);
  return { db, dbPath, dataDir: dir };
}

function rowToPile(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    createdAt: row.created_at,
  };
}

function getAttempts(db, flashcardId) {
  const rows = db
    .prepare(
      `SELECT timestamp, success, direction FROM attempts
       WHERE flashcard_id = ? ORDER BY timestamp ASC, id ASC`
    )
    .all(flashcardId);
  return rows.map((row) => ({
    timestamp: row.timestamp,
    success: Boolean(row.success),
    direction: row.direction,
  }));
}

function rowToCard(db, row) {
  return {
    id: row.id,
    englishWord: row.english_word,
    spanishWord: row.spanish_word,
    pileId: row.pile_id,
    attempts: getAttempts(db, row.id),
    createdAt: row.created_at,
    markedKnown: Boolean(row.marked_known),
    source: row.source || undefined,
    exampleEs: row.example_es || undefined,
    exampleEn: row.example_en || undefined,
    nextReviewAt: row.next_review_at || undefined,
    intervalDays: row.interval_days == null ? undefined : row.interval_days,
    easeFactor: row.ease_factor == null ? undefined : row.ease_factor,
    updatedAt: row.updated_at || undefined,
  };
}

function listPiles(db) {
  return db.prepare('SELECT * FROM piles ORDER BY name COLLATE NOCASE').all().map(rowToPile);
}

function listFlashcards(db) {
  return db
    .prepare('SELECT * FROM flashcards ORDER BY spanish_normalized')
    .all()
    .map((row) => rowToCard(db, row));
}

function getState(db) {
  const piles = listPiles(db);
  const flashcards = listFlashcards(db);
  return { piles, flashcards, stats: computeStats(flashcards) };
}

function findPileByName(db, name) {
  return db
    .prepare('SELECT * FROM piles WHERE lower(name) = lower(?)')
    .get(name);
}

function findOrCreatePile(db, name, category = 'general') {
  const existing = findPileByName(db, name);
  if (existing) {
    if (category && existing.category !== category && category !== 'general') {
      db.prepare('UPDATE piles SET category = ? WHERE id = ?').run(category, existing.id);
      return rowToPile({ ...existing, category });
    }
    return rowToPile(existing);
  }
  const pile = {
    id: crypto.randomUUID(),
    name,
    category: category || 'general',
    created_at: new Date().toISOString(),
  };
  db.prepare(
    'INSERT INTO piles (id, name, category, created_at) VALUES (?, ?, ?, ?)'
  ).run(pile.id, pile.name, pile.category, pile.created_at);
  return rowToPile(pile);
}

function upsertPile(db, { name, category }) {
  if (!name || !String(name).trim()) {
    throw Object.assign(new Error('Pile name is required'), { status: 400 });
  }
  return findOrCreatePile(db, String(name).trim(), category || 'general');
}

function getCard(db, id) {
  const row = db.prepare('SELECT * FROM flashcards WHERE id = ?').get(id);
  return row ? rowToCard(db, row) : null;
}

function getCardBySpanish(db, spanishWord) {
  const key = normalize(spanishWord);
  if (!key) return null;
  const row = db
    .prepare('SELECT * FROM flashcards WHERE spanish_normalized = ?')
    .get(key);
  return row ? rowToCard(db, row) : null;
}

function upsertCard(db, body, dictionary) {
  const spanishWord = String(body.es || body.spanishWord || '').trim();
  let englishWord = String(body.en || body.englishWord || '').trim();
  if (!spanishWord) {
    throw Object.assign(new Error('Spanish word is required'), { status: 400 });
  }
  if (!englishWord && dictionary) {
    englishWord = dictionary.lookupEnglish(spanishWord) || '';
  }
  if (!englishWord) {
    throw Object.assign(
      new Error('English translation is required (not found in dictionary)'),
      { status: 400 }
    );
  }

  const markedKnown = Boolean(body.markedKnown);
  const defaultPileName = markedKnown ? 'Known' : 'From Homework';
  const pileName = String(body.pileName || defaultPileName).trim();
  const pile = findOrCreatePile(db, pileName, markedKnown ? 'known' : 'homework');

  const existing = getCardBySpanish(db, spanishWord);
  const now = new Date().toISOString();

  if (existing) {
    const patch = {
      english_word: englishWord,
      pile_id: body.pileId || pile.id,
      updated_at: now,
    };
    if (body.markedKnown !== undefined) patch.marked_known = markedKnown ? 1 : 0;
    if (body.source !== undefined) patch.source = body.source;
    if (body.exampleEs !== undefined) patch.example_es = body.exampleEs;
    if (body.exampleEn !== undefined) patch.example_en = body.exampleEn;

    db.prepare(
      `UPDATE flashcards SET
        english_word = ?,
        pile_id = ?,
        marked_known = COALESCE(?, marked_known),
        source = COALESCE(?, source),
        example_es = COALESCE(?, example_es),
        example_en = COALESCE(?, example_en),
        updated_at = ?
       WHERE id = ?`
    ).run(
      patch.english_word,
      patch.pile_id,
      body.markedKnown === undefined ? null : patch.marked_known,
      body.source === undefined ? null : body.source,
      body.exampleEs === undefined ? null : body.exampleEs,
      body.exampleEn === undefined ? null : body.exampleEn,
      now,
      existing.id
    );
    const card = getCard(db, existing.id);
    return { card, pile };
  }

  const id = body.id || crypto.randomUUID();
  db.prepare(
    `INSERT INTO flashcards (
      id, english_word, spanish_word, spanish_normalized, pile_id,
      marked_known, source, example_es, example_en, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    englishWord,
    spanishWord,
    normalize(spanishWord),
    pile.id,
    markedKnown ? 1 : 0,
    body.source || null,
    body.exampleEs || null,
    body.exampleEn || null,
    now,
    now
  );
  return { card: getCard(db, id), pile };
}

function patchCard(db, id, body) {
  const existing = getCard(db, id);
  if (!existing) {
    throw Object.assign(new Error('Card not found'), { status: 404 });
  }
  const now = new Date().toISOString();
  const spanishWord =
    body.spanishWord !== undefined || body.es !== undefined
      ? String(body.spanishWord || body.es).trim()
      : existing.spanishWord;
  const englishWord =
    body.englishWord !== undefined || body.en !== undefined
      ? String(body.englishWord || body.en).trim()
      : existing.englishWord;

  if (body.pileName) {
    const pile = findOrCreatePile(db, body.pileName);
    body.pileId = pile.id;
  }

  db.prepare(
    `UPDATE flashcards SET
      english_word = ?,
      spanish_word = ?,
      spanish_normalized = ?,
      pile_id = ?,
      marked_known = ?,
      source = ?,
      example_es = ?,
      example_en = ?,
      next_review_at = ?,
      interval_days = ?,
      ease_factor = ?,
      updated_at = ?
     WHERE id = ?`
  ).run(
    englishWord,
    spanishWord,
    normalize(spanishWord),
    body.pileId !== undefined ? body.pileId : existing.pileId,
    body.markedKnown !== undefined ? (body.markedKnown ? 1 : 0) : existing.markedKnown ? 1 : 0,
    body.source !== undefined ? body.source : existing.source || null,
    body.exampleEs !== undefined ? body.exampleEs : existing.exampleEs || null,
    body.exampleEn !== undefined ? body.exampleEn : existing.exampleEn || null,
    body.nextReviewAt !== undefined ? body.nextReviewAt : existing.nextReviewAt || null,
    body.intervalDays !== undefined ? body.intervalDays : existing.intervalDays ?? null,
    body.easeFactor !== undefined ? body.easeFactor : existing.easeFactor ?? null,
    now,
    id
  );
  return getCard(db, id);
}

function deleteCard(db, id) {
  const existing = getCard(db, id);
  if (!existing) {
    throw Object.assign(new Error('Card not found'), { status: 404 });
  }
  db.prepare('DELETE FROM attempts WHERE flashcard_id = ?').run(id);
  db.prepare('DELETE FROM flashcards WHERE id = ?').run(id);
  return { ok: true, id };
}

function deletePile(db, id) {
  const cards = db.prepare('SELECT id FROM flashcards WHERE pile_id = ?').all(id);
  for (const card of cards) {
    db.prepare('DELETE FROM attempts WHERE flashcard_id = ?').run(card.id);
  }
  db.prepare('DELETE FROM flashcards WHERE pile_id = ?').run(id);
  db.prepare('DELETE FROM piles WHERE id = ?').run(id);
  return { ok: true, id };
}

function recordAttempt(db, id, { success, direction }) {
  if (typeof success !== 'boolean') {
    throw Object.assign(new Error('success must be boolean'), { status: 400 });
  }
  if (direction !== 'en-to-es' && direction !== 'es-to-en') {
    throw Object.assign(new Error("direction must be 'en-to-es' or 'es-to-en'"), {
      status: 400,
    });
  }
  const existing = getCard(db, id);
  if (!existing) {
    throw Object.assign(new Error('Card not found'), { status: 404 });
  }
  const now = new Date();
  db.prepare(
    'INSERT INTO attempts (flashcard_id, timestamp, success, direction) VALUES (?, ?, ?, ?)'
  ).run(id, now.toISOString(), success ? 1 : 0, direction);

  const schedule = applySpacedRepetition(existing, success, now);
  db.prepare(
    `UPDATE flashcards SET
      next_review_at = ?, interval_days = ?, ease_factor = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    schedule.nextReviewAt,
    schedule.intervalDays,
    schedule.easeFactor,
    schedule.updatedAt,
    id
  );
  return getCard(db, id);
}

function seedKnownWords(db, seedPath) {
  const resolved = seedPath || path.join(__dirname, 'seed-known-words.json');
  if (!fs.existsSync(resolved)) {
    console.warn('Seed file not found at', resolved);
    return { inserted: 0, skipped: 0 };
  }
  const seed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  const words = Array.isArray(seed) ? seed : [];
  const knownPile = findOrCreatePile(db, 'Known', 'known');
  let inserted = 0;
  let skipped = 0;
  const now = new Date().toISOString();

  for (const word of words) {
    const es = String(word.es || '').trim();
    const en = String(word.en || '').trim();
    if (!es || !en) {
      skipped += 1;
      continue;
    }
    const existing = getCardBySpanish(db, es);
    if (existing) {
      skipped += 1;
      continue;
    }
    db.prepare(
      `INSERT INTO flashcards (
        id, english_word, spanish_word, spanish_normalized, pile_id,
        marked_known, source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, 'seed', ?, ?)`
    ).run(crypto.randomUUID(), en, es, normalize(es), knownPile.id, now, now);
    inserted += 1;
  }

  return { inserted, skipped, total: words.length };
}

function counts(db) {
  const cards = db.prepare('SELECT COUNT(*) AS n FROM flashcards').get().n;
  const piles = db.prepare('SELECT COUNT(*) AS n FROM piles').get().n;
  return { cards, piles };
}

module.exports = {
  resolveDataDir,
  openDatabase,
  getState,
  listPiles,
  listFlashcards,
  upsertPile,
  upsertCard,
  patchCard,
  deleteCard,
  deletePile,
  recordAttempt,
  seedKnownWords,
  counts,
  getCard,
};
