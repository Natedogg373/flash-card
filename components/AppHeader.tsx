import React from 'react';
import { View, Text, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { openPortfolio } from '@/utils/portfolio';
import { exitStudySession } from '@/utils/studyNav';

export default function AppHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  const showTitle = width >= 380;
  const onStudyHome =
    pathname === '/' || pathname === '/index' || pathname === '/(tabs)' || pathname === '/(tabs)/index';

  const goHome = () => {
    exitStudySession();
    if (!onStudyHome) {
      router.replace('/');
    }
  };

  return (
    <View style={styles.header} accessibilityRole="header">
      <Pressable
        onPress={openPortfolio}
        style={({ pressed }) => [styles.portfolioLink, pressed && styles.pressed]}
        accessibilityRole="link"
        accessibilityLabel="Portfolio"
        testID="portfolio-link"
        hitSlop={8}>
        <Text style={styles.portfolioText} numberOfLines={1}>
          ← Portfolio
        </Text>
      </Pressable>

      <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
        {showTitle ? 'Spanish Flashcards' : ''}
      </Text>

      <Pressable
        onPress={goHome}
        style={({ pressed }) => [
          styles.homeButton,
          onStudyHome && styles.homeButtonActive,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel="Home, Study screen"
        testID="home-link"
        hitSlop={8}>
        <MaterialIcons name="home" size={18} color={onStudyHome ? '#fff' : '#007AFF'} />
        <Text style={[styles.homeText, onStudyHome && styles.homeTextActive]} numberOfLines={1}>
          Home
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    width: '100%',
    maxWidth: '100%',
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: '#fff',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#C7C7CC',
    gap: 4,
  },
  portfolioLink: {
    flexShrink: 0,
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 8,
    paddingVertical: 8,
    justifyContent: 'center',
    zIndex: 2,
  },
  portfolioText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#007AFF',
  },
  title: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    fontSize: 15,
    fontWeight: '700',
    color: '#1C1C1E',
    textAlign: 'center',
  },
  homeButton: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
    borderWidth: 1,
    borderColor: '#007AFF',
    backgroundColor: '#fff',
  },
  homeButtonActive: {
    backgroundColor: '#007AFF',
  },
  homeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#007AFF',
  },
  homeTextActive: {
    color: '#fff',
  },
  pressed: {
    opacity: 0.7,
  },
});
