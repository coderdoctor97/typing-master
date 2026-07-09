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

// -------- Sound utils --------
const beep = (freq = 400, duration = 60, gain = 0.09) => {
  if (typeof AudioContext === "undefined") return;
  const ctx = new window.AudioContext();
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.value = freq;
  o.type = "square";
  g.gain.value = gain;
  o.connect(g);
  g.connect(ctx.destination);
  o.start();
  o.stop(ctx.currentTime + duration / 1000);
  o.onended = () => ctx.close();
};

const doSound = (type: 'ok' | 'bad' | 'finish') => {
  if (type === 'ok') return beep(650, 40, 0.04);
  if (type === 'bad') return beep(180, 90, 0.09);
  if (type === 'finish') { beep(900, 100, 0.15); setTimeout(() => beep(550, 60, 0.06), 120); }
};

type AppPhase = 'setup' | 'practicing' | 'results';
type SoundSetting = boolean;

export default function App() {
  // -- Settings, theme, mobile --
  const [theme, setTheme] = useState<'dark' | 'light'>(loadTheme);
  const [settings, setSettings] = useState<ApiSettings>(loadSettings);
  const [sound, setSound] = useState<SoundSetting>(() => {
    try { return localStorage.getItem('seedtype_sound') !== 'false'; }
    catch { return true; }
  });

  // -- UI state/logic --
  const [showSettings, setShowSettings] = useState(false);
  const [phase, setPhase] = useState<AppPhase>('setup');
  const [mode, setMode] = useState<PracticeMode>('passage');
  const [seedInput, setSeedInput] = useState(loadLastSeed);
  const [timerOption, setTimerOption] = useState<TimerOption>(60);
  const [customTimer, setCustomTimer] = useState('45');
  const [passageLength, setPassageLength] = useState<PassageLength>('medium');
  const [generatedWords, setGeneratedWords] = useState<string[]>([]);
  const [generatedPassage, setGeneratedPassage] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState('');
  const [validationWarning, setValidationWarning] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  // -- Results and missed-words tracking ---
  const [sessionResult, setSessionResult] = useState<SessionResult | null>(null);
  // For per-word misses in WordMode, pass this array down and up
  const [missedWords, setMissedWords] = useState<string[]>([]);

  // Mobile scaling: set root font-size in practicing/results
  useEffect(() => {
    if (phase !== "setup") {
      document.documentElement.style.fontSize = window.innerWidth < 640 ? "20px" : "";
    } else {
      document.documentElement.style.fontSize = "";
    }
    return () => { document.documentElement.style.fontSize = ""; };
  }, [phase]);

  // -- Theme apply --
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    saveTheme(next);
  }

  function handleSettingsChange(s: ApiSettings) {
    setSettings(s);
    saveSettings(s);
  }

  // -- Content gen logic --
  const effectiveTimerSeconds: number = (() => {
    if (timerOption === 0) return 0;
    if (timerOption === 'custom') {
      const n = parseInt(customTimer, 10);
      return isNaN(n) || n < 5 ? 30 : n;
    }
    return timerOption as number;
  })();

  const handleGenerate = useCallback(async (forceRetry = false) => {
    const seed = seedInput.trim();
    setMissedWords([]);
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

      // Vocabulary validation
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

  // Session end logic
  const handleSessionEnd = useCallback((stats: LiveStats, missed?: string[]) => {
    setSessionResult({
      ...stats,
      totalCharsGenerated: mode === 'word'
        ? generatedWords.join(' ').length
        : generatedPassage.length,
      mode,
      seedInput: seedInput.trim(),
      timerSeconds: effectiveTimerSeconds,
    });
    setMissedWords(missed || []);
    setPhase('results');
    if (sound) doSound("finish");
  }, [mode, generatedWords, generatedPassage, seedInput, effectiveTimerSeconds, sound]);

  function handleTryAgain() { setPhase('practicing'); }
  function handleNewWords() {
    setPhase('setup');
    setGeneratedWords([]); setGeneratedPassage('');
    setGenerateError(''); setValidationWarning('');
    setMissedWords([]);
  }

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
      {/* SETTINGS MODAL */}
      {showSettings && (
        <SettingsPanel
          settings={settings}
          onSettingsChange={handleSettingsChange}
          onClose={() => setShowSettings(false)}
          theme={theme}
        >
          {/* Sound effects toggle */}
          <div className="flex items-center gap-2 mt-4 text-xs">
            <span>Sound effects</span>
            <input
              type="checkbox"
              checked={sound}
              onChange={e => { setSound(e.target.checked); localStorage.setItem('seedtype_sound', String(e.target.checked)); }}
            />
          </div>
        </SettingsPanel>
      )}

      {/* Top bar */}
      <header className={`sticky top-0 z-40 border-b ${surface} transition-colors`}>
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          {/* Logo */}
          <div className="flex items-center gap-2 shrink-0">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-5 h-5 text-indigo-500" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 6h16M4 12h8M4 18h12" />
            </svg>
            <span className="font-bold text-base tracking-tight">SeedType</span>
          </div>

          {/* Mode tabs */}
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

      {/* Main content */}
      <main className="max-w-3xl mx-auto px-4 py-6 flex flex-col gap-6">

        {/* RESULTS PHASE */}
        {phase === 'results' && sessionResult && (
          <ResultsScreen
            result={sessionResult}
            onTryAgain={handleTryAgain}
            onNewWords={handleNewWords}
            theme={theme}
            charMissedLog={missedWords}
          />
        )}

        {/* SETUP PHASE */}
        {phase === 'setup' && (
          <div className={`rounded-2xl border p-5 flex flex-col gap-6 ${surface}`}>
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
              {/* FIXED LINE */}
              <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                Separate letters/words with spaces to set constraints.
              </p>
            </div>

            {/* Timer Options */}
            <div className="flex flex-col gap-1.5">
              <label className={`text-sm font-medium ${textSecondary}`}>Duration</label>
              <div className="flex flex-wrap gap-2">
                {TIMER_OPTIONS.map((opt) => (
                  <button
                    key={opt.label}
                    onClick={() => setTimerOption(opt.value)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                      timerOption === opt.value
                        ? 'bg-indigo-600 text-white'
                        : isDark
                          ? 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                          : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {timerOption === 'custom' && (
                <input
                  type="number"
                  value={customTimer}
                  onChange={(e) => setCustomTimer(e.target.value)}
                  placeholder="Seconds"
                  className={`mt-2 w-32 rounded-xl border px-3 py-2 text-sm outline-none transition-colors ${inputCls}`}
                />
              )}
            </div>

            {/* Passage Length Options (Only visible in Passage mode) */}
            {mode === 'passage' && (
              <div className="flex flex-col gap-1.5">
                <label className={`text-sm font-medium ${textSecondary}`}>Passage Length</label>
                <div className="flex flex-wrap gap-2">
                  {PASSAGE_LENGTHS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => setPassageLength(opt.value)}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                        passageLength === opt.value
                          ? 'bg-indigo-600 text-white'
                          : isDark
                            ? 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                            : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Action Buttons & Warnings */}
            <div className="mt-2">
              <button
                onClick={() => handleGenerate()}
                disabled={isGenerating || !seedInput.trim()}
                className={`w-full py-3 rounded-xl font-bold text-white transition-all ${
                  isGenerating || !seedInput.trim()
                    ? 'bg-indigo-400 opacity-70 cursor-not-allowed'
                    : 'bg-indigo-600 hover:bg-indigo-700 shadow-sm'
                }`}
              >
                {isGenerating ? 'Generating Content...' : 'Generate & Start'}
              </button>
              
              {generateError && (
                <div className="p-3 mt-4 rounded-lg bg-red-100 text-red-800 text-sm border border-red-200">
                  {generateError}
                </div>
              )}
              {validationWarning && (
                <div className="p-3 mt-4 rounded-lg bg-yellow-100 text-yellow-800 text-sm border border-yellow-200">
                  {validationWarning}
                </div>
              )}
            </div>
          </div>
        )}

        {/* PRACTICING PHASE */}
        {phase === 'practicing' && (
          <div className="w-full">
            {mode === 'word' ? (
              <WordMode
                words={generatedWords}
                timerSeconds={effectiveTimerSeconds}
                onSessionEnd={handleSessionEnd}
                soundEnabled={sound}
                doSound={doSound}
              />
            ) : (
              <PassageMode
                passage={generatedPassage}
                timerSeconds={effectiveTimerSeconds}
                onSessionEnd={handleSessionEnd}
                soundEnabled={sound}
                doSound={doSound}
              />
            )}
          </div>
        )}

      </main>
    </div>
  );
}
