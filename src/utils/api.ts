// ─── AI API Integration ───────────────────────────────────────────────────────
// This is the ONLY place network requests are made.
// All requests go to the user's own configured endpoint (never a third-party server).
// Modify this file to accommodate provider-specific API quirks.

import type { ApiSettings, PassageLength } from '../types';

// ── Helper: build auth headers ────────────────────────────────────────────────
function buildHeaders(settings: ApiSettings): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (settings.authHeaderStyle === 'bearer') {
    // OpenAI, Azure (with bearer), Mistral, etc.
    headers['Authorization'] = `Bearer ${settings.apiKey}`;
  } else {
    // Custom header (e.g., Anthropic uses "x-api-key", some proxies differ)
    const headerName = settings.customHeaderName.trim() || 'x-api-key';
    headers[headerName] = settings.apiKey;
    // Anthropic also requires this version header — include it speculatively
    if (headerName.toLowerCase() === 'x-api-key') {
      headers['anthropic-version'] = '2023-06-01';
    }
  }

  return headers;
}

// ── Helper: determine chat-completions URL ────────────────────────────────────
function buildCompletionUrl(baseUrl: string): string {
  // Strip trailing slash from base URL, then append the standard path.
  // For OpenAI-compatible APIs this is always /chat/completions.
  // If the user already includes the full path, don't double-append.
  const clean = baseUrl.replace(/\/$/, '');
  if (clean.endsWith('/chat/completions') || clean.endsWith('/messages')) {
    return clean;
  }
  // Anthropic uses /messages — detect by common hostname pattern
  if (clean.includes('anthropic.com')) {
    return `${clean}/messages`;
  }
  return `${clean}/chat/completions`;
}

// ── Helper: build request body (OpenAI vs Anthropic) ─────────────────────────
function buildRequestBody(
  settings: ApiSettings,
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number
): Record<string, unknown> {
  const isAnthropic = settings.baseUrl.includes('anthropic.com') ||
    (settings.authHeaderStyle === 'custom' &&
      settings.customHeaderName.toLowerCase() === 'x-api-key' &&
      !settings.baseUrl.includes('openai'));

  if (isAnthropic) {
    // Anthropic Messages API format
    return {
      model: settings.modelName,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    };
  }

  // OpenAI-compatible format (works for OpenAI, Azure, Mistral, Groq, Together, LM Studio, Ollama, etc.)
  return {
    model: settings.modelName,
    max_tokens: maxTokens,
    temperature: 0.7,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  };
}

// ── Helper: extract text from response ────────────────────────────────────────
function extractText(data: Record<string, unknown>, isAnthropic: boolean): string {
  if (isAnthropic) {
    // Anthropic: { content: [{ type: 'text', text: '...' }] }
    const content = data.content as Array<{ type: string; text: string }> | undefined;
    if (Array.isArray(content) && content[0]?.text) {
      return content[0].text.trim();
    }
    throw new Error('Unexpected Anthropic response shape');
  }

  // OpenAI-compatible: { choices: [{ message: { content: '...' } }] }
  const choices = data.choices as Array<{ message?: { content?: string }; text?: string }> | undefined;
  if (Array.isArray(choices) && choices.length > 0) {
    const text = choices[0].message?.content ?? choices[0].text ?? '';
    return text.trim();
  }
  throw new Error('Unexpected API response shape — no choices array found');
}

// ── Core: generate typing content ─────────────────────────────────────────────

export interface GenerateOptions {
  seedInput: string;          // user's seed letters/words
  mode: 'words' | 'passage';
  wordCount?: number;         // for word mode
  passageLength?: PassageLength; // for passage mode
}

const PASSAGE_WORD_COUNTS: Record<PassageLength, number> = {
  short: 30,
  medium: 60,
  long: 120,
};

