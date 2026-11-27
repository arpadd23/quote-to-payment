// The only thing the page remembers: the visitor's theme choice, in this browser.
// public/theme-init.js reads the same key before the first paint.

export type Theme = 'dark' | 'light';

export const THEME_KEY = 'theme';

/** The theme the HTML ships with (data-theme on <html>), and the static page's theme switch. */
export const DEFAULT_THEME: Theme = 'dark';

/** The part of Storage this module uses, so tests can pass a fake. */
export interface ThemeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readTheme(storage: ThemeStorage | undefined): Theme {
  try {
    const stored = storage?.getItem(THEME_KEY);
    return stored === 'light' || stored === 'dark' ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveTheme(storage: ThemeStorage | undefined, theme: Theme): void {
  try {
    storage?.setItem(THEME_KEY, theme);
  } catch {
    // Blocked storage only means the choice is not remembered.
  }
}

export function browserStorage(): ThemeStorage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', theme);
}
