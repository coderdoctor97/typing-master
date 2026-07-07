import { useState, useCallback, useEffect } from 'react';
import type { PracticeMode, TimerOption, PassageLength, SessionResult, LiveStats } from './types';
import { loadSettings, saveSettings, loadTheme, saveTheme, loadLastSeed, saveLastSeed } from './utils/storage';
import { generateContent } from './utils/api';
import { validateVocabulary, sanitizeText, splitWords } from './utils/typing';
import SettingsPanel from './components/SettingsPanel';
import WordMode from './components/WordMode';
import PassageMode from './components/PassageMode';
import ResultsScreen from './components/ResultsScreen';
import type { ApiSettings } from './types';

// ── Constants ─────────────────────────────────────────────────────────────────
const TIMER_OPTIONS: { label: string; value: TimerOption }[] = [
  { label: '15s', value: 15 },
  { label: '30s', value: 30 },
  { label: '60s', value: 60 },
  { label: '120s', value: 120 },
  { label: 'Free', value: 0 },
  { label: 'Custom', value: 'custom' },
];

const PASSAGE_LENGTHS: { label: string; value: PassageLength }[] = [
  { label: 'Short (~30w)', value: 'short' },
  { label: 'Medium (~60w)', value: 'medium' },
  { label: 'Long (~120w)', value: 'long' },
];

// ── App ───────────────────────────────────────────────────────────────────────
type AppPhase = 'setup' | 'practicing' | 'results';

