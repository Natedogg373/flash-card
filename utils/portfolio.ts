import { Linking, Platform } from 'react-native';

export const PORTFOLIO_URL = 'https://nates-portfolio.pages.dev';

/**
 * Open Nate's portfolio. Web must stay in the same tab (window.location.href);
 * native uses Linking.openURL.
 */
export function openPortfolio(): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.location.href = PORTFOLIO_URL;
    return;
  }
  Linking.openURL(PORTFOLIO_URL);
}
