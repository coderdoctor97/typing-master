import { useState } from 'react';
import type { ApiSettings } from '../types';
import { testConnection } from '../utils/api';
import { saveSettings } from '../utils/storage';

interface Props {
  settings: ApiSettings;
  onSettingsChange: (s: ApiSettings) => void;
  onClose: () => void;
  theme: 'dark' | 'light';
}

type TestStatus = 'idle' | 'loading' | 'success' | 'error';

export default function SettingsPanel({ settings, onSettingsChange, onClose, theme }: Props) {
  const [local, setLocal] = useState<ApiSettings>({ ...settings });
  const [testStatus, setTestStatus] = useState<TestStatus>('idle');
  const [testMessage, setTestMessage] = useState('');

  const isDark = theme === 'dark';
  const card = isDark ? 'bg-zinc-900 border-zinc-700 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-900';
  const input = isDark
    ? 'bg-zinc-800 border-zinc-600 text-zinc-100 placeholder-zinc-500 focus:border-indigo-500'
    : 'bg-zinc-50 border-zinc-300 text-zinc-900 placeholder-zinc-400 focus:border-indigo-500';
  const label = isDark ? 'text-zinc-300' : 'text-zinc-600';
  const hint = isDark ? 'text-zinc-500' : 'text-zinc-400';

  function update<K extends keyof ApiSettings>(key: K, value: ApiSettings[K]) {
    setLocal((prev) => ({ ...prev, [key]: value }));
  }

  function handleSave() {
    saveSettings(local);
    onSettingsChange(local);
    onClose();
  }

  async function handleTest() {
    setTestStatus('loading');
    setTestMessage('');
    try {
      const result = await testConnection(local);
      setTestStatus('success');
      setTestMessage(`Connected. Model responded: "${result}"`);
    } catch (err) {
      setTestStatus('error');
      setTestMessage(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className={`w-full max-w-lg rounded-2xl border shadow-2xl p-6 flex flex-col gap-5 ${card}`}>
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-tight">API Settings</h2>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-zinc-700/50 transition-colors text-zinc-400 hover:text-zinc-200"
            aria-label="Close settings"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-5 h-5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <p className={`text-xs ${hint} -mt-2`}>
          Settings are saved exclusively to your browser's localStorage. They are never sent anywhere except to your own configured endpoint.
        </p>

        {/* Base URL */}
        <div className="flex flex-col gap-1.5">
          <label className={`text-sm font-medium ${label}`}>Base URL</label>
          <input
            type="url"
            value={local.baseUrl}
            onChange={(e) => update('baseUrl', e.target.value)}
            placeholder="https://api.openai.com/v1"
            className={`rounded-lg border px-3 py-2 text-sm outline-none transition-colors ${input}`}
          />
          <p className={`text-xs ${hint}`}>
            OpenAI: https://api.openai.com/v1 &nbsp;|&nbsp; Anthropic: https://api.anthropic.com/v1 &nbsp;|&nbsp; Local: http://localhost:11434/v1
          </p>
        </div>

        {/* Model */}
        <div className="flex flex-col gap-1.5">
          <label className={`text-sm font-medium ${label}`}>Model Name</label>
          <input
            type="text"
            value={local.modelName}
            onChange={(e) => update('modelName', e.target.value)}
            placeholder="gpt-4o-mini"
            className={`rounded-lg border px-3 py-2 text-sm outline-none transition-colors ${input}`}
          />
          <p className={`text-xs ${hint}`}>
            Any model string your provider accepts (e.g., gpt-4o, claude-3-haiku-20240307, llama3, mistral-small)
          </p>
        </div>

        {/* Auth Header Style */}
        <div className="flex flex-col gap-2">
          <label className={`text-sm font-medium ${label}`}>Auth Header Style</label>
          <div className="flex gap-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="authStyle"
                checked={local.authHeaderStyle === 'bearer'}
                onChange={() => update('authHeaderStyle', 'bearer')}
                className="accent-indigo-500"
              />
              <span className="text-sm">Authorization: Bearer (OpenAI, Groq, Mistral, etc.)</span>
            </label>
          </div>
          <div className="flex gap-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="authStyle"
                checked={local.authHeaderStyle === 'custom'}
                onChange={() => update('authHeaderStyle', 'custom')}
                className="accent-indigo-500"
              />
              <span className="text-sm">Custom header name (Anthropic, some proxies)</span>
            </label>
          </div>
          {local.authHeaderStyle === 'custom' && (
            <input
              type="text"
              value={local.customHeaderName}
              onChange={(e) => update('customHeaderName', e.target.value)}
              placeholder="x-api-key"
              className={`rounded-lg border px-3 py-2 text-sm outline-none transition-colors ${input}`}
            />
          )}
        </div>

        {/* API Key */}
        <div className="flex flex-col gap-1.5">
          <label className={`text-sm font-medium ${label}`}>
            API Key
            {local.authHeaderStyle === 'bearer'
              ? ' (sent as: Authorization: Bearer ...)'
              : ` (sent as: ${local.customHeaderName || 'x-api-key'}: ...)`}
          </label>
          <input
            type="password"
            value={local.apiKey}
            onChange={(e) => update('apiKey', e.target.value)}
            placeholder="sk-..."
            autoComplete="off"
            className={`rounded-lg border px-3 py-2 text-sm outline-none transition-colors ${input}`}
          />
        </div>

        {/* Test Connection */}
        <div className="flex flex-col gap-2">
          <button
            onClick={handleTest}
            disabled={testStatus === 'loading' || !local.apiKey.trim() || !local.baseUrl.trim()}
            className="flex items-center justify-center gap-2 rounded-lg border border-indigo-500 text-indigo-400 hover:bg-indigo-500/10 px-4 py-2 text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {testStatus === 'loading' ? (
              <>
                <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48 2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48 2.83-2.83" />
                </svg>
                Testing...
              </>
            ) : 'Test Connection'}
          </button>
          {testStatus !== 'idle' && testStatus !== 'loading' && (
            <div className={`rounded-lg px-3 py-2 text-xs ${
              testStatus === 'success'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                : 'bg-red-500/10 text-red-400 border border-red-500/30'
            }`}>
              {testMessage}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex gap-3 pt-1">
          <button
            onClick={onClose}
            className={`flex-1 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
              isDark ? 'border-zinc-600 hover:bg-zinc-800' : 'border-zinc-300 hover:bg-zinc-100'
            }`}
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="flex-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 text-sm font-medium transition-colors"
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
}
