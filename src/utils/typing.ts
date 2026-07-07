// ─── Typing / WPM / Accuracy Utilities ───────────────────────────────────────

import type { CharState, LiveStats } from '../types';

/** Build an array of CharState objects from raw text */
export function buildCharStates(text: string): CharState[] {
  return text.split('').map((char) => ({ char, status: 'pending' as const }));
}

/** Compute WPM from correct characters typed and elapsed seconds */
export function computeWpm(correctChars: number, elapsedSeconds: number): number {
  if (elapsedSeconds < 1) return 0;
  // Standard: 1 word = 5 characters
  const words = correctChars / 5;
  const minutes = elapsedSeconds / 60;
  return Math.round(words / minutes);
}

/** Compute accuracy as a percentage */
export function computeAccuracy(correctChars: number, totalTyped: number): number {
  if (totalTyped === 0) return 100;
  return Math.round((correctChars / totalTyped) * 100);
}

/** Compute live stats from current state */
export function computeStats(
  correctChars: number,
  errors: number,
  totalTyped: number,
  startTime: number | null
): LiveStats {
  const elapsedSeconds = startTime ? (Date.now() - startTime) / 1000 : 0;
  return {
    wpm: computeWpm(correctChars, elapsedSeconds),
    accuracy: computeAccuracy(correctChars, totalTyped),
    errors,
    correctChars,
    totalTyped,
    elapsedSeconds,
  };
}

/**
 * Client-side vocabulary validation.
 * Given seed input (letters or words) and generated text, check whether
 * every word in generated text can be spelled using only the characters
 * present in the seed (case-insensitive, reusable across words).
 *
 * Returns the list of disallowed words (empty if all pass).
 */
export function validateVocabulary(seedInput: string, generatedText: string): string[] {
  const seedLetters = new Set(seedInput.toLowerCase().replace(/[^a-z]/g, '').split(''));
  const words = generatedText
    .toLowerCase()
    .replace(/[^a-z\s]/g, '') // strip punctuation
    .split(/\s+/)
    .filter(Boolean);

  const disallowed: string[] = [];
  for (const word of words) {
    for (const char of word) {
      if (!seedLetters.has(char)) {
        disallowed.push(word);
        break;
      }
    }
  }
  return disallowed;
}

/** Sanitize generated text: lowercase, collapse whitespace, trim */
export function sanitizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/["""''`]/g, '') // remove smart quotes
    .replace(/[^\w\s.,!?'-]/g, '') // strip unusual chars
    .replace(/\s+/g, ' ')
    .trim();
}

/** Split text into words, preserving trailing punctuation as part of the word */
export function splitWords(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}
