'use strict';

const fs = require('fs');
const path = require('path');

function normalize(word) {
  return String(word || '')
    .toLowerCase()
    .trim();
}

function stripDiacritics(word) {
  return word.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function emptyLookups() {
  return {
    lookupEnglish: () => null,
    lookupSpanish: () => null,
  };
}

function loadDictionary(dictionaryPath) {
  const byEn = new Map();
  const byEs = new Map();

  const resolved =
    dictionaryPath ||
    path.join(__dirname, '..', 'data', 'spanish_english_llm.json');

  if (!fs.existsSync(resolved)) {
    console.warn('Dictionary not found at', resolved);
    return { byEn, byEs, ...emptyLookups() };
  }

  let data;
  try {
    data = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  } catch (error) {
    console.warn('Failed to parse dictionary', error);
    return { byEn, byEs, ...emptyLookups() };
  }

  const entries = Array.isArray(data) ? data : [];
  for (const entry of entries) {
    if (!entry || !entry.en || !entry.es) continue;
    const enKey = normalize(entry.en);
    const esKey = normalize(entry.es);
    if (enKey) {
      if (!byEn.has(enKey)) byEn.set(enKey, []);
      byEn.get(enKey).push(entry);
    }
    if (esKey) {
      if (!byEs.has(esKey)) byEs.set(esKey, []);
      byEs.get(esKey).push(entry);
      const stripped = stripDiacritics(esKey);
      if (stripped && stripped !== esKey) {
        if (!byEs.has(stripped)) byEs.set(stripped, []);
        byEs.get(stripped).push(entry);
      }
    }
  }

  function lookupEnglish(spanishWord) {
    const key = normalize(spanishWord);
    if (!key) return null;
    const direct = byEs.get(key);
    if (direct && direct[0]) return direct[0].en;
    const stripped = byEs.get(stripDiacritics(key));
    if (stripped && stripped[0]) return stripped[0].en;
    return null;
  }

  function lookupSpanish(englishWord) {
    const key = normalize(englishWord);
    if (!key) return null;
    const direct = byEn.get(key);
    if (direct && direct[0]) return direct[0].es;
    if (key.startsWith('to ')) {
      const withoutTo = byEn.get(key.slice(3).trim());
      if (withoutTo && withoutTo[0]) return withoutTo[0].es;
    }
    return null;
  }

  return { byEn, byEs, lookupEnglish, lookupSpanish };
}

module.exports = { loadDictionary, normalize };
