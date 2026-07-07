import type { SessionResult } from '../types';

interface Props {
  result: SessionResult;
  onTryAgain: () => void;
  onNewWords: () => void;
  theme: 'dark' | 'light';
}

export default function ResultsScreen({ result, onTryAgain, onNewWords, theme }: Props) {
  const isDark = theme === 'dark';
  const card = isDark ? 'bg-zinc-800 border-zinc-700' : 'bg-white border-zinc-200';
  const labelCls = isDark ? 'text-zinc-400' : 'text-zinc-500';
  const valueCls = isDark ? 'text-zinc-100' : 'text-zinc-900';

  const duration = result.timerSeconds > 0
    ? `${result.timerSeconds}s timed`
    : `${Math.round(result.elapsedSeconds)}s untimed`;

  return (
    <div className="flex flex-col items-center gap-6 py-4">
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

      {/* Main metric — WPM */}
      <div className={`rounded-2xl border p-6 text-center w-full max-w-xs ${card}`}>
        <div className={`text-7xl font-bold tabular-nums ${isDark ? 'text-indigo-400' : 'text-indigo-600'}`}>
          {result.wpm}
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
