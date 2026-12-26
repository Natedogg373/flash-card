import { Platform } from 'react-native';
import * as Speech from 'expo-speech';

type SpeechSynthesisLike = {
  speak: (utterance: unknown) => void;
  cancel: () => void;
  getVoices: () => Array<{ lang: string }>;
};

function getWebSpeech(): SpeechSynthesisLike | null {
  if (typeof window === 'undefined') return null;
  const synth = (window as unknown as { speechSynthesis?: SpeechSynthesisLike }).speechSynthesis;
  return synth ?? null;
}

function speakWithWebApi(text: string, lang: string): boolean {
  const synth = getWebSpeech();
  if (!synth) return false;

  try {
    const UtteranceCtor = (window as unknown as {
      SpeechSynthesisUtterance?: new (text: string) => {
        lang: string;
        voice?: { lang: string } | null;
      };
    }).SpeechSynthesisUtterance;
    if (!UtteranceCtor) return false;

    const utterance = new UtteranceCtor(text);
    utterance.lang = lang;
    const voices = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
    const match =
      voices.find((v) => v.lang === lang) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('es'));
    if (match) utterance.voice = match;
    synth.cancel();
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function isSpeechAvailable(): boolean {
  if (getWebSpeech()) return true;
  if (Platform.OS !== 'web') return true;
  return false;
}

export async function speakSpanish(text: string): Promise<boolean> {
  const trimmed = (text || '').trim();
  if (!trimmed) return false;

  if (Platform.OS === 'web') {
    if (
      speakWithWebApi(trimmed, 'es-MX') ||
      speakWithWebApi(trimmed, 'es-US') ||
      speakWithWebApi(trimmed, 'es-ES')
    ) {
      return true;
    }
  }

  try {
    Speech.speak(trimmed, { language: 'es-MX', pitch: 1.0, rate: 0.9 });
    return true;
  } catch {
    return (
      speakWithWebApi(trimmed, 'es-MX') ||
      speakWithWebApi(trimmed, 'es-US') ||
      speakWithWebApi(trimmed, 'es-ES')
    );
  }
}
