import { useEffect, useState } from 'react';
import type { SessionResult } from '../types';

import {
  saveScore,
  getBestScore,
  getRecentScores,
  loadScores,
} from '../utils/localScores';

function getMostMissedWords(result: SessionResult, charLog?: string[]) {
  if (result.mode !== 'word' || !charLog) return [];
  const wordMisses: Record<string, number> = {};
  for (const word of charLog) {
    wordMisses[word] = (wordMisses[word] || 0) + 1;
  }
  return Object.entries(wordMisses)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([word, count]) => ({ word, count }));
}

interface Props {
  result: SessionResult;
  onTryAgain: () => void;
  onNewWords: () => void;
  theme: 'dark' | 'light';
  charMissedLog?: string[]; // optional: word mode, pass in the list of missed words if available!
}

export default function ResultsScreen({
  result,
  onTryAgain,
  onNewWords,
  theme,
  charMissedLog,
}: Props) {
  const isDark = theme === 'dark';
  const card = isDark ? 'bg-zinc-800 border-zinc-700' : 'bg-white border-zinc-200';
  const labelCls = isDark ? 'text-zinc-400' : 'text-zinc-500';
  const valueCls = isDark ? 'text-zinc-100' : 'text-zinc-900';

  const duration =
    result.timerSeconds > 0
      ? `${result.timerSeconds}s timed`
      : `${Math.round(result.elapsedSeconds)}s untimed`;

  // High score stuff
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [showHighScores, setShowHighScores] = useState(false);
  const [scoresThisKey, setScoresThisKey] = useState<SessionResult[]>([]);

  useEffect(() => {
    saveScore(result);
    const best = getBestScore(result);
    setIsNewRecord(best?.wpm === result.wpm);
    // Get local top 7 scores for this mode+seed
    const all = loadScores();
    const key = `${result.mode}_${result.seedInput}`;
    setScoresThisKey(all[key] || []);
  }, [result]);

  // Animate WPM count up
  const [wpmDisplay, setWpmDisplay] = useState(0);
  useEffect(() => {
    let raf: any; let n = 0;
    function animate() {
      n += Math.max(1, Math.round(result.wpm/17));
      if (n < result.wpm) {
        setWpmDisplay(n);
        raf = requestAnimationFrame(animate);
      } else {
        setWpmDisplay(result.wpm);
      }
    }
    animate();
    return () => raf && cancelAnimationFrame(raf);
  }, [result.wpm]);

  // Per-word misses
  const topMisses = getMostMissedWords(result, charMissedLog);

  return (
    <div className="flex flex-col items-center gap-6 py-4 animate-fadein">
      <div className="text-center">
        <h2 className={`text-2xl font-bold ${valueCls}`}>Session Complete</h2>
        <p className={`text-sm mt-1 ${labelCls}`}>
          {result.mode === 'word' ? 'Word-by-word' : 'Passage'} mode &mdash; {duration}
        </p>
        {result.seedInput && (
          <p className={`text-xs mt-0.5 ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}>
            Seed: &ldquo;{result.seedInput}&rdquo;
          </p>
        )}
      </div>

      {/* New record notification */}
      {isNewRecord && (
        <div className="text-center text-emerald-500 font-bold text-lg mt-3 animate-bounce">
          🎉 New Personal Best! 🎉
        </div>
      )}

      {/* Main metric — WPM */}
      <div className={`rounded-2xl border p-6 text-center w-full max-w-xs ${card}`}>
        <div className={`text-7xl font-bold tabular-nums transition-all duration-200 ${isDark ? 'text-indigo-400' : 'text-indigo-600'}`}>
          {wpmDisplay}
        </div>
        <div className={`text-sm mt-1 ${labelCls}`}>words per minute</div>
      </div>

      {/* Detail grid */}
      <div className={`grid grid-cols-2 gap-3 w-full max-w-xs`}>
        <MetricCard label="Accuracy" value={`${result.accuracy}%`} color="emerald" theme={theme} />
        <MetricCard label="Errors" value={result.errors} color="red" theme={theme} />
        <MetricCard label="Correct Chars" value={result.correctChars} color="indigo" theme={theme} />
        <MetricCard label="Total Typed" value={result.totalTyped} color="zinc" theme={theme} />
      </div>

      {/* Per-word misses (word mode only + if data given) */}
      {topMisses.length > 0 && (
        <div className="mt-2 text-xs text-center w-full max-w-sm">
          <div className={isDark ? "text-zinc-400" : "text-zinc-500"}>Most missed words:</div>
          <div className="flex gap-2 flex-wrap justify-center mt-1">
            {topMisses.map(({ word, count }) => (
              <div key={word} className="px-2 py-1 bg-red-500/10 rounded-md border border-red-400/30 text-red-500 font-mono flex items-center gap-1">
                <span>{word}</span>
                <span className="text-xs opacity-70">×{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* High scores button */}
      <button
        onClick={() => setShowHighScores(true)}
        className="mt-2 text-xs underline text-indigo-400 hover:text-indigo-500 transition-colors"
      >
        View High Scores ({result.mode}, &ldquo;{result.seedInput || 'any'}&rdquo;)
      </button>

      {/* Actions */}
      <div className="flex gap-3 w-full max-w-xs">
        <button
          onClick={onTryAgain}
          className="flex-1 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-3 font-semibold transition-colors"
        >
          Try Again
        </button>
        <button
          onClick={onNewWords}
          className={`flex-1 rounded-xl border px-4 py-3 font-semibold transition-colors ${
            isDark
              ? 'border-zinc-600 hover:bg-zinc-800 text-zinc-300'
              : 'border-zinc-300 hover:bg-zinc-100 text-zinc-700'
          }`}
        >
          New Words
        </button>
      </div>

      {/* High Scores Modal */}
      {showHighScores && (
        <div className="fixed inset-0 z-30 bg-black/50 flex items-center justify-center"
             onClick={() => setShowHighScores(false)}>
          <div
            className={`rounded-2xl p-6 border max-w-md w-full ${isDark ? 'bg-zinc-900 border-zinc-700' : 'bg-white border-zinc-200'} animate-fadein`}
            onClick={e => e.stopPropagation()}
          >
            <div className="font-bold mb-2">High Scores ({result.mode}, &ldquo;{result.seedInput || 'any'}&rdquo;)</div>
            <ol className="space-y-1 list-decimal ml-6">
              {scoresThisKey.length === 0 && (
                <li className="text-zinc-400 italic">No scores yet.</li>
              )}
              {scoresThisKey.map((score, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="font-mono font-semibold">{score.wpm} wpm</span>
                  <span className="text-xs ml-2 text-zinc-500">{score.accuracy}%</span>
                  <span className="text-xs ml-4 text-zinc-500">
                    {score.timerSeconds > 0 ? `${score.timerSeconds}s` : `${Math.round(score.elapsedSeconds)}s`}
                  </span>
                </li>
              ))}
            </ol>
            <button
              onClick={() => setShowHighScores(false)}
              className="mt-4 px-3 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-500 transition-colors text-sm font-medium"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  color,
  theme,
}: {
  label: string;
  value: string | number;
  color: 'emerald' | 'red' | 'indigo' | 'zinc';
  theme: 'dark' | 'light';
}) {
  const isDark = theme === 'dark';
  const colorMap: Record<string, string> = {
    emerald: 'text-emerald-400',
    red: 'text-red-400',
    indigo: isDark ? 'text-indigo-400' : 'text-indigo-600',
    zinc: isDark ? 'text-zinc-300' : 'text-zinc-700',
  };

  return (
    <div className={`rounded-xl border p-4 flex flex-col gap-1 ${isDark ? 'bg-zinc-800 border-zinc-700' : 'bg-white border-zinc-200'}`}>
      <span className={`text-xs ${isDark ? 'text-zinc-500' : 'text-zinc-400'}`}>{label}</span>
      <span className={`text-2xl font-bold tabular-nums ${colorMap[color]}`}>{value}</span>
    </div>
  );
}
