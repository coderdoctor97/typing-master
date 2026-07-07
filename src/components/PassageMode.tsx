import { useState, useEffect, useRef, useCallback } from 'react';
import type { CharState, LiveStats } from '../types';
import { buildCharStates, computeStats } from '../utils/typing';

interface Props {
  passage: string;
  timerSeconds: number; // 0 = untimed
  onSessionEnd: (stats: LiveStats) => void;
  theme: 'dark' | 'light';
}

export default function PassageMode({ passage, timerSeconds, onSessionEnd, theme }: Props) {
  const isDark = theme === 'dark';

  const [chars, setChars] = useState<CharState[]>(() => buildCharStates(passage));
  const [cursor, setCursor] = useState(0);
  const [stats, setStats] = useState<LiveStats>({ wpm: 0, accuracy: 100, errors: 0, correctChars: 0, totalTyped: 0, elapsedSeconds: 0 });
  const [startTime, setStartTime] = useState<number | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(timerSeconds);
  const [sessionEnded, setSessionEnded] = useState(false);

  // Mutable refs for stat accumulation (avoids stale closures in timers)
  const correctCharsRef = useRef(0);
  const errorsRef = useRef(0);
  const totalTypedRef = useRef(0);
  const startTimeRef = useRef<number | null>(null);
  const sessionEndedRef = useRef(false);
  const cursorRef = useRef(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeCursorRef = useRef<HTMLSpanElement>(null);

  const endSession = useCallback(() => {
    if (sessionEndedRef.current) return;
    sessionEndedRef.current = true;
    setSessionEnded(true);
    const finalStats = computeStats(correctCharsRef.current, errorsRef.current, totalTypedRef.current, startTimeRef.current);
    onSessionEnd(finalStats);
  }, [onSessionEnd]);

  // Timer countdown
  useEffect(() => {
    if (timerSeconds === 0 || !startTime || sessionEnded) return;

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
    }, 300);
    return () => clearInterval(interval);
  }, [startTime]);

  // Auto-scroll cursor into view
  useEffect(() => {
    activeCursorRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [cursor]);

  // Re-initialize when passage changes
  useEffect(() => {
    setChars(buildCharStates(passage));
    setCursor(0);
    cursorRef.current = 0;
    setStartTime(null);
    startTimeRef.current = null;
    setTimeLeft(timerSeconds);
    setSessionEnded(false);
    sessionEndedRef.current = false;
    correctCharsRef.current = 0;
    errorsRef.current = 0;
    totalTypedRef.current = 0;
    setStats({ wpm: 0, accuracy: 100, errors: 0, correctChars: 0, totalTyped: 0, elapsedSeconds: 0 });
    inputRef.current?.focus();
  }, [passage, timerSeconds]);

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (sessionEnded) return;

    const key = e.key;

    // Ignore modifier-only or navigation keys that we don't handle
    if (key === 'Shift' || key === 'Control' || key === 'Alt' || key === 'Meta') return;
    if (key === 'Tab') { e.preventDefault(); return; }

    // Start timer on first keypress
    if (!startTimeRef.current) {
      const now = Date.now();
      setStartTime(now);
      startTimeRef.current = now;
    }

    if (key === 'Backspace') {
      e.preventDefault();
      if (cursorRef.current === 0) return;

      const newCursor = cursorRef.current - 1;
      cursorRef.current = newCursor;
      setCursor(newCursor);

      setChars((prev) => {
        const next = [...prev];
        // Uncount if it was typed
        if (next[newCursor].status === 'correct') {
          correctCharsRef.current = Math.max(0, correctCharsRef.current - 1);
          totalTypedRef.current = Math.max(0, totalTypedRef.current - 1);
        } else if (next[newCursor].status === 'incorrect') {
          errorsRef.current = Math.max(0, errorsRef.current - 1);
          totalTypedRef.current = Math.max(0, totalTypedRef.current - 1);
        }
        next[newCursor] = { ...next[newCursor], status: 'pending' };
        return next;
      });
      return;
    }

    // Only process single printable characters
    if (key.length !== 1) return;

    e.preventDefault();

    const pos = cursorRef.current;
    if (pos >= chars.length) return;

    const expected = chars[pos].char;
    const isCorrect = key === expected;

    if (isCorrect) correctCharsRef.current++;
    else errorsRef.current++;
    totalTypedRef.current++;

    const newCursor = pos + 1;
    cursorRef.current = newCursor;
    setCursor(newCursor);

    setChars((prev) => {
      const next = [...prev];
      next[pos] = { ...next[pos], status: isCorrect ? 'correct' : 'incorrect' };
      return next;
    });

    if (newCursor >= chars.length) {
      endSession();
    }
  }

  function handleContainerClick() {
    inputRef.current?.focus();
  }

  const bg = isDark ? 'bg-zinc-800/50' : 'bg-zinc-100';

  return (
    <div className="flex flex-col gap-5">
      {/* Stats bar */}
      <div className={`flex gap-4 rounded-xl p-3 text-sm ${bg} flex-wrap`}>
        <StatChip label="WPM" value={stats.wpm} theme={theme} />
        <StatChip label="Accuracy" value={`${stats.accuracy}%`} theme={theme} />
        <StatChip label="Errors" value={stats.errors} theme={theme} accent="red" />
        <StatChip label="Chars" value={`${cursor}/${chars.length}`} theme={theme} />
        {timerSeconds > 0 && (
          <StatChip label="Time" value={`${timeLeft}s`} theme={theme} accent={timeLeft <= 5 ? 'red' : undefined} />
        )}
      </div>

      {/* Passage display */}
      <div
        ref={containerRef}
        onClick={handleContainerClick}
        className={`relative rounded-xl p-5 cursor-text max-h-64 overflow-y-auto leading-relaxed text-xl md:text-2xl font-mono tracking-wide select-none ${
          isDark ? 'bg-zinc-800 border border-zinc-700' : 'bg-white border border-zinc-200'
        }`}
      >
        {/* Hidden input — captures all keystrokes */}
        <input
          ref={inputRef}
          onKeyDown={handleKeyDown}
          readOnly
          className="absolute opacity-0 w-0 h-0 p-0 m-0 border-0 outline-none"
          aria-label="Typing input"
          autoFocus
        />

        {chars.map((charState, i) => {
          const isCurrent = i === cursor && !sessionEnded;
          let cls = '';

          if (charState.status === 'correct') {
            cls = isDark ? 'text-emerald-400' : 'text-emerald-600';
          } else if (charState.status === 'incorrect') {
            cls = 'text-red-500 bg-red-500/20 rounded-sm';
          } else if (isCurrent) {
            cls = isDark
              ? 'text-zinc-100 border-b-2 border-indigo-400'
              : 'text-zinc-900 border-b-2 border-indigo-500';
          } else {
            cls = isDark ? 'text-zinc-500' : 'text-zinc-400';
          }

          return (
            <span
              key={i}
              ref={isCurrent ? activeCursorRef : undefined}
              className={`transition-colors ${cls}`}
            >
              {charState.char === ' ' ? '\u00A0' : charState.char}
            </span>
          );
        })}

        {/* Blinking cursor indicator */}
        {!sessionEnded && cursor < chars.length && (
          <span
            className="inline-block w-0.5 h-6 bg-indigo-400 animate-pulse ml-0.5 align-middle"
            style={{ verticalAlign: 'text-bottom' }}
          />
        )}
      </div>

      <p className={`text-center text-xs ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}>
        Click the text area and start typing. Backspace to correct mistakes.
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
