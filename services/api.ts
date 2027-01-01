import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Flashcard, Pile, AppStats } from '@/types';
import { getBasePath } from '@/utils/basePath';

const API_URL_KEY = '@api_url';
const API_TOKEN_KEY = '@api_token';

export async function getApiBase(): Promise<string | null> {
  try {
    const stored = await AsyncStorage.getItem(API_URL_KEY);
    if (stored) {
      return stored;
    }
  } catch {
    // ignore
  }

  // Same-origin when the Expo web app is served by our Node host.
  // Under a reverse-proxy prefix this is BASE_PATH (e.g. '/cards').
  if (Platform.OS === 'web') {
    return getBasePath();
  }
  return null;
}

export async function setApiBase(url: string): Promise<void> {
  const trimmed = url.trim();
  if (!trimmed) {
    await AsyncStorage.removeItem(API_URL_KEY);
    return;
  }
  await AsyncStorage.setItem(API_URL_KEY, trimmed);
}

export async function getApiToken(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(API_TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function setApiToken(token: string): Promise<void> {
  if (!token) {
    await AsyncStorage.removeItem(API_TOKEN_KEY);
    return;
  }
  await AsyncStorage.setItem(API_TOKEN_KEY, token);
}

export type ApiState = {
  piles: Pile[];
  flashcards: Flashcard[];
  stats: AppStats;
};

function buildHeaders(token: string | null, extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(extra || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
    headers['X-API-Token'] = token;
  }
  return headers;
}

export async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown } = {}
): Promise<T | null> {
  const base = await getApiBase();
  if (base === null) return null;

  const token = await getApiToken();
  const url = `${base}${path}`;

  try {
    const res = await fetch(url, {
      method: options.method || 'GET',
      headers: buildHeaders(token),
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    if (!res.ok) {
      console.warn(`API ${options.method || 'GET'} ${path} failed: ${res.status}`);
      return null;
    }
    if (res.status === 204) return {} as T;
    return (await res.json()) as T;
  } catch (error) {
    console.warn(`API ${path} unavailable, using local cache`, error);
    return null;
  }
}

export async function fetchRemoteState(): Promise<ApiState | null> {
  return apiRequest<ApiState>('/api/state');
}

export async function remoteUpsertCard(card: {
  es?: string;
  en?: string;
  spanishWord?: string;
  englishWord?: string;
  pileName?: string;
  markedKnown?: boolean;
  source?: string;
  exampleEs?: string;
  exampleEn?: string;
  id?: string;
}): Promise<{ card: Flashcard; pile: Pile } | null> {
  return apiRequest('/api/cards/upsert', { method: 'POST', body: card });
}

export async function remotePatchCard(
  id: string,
  patch: Partial<Flashcard>
): Promise<Flashcard | null> {
  return apiRequest(`/api/cards/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: patch,
  });
}

export async function remoteDeleteCard(id: string): Promise<boolean> {
  const result = await apiRequest(`/api/cards/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return result !== null;
}

export async function remoteRecordAttempt(
  id: string,
  success: boolean,
  direction: 'en-to-es' | 'es-to-en'
): Promise<Flashcard | null> {
  return apiRequest(`/api/cards/${encodeURIComponent(id)}/attempt`, {
    method: 'POST',
    body: { success, direction },
  });
}

export async function remoteSavePile(pile: { name: string; category?: string }): Promise<Pile | null> {
  return apiRequest('/api/piles', { method: 'POST', body: pile });
}
