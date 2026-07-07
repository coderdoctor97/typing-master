// ─── Application Types ────────────────────────────────────────────────────────

export type PracticeMode = 'word' | 'passage';
export type TimerOption = 15 | 30 | 60 | 120 | 0 | 'custom';
export type ThemeMode = 'dark' | 'light';
export type AuthHeaderStyle = 'bearer' | 'custom';
export type PassageLength = 'short' | 'medium' | 'long';

export interface ApiSettings {
  baseUrl: string;
  apiKey: string;
  modelName: string;
  authHeaderStyle: AuthHeaderStyle;
  customHeaderName: string; // used when authHeaderStyle === 'custom'
}

export interface LiveStats {
  wpm: number;
  accuracy: number;
  errors: number;
  correctChars: number;
  totalTyped: number;
  elapsedSeconds: number;
}

export interface SessionResult extends LiveStats {
  totalCharsGenerated: number;
  mode: PracticeMode;
  seedInput: string;
  timerSeconds: number; // 0 = untimed
}

export interface CharState {
  char: string;
  status: 'pending' | 'correct' | 'incorrect' | 'current';
}