export async function generateContent(
  settings: ApiSettings,
  options: GenerateOptions
): Promise<string> {
  if (!settings.apiKey.trim()) {
    throw new Error('No API key configured. Open Settings to add your API key.');
  }
  if (!settings.baseUrl.trim()) {
    throw new Error('No API base URL configured. Open Settings to set your endpoint.');
  }

  const seedDisplay = options.seedInput.trim();
  const isAnthropic = settings.baseUrl.includes('anthropic.com') ||
    (settings.authHeaderStyle === 'custom' &&
      settings.customHeaderName.toLowerCase() === 'x-api-key' &&
      !settings.baseUrl.includes('openai'));

  let targetCount: number;
  let modeDescription: string;

  if (options.mode === 'words') {
    targetCount = options.wordCount ?? 20;
    modeDescription = `exactly ${targetCount} individual words`;
  } else {
    targetCount = PASSAGE_WORD_COUNTS[options.passageLength ?? 'medium'];
    modeDescription = `a coherent passage of approximately ${targetCount} words`;
  }

  // ── SYSTEM PROMPT — strict vocabulary constraint ───────────────────────────
  const systemPrompt = `You are a typing practice content generator. Your ONLY job is to generate text using an extremely strict vocabulary constraint.

RULES (non-negotiable):
1. You may ONLY use words that can be formed using the letters or words provided by the user as seed input.
2. Do NOT include any word that is not derivable from the seed letters/words.
3. Return ONLY the raw text — no explanations, no markdown, no quotes, no numbering, no labels, no commentary.
4. Separate words with single spaces. Use minimal punctuation (periods only to end sentences if generating a passage).
5. The output must be suitable for a typing practice exercise: clean, lowercase preferred, no special characters.`;

  // ── USER PROMPT — specific request ────────────────────────────────────────
  const userPrompt = options.mode === 'words'
    ? `Seed letters/words: "${seedDisplay}"

Generate ${modeDescription} using ONLY vocabulary derivable from the above seed. Output only the words separated by spaces. No punctuation. No other text.`
    : `Seed letters/words: "${seedDisplay}"

Generate ${modeDescription} using ONLY vocabulary derivable from the above seed. The passage should read naturally for a typing exercise. Use periods to end sentences. Output only the passage text, nothing else.`;

  const url = buildCompletionUrl(settings.baseUrl);
  const headers = buildHeaders(settings);
  const body = buildRequestBody(settings, systemPrompt, userPrompt, targetCount * 8);

  // ── NETWORK CALL — modify here for provider-specific quirks ──────────────
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new Error(
      `Network error: Could not reach "${url}". Check your base URL and internet connection. ` +
      `If the provider blocks browser requests, you may need a CORS proxy. (${String(err)})`
    );
  }

  if (!response.ok) {
    let errDetail = '';
    try {
      const errData = await response.json();
      errDetail = errData?.error?.message ?? errData?.message ?? JSON.stringify(errData);
    } catch {
      errDetail = await response.text().catch(() => '');
    }
    throw new Error(
      `API error ${response.status} ${response.statusText}${errDetail ? `: ${errDetail}` : ''}. ` +
      `Check your API key, model name, and base URL.`
    );
  }

  let data: Record<string, unknown>;
  try {
    data = await response.json();
  } catch {
    throw new Error('Could not parse API response as JSON. Check that the base URL points to the correct endpoint.');
  }

  // ── DEBUG LOGGING ────────────────────────────────────────────────────────
  // This will print the raw API response to your browser's developer console
  console.log("RAW API RESPONSE:", data);

  const text = extractText(data, isAnthropic);
  if (!text) {
    throw new Error('API returned an empty response. Try regenerating or check your model settings.');
  }

  return text;
}

// ── Test connection ────────────────────────────────────────────────────────────
export async function testConnection(settings: ApiSettings): Promise<string> {
  const isAnthropic = settings.baseUrl.includes('anthropic.com') ||
    (settings.authHeaderStyle === 'custom' &&
      settings.customHeaderName.toLowerCase() === 'x-api-key' &&
      !settings.baseUrl.includes('openai'));

  const systemPrompt = 'You are a helpful assistant.';
  const userPrompt = 'Reply with only the word: ok';
  const url = buildCompletionUrl(settings.baseUrl);
  const headers = buildHeaders(settings);
  const body = buildRequestBody(settings, systemPrompt, userPrompt, 10);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new Error(
      `Network error reaching "${url}": ${String(err)}`
    );
  }

  if (!response.ok) {
    let errDetail = '';
    try {
      const errData = await response.json();
      errDetail = errData?.error?.message ?? errData?.message ?? JSON.stringify(errData);
    } catch {
      errDetail = await response.text().catch(() => '');
    }
    throw new Error(`${response.status} ${response.statusText}${errDetail ? ` — ${errDetail}` : ''}`);
  }

  let data: Record<string, unknown>;
  try {
    data = await response.json();
  } catch {
    throw new Error('Response was not valid JSON.');
  }

  const text = extractText(data, isAnthropic);
  return text || 'Connected successfully (empty response body).';
}
