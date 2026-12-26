export type StudyDirection = 'en-to-es' | 'es-to-en';
export type StudyDirectionMode = StudyDirection | 'both';
export type CardSource = 'manual' | 'homework' | 'study-guide' | 'seed';

export interface Attempt {
  timestamp: Date | string;
  success: boolean;
  direction: StudyDirection;
}

export interface Flashcard {
  id: string;
  englishWord: string;
  spanishWord: string;
  pileId: string;
  attempts: Attempt[];
  createdAt: Date | string;
  markedKnown?: boolean;
  source?: CardSource;
  exampleEs?: string;
  exampleEn?: string;
  nextReviewAt?: string;
  intervalDays?: number;
  easeFactor?: number;
  updatedAt?: string;
}

export interface Pile {
  id: string;
  name: string;
  category: string;
  createdAt: Date | string;
}

export type MasteryLevel = 'learning' | 'understanding' | 'mastered';

export interface StudySessionConfig {
  pileIds: string[];
  masteryLevels: MasteryLevel[];
  direction: StudyDirectionMode;
}

export interface StudyPrefs {
  selectedPileIds: string[];
  selectedMasteryLevels: MasteryLevel[];
  studyDirection: StudyDirectionMode;
}

export interface AppStats {
  total: number;
  mastered: number;
  understanding: number;
  learning: number;
  dueToday: number;
  known: number;
}
