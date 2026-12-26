import AsyncStorage from '@react-native-async-storage/async-storage';
import { Flashcard, Pile, StudyPrefs, MasteryLevel, StudyDirectionMode } from '@/types';
import {
  apiRequest,
  fetchRemoteState,
  remoteDeleteCard,
  remotePatchCard,
  remoteRecordAttempt,
  remoteSavePile,
  remoteUpsertCard,
} from '@/services/api';
import { addAttempt } from '@/services/progress';
import { StudyDirection } from '@/types';

const FLASHCARDS_KEY = '@flashcards';
const PILES_KEY = '@piles';
const STUDY_PREFS_KEY = '@study_prefs';
const SEEDED_KEY = '@known_words_seeded';

const DEFAULT_PREFS: StudyPrefs = {
  selectedPileIds: [],
  selectedMasteryLevels: ['learning', 'understanding', 'mastered'],
  studyDirection: 'en-to-es',
};

function parseJson<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

async function readLocalFlashcards(): Promise<Flashcard[]> {
  try {
    const jsonValue = await AsyncStorage.getItem(FLASHCARDS_KEY);
    return parseJson<Flashcard[]>(jsonValue, []);
  } catch (e) {
    console.error('Error reading flashcards:', e);
    return [];
  }
}

async function writeLocalFlashcards(flashcards: Flashcard[]): Promise<void> {
  await AsyncStorage.setItem(FLASHCARDS_KEY, JSON.stringify(flashcards));
}

async function readLocalPiles(): Promise<Pile[]> {
  try {
    const jsonValue = await AsyncStorage.getItem(PILES_KEY);
    return parseJson<Pile[]>(jsonValue, []);
  } catch (e) {
    console.error('Error reading piles:', e);
    return [];
  }
}

async function writeLocalPiles(piles: Pile[]): Promise<void> {
  await AsyncStorage.setItem(PILES_KEY, JSON.stringify(piles));
}

function loadSeedData(): Array<{ es: string; en: string; pile?: string }> {
  try {
    const seedJson = require('../data/seed-known-words.json');
    const data = seedJson.default || seedJson;
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.warn('Could not load seed-known-words.json', error);
    return [];
  }
}

export async function seedKnownWordsLocally(): Promise<void> {
  try {
    const already = await AsyncStorage.getItem(SEEDED_KEY);
    const flashcards = await readLocalFlashcards();
    const existingSpanish = new Set(
      flashcards.map((f) => f.spanishWord.toLowerCase().trim())
    );

    const seed = loadSeedData();
    if (seed.length === 0) return;

    let piles = await readLocalPiles();
    let knownPile = piles.find((p) => p.name.toLowerCase() === 'known');
    if (!knownPile) {
      knownPile = {
        id: 'pile-known',
        name: 'Known',
        category: 'known',
        createdAt: new Date().toISOString(),
      };
      piles = [...piles, knownPile];
      await writeLocalPiles(piles);
    }

    const now = new Date().toISOString();
    let inserted = 0;
    for (const word of seed) {
      const key = (word.es || '').toLowerCase().trim();
      if (!key || existingSpanish.has(key)) continue;
      flashcards.push({
        id: `seed-${key}`,
        englishWord: word.en,
        spanishWord: word.es,
        pileId: knownPile.id,
        attempts: [],
        createdAt: now,
        markedKnown: true,
        source: 'seed',
        updatedAt: now,
      });
      existingSpanish.add(key);
      inserted++;
    }

    if (inserted > 0) {
      await writeLocalFlashcards(flashcards);
    }
    if (!already) {
      await AsyncStorage.setItem(SEEDED_KEY, 'true');
    }
  } catch (error) {
    console.warn('Local seed failed', error);
  }
}

async function cacheRemoteState(piles: Pile[], flashcards: Flashcard[]): Promise<void> {
  await writeLocalPiles(piles);
  await writeLocalFlashcards(flashcards);
}

// Flashcard operations
export const getFlashcards = async (): Promise<Flashcard[]> => {
  await seedKnownWordsLocally();

  const remote = await fetchRemoteState();
  if (remote) {
    await cacheRemoteState(remote.piles, remote.flashcards);
    return remote.flashcards;
  }

  return readLocalFlashcards();
};

