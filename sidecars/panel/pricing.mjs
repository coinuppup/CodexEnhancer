// Public fallback model pricing engine and user-override resolution.
// Public reference rates are approximate estimates in USD per 1M tokens, never official bills.

const cleanText = (value, max = 128) => typeof value === 'string'
  ? value.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, max)
  : '';

const countOrNull = value => {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? value : null;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const n = Number(value.trim());
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  }
  return null;
};

const nonNegNumber = value => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

function normalizePricingDay(date) {
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(date.trim())) return date.trim().slice(0, 10);
  if (date instanceof Date && Number.isFinite(date.getTime())) return date.toISOString().slice(0, 10);
  if (typeof date === 'number' && Number.isFinite(date)) return new Date(date).toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

const PLACEHOLDER_ALIASES = new Map([
  ['model_placeholder_m318', 'gemini-3.8-flash'],
  ['model_placeholder_m319', 'gemini-3.8-flash'],
  ['model_placeholder_m320', 'gemini-3.8-flash'],
  ['model_placeholder_m532', 'gemini-4-neon'],
  ['model_placeholder_m533', 'gemini-4-neon'],
  ['model_placeholder_m534', 'gemini-4-neon'],
  ['model_placeholder_m535', 'gemini-4-neon'],
  ['model_placeholder_m537', 'orchestrator-neon'],
  ['gemini-pro-orchestrator-neon', 'orchestrator-neon'],
  ['model_placeholder_m427', 'gemini-4-carbon'],
  ['model_placeholder_m437', 'gemini-4-carbon'],
  ['model_placeholder_m438', 'gemini-4-carbon'],
  ['model_placeholder_m667', 'orchestrator-carbon'],
  ['gemini-pro-orchestrator', 'orchestrator-carbon'],
  ['model_placeholder_m417', 'gemini-4-argon'],
  ['model_placeholder_m418', 'gemini-4-argon'],
  ['model_placeholder_m419', 'gemini-4-argon'],
  ['model_placeholder_m681', 'orchestrator-argon'],
  ['gemini-pro-orchestrator-argon', 'orchestrator-argon'],
  ['gemini-pro-orchestrator-g1-pro', 'orchestrator-argon'],
  ['model_placeholder_m525', 'gemini-4-hydrogen'],
  ['model_placeholder_m526', 'gemini-4-hydrogen'],
  ['model_placeholder_m527', 'gemini-4-hydrogen'],
  ['model_placeholder_m528', 'gemini-4-hydrogen'],
  ['model_placeholder_m669', 'gemini-4-hydrogen'],
  ['gemini-flash-worker-agy', 'gemini-4-hydrogen'],
  ['model_placeholder_m18', 'gemini-2.5-pro'],
  ['model_placeholder_m148', 'gemini-2.5-pro'],
  ['model_placeholder_m50', 'gemini-2.5-flash'],
  ['model_placeholder_m198', 'gemini-2.5-flash'],
  ['model_placeholder_m35', 'claude-sonnet-4.6'],
  ['model_placeholder_m26', 'claude-opus-4.6'],
  ['model_placeholder_m405', 'claude-sonnet-5.5'],
]);

