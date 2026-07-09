// src/utils/localScores.ts
import type { SessionResult } from '../types';

const SCORES_KEY = 'seedtype_highscores';

type ScoresByModeAndSeed = Record<string, SessionResult[]>;

export function loadScores(): ScoresByModeAndSeed {
  try {
    return JSON.parse(localStorage.getItem(SCORES_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export function saveScore(result: SessionResult) {
  const scores = loadScores();
  const key = `${result.mode}_${result.seedInput}`;
  if (!scores[key]) scores[key] = [];
  // Add date
  (result as any).savedAt = Date.now();
  scores[key].push(result);
  // Keep only the best 7 records per mode+seed
  scores[key] = scores[key]
    .sort((a, b) => b.wpm - a.wpm)
    .slice(0, 7);
  localStorage.setItem(SCORES_KEY, JSON.stringify(scores));
}

export function getBestScore(result: SessionResult): SessionResult | undefined {
  const scores = loadScores();
  const key = `${result.mode}_${result.seedInput}`;
  return scores[key]?.[0];
}

export function getRecentScores(): SessionResult[] {
  const scores: SessionResult[] = [];
  const byKey = loadScores();
  Object.values(byKey).forEach(arr => scores.push(...arr));
  // sort by date descending
  return scores.sort((a, b) => ((b as any).savedAt ?? 0) - ((a as any).savedAt ?? 0)).slice(0, 10);
}
