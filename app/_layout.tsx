import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { Platform, View, StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AppHeader from '@/components/AppHeader';

export default function RootLayout() {
  useEffect(() => {
    // Log for debugging and catch errors
    if (typeof window !== 'undefined') {
      console.log('App loaded on web platform');

      // Log any unhandled errors to help debug
      const originalError = window.onerror;
      window.onerror = (message, source, lineno, colno, error) => {
        console.error('JavaScript Error:', { message, source, lineno, colno, error });
        if (originalError) {
          return originalError(message, source, lineno, colno, error);
        }
        return false;
      };

      window.addEventListener('unhandledrejection', (event) => {
        console.error('Unhandled promise rejection:', event.reason);
      });
    }
  }, []);

  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={styles.safe}
        edges={Platform.OS === 'web' ? [] : ['top', 'left', 'right', 'bottom']}>
        <AppHeader />
        <View style={styles.body}>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          </Stack>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#fff',
  },
  body: {
    flex: 1,
  },
});
