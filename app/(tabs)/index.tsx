import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  TextInput,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { appAlert } from '@/utils/alert';
import { useFocusEffect } from 'expo-router';
import { subscribeExitStudy } from '@/utils/studyNav';
import {
  getFlashcards,
  getPiles,
  recordAttempt,
  getStudyPrefs,
  saveStudyPrefs,
} from '@/services/storage';
import { getApiBase, setApiBase, getApiToken, setApiToken } from '@/services/api';
import {
  getDueCards,
  getMasteryForActiveDirection,
  getWeakestProductionCards,
} from '@/services/progress';
import {
  Flashcard,
  Pile,
  MasteryLevel,
  StudyDirection,
  StudyDirectionMode,
} from '@/types';
import FlashcardComponent from '@/components/Flashcard';
import CategoryFilter from '@/components/CategoryFilter';

const MAX_REQUEUES_PER_CARD = 3;

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function StudyScreen() {
  const [piles, setPiles] = useState<Pile[]>([]);
  const [selectedPileIds, setSelectedPileIds] = useState<string[]>([]);
  const [selectedMasteryLevels, setSelectedMasteryLevels] = useState<MasteryLevel[]>([
    'learning',
    'understanding',
    'mastered',
  ]);
  const [studyDirection, setStudyDirection] = useState<StudyDirectionMode>('en-to-es');
  const [isStudying, setIsStudying] = useState(false);
  const [studyFlashcards, setStudyFlashcards] = useState<Flashcard[]>([]);
  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [currentDirection, setCurrentDirection] = useState<StudyDirection>('en-to-es');
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [apiUrl, setApiUrlState] = useState('');
  const [apiToken, setApiTokenState] = useState('');
  const [showSyncSettings, setShowSyncSettings] = useState(false);
  const requeueCounts = useRef<Record<string, number>>({});

  const persistPrefs = useCallback(
    async (patch: {
      selectedPileIds?: string[];
      selectedMasteryLevels?: MasteryLevel[];
      studyDirection?: StudyDirectionMode;
    }) => {
      const next = {
        selectedPileIds: patch.selectedPileIds ?? selectedPileIds,
        selectedMasteryLevels: patch.selectedMasteryLevels ?? selectedMasteryLevels,
        studyDirection: patch.studyDirection ?? studyDirection,
      };
      await saveStudyPrefs(next);
    },
    [selectedPileIds, selectedMasteryLevels, studyDirection]
  );

  const loadPiles = async () => {
    const loadedPiles = await getPiles();
    setPiles(loadedPiles);
  };

  useFocusEffect(
    useCallback(() => {
      loadPiles();
    }, [])
  );

  const endStudySession = useCallback(() => {
    setIsStudying(false);
    setCurrentCardIndex(0);
    setStudyFlashcards([]);
  }, []);

  useEffect(() => subscribeExitStudy(endStudySession), [endStudySession]);

  useEffect(() => {
    (async () => {
      const prefs = await getStudyPrefs();
      setSelectedPileIds(prefs.selectedPileIds);
      setSelectedMasteryLevels(prefs.selectedMasteryLevels);
      setStudyDirection(prefs.studyDirection);
      const storedUrl = await getApiBase();
      setApiUrlState(storedUrl ?? '');
      const storedToken = await getApiToken();
      setApiTokenState(storedToken ?? '');
      setPrefsLoaded(true);
      await loadPiles();
    })();
  }, []);

  const pickDirection = (mode: StudyDirectionMode): StudyDirection => {
    if (mode === 'both') {
      return Math.random() > 0.5 ? 'en-to-es' : 'es-to-en';
    }
    return mode;
  };

  const beginSession = (cards: Flashcard[], mode: StudyDirectionMode) => {
    if (cards.length === 0) {
      appAlert('No Cards', 'No flashcards match your selected criteria');
      return;
    }
    requeueCounts.current = {};
    const shuffled = shuffle(cards);
    setStudyFlashcards(shuffled);
    setCurrentCardIndex(0);
    setCurrentDirection(pickDirection(mode));
    setIsStudying(true);
  };

  const startStudySession = async () => {
    if (selectedPileIds.length === 0) {
      appAlert('Error', 'Please select at least one pile');
      return;
    }

    if (selectedMasteryLevels.length === 0) {
      appAlert('Error', 'Please select at least one mastery level');
      return;
    }

    try {
      const allFlashcards = await getFlashcards();
      let filtered = allFlashcards.filter((f) => selectedPileIds.includes(f.pileId));
      filtered = filtered.filter((f) => {
        const mastery = getMasteryForActiveDirection(f, studyDirection);
        return selectedMasteryLevels.includes(mastery);
      });
      beginSession(filtered, studyDirection);
    } catch (error) {
      console.error('Error starting study session:', error);
      appAlert('Error', 'Failed to start study session');
    }
  };

  const startDueToday = async () => {
    try {
      const allFlashcards = await getFlashcards();
      const due = getDueCards(allFlashcards);
      if (due.length === 0) {
        appAlert('All caught up', 'No cards are due for review right now.');
        return;
      }
      beginSession(due, studyDirection);
    } catch (error) {
      console.error('Due today error:', error);
      appAlert('Error', 'Failed to start due-today session');
    }
  };

  const startWeakest20 = async () => {
    try {
      const allFlashcards = await getFlashcards();
      const weakest = getWeakestProductionCards(allFlashcards, 20);
      if (weakest.length === 0) {
        appAlert('No Cards', 'No cards available to study.');
        return;
      }
      beginSession(weakest, 'en-to-es');
    } catch (error) {
      console.error('Weakest 20 error:', error);
      appAlert('Error', 'Failed to start weakest-20 session');
    }
  };

  const advanceFrom = (queue: Flashcard[], fromIndex: number) => {
    if (fromIndex < queue.length - 1) {
      setStudyFlashcards(queue);
      setCurrentCardIndex(fromIndex + 1);
      if (studyDirection === 'both') {
        setCurrentDirection(pickDirection('both'));
      }
    } else {
      appAlert('Complete!', 'You have finished studying all selected flashcards!', [
        {
          text: 'OK',
          onPress: endStudySession,
        },
      ]);
    }
  };

  const handleSuccess = async () => {
    const currentCard = studyFlashcards[currentCardIndex];
    if (!currentCard) return;
    const updatedCard = await recordAttempt(currentCard, true, currentDirection);
    const nextQueue = [...studyFlashcards];
    nextQueue[currentCardIndex] = updatedCard;
    advanceFrom(nextQueue, currentCardIndex);
  };

  const handleFailure = async () => {
    const currentCard = studyFlashcards[currentCardIndex];
    if (!currentCard) return;
    const updatedCard = await recordAttempt(currentCard, false, currentDirection);
    const nextQueue = [...studyFlashcards];
    nextQueue[currentCardIndex] = updatedCard;

    const requeues = requeueCounts.current[currentCard.id] || 0;
    if (requeues < MAX_REQUEUES_PER_CARD) {
      const offset = 3 + Math.floor(Math.random() * 3);
      const insertAt = Math.min(currentCardIndex + offset, nextQueue.length);
      nextQueue.splice(insertAt, 0, { ...updatedCard });
      requeueCounts.current[currentCard.id] = requeues + 1;
    }

    advanceFrom(nextQueue, currentCardIndex);
  };

  const togglePileSelection = (pileId: string) => {
    const next = selectedPileIds.includes(pileId)
      ? selectedPileIds.filter((id) => id !== pileId)
      : [...selectedPileIds, pileId];
    setSelectedPileIds(next);
    persistPrefs({ selectedPileIds: next });
  };

  const toggleMasteryLevel = (level: MasteryLevel) => {
    const next = selectedMasteryLevels.includes(level)
      ? selectedMasteryLevels.filter((l) => l !== level)
      : [...selectedMasteryLevels, level];
    setSelectedMasteryLevels(next);
    persistPrefs({ selectedMasteryLevels: next });
  };

  const changeDirection = (mode: StudyDirectionMode) => {
    setStudyDirection(mode);
    persistPrefs({ studyDirection: mode });
  };

  const getCurrentCard = (): Flashcard | null => {
    if (studyFlashcards.length === 0 || currentCardIndex >= studyFlashcards.length) {
      return null;
    }
    return studyFlashcards[currentCardIndex];
  };

  const getCardText = (card: Flashcard, isFront: boolean): string => {
    if (currentDirection === 'en-to-es') {
      return isFront ? card.englishWord : card.spanishWord;
    }
    return isFront ? card.spanishWord : card.englishWord;
  };

  const saveSyncSettings = async () => {
    await setApiBase(apiUrl.trim());
    await setApiToken(apiToken.trim());
    appAlert('Saved', 'Sync settings updated. The next load will use this server.');
  };

  if (isStudying) {
    const currentCard = getCurrentCard();
    if (!currentCard) {
      return (
        <View style={styles.container}>
          <Text>No more cards!</Text>
        </View>
      );
    }

    const frontText = getCardText(currentCard, true);
    const backText = getCardText(currentCard, false);

    return (
      <View style={styles.studyContainer}>
        <View style={styles.studyHeader}>
          <TouchableOpacity
            style={styles.exitButton}
            onPress={endStudySession}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="End session and go home">
            <MaterialIcons name="home" size={22} color="#007AFF" />
            <Text style={styles.exitButtonText}>Home</Text>
          </TouchableOpacity>
          <Text style={styles.progressText}>
            {currentCardIndex + 1} / {studyFlashcards.length}
          </Text>
          <Text style={styles.directionHint}>
            {currentDirection === 'en-to-es' ? 'EN → ES' : 'ES → EN'}
          </Text>
        </View>

        <FlashcardComponent
          key={`${currentCard.id}-${currentCardIndex}`}
          frontText={frontText}
          backText={backText}
          direction={currentDirection}
          exampleEs={currentCard.exampleEs}
          exampleEn={currentCard.exampleEn}
          spanishWord={currentCard.spanishWord}
          onSuccess={handleSuccess}
          onFailure={handleFailure}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView style={styles.content}>
        <Text style={styles.title}>Study Session</Text>

        <View style={styles.quickStartRow}>
          <TouchableOpacity style={styles.quickStartButton} onPress={startDueToday}>
            <MaterialIcons name="today" size={22} color="#007AFF" />
            <Text style={styles.quickStartText}>Due Today</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.quickStartButton} onPress={startWeakest20}>
            <MaterialIcons name="trending-down" size={22} color="#FF3B30" />
            <Text style={styles.quickStartText}>Study Weakest 20</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Select Piles</Text>
          {piles.length === 0 ? (
            <Text style={styles.hintText}>
              No piles available. Create some flashcards first!
            </Text>
          ) : (
            <View style={styles.pileContainer}>
              {piles.map((pile) => (
                <TouchableOpacity
                  key={pile.id}
                  style={[
                    styles.pileButton,
                    selectedPileIds.includes(pile.id) && styles.pileButtonSelected,
                  ]}
                  onPress={() => togglePileSelection(pile.id)}>
                  <MaterialIcons
                    name={selectedPileIds.includes(pile.id) ? 'check-circle' : 'radio-button-unchecked'}
                    size={20}
                    color={selectedPileIds.includes(pile.id) ? '#007AFF' : '#8E8E93'}
                  />
                  <Text
                    style={[
                      styles.pileButtonText,
                      selectedPileIds.includes(pile.id) && styles.pileButtonTextSelected,
                    ]}>
                    {pile.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        <View style={styles.section}>
          <CategoryFilter
            selectedLevels={selectedMasteryLevels}
            onToggle={toggleMasteryLevel}
          />
          <Text style={styles.hintText}>
            Mastery is computed for the active direction: EN→ES is production, ES→EN is
            recognition. “Both” uses overall attempts.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Study Direction</Text>
          <View style={styles.directionContainer}>
            <TouchableOpacity
              style={[
                styles.directionButton,
                studyDirection === 'en-to-es' && styles.directionButtonSelected,
              ]}
              onPress={() => changeDirection('en-to-es')}>
              <Text
                style={[
                  styles.directionButtonText,
                  studyDirection === 'en-to-es' && styles.directionButtonTextSelected,
                ]}>
                English → Spanish
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.directionButton,
                studyDirection === 'es-to-en' && styles.directionButtonSelected,
              ]}
              onPress={() => changeDirection('es-to-en')}>
              <Text
                style={[
                  styles.directionButtonText,
                  studyDirection === 'es-to-en' && styles.directionButtonTextSelected,
                ]}>
                Spanish → English
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.directionButton,
                studyDirection === 'both' && styles.directionButtonSelected,
              ]}
              onPress={() => changeDirection('both')}>
              <Text
                style={[
                  styles.directionButtonText,
                  studyDirection === 'both' && styles.directionButtonTextSelected,
                ]}>
                Both
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <TouchableOpacity
          style={[
            styles.startButton,
            (selectedPileIds.length === 0 || selectedMasteryLevels.length === 0) &&
              styles.startButtonDisabled,
          ]}
          onPress={startStudySession}
          disabled={selectedPileIds.length === 0 || selectedMasteryLevels.length === 0}>
          <Text style={styles.startButtonText}>Start Studying</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.syncToggle}
          onPress={() => setShowSyncSettings(!showSyncSettings)}>
          <MaterialIcons name="sync" size={18} color="#007AFF" />
          <Text style={styles.syncToggleText}>
            {showSyncSettings ? 'Hide sync settings' : 'Sync server settings'}
          </Text>
        </TouchableOpacity>

        {showSyncSettings && prefsLoaded && (
          <View style={styles.syncBox}>
            <Text style={styles.hintText}>
              Leave the URL empty on the deployed web app to sync with the same origin.
              Native apps can point at the Coolify host.
            </Text>
            <TextInput
              style={styles.input}
              value={apiUrl}
              onChangeText={setApiUrlState}
              placeholder="https://flashcards.example.com (or blank for same origin)"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TextInput
              style={styles.input}
              value={apiToken}
              onChangeText={setApiTokenState}
              placeholder="Optional API token"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
            />
            <TouchableOpacity style={styles.saveSyncButton} onPress={saveSyncSettings}>
              <Text style={styles.saveSyncButtonText}>Save sync settings</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  content: {
    flex: 1,
    padding: 16,
    maxWidth: '100%',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    marginBottom: 16,
    color: '#000',
    flexShrink: 1,
  },
  quickStartRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 24,
  },
  quickStartButton: {
    flex: 1,
    minHeight: 56,
    backgroundColor: '#F2F2F7',
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  quickStartText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1C1C1E',
    textAlign: 'center',
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 12,
    color: '#000',
  },
  pileContainer: {
    gap: 8,
  },
  pileButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#F2F2F7',
    gap: 8,
  },
  pileButtonSelected: {
    backgroundColor: '#E3F2FD',
    borderWidth: 2,
    borderColor: '#007AFF',
  },
  pileButtonText: {
    fontSize: 16,
    color: '#000',
  },
  pileButtonTextSelected: {
    fontWeight: '600',
    color: '#007AFF',
  },
  directionContainer: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  directionButton: {
    minHeight: 44,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#F2F2F7',
    borderWidth: 2,
    borderColor: 'transparent',
    justifyContent: 'center',
  },
  directionButtonSelected: {
    backgroundColor: '#007AFF',
    borderColor: '#0051D5',
  },
  directionButtonText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#000',
  },
  directionButtonTextSelected: {
    color: '#fff',
    fontWeight: '600',
  },
  startButton: {
    backgroundColor: '#007AFF',
    minHeight: 44,
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    marginBottom: 12,
  },
  startButtonDisabled: {
    backgroundColor: '#C7C7CC',
  },
  startButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
  hintText: {
    fontSize: 14,
    color: '#8E8E93',
    fontStyle: 'italic',
  },
  studyContainer: {
    flex: 1,
    backgroundColor: '#F2F2F7',
  },
  studyHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5EA',
    maxWidth: '100%',
  },
  exitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 8,
    minHeight: 44,
    minWidth: 44,
  },
  exitButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#007AFF',
  },
  progressText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000',
  },
  directionHint: {
    fontSize: 13,
    fontWeight: '600',
    color: '#007AFF',
  },
  syncToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
    minHeight: 44,
  },
  syncToggleText: {
    color: '#007AFF',
    fontSize: 14,
    fontWeight: '500',
  },
  syncBox: {
    backgroundColor: '#F2F2F7',
    padding: 16,
    borderRadius: 12,
    marginBottom: 24,
    gap: 10,
  },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E5E5EA',
    borderRadius: 8,
    padding: 12,
    fontSize: 15,
    color: '#000',
  },
  saveSyncButton: {
    backgroundColor: '#007AFF',
    minHeight: 44,
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveSyncButtonText: {
    color: '#fff',
    fontWeight: '600',
  },
});
