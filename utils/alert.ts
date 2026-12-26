import { Alert, Platform } from 'react-native';

type AlertButton = {
  text: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
};

/**
 * Alert.alert is a no-op on Expo web. Use window.alert/confirm there so
 * study errors, empty sessions, and delete confirmations actually show.
 */
export function appAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[]
): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const text = message ? `${title}\n\n${message}` : title;
    const cancel = buttons?.find((b) => b.style === 'cancel');
    const action =
      buttons?.find((b) => b.style === 'destructive') ||
      buttons?.find((b) => b !== cancel && b.style !== 'cancel') ||
      buttons?.[buttons.length - 1];

    if (buttons && buttons.length >= 2) {
      if (window.confirm(text)) {
        action?.onPress?.();
      } else {
        cancel?.onPress?.();
      }
      return;
    }

    window.alert(text);
    action?.onPress?.();
    return;
  }

  Alert.alert(title, message, buttons);
}