export default function App() {
  // ── Persisted settings ──────────────────────────────────────────────────
  const [theme, setTheme] = useState<'dark' | 'light'>(loadTheme);
  const [settings, setSettings] = useState<ApiSettings>(loadSettings);

  // ── UI state ────────────────────────────────────────────────────────────
  const [showSettings, setShowSettings] = useState(false);
  const [phase, setPhase] = useState<AppPhase>('setup');

  // ── Practice configuration ──────────────────────────────────────────────
  const [mode, setMode] = useState<PracticeMode>('passage');
  const [seedInput, setSeedInput] = useState(loadLastSeed);
  const [timerOption, setTimerOption] = useState<TimerOption>(60);
  const [customTimer, setCustomTimer] = useState('45');
  const [passageLength, setPassageLength] = useState<PassageLength>('medium');

  // ── Generated content ────────────────────────────────────────────────────
  const [generatedWords, setGeneratedWords] = useState<string[]>([]);
  const [generatedPassage, setGeneratedPassage] = useState('');

  // ── Generation state ─────────────────────────────────────────────────────
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState('');
  const [validationWarning, setValidationWarning] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  // ── Results ──────────────────────────────────────────────────────────────
  const [sessionResult, setSessionResult] = useState<SessionResult | null>(null);

  // ── Derived values ───────────────────────────────────────────────────────
  const effectiveTimerSeconds: number = (() => {
    if (timerOption === 0) return 0;
    if (timerOption === 'custom') {
      const n = parseInt(customTimer, 10);
      return isNaN(n) || n < 5 ? 30 : n;
    }
    return timerOption as number;
  })();

  // ── Theme persistence ────────────────────────────────────────────────────
  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    saveTheme(next);
  }

  // ── Settings handler ─────────────────────────────────────────────────────
  function handleSettingsChange(s: ApiSettings) {
    setSettings(s);
    saveSettings(s);
  }

  // Apply dark/light class to document root
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // ── Generate content ─────────────────────────────────────────────────────
  const handleGenerate = useCallback(async (forceRetry = false) => {
    const seed = seedInput.trim();
    if (!seed) {
      setGenerateError('Please enter seed letters or words before generating.');
      return;
    }

    saveLastSeed(seed);
    setGenerateError('');
    setValidationWarning('');
    setIsGenerating(true);
    if (forceRetry) setRetryCount((c) => c + 1);

    try {
      const rawText = await generateContent(settings, {
        seedInput: seed,
        mode: mode === 'word' ? 'words' : 'passage',
        wordCount: 25,
        passageLength,
      });

      const clean = sanitizeText(rawText);

      // ── Client-side vocabulary validation ──────────────────────────────
      // Check every word against the seed letters.
      const disallowed = validateVocabulary(seed, clean);
      if (disallowed.length > 0) {
        setValidationWarning(
          `Note: ${disallowed.length} word(s) may not strictly follow the seed constraint ` +
          `(${disallowed.slice(0, 5).join(', ')}${disallowed.length > 5 ? '...' : ''}). ` +
          `The AI sometimes adds common words. You can regenerate or continue.`
        );
      }

      if (mode === 'word') {
        const words = splitWords(clean);
        if (words.length === 0) throw new Error('No words returned. Try a different seed or model.');
        setGeneratedWords(words);
      } else {
        if (!clean) throw new Error('Empty passage returned. Try a different seed or model.');
        setGeneratedPassage(clean);
      }

      setPhase('practicing');
    } catch (err) {
      setGenerateError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsGenerating(false);
    }
  }, [seedInput, mode, passageLength, settings]);

  // ── Session end handler ──────────────────────────────────────────────────
  const handleSessionEnd = useCallback((stats: LiveStats) => {
    setSessionResult({
      ...stats,
      totalCharsGenerated: mode === 'word'
        ? generatedWords.join(' ').length
        : generatedPassage.length,
      mode,
      seedInput: seedInput.trim(),
      timerSeconds: effectiveTimerSeconds,
    });
    setPhase('results');
  }, [mode, generatedWords, generatedPassage, seedInput, effectiveTimerSeconds]);

  // ── Try again: same content ──────────────────────────────────────────────
  function handleTryAgain() {
    setPhase('practicing');
  }

  // ── New words: back to setup ─────────────────────────────────────────────
  function handleNewWords() {
    setPhase('setup');
    setGeneratedWords([]);
    setGeneratedPassage('');
    setGenerateError('');
    setValidationWarning('');
  }

  // ── Derived theme classes ────────────────────────────────────────────────
  const isDark = theme === 'dark';
  const bg = isDark ? 'bg-zinc-950' : 'bg-zinc-50';
  const surface = isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-200';
  const textPrimary = isDark ? 'text-zinc-100' : 'text-zinc-900';
  const textSecondary = isDark ? 'text-zinc-400' : 'text-zinc-500';
  const inputCls = isDark
    ? 'bg-zinc-800 border-zinc-700 text-zinc-100 placeholder-zinc-600 focus:border-indigo-500'
    : 'bg-white border-zinc-300 text-zinc-900 placeholder-zinc-400 focus:border-indigo-500';
  const btnSeg = (active: boolean) =>
    active
      ? 'bg-indigo-600 text-white shadow'
      : isDark
        ? 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
        : 'text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100';

  return (
    <div className={`min-h-screen ${bg} ${textPrimary} transition-colors duration-200`}>
      {/* Settings Modal */}
      {showSettings && (
        <SettingsPanel
          settings={settings}
          onSettingsChange={handleSettingsChange}
          onClose={() => setShowSettings(false)}
          theme={theme}
        />
      )}

      {/* ── Top bar ──────────────────────────────────────────────────────── */}
      <header className={`sticky top-0 z-40 border-b ${surface} transition-colors`}>
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          {/* Logo */}
          <div className="flex items-center gap-2 shrink-0">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-5 h-5 text-indigo-500" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 6h16M4 12h8M4 18h12" />
            </svg>
            <span className="font-bold text-base tracking-tight">SeedType</span>
          </div>

          {/* Mode tabs — only visible in setup/practicing */}
          {phase !== 'results' && (
            <div className={`flex rounded-lg p-0.5 gap-0.5 text-sm ${isDark ? 'bg-zinc-800' : 'bg-zinc-100'}`}>
              <button
                onClick={() => { setMode('word'); if (phase === 'practicing') handleNewWords(); }}
                className={`px-3 py-1.5 rounded-md font-medium transition-all ${btnSeg(mode === 'word')}`}
              >
                Word
              </button>
              <button
                onClick={() => { setMode('passage'); if (phase === 'practicing') handleNewWords(); }}
                className={`px-3 py-1.5 rounded-md font-medium transition-all ${btnSeg(mode === 'passage')}`}
              >
                Passage
              </button>
            </div>
          )}

          {/* Right actions */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Theme toggle */}
            <button
              onClick={toggleTheme}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${isDark ? 'hover:bg-zinc-800 text-zinc-400' : 'hover:bg-zinc-100 text-zinc-500'}`}
              aria-label="Toggle theme"
            >
              {isDark ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              )}
            </button>

            {/* Settings */}
            <button
              onClick={() => setShowSettings(true)}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${isDark ? 'hover:bg-zinc-800 text-zinc-400' : 'hover:bg-zinc-100 text-zinc-500'}`}
              aria-label="Open settings"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {/* ── Main content ──────────────────────────────────────────────────── */}
      <main className="max-w-3xl mx-auto px-4 py-6 flex flex-col gap-6">

        {/* ── RESULTS PHASE ─────────────────────────────────────────────── */}
        {phase === 'results' && sessionResult && (
          <ResultsScreen
            result={sessionResult}
            onTryAgain={handleTryAgain}
            onNewWords={handleNewWords}
            theme={theme}
          />
        )}

        {/* ── SETUP PHASE ───────────────────────────────────────────────── */}
        {phase === 'setup' && (
          <div className={`rounded-2xl border p-5 flex flex-col gap-5 ${surface}`}>
            <div>
              <h1 className={`text-lg font-semibold ${textPrimary}`}>Configure Practice</h1>
              <p className={`text-sm mt-0.5 ${textSecondary}`}>
                Enter seed letters or words. The AI will generate practice content using ONLY vocabulary built from them.
              </p>
            </div>

            {/* Seed input */}
            <div className="flex flex-col gap-1.5">
              <label className={`text-sm font-medium ${textSecondary}`}>
                Seed Letters / Words
              </label>
              <input
                type="text"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleGenerate(); }}
                placeholder="e.g.  aeiou  or  star  or  home run"
                className={`rounded-xl border px-4 py-3 text-base outline-none transition-colors ${inputCls}`}
              />
              <p className={`text-xs ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}>
                Examples: &ldquo;aeiou&rdquo; (vowels only) &middot; &ldquo;star&rdquo; (words from s,t,a,r) &middot; &ldquo;home&rdquo; &middot; &ldquo;qwerty&rdquo; (home row practice)
              </p>
            </div>

            {/* Timer options */}
            <div className="flex flex-col gap-2">
              <label className={`text-sm font-medium ${textSecondary}`}>Timer</label>
              <div className="flex gap-2 flex-wrap">
                {TIMER_OPTIONS.map((opt) => (
                  <button
                    key={String(opt.value)}
                    onClick={() => setTimerOption(opt.value)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all border ${
                      timerOption === opt.value
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : isDark
                          ? 'border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                          : 'border-zinc-300 text-zinc-500 hover:border-zinc-400 hover:text-zinc-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {timerOption === 'custom' && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="5"
                    max="600"
                    value={customTimer}
                    onChange={(e) => setCustomTimer(e.target.value)}
                    className={`w-24 rounded-lg border px-3 py-2 text-sm outline-none transition-colors ${inputCls}`}
                  />
                  <span className={`text-sm ${textSecondary}`}>seconds</span>
                </div>
              )}
            </div>

            {/* Passage length (only for passage mode) */}
            {mode === 'passage' && (
              <div className="flex flex-col gap-2">
                <label className={`text-sm font-medium ${textSecondary}`}>Passage Length</label>
                <div className="flex gap-2 flex-wrap">
                  {PASSAGE_LENGTHS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => setPassageLength(opt.value)}
                      className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all border ${
                        passageLength === opt.value
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : isDark
                            ? 'border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                            : 'border-zinc-300 text-zinc-500 hover:border-zinc-400 hover:text-zinc-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Error display */}
            {generateError && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3">
                <div className="flex gap-2 items-start">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4 text-red-400 shrink-0 mt-0.5" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <p className="text-sm text-red-400">{generateError}</p>
                </div>
                {generateError.toLowerCase().includes('api key') && (
                  <button
                    onClick={() => setShowSettings(true)}
                    className="mt-2 text-xs text-indigo-400 underline underline-offset-2"
                  >
                    Open Settings to configure your API key
                  </button>
                )}
              </div>
            )}

            {/* No API key nudge */}
            {!settings.apiKey.trim() && !generateError && (
              <div className={`rounded-xl border px-4 py-3 flex items-center gap-3 ${isDark ? 'border-amber-500/30 bg-amber-500/10' : 'border-amber-400/40 bg-amber-50'}`}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4 text-amber-400 shrink-0" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                </svg>
                <p className={`text-sm ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                  No API key configured.{' '}
                  <button onClick={() => setShowSettings(true)} className="underline underline-offset-2 font-medium">
                    Open Settings
                  </button>
                  {' '}to add one.
                </p>
              </div>
            )}

            {/* Generate button */}
            <button
              onClick={() => handleGenerate()}
              disabled={isGenerating || !seedInput.trim()}
              className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white px-6 py-3 text-base font-semibold transition-colors"
            >
              {isGenerating ? (
                <>
                  <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48 2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48 2.83-2.83" />
                  </svg>
                  Generating...
                </>
              ) : (
                <>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                  Generate &amp; Start
                </>
              )}
            </button>
          </div>
        )}

        {/* ── PRACTICING PHASE ──────────────────────────────────────────── */}
        {phase === 'practicing' && (
          <div className={`rounded-2xl border p-5 flex flex-col gap-4 ${surface}`}>
            {/* Practice header */}
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className={`text-xs font-medium ${textSecondary}`}>
                  {mode === 'word' ? 'Word-by-word' : 'Passage'} &middot; seed: &ldquo;{seedInput.trim()}&rdquo;
                  {effectiveTimerSeconds > 0 ? ` &middot; ${effectiveTimerSeconds}s` : ' &middot; Untimed'}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => handleGenerate(true)}
                  disabled={isGenerating}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                    isDark ? 'border-zinc-700 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200' : 'border-zinc-300 text-zinc-500 hover:border-zinc-400'
                  } disabled:opacity-40`}
                  title="Regenerate content"
                >
                  {isGenerating ? (
                    <svg className="w-3 h-3 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48 2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48 2.83-2.83" />
                    </svg>
                  ) : 'Regenerate'}
                </button>
                <button
                  onClick={handleNewWords}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                    isDark ? 'border-zinc-700 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200' : 'border-zinc-300 text-zinc-500 hover:border-zinc-400'
                  }`}
                >
                  Back
                </button>
              </div>
            </div>

            {/* Validation warning */}
            {validationWarning && (
              <div className={`rounded-lg border px-3 py-2 text-xs flex gap-2 items-start ${isDark ? 'border-amber-500/30 bg-amber-500/10 text-amber-300' : 'border-amber-400/40 bg-amber-50 text-amber-700'}`}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
                {validationWarning}
              </div>
            )}

            {/* Error during regen */}
            {generateError && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3">
                <p className="text-sm text-red-400">{generateError}</p>
              </div>
            )}

            {/* Practice component */}
            {!isGenerating && (
              <>
                {mode === 'word' && generatedWords.length > 0 && (
                  <WordMode
                    key={`word-${retryCount}-${generatedWords[0]}`}
                    words={generatedWords}
                    timerSeconds={effectiveTimerSeconds}
                    onSessionEnd={handleSessionEnd}
                    theme={theme}
                  />
                )}
                {mode === 'passage' && generatedPassage && (
                  <PassageMode
                    key={`passage-${retryCount}-${generatedPassage.slice(0, 20)}`}
                    passage={generatedPassage}
                    timerSeconds={effectiveTimerSeconds}
                    onSessionEnd={handleSessionEnd}
                    theme={theme}
                  />
                )}
              </>
            )}

            {isGenerating && (
              <div className="flex flex-col items-center gap-3 py-16">
                <svg className="w-8 h-8 animate-spin text-indigo-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48 2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48 2.83-2.83" />
                </svg>
                <p className={`text-sm ${textSecondary}`}>Generating new content...</p>
              </div>
            )}
          </div>
        )}

        {/* ── Footer / Instructions ─────────────────────────────────────── */}
        {phase === 'setup' && (
          <div className={`rounded-2xl border p-5 ${surface}`}>
            <h2 className={`text-sm font-semibold mb-3 ${textSecondary}`}>How It Works</h2>
            <ol className={`text-sm space-y-2 ${isDark ? 'text-zinc-500' : 'text-zinc-400'} list-decimal list-inside`}>
              <li>Open <strong className={textSecondary}>Settings</strong> (gear icon) and enter your API key and endpoint.</li>
              <li>Type seed letters or words (e.g., &ldquo;star&rdquo; generates words from s, t, a, r).</li>
              <li>Choose a mode (Word or Passage), timer, and length.</li>
              <li>Click <strong className={textSecondary}>Generate &amp; Start</strong> — the AI creates content using only your seed vocabulary.</li>
              <li>Type as fast and accurately as you can. Stats update in real-time.</li>
            </ol>

            <div className={`mt-4 pt-4 border-t ${isDark ? 'border-zinc-800' : 'border-zinc-100'}`}>
              <p className={`text-xs ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}>
                <strong className={isDark ? 'text-zinc-500' : 'text-zinc-400'}>Supported providers:</strong>{' '}
                OpenAI, Anthropic, Groq, Mistral, Together, Fireworks, Ollama (local), LM Studio, any OpenAI-compatible proxy.
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
