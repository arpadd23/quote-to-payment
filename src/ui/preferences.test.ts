import { describe, expect, it } from 'vitest';
import { readTheme, saveTheme, THEME_KEY, type ThemeStorage } from './preferences';

function memoryStorage(): ThemeStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

const blocked: ThemeStorage = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
};

describe('theme preference', () => {
  it('defaults to dark, like the Owner’s site', () => {
    expect(readTheme(memoryStorage())).toBe('dark');
    expect(readTheme(undefined)).toBe('dark');
  });

  it('remembers the theme and nothing else', () => {
    const storage = memoryStorage();
    saveTheme(storage, 'light');
    expect(readTheme(storage)).toBe('light');
    expect([...storage.data.keys()]).toEqual([THEME_KEY]);
  });

  it('ignores a stored value it does not know', () => {
    const storage = memoryStorage();
    storage.setItem(THEME_KEY, 'sepia');
    expect(readTheme(storage)).toBe('dark');
  });

  it('keeps working when storage is blocked', () => {
    expect(readTheme(blocked)).toBe('dark');
    expect(() => saveTheme(blocked, 'light')).not.toThrow();
  });
});