// Public reference rates in USD per 1M tokens. Always marked estimated.
// More specific slugs must appear before broader prefix rules.
export const PUBLIC_PRICE_RULES = [
  // OpenAI / Codex models
  { key: 'gpt-5.4-nano', provider: 'openai', test: s => /^gpt-5\.4-nano(?:-|$)/.test(s), input: 0.20, cacheRead: 0.02, cacheWrite: 0.20, output: 1.25 },
  { key: 'gpt-5.4-mini', provider: 'openai', test: s => /^gpt-5\.4-mini(?:-|$)/.test(s), input: 0.75, cacheRead: 0.075, cacheWrite: 0.75, output: 4.50 },
  { key: 'gpt-5.4', provider: 'openai', test: s => /^gpt-5\.4(?:-|$)/.test(s), input: 2.50, cacheRead: 0.25, cacheWrite: 2.50, output: 15.00, longAt: 272_000, long: { input: 5.00, cacheRead: 0.50, cacheWrite: 5.00, output: 22.50 } },
  { key: 'gpt-5.3-codex', provider: 'openai', test: s => /^gpt-5\.3-codex(?:-|$)/.test(s), input: 1.75, cacheRead: 0.175, cacheWrite: 1.75, output: 14.00, longAt: 272_000, long: { input: 3.50, cacheRead: 0.35, cacheWrite: 3.50, output: 21.00 } },
  { key: 'gpt-5.3', provider: 'openai', test: s => /^gpt-5\.3(?:-|$)/.test(s), input: 1.75, cacheRead: 0.175, cacheWrite: 1.75, output: 14.00, longAt: 272_000, long: { input: 3.50, cacheRead: 0.35, cacheWrite: 3.50, output: 21.00 } },
  { key: 'gpt-5.2-codex', provider: 'openai', test: s => /^gpt-5\.2-codex(?:-|$)/.test(s), input: 1.75, cacheRead: 0.175, cacheWrite: 1.75, output: 14.00 },
  { key: 'gpt-5.2', provider: 'openai', test: s => /^gpt-5\.2(?:-|$)/.test(s), input: 1.75, cacheRead: 0.175, cacheWrite: 1.75, output: 14.00 },
  { key: 'gpt-5.1-codex-mini', provider: 'openai', test: s => /^gpt-5\.1-codex-mini(?:-|$)/.test(s), input: 0.25, cacheRead: 0.025, cacheWrite: 0.25, output: 2.00 },
  { key: 'gpt-5.1-codex-max', provider: 'openai', test: s => /^gpt-5\.1-codex-max(?:-|$)/.test(s), input: 1.25, cacheRead: 0.125, cacheWrite: 1.25, output: 10.00 },
  { key: 'gpt-5.1-codex', provider: 'openai', test: s => /^gpt-5\.1-codex(?:-|$)/.test(s), input: 1.25, cacheRead: 0.125, cacheWrite: 1.25, output: 10.00 },
  { key: 'gpt-5.1', provider: 'openai', test: s => /^gpt-5\.1(?:-|$)/.test(s), input: 1.25, cacheRead: 0.125, cacheWrite: 1.25, output: 10.00 },
  { key: 'gpt-5-codex', provider: 'openai', test: s => /^gpt-5-codex(?:-|$)/.test(s), input: 1.25, cacheRead: 0.125, cacheWrite: 1.25, output: 10.00 },
  { key: 'gpt-5-nano', provider: 'openai', test: s => /^gpt-5-nano(?:-|$)/.test(s), input: 0.05, cacheRead: 0.005, cacheWrite: 0.05, output: 0.40 },
  { key: 'gpt-5-mini', provider: 'openai', test: s => /^gpt-5-mini(?:-|$)/.test(s), input: 0.25, cacheRead: 0.025, cacheWrite: 0.25, output: 2.00 },
  { key: 'gpt-5', provider: 'openai', test: s => /^gpt-5(?:-|$)/.test(s), input: 1.25, cacheRead: 0.125, cacheWrite: 1.25, output: 10.00 },
  { key: 'codex-mini-latest', provider: 'openai', test: s => /^codex-mini(?:-|$)/.test(s), input: 1.50, cacheRead: 0.375, cacheWrite: 1.50, output: 6.00 },
  { key: 'gpt-4.1-nano', provider: 'openai', test: s => /^gpt-4\.1-nano(?:-|$)/.test(s), input: 0.10, cacheRead: 0.025, cacheWrite: 0.10, output: 0.40 },
  { key: 'gpt-4.1-mini', provider: 'openai', test: s => /^gpt-4\.1-mini(?:-|$)/.test(s), input: 0.40, cacheRead: 0.10, cacheWrite: 0.40, output: 1.60 },
  { key: 'gpt-4.1', provider: 'openai', test: s => /^gpt-4\.1(?:-|$)/.test(s), input: 2.00, cacheRead: 0.50, cacheWrite: 2.00, output: 8.00 },
  { key: 'gpt-4o-mini', provider: 'openai', test: s => /^gpt-4o-mini(?:-|$)/.test(s), input: 0.15, cacheRead: 0.075, cacheWrite: 0.15, output: 0.60 },
  { key: 'gpt-4o', provider: 'openai', test: s => /^gpt-4o(?:-|$)/.test(s), input: 2.50, cacheRead: 1.25, cacheWrite: 2.50, output: 10.00 },
  { key: 'o3-pro', provider: 'openai', test: s => /^o3-pro(?:-|$)/.test(s), input: 20.00, cacheRead: 5.00, cacheWrite: 20.00, output: 80.00 },
  { key: 'o3-mini', provider: 'openai', test: s => /^o3-mini(?:-|$)/.test(s), input: 1.10, cacheRead: 0.55, cacheWrite: 1.10, output: 4.40 },
  { key: 'o3', provider: 'openai', test: s => /^o3(?:-|$)/.test(s), input: 2.00, cacheRead: 0.50, cacheWrite: 2.00, output: 8.00 },
  { key: 'o4-mini', provider: 'openai', test: s => /^o4-mini(?:-|$)/.test(s), input: 1.10, cacheRead: 0.275, cacheWrite: 1.10, output: 4.40 },

  // Gemini models (including Hydrogen, Helium, Neon, Argon, Carbon)
  { key: 'gemini-4-hydrogen', provider: 'gemini', test: s => /gemini[-._\s]*(?:4[-._\s]*)?hydrogen(?![a-z0-9])|gemini-flash-worker|model_placeholder_m(?:432|433|434|525|526|527|528|529|530|531|578|669)\b/.test(s), input: 1.50, cacheRead: 0.075, cacheWrite: 0, output: 7.50 },
  { key: 'gemini-helium', provider: 'gemini', test: s => /gemini[-._\s]*(?:4[-._\s]*)?helium(?![a-z0-9])|model_placeholder_m(?:556|557|558|559)\b/.test(s), input: 1.50, cacheRead: 0.075, cacheWrite: 0, output: 7.50 },
  { key: 'gemini-4-neon', provider: 'gemini', test: s => /gemini[-._\s]*(?:4[-._\s]*)?neon(?![a-z0-9])|orchestrator[-._\s()]*neon|model_placeholder_m(?:465|466|467|468|532|533|534|535|536|537)\b/.test(s), input: 3.00, cacheRead: 0.15, cacheWrite: 0, output: 15.00 },
  { key: 'gemini-4-argon', provider: 'gemini', test: s => /gemini[-._\s]*(?:4[-._\s]*)?argon(?![a-z0-9])|orchestrator[-._\s()]*argon|gemini-pro-orchestrator-g1-pro|model_placeholder_m(?:417|418|419|681)\b/.test(s), input: 2.00, cacheRead: 0.10, cacheWrite: 0, output: 10.00, scheduledFrom: '2026-12-01', scheduled: { input: 4.00, cacheRead: 0.20, cacheWrite: 0, output: 20.00 } },
  { key: 'gemini-4-carbon', provider: 'gemini', test: s => /gemini[-._\s]*(?:4[-._\s]*)?carbon(?![a-z0-9])|orchestrator|model_placeholder_m(?:420|421|427|437|438|667|668|670)\b/.test(s), input: 2.00, cacheRead: 0.10, cacheWrite: 0, output: 10.00, scheduledFrom: '2026-12-01', scheduled: { input: 4.00, cacheRead: 0.20, cacheWrite: 0, output: 20.00 } },
  { key: 'gemini-3.5-flash-lite', provider: 'gemini', test: s => /gemini[-._\s]*3[._-]5[-._\s]*flash[-._\s]*lite/.test(s), input: 0.30, cacheRead: 0.03, cacheWrite: 0, output: 2.50 },
  { key: 'gemini-3.1-flash-lite', provider: 'gemini', test: s => /gemini[-._\s]*3[._-]1[-._\s]*flash[-._\s]*lite/.test(s), input: 0.25, cacheRead: 0.025, cacheWrite: 0, output: 1.50 },
  { key: 'gemini-2.5-flash-lite', provider: 'gemini', test: s => /gemini[-._\s]*2[._-]5[-._\s]*flash[-._\s]*lite/.test(s), input: 0.10, cacheRead: 0.01, cacheWrite: 0, output: 0.40 },
  { key: 'gemini-3.8-flash', provider: 'gemini', test: s => /gemini[-._\s]*3[._-][678][-._\s]*flash(?!\s*[-._]?\s*lite\b)|model_placeholder_m(?:71|72|73|124|196|264|265|266|298|299|300|317|318|319|320|322)\b/.test(s), input: 0.75, cacheRead: 0.075, cacheWrite: 0, output: 3.75, scheduledFrom: '2027-01-01', scheduled: { input: 1.50, cacheRead: 0.15, cacheWrite: 0, output: 7.50 } },
  { key: 'gemini-3.5-flash', provider: 'gemini', test: s => /gemini[-._\s]*3[._-]5[-._\s]*flash(?!\s*[-._]?\s*lite\b)|gemini-3-flash-agent|model_placeholder_m(?:20|84|132|133|149|187)\b/.test(s), input: 1.50, cacheRead: 0.15, cacheWrite: 0, output: 9.00 },
  { key: 'gemini-3-flash', provider: 'gemini', test: s => /gemini[-._\s]*3[-._\s]*flash(?!\s*[-._]?\s*lite\b)|model_placeholder_m47\b/.test(s), input: 0.50, cacheRead: 0.05, cacheWrite: 0, output: 3.00 },
  { key: 'gemini-flash', provider: 'gemini', test: s => /gemini[-._\s]*2[._-]5[-._\s]*flash(?!\s*[-._]?\s*lite\b)|model_placeholder_m(?:50|198)\b/.test(s), input: 0.30, cacheRead: 0.03, cacheWrite: 0, output: 2.50 },
  { key: 'gemini-2.0-flash', provider: 'gemini', test: s => /gemini[-._\s]*2[._-]0[-._\s]*flash(?!\s*[-._]?\s*lite\b)/.test(s), input: 0.10, cacheRead: 0.025, cacheWrite: 0, output: 0.40 },
  { key: 'gemini-3.1-pro', provider: 'gemini', test: s => /gemini[-._\s]*3(?:[._-]1)?[-._\s]*pro|model_placeholder_m36\b/.test(s), input: 2.00, cacheRead: 0.20, cacheWrite: 0, output: 12.00, longAt: 200_000, long: { input: 4.00, cacheRead: 0.40, cacheWrite: 0, output: 18.00 } },
  { key: 'gemini-pro', provider: 'gemini', test: s => /gemini[-._\s]*2[._-]5[-._\s]*pro|model_placeholder_m(?:18|148)\b/.test(s), input: 1.25, cacheRead: 0.125, cacheWrite: 0, output: 10.00, longAt: 200_000, long: { input: 2.50, cacheRead: 0.25, cacheWrite: 0, output: 15.00 } },

  // Claude models
  { key: 'claude-opus-5.5', provider: 'claude', test: s => /claude[-._\s]*(?:opus[-._\s]*5[._-]5|5[._-]5[-._\s]*opus)(?!\.[0-9]|[_-][0-9](?![0-9]))|model_placeholder_m(?:368|400|401|402|406)\b/.test(s), input: 4.00, cacheRead: 0.20, cacheWrite: 5.00, output: 20.00 },
  { key: 'claude-opus', provider: 'claude', test: s => /claude[-._\s]*(?:opus[-._\s]*(?:4[._-][5678]|5(?:[._-]0)?)|(?:4[._-][5678]|5(?:[._-]0)?)[-._\s]*opus)(?!\.[0-9]|[_-][0-9](?![0-9]))|model_placeholder_m(?:11|12|26|254)\b/.test(s), input: 5.00, cacheRead: 0.50, cacheWrite: 6.25, output: 25.00 },
  { key: 'claude-opus-legacy', provider: 'claude', test: s => /claude[-._\s]*(?:opus[-._\s]*(?:3(?:[._-]0)?|4(?:[._-][01])?)|(?:3(?:[._-]0)?|4(?:[._-][01])?)[-._\s]*opus)(?!\.[0-9]|[_-][0-9](?![0-9]))/.test(s), input: 15.00, cacheRead: 1.50, cacheWrite: 18.75, output: 75.00 },
  { key: 'claude-sonnet-5.5', provider: 'claude', test: s => /claude[-._\s]*(?:sonnet[-._\s]*5[._-]5|5[._-]5[-._\s]*sonnet)(?!\.[0-9]|[_-][0-9](?![0-9]))|model_placeholder_m(?:377|403|404|405|407)\b/.test(s), input: 2.00, cacheRead: 0.10, cacheWrite: 2.50, output: 10.00 },
  { key: 'claude-sonnet-5', provider: 'claude', test: s => /claude[-._\s]*(?:sonnet[-._\s]*5(?:[._-]0)?|5(?:[._-]0)?[-._\s]*sonnet)(?!\.[0-9]|[_-][0-9](?![0-9]))/.test(s), input: 2.00, cacheRead: 0.20, cacheWrite: 2.50, output: 10.00 },
  { key: 'claude-sonnet', provider: 'claude', test: s => /claude[-._\s]*(?:sonnet[-._\s]*(?:4(?:[._-][567])?|3[._-][57])|(?:4(?:[._-][567])?|3[._-][57])[-._\s]*sonnet)(?!\.[0-9]|[_-][0-9](?![0-9]))|model_placeholder_m35\b/.test(s), input: 3.00, cacheRead: 0.30, cacheWrite: 3.75, output: 15.00 },
  { key: 'claude-haiku-5.5', provider: 'claude', test: s => /claude[-._\s]*(?:haiku[-._\s]*5[._-]5|5[._-]5[-._\s]*haiku)(?!\.[0-9]|[_-][0-9](?![0-9]))/.test(s), input: 0.10, cacheRead: 0.01, cacheWrite: 0.125, output: 0.50, longAt: 100_000, long: { input: 0.50, cacheRead: 0.05, cacheWrite: 0.625, output: 2.50 } },
  { key: 'claude-haiku-3.5', provider: 'claude', test: s => /claude[-._\s]*(?:haiku[-._\s]*3[._-]5|3[._-]5[-._\s]*haiku)(?!\.[0-9]|[_-][0-9](?![0-9]))/.test(s), input: 0.80, cacheRead: 0.08, cacheWrite: 1.00, output: 4.00 },
  { key: 'claude-haiku', provider: 'claude', test: s => /claude[-._\s]*(?:haiku[-._\s]*4[._-]5|4[._-]5[-._\s]*haiku)(?!\.[0-9]|[_-][0-9](?![0-9]))/.test(s), input: 1.00, cacheRead: 0.10, cacheWrite: 1.25, output: 5.00 },
];

