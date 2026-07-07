import { useState, useEffect, useRef, useCallback } from 'react';
import type { LiveStats } from '../types';
import { computeStats } from '../utils/typing';

interface Props {
  words: string[];
  timerSeconds: number; // 0 = untimed
  onSessionEnd: (stats: LiveStats) => void;
  theme: 'dark' | 'light';
}

export default function WordMode({ words, timerSeconds, onSessionEnd, theme }: Props) {
  const isDark = theme === 'dark';

  const [wordIndex, setWordIndex] = useState(0);
  const [inputValue, setInputValue] = useState('');
  const [stats, setStats] = useState<LiveStats>({ wpm: 0, accuracy: 100, errors: 0, correctChars: 0, totalTyped: 0, elapsedSeconds: 0 });
  const [startTime, setStartTime] = useState<number | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(timerSeconds);
  const [sessionEnded, setSessionEnded] = useState(false);

  // Accumulated stats across words
  const correctCharsRef = useRef(0);
  const errorsRef = useRef(0);
  const totalTypedRef = useRef(0);
  const startTimeRef = useRef<number | null>(null);
  const sessionEndedRef = useRef(false);

  const inputRef = useRef<HTMLInputElement>(null);

  const endSession = useCallback(() => {
    if (sessionEndedRef.current) return;
    sessionEndedRef.current = true;
    setSessionEnded(true);
    const finalStats = computeStats(correctCharsRef.current, errorsRef.current, totalTypedRef.current, startTimeRef.current);
    onSessionEnd(finalStats);
  }, [onSessionEnd]);

  // Timer countdown
  useEffect(() => {
    if (timerSeconds === 0 || !startTime) return;
    if (sessionEnded) return;

    const interval = setInterval(() => {
      const elapsed = (Date.now() - startTime) / 1000;
      const left = Math.max(0, timerSeconds - elapsed);
      setTimeLeft(Math.ceil(left));
      if (left <= 0) {
        clearInterval(interval);
        endSession();
      }
    }, 100);

    return () => clearInterval(interval);
  }, [startTime, timerSeconds, sessionEnded, endSession]);

  // Live stats update
  useEffect(() => {
    if (!startTime) return;
    const interval = setInterval(() => {
      const s = computeStats(correctCharsRef.current, errorsRef.current, totalTypedRef.current, startTimeRef.current);
      setStats(s);
    }, 500);
    return () => clearInterval(interval);
  }, [startTime]);

  useEffect(() => {
    inputRef.current?.focus();
  }, [wordIndex]);

  const currentWord = words[wordIndex] ?? '';

  function handleInput(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;

    // Start timer on first keypress
    if (!startTime && val.length > 0) {
      const now = Date.now();
      setStartTime(now);
      startTimeRef.current = now;
      setTimeLeft(timerSeconds);
    }

    setInputValue(val);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (sessionEnded) return;

    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      submitWord();
    }
  }

  function submitWord() {
    if (!inputValue.trim()) return;

    const typed = inputValue.trim();
    const target = currentWord;

    // Count correct chars and errors using longest common sequence approach
    let correct = 0;
    let errors = 0;
    const len = Math.max(typed.length, target.length);
    for (let i = 0; i < len; i++) {
      if (i < typed.length && i < target.length) {
        if (typed[i] === target[i]) correct++;
        else errors++;
      } else {
        errors++; // extra or missing chars
      }
    }

    correctCharsRef.current += correct;
    errorsRef.current += errors;
    totalTypedRef.current += typed.length;

    const nextIndex = wordIndex + 1;
    setInputValue('');

    if (nextIndex >= words.length) {
      setWordIndex(nextIndex);
      endSession();
    } else {
      setWordIndex(nextIndex);
    }
  }

  // Render character-by-character comparison for current input vs current word
  function renderCurrentWord() {
    const chars = currentWord.split('');
    return chars.map((char, i) => {
      let cls = isDark ? 'text-zinc-500' : 'text-zinc-400';
      if (i < inputValue.length) {
        cls = inputValue[i] === char
          ? (isDark ? 'text-emerald-400' : 'text-emerald-600')
          : 'text-red-500';
      } else if (i === inputValue.length) {
        cls = isDark ? 'text-zinc-100 border-b-2 border-indigo-400' : 'text-zinc-900 border-b-2 border-indigo-500';
      }
      return (
        <span key={i} className={`transition-colors ${cls}`}>
          {char}
        </span>
      );
    });
  }

  const bg = isDark ? 'bg-zinc-800/50' : 'bg-zinc-100';
  const inputCls = isDark
    ? 'bg-zinc-800 border-zinc-600 text-zinc-100 focus:border-indigo-500 placeholder-zinc-600'
    : 'bg-white border-zinc-300 text-zinc-900 focus:border-indigo-500 placeholder-zinc-400';

  return (
    <div className="flex flex-col gap-6">
      {/* Stats bar */}
      <div className={`flex gap-4 rounded-xl p-3 text-sm ${bg} flex-wrap`}>
        <StatChip label="WPM" value={stats.wpm} theme={theme} />
        <StatChip label="Accuracy" value={`${stats.accuracy}%`} theme={theme} />
        <StatChip label="Errors" value={stats.errors} theme={theme} accent="red" />
        <StatChip label="Words" value={`${wordIndex}/${words.length}`} theme={theme} />
        {timerSeconds > 0 && (
          <StatChip label="Time" value={`${timeLeft}s`} theme={theme} accent={timeLeft <= 5 ? 'red' : undefined} />
        )}
      </div>

      {/* Word display */}
      <div className="flex flex-col items-center gap-6 py-8">
        {/* Upcoming words */}
        <div className="flex gap-3 flex-wrap justify-center opacity-40 text-lg">
          {words.slice(Math.max(0, wordIndex - 2), wordIndex).map((w, i) => (
            <span key={i} className={`line-through ${isDark ? 'text-zinc-500' : 'text-zinc-400'}`}>{w}</span>
          ))}
        </div>

        {/* Current word */}
        <div className="text-5xl md:text-6xl font-mono font-bold tracking-wider min-h-[72px] flex items-center">
          {wordIndex < words.length ? renderCurrentWord() : (
            <span className={isDark ? 'text-zinc-500' : 'text-zinc-400'}>Done!</span>
          )}
        </div>

        {/* Next few words */}
        <div className={`flex gap-3 flex-wrap justify-center text-lg ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}>
          {words.slice(wordIndex + 1, wordIndex + 5).map((w, i) => (
            <span key={i}>{w}</span>
          ))}
        </div>
      </div>

      {/* Input */}
      <input
        ref={inputRef}
        type="text"
        value={inputValue}
        onChange={handleInput}
        onKeyDown={handleKeyDown}
        disabled={sessionEnded || wordIndex >= words.length}
        placeholder={wordIndex >= words.length ? 'Session complete!' : 'Type the word above, then press Space or Enter'}
        className={`w-full rounded-xl border-2 px-4 py-3 text-lg text-center font-mono outline-none transition-colors ${inputCls}`}
      />

      <p className={`text-center text-xs ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}>
        Press Space or Enter to advance to the next word
      </p>
    </div>
  );
}

function StatChip({
  label,
  value,
  theme,
  accent,
}: {
  label: string;
  value: string | number;
  theme: 'dark' | 'light';
  accent?: 'red';
}) {
  const isDark = theme === 'dark';
  const valueColor = accent === 'red'
    ? 'text-red-400'
    : isDark ? 'text-indigo-400' : 'text-indigo-600';
  return (
    <div className="flex flex-col items-center gap-0.5 min-w-[52px]">
      <span className={`text-xs ${isDark ? 'text-zinc-500' : 'text-zinc-400'}`}>{label}</span>
      <span className={`font-semibold tabular-nums ${valueColor}`}>{value}</span>
    </div>
  );
}
