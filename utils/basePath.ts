declare global {
  interface Window {
    __BASE_PATH__?: string;
  }
}

export function normalizeBasePath(value: string | null | undefined): string {
  if (value == null) return '';
  let s = String(value).trim();
  if (!s || s === '/') return '';
  if (!s.startsWith('/')) s = `/${s}`;
  s = s.replace(/\/+$/, '');
  return !s || s === '/' ? '' : s;
}

/**
 * Runtime public path of the web app ('' at origin root, '/cards' when prefixed).
 * Prefers the value the Node host injects into index.html.
 */
export function getBasePath(): string {
  if (typeof window === 'undefined') return '';
  if (typeof window.__BASE_PATH__ === 'string') {
    return normalizeBasePath(window.__BASE_PATH__);
  }
  try {
    const href = document.querySelector('base')?.getAttribute('href');
    if (href) {
      const path = new URL(href, window.location.origin).pathname;
      return normalizeBasePath(path);
    }
  } catch {
    // ignore
  }
  return '';
}
