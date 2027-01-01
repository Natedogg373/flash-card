import { Linking, Platform } from 'react-native';

/** Same-origin portfolio at `/` (the reverse proxy serves it on this host). */
export const PORTFOLIO_URL = '/';

const NATIVE_PORTFOLIO_URL = 'https://nates-portfolio.pages.dev';

/**
 * Open Nate's portfolio. Web must stay in the same tab (window.location.href);
 * native uses Linking.openURL.
 */
export function openPortfolio(): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.location.href = PORTFOLIO_URL;
    return;
  }
  Linking.openURL(NATIVE_PORTFOLIO_URL);
}
