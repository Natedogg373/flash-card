import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Platform,
} from 'react-native';
import { appAlert } from '@/utils/alert';
import { MaterialIcons } from '@expo/vector-icons';
import { speakSpanish, isSpeechAvailable } from '@/services/speech';
import { StudyDirection } from '@/types';

interface FlashcardProps {
  frontText: string;
  backText: string;
  direction: StudyDirection;
  exampleEs?: string;
  exampleEn?: string;
  spanishWord?: string;
  onSuccess: () => void;
  onFailure: () => void;
  showButtons?: boolean;
}

export default function Flashcard({
  frontText,
  backText,
  direction,
  exampleEs,
  exampleEn,
  spanishWord,
  onSuccess,
  onFailure,
  showButtons = true,
}: FlashcardProps) {
  const [isFlipped, setIsFlipped] = useState(false);
  const [flipAnimation] = useState(new Animated.Value(0));
  const answeringRef = useRef(false);

  // Parent remounts this component (via key) for the next card so we never
  // swap text mid-flip. Reset local state if the same instance is reused.
  useEffect(() => {
    answeringRef.current = false;
    setIsFlipped(false);
    flipAnimation.setValue(0);
  }, [frontText, backText, flipAnimation]);

  const flipCard = () => {
    if (isFlipped || answeringRef.current) return;

    Animated.spring(flipAnimation, {
      toValue: 1,
      friction: 8,
      tension: 10,
      useNativeDriver: true,
    }).start();

    setIsFlipped(true);
  };

  const handleAnswer = (success: boolean) => {
    if (answeringRef.current) return;
    answeringRef.current = true;
    if (success) {
      onSuccess();
    } else {
      onFailure();
    }
  };

  const handleSpeak = async (event?: { stopPropagation?: () => void }) => {
    event?.stopPropagation?.();
    const spoken = spanishWord || (direction === 'es-to-en' ? frontText : backText);
    const ok = await speakSpanish(spoken);
    if (!ok) {
      appAlert('Speech unavailable', 'This device does not support Spanish audio playback.');
    }
  };

  const frontInterpolate = flipAnimation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  const backInterpolate = flipAnimation.interpolate({
    inputRange: [0, 1],
    outputRange: ['180deg', '360deg'],
  });

  const frontAnimatedStyle = {
    transform: [{ rotateY: frontInterpolate }],
    opacity: flipAnimation.interpolate({
      inputRange: [0, 0.5, 1],
      outputRange: [1, 0, 0],
    }),
  };

  const backAnimatedStyle = {
    transform: [{ rotateY: backInterpolate }],
    opacity: flipAnimation.interpolate({
      inputRange: [0, 0.5, 1],
      outputRange: [0, 0, 1],
    }),
  };

  const frontIsSpanish = direction === 'es-to-en';
  const showSpeakerOnFront = frontIsSpanish;
  const showSpeakerOnBack = !frontIsSpanish;
  const speechReady = isSpeechAvailable() || Platform.OS !== 'web';

  const renderSpeaker = (onFront: boolean) => {
    if (!speechReady) return null;
    if (onFront && !showSpeakerOnFront) return null;
    if (!onFront && !showSpeakerOnBack) return null;
    return (
      <TouchableOpacity
        style={styles.speakerButton}
        onPress={handleSpeak}
        accessibilityLabel="Play Spanish pronunciation"
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        <MaterialIcons name="volume-up" size={26} color="#007AFF" />
      </TouchableOpacity>
    );
  };

  const exampleOnBack = direction === 'en-to-es'
    ? exampleEs
    : exampleEn;
  const exampleLabel = direction === 'en-to-es' ? 'Ejemplo' : 'Example';

  return (
    <View style={styles.container}>
      <View style={styles.cardContainer}>
        <Animated.View
          style={[styles.card, styles.cardSurface, frontAnimatedStyle]}
          pointerEvents={isFlipped ? 'none' : 'auto'}>
          <TouchableOpacity
            style={styles.cardContent}
            onPress={flipCard}
            activeOpacity={0.9}>
            <View style={[styles.langBadge, frontIsSpanish ? styles.badgeSpanish : styles.badgeEnglish]}>
              <Text style={styles.langBadgeText}>{frontIsSpanish ? 'SPANISH' : 'ENGLISH'}</Text>
            </View>
            {renderSpeaker(true)}
            <Text style={styles.cardText}>{frontText}</Text>
            <Text style={styles.hintText}>Tap to flip</Text>
          </TouchableOpacity>
        </Animated.View>

        <Animated.View
          style={[styles.card, styles.cardSurface, styles.cardBack, backAnimatedStyle]}
          pointerEvents={!isFlipped ? 'none' : 'auto'}>
          <View style={styles.cardContent}>
            <View style={[styles.langBadge, frontIsSpanish ? styles.badgeEnglish : styles.badgeSpanish]}>
              <Text style={styles.langBadgeText}>{frontIsSpanish ? 'ENGLISH' : 'SPANISH'}</Text>
            </View>
            {renderSpeaker(false)}
            <Text style={styles.cardText}>{backText}</Text>
            {exampleEs || exampleEn ? (
              <View style={styles.exampleBox}>
                {exampleEs ? (
                  <Text style={styles.exampleEs}>{exampleEs}</Text>
                ) : null}
                {exampleEn ? (
                  <Text style={styles.exampleEn}>{exampleEn}</Text>
                ) : null}
                {!(exampleEs && exampleEn) && exampleOnBack ? (
                  <Text style={styles.exampleLabel}>{exampleLabel}</Text>
                ) : null}
              </View>
            ) : null}
          </View>
        </Animated.View>
      </View>

      <View style={[styles.actionBar, !isFlipped && styles.actionBarHidden]} pointerEvents={isFlipped ? 'auto' : 'none'}>
        {showButtons ? (
          <>
            <TouchableOpacity
              style={[styles.actionButton, styles.failureButton]}
              onPress={() => handleAnswer(false)}
              accessibilityLabel="Mark wrong"
              disabled={!isFlipped}>
              <MaterialIcons name="close" size={28} color="#fff" />
              <Text style={styles.actionButtonText}>Wrong</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionButton, styles.successButton]}
              onPress={() => handleAnswer(true)}
              accessibilityLabel="Mark correct"
              disabled={!isFlipped}>
              <MaterialIcons name="check" size={28} color="#fff" />
              <Text style={styles.actionButtonText}>Correct</Text>
            </TouchableOpacity>
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    maxWidth: '100%',
    minWidth: 0,
  },
  cardContainer: {
    width: '100%',
    maxWidth: 420,
    height: 340,
    minWidth: 0,
  },
  card: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 6,
  },
  cardSurface: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  cardBack: {
    backgroundColor: '#FAFBFC',
  },
  cardContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  langBadge: {
    position: 'absolute',
    top: 16,
    left: 16,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  badgeSpanish: {
    backgroundColor: '#E8F4FF',
  },
  badgeEnglish: {
    backgroundColor: '#F3F0FF',
  },
  langBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: '#1C1C1E',
  },
  speakerButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F2F2F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: {
    fontSize: 34,
    fontWeight: '700',
    color: '#1C1C1E',
    textAlign: 'center',
    marginBottom: 10,
    width: '100%',
    flexShrink: 1,
  },
  hintText: {
    fontSize: 14,
    color: '#8E8E93',
    marginTop: 10,
  },
  exampleBox: {
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E5E5EA',
    width: '100%',
  },
  exampleEs: {
    fontSize: 16,
    color: '#1C1C1E',
    textAlign: 'center',
    fontStyle: 'italic',
    marginBottom: 4,
  },
  exampleEn: {
    fontSize: 14,
    color: '#636366',
    textAlign: 'center',
  },
  exampleLabel: {
    fontSize: 12,
    color: '#8E8E93',
    textAlign: 'center',
    marginTop: 4,
  },
  actionBar: {
    width: '100%',
    maxWidth: 420,
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
    minHeight: 56,
  },
  actionBarHidden: {
    opacity: 0,
  },
  actionButton: {
    flex: 1,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    gap: 8,
    paddingVertical: 14,
  },
  successButton: {
    backgroundColor: '#34C759',
  },
  failureButton: {
    backgroundColor: '#FF3B30',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
  },
});
