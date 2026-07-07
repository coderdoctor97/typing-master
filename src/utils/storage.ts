// ─── localStorage helpers ─────────────────────────────────────────────────────
// API settings are stored ONLY in the user's own browser localStorage.
// They are never transmitted anywhere except to the user's own configured endpoint.

import type { ApiSettings } from '../types';

const SETTINGS_KEY = 'seedtype_api_settings';
const THEME_KEY = 'seedtype_theme';
const SEED_KEY = 'seedtype_last_seed';

export const DEFAULT_SETTINGS: ApiSettings = {
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  modelName: 'gpt-4o-mini',
  authHeaderStyle: 'bearer',
  customHeaderName: 'x-api-key',
};

export function loadSettings(): ApiSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: ApiSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadTheme(): 'dark' | 'light' {
  return (localStorage.getItem(THEME_KEY) as 'dark' | 'light') ?? 'dark';
}

export function saveTheme(theme: 'dark' | 'light'): void {
  localStorage.setItem(THEME_KEY, theme);
}

export function loadLastSeed(): string {
  return localStorage.getItem(SEED_KEY) ?? '';
}

export function saveLastSeed(seed: string): void {
  localStorage.setItem(SEED_KEY, seed);
}