/**
 * Parse user custom rates from `ce-model-rates-v1` (JSON string or plain object).
 * Supports both array format `[uncached, cacheRead, cacheWrite, output]`
 * and object format `{ input|uncached, cacheRead, cacheWrite, output }`.
 */
export function parseUserRates(input) {
  let obj = input;
  if (typeof obj === 'string') {
    if (!obj.trim()) return {};
    try { obj = JSON.parse(obj); } catch { return {}; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out = Object.create(null);
  for (const [rawKey, entry] of Object.entries(obj)) {
    const key = cleanText(rawKey, 128);
    if (!key) continue;
    let tuple = null;
    if (Array.isArray(entry)) {
      tuple = [
        nonNegNumber(entry[0]),
        nonNegNumber(entry[1]),
        nonNegNumber(entry[2]),
        nonNegNumber(entry[3]),
      ];
    } else if (entry && typeof entry === 'object') {
      tuple = [
        nonNegNumber(entry.input ?? entry.uncached),
        nonNegNumber(entry.cacheRead),
        nonNegNumber(entry.cacheWrite),
        nonNegNumber(entry.output),
      ];
    }
    if (!tuple || !tuple.some(v => v !== null)) continue;
    out[key] = tuple;
  }
  return out;
}

function lookupUserRate(userRates, candidates) {
  if (!userRates || typeof userRates !== 'object') return null;
  const parsed = typeof userRates === 'string' ? parseUserRates(userRates) : userRates;
  if (!parsed || typeof parsed !== 'object') return null;

  // Build lowercase index only when needed.
  const entries = Object.entries(parsed);
  if (!entries.length) return null;

  const findTuple = target => {
    if (!target) return null;
    const lower = target.toLowerCase();
    for (const [k, v] of entries) {
      if (k === target || k.toLowerCase() === lower) {
        const norm = parseUserRates({ [k]: v })[k];
        if (norm) return { key: k, tuple: norm };
      }
    }
    return null;
  };

  for (const c of candidates) {
    const hit = findTuple(c);
    if (hit) return hit;
  }
  return null;
}

function applyScheduledCutover(rule, day) {
  return rule.scheduledFrom && rule.scheduled && day >= rule.scheduledFrom
    ? { ...rule, ...rule.scheduled }
    : rule;
}

function resolveBuiltinRule(modelName, day) {
  const raw = cleanText(modelName, 128).toLowerCase();
  if (!raw || /byom|unknown|gpt-oss|sol|astra|perplexity|\b(?:tts|image|live|transcribe|omni)\b/.test(raw)) return null;
  const stripped = raw.replace(/^(?:word|openai|anthropic|google)\//, '');
  const aliased = PLACEHOLDER_ALIASES.get(stripped) || null;
  const candidates = [raw, stripped, aliased].filter(Boolean);
  for (const rule of PUBLIC_PRICE_RULES) {
    if (!candidates.some(candidate => rule.test(candidate))) continue;
    return { ...applyScheduledCutover(rule, day), source: 'builtin' };
  }
  return null;
}

/**
 * Resolve pricing rates for a model. Optional `options.userRates` (from `ce-model-rates-v1`)
 * takes precedence over built-in rules.
 */
export function modelPricingRule(modelName, options = {}) {
  const cleaned = cleanText(modelName, 128);
  if (!cleaned) return null;
  const day = normalizePricingDay(options?.date);
  const builtin = resolveBuiltinRule(cleaned, day);

  if (options?.userRates) {
    const rawLower = cleaned.toLowerCase();
    const stripped = rawLower.replace(/^(?:word|openai|anthropic|google)\//, '');
    const candidates = [cleaned, rawLower, stripped, builtin?.key].filter(Boolean);
    const hit = lookupUserRate(options.userRates, candidates);
    if (hit) {
      const [uIn, uRead, uWrite, uOut] = hit.tuple;
      const baseIn = builtin?.input ?? 0;
      const baseRead = builtin?.cacheRead ?? 0;
      const baseWrite = builtin?.cacheWrite ?? 0;
      const baseOut = builtin?.output ?? 0;
      return {
        key: hit.key,
        provider: builtin?.provider || 'custom',
        input: uIn ?? baseIn,
        cacheRead: uRead ?? baseRead,
        cacheWrite: uWrite ?? baseWrite,
        output: uOut ?? baseOut,
        source: 'user',
        override: true,
      };
    }
  }

  return builtin;
}

function extractUsageBuckets(usage) {
  if (!usage || typeof usage !== 'object') return null;
  // Raw Codex JSONL usage shape: `input_tokens` includes cached and cache_write tokens.
  if (usage.uncached === undefined && usage.input_tokens !== undefined) {
    const totalInput = nonNegNumber(usage.input_tokens);
    const cacheRead = nonNegNumber(usage.cached_input_tokens ?? 0);
    const cacheWrite = nonNegNumber(usage.cache_write_input_tokens ?? 0);
    const output = nonNegNumber(usage.output_tokens ?? 0);
    if (totalInput === null || cacheRead === null || cacheWrite === null || output === null) return null;
    const uncached = Math.max(0, totalInput - cacheRead - cacheWrite);
    return { uncached, cacheRead, cacheWrite, output };
  }
  const uncached = nonNegNumber(usage.uncached ?? usage.uncachedInputTokens ?? usage.inputTokens ?? usage.input ?? 0);
  const cacheRead = nonNegNumber(usage.cacheRead ?? usage.cacheReadTokens ?? usage.cachedInputTokens ?? 0);
  const cacheWrite = nonNegNumber(usage.cacheWrite ?? usage.cacheWriteTokens ?? usage.cacheWriteTokens ?? 0);
  const output = nonNegNumber(usage.output ?? usage.outputTokens ?? 0);
  if (uncached === null || cacheRead === null || cacheWrite === null || output === null) return null;
  return { uncached, cacheRead, cacheWrite, output };
}

/**
 * Estimate USD cost for a single model's token bucket.
 */
export function estimateTokenCost(modelName, usage = {}, options = {}) {
  const rule = modelPricingRule(modelName, options);
  if (!rule) return null;
  const buckets = extractUsageBuckets(usage);
  if (!buckets) return null;

  const { uncached, cacheRead, cacheWrite, output } = buckets;
  const reqs = countOrNull(usage.requests);
  const totalInput = uncached + cacheRead + cacheWrite;
  const active = rule.longAt && rule.long && reqs !== null && reqs > 0 && (totalInput / reqs) > rule.longAt
    ? { ...rule, ...rule.long }
    : rule;

  const inputUsd = (uncached / 1e6) * active.input;
  const cacheReadUsd = (cacheRead / 1e6) * active.cacheRead;
  const cacheWriteUsd = (cacheWrite / 1e6) * active.cacheWrite;
  const outputUsd = (output / 1e6) * active.output;
  const totalUsd = inputUsd + cacheReadUsd + cacheWriteUsd + outputUsd;

  return {
    totalUsd,
    inputUsd,
    cacheReadUsd,
    cacheWriteUsd,
    outputUsd,
    estimated: true,
    rateKey: rule.key,
    source: rule.source || 'builtin',
    isUserOverride: rule.source === 'user',
  };
}

/**
 * Aggregate estimated USD cost across a dictionary or list of model token buckets.
 */
export function estimateModelsCost(modelBuckets, options = {}) {
  const entries = Array.isArray(modelBuckets)
    ? modelBuckets.map(item => [item?.model || '', item])
    : modelBuckets && typeof modelBuckets === 'object'
      ? Object.entries(modelBuckets)
      : [];

  let totalUsd = 0, pricedModels = 0, unpricedModels = 0;
  for (const [model, bucket] of entries) {
    if (!bucket || typeof bucket !== 'object') continue;
    const b = extractUsageBuckets(bucket);
    if (!b) continue;
    const hasTokens = b.uncached > 0 || b.cacheRead > 0 || b.cacheWrite > 0 || b.output > 0;
    if (!hasTokens) continue;
    const cost = estimateTokenCost(model, bucket, options);
    if (cost) {
      totalUsd += cost.totalUsd;
      pricedModels++;
    } else {
      unpricedModels++;
    }
  }

  return {
    totalUsd: pricedModels > 0 ? totalUsd : null,
    pricedModels,
    unpricedModels,
    hasPriced: pricedModels > 0,
    complete: pricedModels > 0 && unpricedModels === 0,
    estimated: true,
  };
}

export function serializePriceRules(options = {}) {
  const day = normalizePricingDay(options?.date);
  return PUBLIC_PRICE_RULES.map(rule => {
    const active = applyScheduledCutover(rule, day);
    return {
      key: active.key,
      provider: active.provider || 'other',
      input: active.input,
      cacheRead: active.cacheRead,
      cacheWrite: active.cacheWrite,
      output: active.output,
      ...(active.longAt && active.long ? { longAt: active.longAt, long: { ...active.long } } : {}),
    };
  });
}

export function formatUsd(amount, decimals = 2) {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) return '—';
  if (decimals === 4) {
    if (amount > 0 && amount < 0.0001) return '<$0.0001';
    return `$${amount.toFixed(4)}`;
  }
  if (amount > 0 && amount < 0.01) return '<$0.01';
  if (amount >= 100) return `$${amount.toFixed(0)}`;
  return `$${amount.toFixed(decimals)}`;
}