export const saveFlashcard = async (flashcard: Flashcard): Promise<Flashcard> => {
  try {
    const flashcards = await readLocalFlashcards();
    const existingIndex = flashcards.findIndex((f) => f.id === flashcard.id);
    const withTimestamp: Flashcard = {
      ...flashcard,
      updatedAt: flashcard.updatedAt || new Date().toISOString(),
    };

    if (existingIndex >= 0) {
      flashcards[existingIndex] = withTimestamp;
    } else {
      flashcards.push(withTimestamp);
    }

    await writeLocalFlashcards(flashcards);

    const remote =
      (await remotePatchCard(withTimestamp.id, withTimestamp)) ||
      (await remoteUpsertCard({
        id: withTimestamp.id,
        es: withTimestamp.spanishWord,
        en: withTimestamp.englishWord,
        pileName: undefined,
        markedKnown: withTimestamp.markedKnown,
        source: withTimestamp.source,
        exampleEs: withTimestamp.exampleEs,
        exampleEn: withTimestamp.exampleEn,
      }));

    if (remote && 'id' in (remote as Flashcard)) {
      const synced = remote as Flashcard;
      return synced;
    }
    if (remote && 'card' in (remote as { card: Flashcard })) {
      return (remote as { card: Flashcard }).card;
    }

    return withTimestamp;
  } catch (e) {
    console.error('Error saving flashcard:', e);
    throw e;
  }
};

export const deleteFlashcard = async (id: string): Promise<void> => {
  try {
    const flashcards = await readLocalFlashcards();
    const filtered = flashcards.filter((f) => f.id !== id);
    await writeLocalFlashcards(filtered);
    await remoteDeleteCard(id);
  } catch (e) {
    console.error('Error deleting flashcard:', e);
    throw e;
  }
};

export const getFlashcardsByPile = async (pileId: string): Promise<Flashcard[]> => {
  const flashcards = await getFlashcards();
  return flashcards.filter((f) => f.pileId === pileId);
};

export const recordAttempt = async (
  flashcard: Flashcard,
  success: boolean,
  direction: StudyDirection
): Promise<Flashcard> => {
  const updated = addAttempt(flashcard, success, direction);
  const flashcards = await readLocalFlashcards();
  const existingIndex = flashcards.findIndex((f) => f.id === flashcard.id);
  if (existingIndex >= 0) {
    flashcards[existingIndex] = updated;
  } else {
    flashcards.push(updated);
  }
  await writeLocalFlashcards(flashcards);

  const remote = await remoteRecordAttempt(flashcard.id, success, direction);
  if (remote) {
    const idx = flashcards.findIndex((f) => f.id === remote.id || f.id === flashcard.id);
    if (idx >= 0) flashcards[idx] = remote;
    await writeLocalFlashcards(flashcards);
    return remote;
  }
  return updated;
};

// Pile operations
export const getPiles = async (): Promise<Pile[]> => {
  await seedKnownWordsLocally();

  const remote = await fetchRemoteState();
  if (remote) {
    await cacheRemoteState(remote.piles, remote.flashcards);
    return remote.piles;
  }

  return readLocalPiles();
};

export const savePile = async (pile: Pile): Promise<Pile> => {
  try {
    const piles = await readLocalPiles();
    const existingIndex = piles.findIndex((p) => p.id === pile.id);

    if (existingIndex >= 0) {
      piles[existingIndex] = pile;
    } else {
      piles.push(pile);
    }

    await writeLocalPiles(piles);
    const remote = await remoteSavePile({ name: pile.name, category: pile.category });
    return remote || pile;
  } catch (e) {
    console.error('Error saving pile:', e);
    throw e;
  }
};

export const deletePile = async (id: string): Promise<void> => {
  try {
    const piles = await readLocalPiles();
    const filtered = piles.filter((p) => p.id !== id);
    await writeLocalPiles(piles.length === filtered.length ? piles : filtered);

    const flashcards = await readLocalFlashcards();
    const remainingFlashcards = flashcards.filter((f) => f.pileId !== id);
    await writeLocalFlashcards(remainingFlashcards);

    await apiRequest(`/api/piles/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch (e) {
    console.error('Error deleting pile:', e);
    throw e;
  }
};

export const getStudyPrefs = async (): Promise<StudyPrefs> => {
  try {
    const jsonValue = await AsyncStorage.getItem(STUDY_PREFS_KEY);
    const parsed = parseJson<Partial<StudyPrefs>>(jsonValue, {});
    return {
      selectedPileIds: parsed.selectedPileIds ?? DEFAULT_PREFS.selectedPileIds,
      selectedMasteryLevels:
        parsed.selectedMasteryLevels ?? DEFAULT_PREFS.selectedMasteryLevels,
      studyDirection: parsed.studyDirection ?? DEFAULT_PREFS.studyDirection,
    };
  } catch (e) {
    console.error('Error reading study prefs:', e);
    return { ...DEFAULT_PREFS };
  }
};

export const saveStudyPrefs = async (prefs: StudyPrefs): Promise<void> => {
  try {
    await AsyncStorage.setItem(STUDY_PREFS_KEY, JSON.stringify(prefs));
  } catch (e) {
    console.error('Error saving study prefs:', e);
  }
};

export const updateStudyPrefs = async (
  patch: Partial<StudyPrefs>
): Promise<StudyPrefs> => {
  const current = await getStudyPrefs();
  const next: StudyPrefs = { ...current, ...patch };
  await saveStudyPrefs(next);
  return next;
};

export type { MasteryLevel, StudyDirectionMode };
