// Built-in OpenAI/Codex/Gemini/Claude reference pricing + user override view (USD per 1M tokens).
// User overrides persisted in `ce-model-rates-v1` always take priority over built-in rules.
(() => {
  const PREFERENCE_KEY = 'ce-model-rates-v1';
  const RATE_KEYS = ['uncached', 'cacheRead', 'cacheWrite', 'output'];

  const PLACEHOLDER_ALIASES = {
    model_placeholder_m318: 'gemini-3.8-flash',
    model_placeholder_m319: 'gemini-3.8-flash',
    model_placeholder_m320: 'gemini-3.8-flash',
    model_placeholder_m532: 'gemini-4-neon',
    model_placeholder_m533: 'gemini-4-neon',
    model_placeholder_m534: 'gemini-4-neon',
    model_placeholder_m535: 'gemini-4-neon',
    model_placeholder_m537: 'orchestrator-neon',
    'gemini-pro-orchestrator-neon': 'orchestrator-neon',
    model_placeholder_m427: 'gemini-4-carbon',
    model_placeholder_m437: 'gemini-4-carbon',
    model_placeholder_m438: 'gemini-4-carbon',
    model_placeholder_m667: 'orchestrator-carbon',
    'gemini-pro-orchestrator': 'orchestrator-carbon',
    model_placeholder_m417: 'gemini-4-argon',
    model_placeholder_m418: 'gemini-4-argon',
    model_placeholder_m419: 'gemini-4-argon',
    model_placeholder_m681: 'orchestrator-argon',
    'gemini-pro-orchestrator-argon': 'orchestrator-argon',
    'gemini-pro-orchestrator-g1-pro': 'orchestrator-argon',
    model_placeholder_m525: 'gemini-4-hydrogen',
    model_placeholder_m526: 'gemini-4-hydrogen',
    model_placeholder_m527: 'gemini-4-hydrogen',
    model_placeholder_m528: 'gemini-4-hydrogen',
    model_placeholder_m669: 'gemini-4-hydrogen',
    'gemini-flash-worker-agy': 'gemini-4-hydrogen',
    model_placeholder_m18: 'gemini-2.5-pro',
    model_placeholder_m148: 'gemini-2.5-pro',
    model_placeholder_m50: 'gemini-2.5-flash',
    model_placeholder_m198: 'gemini-2.5-flash',
    model_placeholder_m35: 'claude-sonnet-4.6',
    model_placeholder_m26: 'claude-opus-4.6',
    model_placeholder_m405: 'claude-sonnet-5.5',
  };

  // Matches sidecars/panel/pricing.mjs PUBLIC_PRICE_RULES (USD per 1M tokens).
  const BUILT_IN_RULES = [
    { key: 'gpt-5.4-nano', provider: 'openai', input: 0.20, cacheRead: 0.02, cacheWrite: 0.20, output: 1.25 },
    { key: 'gpt-5.4-mini', provider: 'openai', input: 0.75, cacheRead: 0.075, cacheWrite: 0.75, output: 4.50 },
    { key: 'gpt-5.4', provider: 'openai', input: 2.50, cacheRead: 0.25, cacheWrite: 2.50, output: 15.00, longAt: 272000, long: { input: 5.00, cacheRead: 0.50, cacheWrite: 5.00, output: 22.50 } },
    { key: 'gpt-5.3-codex', provider: 'openai', input: 1.75, cacheRead: 0.175, cacheWrite: 1.75, output: 14.00, longAt: 272000, long: { input: 3.50, cacheRead: 0.35, cacheWrite: 3.50, output: 21.00 } },
    { key: 'gpt-5.3', provider: 'openai', input: 1.75, cacheRead: 0.175, cacheWrite: 1.75, output: 14.00, longAt: 272000, long: { input: 3.50, cacheRead: 0.35, cacheWrite: 3.50, output: 21.00 } },
    { key: 'gpt-5.2-codex', provider: 'openai', input: 1.75, cacheRead: 0.175, cacheWrite: 1.75, output: 14.00 },
    { key: 'gpt-5.2', provider: 'openai', input: 1.75, cacheRead: 0.175, cacheWrite: 1.75, output: 14.00 },
    { key: 'gpt-5.1-codex-mini', provider: 'openai', input: 0.25, cacheRead: 0.025, cacheWrite: 0.25, output: 2.00 },
    { key: 'gpt-5.1-codex-max', provider: 'openai', input: 1.25, cacheRead: 0.125, cacheWrite: 1.25, output: 10.00 },
    { key: 'gpt-5.1-codex', provider: 'openai', input: 1.25, cacheRead: 0.125, cacheWrite: 1.25, output: 10.00 },
    { key: 'gpt-5.1', provider: 'openai', input: 1.25, cacheRead: 0.125, cacheWrite: 1.25, output: 10.00 },
    { key: 'gpt-5-codex', provider: 'openai', input: 1.25, cacheRead: 0.125, cacheWrite: 1.25, output: 10.00 },
    { key: 'gpt-5-nano', provider: 'openai', input: 0.05, cacheRead: 0.005, cacheWrite: 0.05, output: 0.40 },
    { key: 'gpt-5-mini', provider: 'openai', input: 0.25, cacheRead: 0.025, cacheWrite: 0.25, output: 2.00 },
    { key: 'gpt-5', provider: 'openai', input: 1.25, cacheRead: 0.125, cacheWrite: 1.25, output: 10.00 },
    { key: 'codex-mini-latest', provider: 'openai', input: 1.50, cacheRead: 0.375, cacheWrite: 1.50, output: 6.00 },
    { key: 'gpt-4.1-nano', provider: 'openai', input: 0.10, cacheRead: 0.025, cacheWrite: 0.10, output: 0.40 },
    { key: 'gpt-4.1-mini', provider: 'openai', input: 0.40, cacheRead: 0.10, cacheWrite: 0.40, output: 1.60 },
    { key: 'gpt-4.1', provider: 'openai', input: 2.00, cacheRead: 0.50, cacheWrite: 2.00, output: 8.00 },
    { key: 'gpt-4o-mini', provider: 'openai', input: 0.15, cacheRead: 0.075, cacheWrite: 0.15, output: 0.60 },
    { key: 'gpt-4o', provider: 'openai', input: 2.50, cacheRead: 1.25, cacheWrite: 2.50, output: 10.00 },
    { key: 'o3-pro', provider: 'openai', input: 20.00, cacheRead: 5.00, cacheWrite: 20.00, output: 80.00 },
    { key: 'o3-mini', provider: 'openai', input: 1.10, cacheRead: 0.55, cacheWrite: 1.10, output: 4.40 },
    { key: 'o3', provider: 'openai', input: 2.00, cacheRead: 0.50, cacheWrite: 2.00, output: 8.00 },
    { key: 'o4-mini', provider: 'openai', input: 1.10, cacheRead: 0.275, cacheWrite: 1.10, output: 4.40 },
    { key: 'gemini-4-hydrogen', provider: 'gemini', input: 1.50, cacheRead: 0.075, cacheWrite: 0, output: 7.50 },
    { key: 'gemini-helium', provider: 'gemini', input: 1.50, cacheRead: 0.075, cacheWrite: 0, output: 7.50 },
    { key: 'gemini-4-neon', provider: 'gemini', input: 3.00, cacheRead: 0.15, cacheWrite: 0, output: 15.00 },
    { key: 'gemini-4-argon', provider: 'gemini', input: 2.00, cacheRead: 0.10, cacheWrite: 0, output: 10.00 },
    { key: 'gemini-4-carbon', provider: 'gemini', input: 2.00, cacheRead: 0.10, cacheWrite: 0, output: 10.00 },
    { key: 'gemini-3.5-flash-lite', provider: 'gemini', input: 0.30, cacheRead: 0.03, cacheWrite: 0, output: 2.50 },
    { key: 'gemini-3.1-flash-lite', provider: 'gemini', input: 0.25, cacheRead: 0.025, cacheWrite: 0, output: 1.50 },
    { key: 'gemini-2.5-flash-lite', provider: 'gemini', input: 0.10, cacheRead: 0.01, cacheWrite: 0, output: 0.40 },
    { key: 'gemini-3.8-flash', provider: 'gemini', input: 0.75, cacheRead: 0.075, cacheWrite: 0, output: 3.75 },
    { key: 'gemini-3.5-flash', provider: 'gemini', input: 1.50, cacheRead: 0.15, cacheWrite: 0, output: 9.00 },
    { key: 'gemini-3-flash', provider: 'gemini', input: 0.50, cacheRead: 0.05, cacheWrite: 0, output: 3.00 },
    { key: 'gemini-flash', provider: 'gemini', input: 0.30, cacheRead: 0.03, cacheWrite: 0, output: 2.50 },
    { key: 'gemini-2.0-flash', provider: 'gemini', input: 0.10, cacheRead: 0.025, cacheWrite: 0, output: 0.40 },
    { key: 'gemini-3.1-pro', provider: 'gemini', input: 2.00, cacheRead: 0.20, cacheWrite: 0, output: 12.00, longAt: 200000, long: { input: 4.00, cacheRead: 0.40, cacheWrite: 0, output: 18.00 } },
    { key: 'gemini-pro', provider: 'gemini', input: 1.25, cacheRead: 0.125, cacheWrite: 0, output: 10.00, longAt: 200000, long: { input: 2.50, cacheRead: 0.25, cacheWrite: 0, output: 15.00 } },
    { key: 'claude-opus-5.5', provider: 'claude', input: 4.00, cacheRead: 0.20, cacheWrite: 5.00, output: 20.00 },
    { key: 'claude-opus', provider: 'claude', input: 5.00, cacheRead: 0.50, cacheWrite: 6.25, output: 25.00 },
    { key: 'claude-opus-legacy', provider: 'claude', input: 15.00, cacheRead: 1.50, cacheWrite: 18.75, output: 75.00 },
    { key: 'claude-sonnet-5.5', provider: 'claude', input: 2.00, cacheRead: 0.10, cacheWrite: 2.50, output: 10.00 },
    { key: 'claude-sonnet-5', provider: 'claude', input: 2.00, cacheRead: 0.20, cacheWrite: 2.50, output: 10.00 },
    { key: 'claude-sonnet', provider: 'claude', input: 3.00, cacheRead: 0.30, cacheWrite: 3.75, output: 15.00 },
    { key: 'claude-haiku-5.5', provider: 'claude', input: 0.10, cacheRead: 0.01, cacheWrite: 0.125, output: 0.50, longAt: 100000, long: { input: 0.50, cacheRead: 0.05, cacheWrite: 0.625, output: 2.50 } },
    { key: 'claude-haiku-3.5', provider: 'claude', input: 0.80, cacheRead: 0.08, cacheWrite: 1.00, output: 4.00 },
    { key: 'claude-haiku', provider: 'claude', input: 1.00, cacheRead: 0.10, cacheWrite: 1.25, output: 5.00 },
  ];

  const RULE_MATCHERS = {
    'codex-mini-latest': s => /^codex-mini(?:-|$)/.test(s),
    'gemini-4-hydrogen': s => /gemini[-._\s]*(?:4[-._\s]*)?hydrogen(?![a-z0-9])|gemini-flash-worker/.test(s),
    'gemini-helium': s => /gemini[-._\s]*(?:4[-._\s]*)?helium(?![a-z0-9])/.test(s),
    'gemini-4-neon': s => /gemini[-._\s]*(?:4[-._\s]*)?neon(?![a-z0-9])|orchestrator[-._\s()]*neon/.test(s),
    'gemini-4-argon': s => /gemini[-._\s]*(?:4[-._\s]*)?argon(?![a-z0-9])|orchestrator[-._\s()]*argon/.test(s),
    'gemini-4-carbon': s => /gemini[-._\s]*(?:4[-._\s]*)?carbon(?![a-z0-9])|\borchestrator\b/.test(s),
    'gemini-3.5-flash-lite': s => /gemini[-._\s]*3[._-]5[-._\s]*flash[-._\s]*lite/.test(s),
    'gemini-3.1-flash-lite': s => /gemini[-._\s]*3[._-]1[-._\s]*flash[-._\s]*lite/.test(s),
    'gemini-2.5-flash-lite': s => /gemini[-._\s]*2[._-]5[-._\s]*flash[-._\s]*lite/.test(s),
    'gemini-3.8-flash': s => /gemini[-._\s]*3[._-][678][-._\s]*flash(?!\s*[-._]?\s*lite\b)/.test(s),
    'gemini-3.5-flash': s => /gemini[-._\s]*3[._-]5[-._\s]*flash(?!\s*[-._]?\s*lite\b)|gemini-3-flash-agent/.test(s),
    'gemini-3-flash': s => /gemini[-._\s]*3[-._\s]*flash(?!\s*[-._]?\s*lite\b)/.test(s),
    'gemini-flash': s => /gemini[-._\s]*2[._-]5[-._\s]*flash(?!\s*[-._]?\s*lite\b)/.test(s),
    'gemini-2.0-flash': s => /gemini[-._\s]*2[._-]0[-._\s]*flash(?!\s*[-._]?\s*lite\b)/.test(s),
    'gemini-3.1-pro': s => /gemini[-._\s]*3(?:[._-]1)?[-._\s]*pro/.test(s),
    'gemini-pro': s => /gemini[-._\s]*2[._-]5[-._\s]*pro/.test(s),
    'claude-opus-5.5': s => /claude[-._\s]*(?:opus[-._\s]*5[._-]5|5[._-]5[-._\s]*opus)(?!\.[0-9]|[_-][0-9](?![0-9]))/.test(s),
    'claude-opus': s => /claude[-._\s]*(?:opus[-._\s]*(?:4[._-][5678]|5(?:[._-]0)?)|(?:4[._-][5678]|5(?:[._-]0)?)[-._\s]*opus)(?!\.[0-9]|[_-][0-9](?![0-9]))/.test(s),
    'claude-opus-legacy': s => /claude[-._\s]*(?:opus[-._\s]*(?:3(?:[._-]0)?|4(?:[._-][01])?)|(?:3(?:[._-]0)?|4(?:[._-][01])?)[-._\s]*opus)(?!\.[0-9]|[_-][0-9](?![0-9]))/.test(s),
    'claude-sonnet-5.5': s => /claude[-._\s]*(?:sonnet[-._\s]*5[._-]5|5[._-]5[-._\s]*sonnet)(?!\.[0-9]|[_-][0-9](?![0-9]))/.test(s),
    'claude-sonnet-5': s => /claude[-._\s]*(?:sonnet[-._\s]*5(?:[._-]0)?|5(?:[._-]0)?[-._\s]*sonnet)(?!\.[0-9]|[_-][0-9](?![0-9]))/.test(s),
    'claude-sonnet': s => /claude[-._\s]*(?:sonnet[-._\s]*(?:4(?:[._-][567])?|3[._-][57])|(?:4(?:[._-][567])?|3[._-][57])[-._\s]*sonnet)(?!\.[0-9]|[_-][0-9](?![0-9]))/.test(s),
    'claude-haiku-5.5': s => /claude[-._\s]*(?:haiku[-._\s]*5[._-]5|5[._-]5[-._\s]*haiku)(?!\.[0-9]|[_-][0-9](?![0-9]))/.test(s),
    'claude-haiku-3.5': s => /claude[-._\s]*(?:haiku[-._\s]*3[._-]5|3[._-]5[-._\s]*haiku)(?!\.[0-9]|[_-][0-9](?![0-9]))/.test(s),
    'claude-haiku': s => /claude[-._\s]*(?:haiku[-._\s]*4[._-]5|4[._-]5[-._\s]*haiku)(?!\.[0-9]|[_-][0-9](?![0-9]))/.test(s),
  };

  let cachedRemotePricing = null;
  let remotePricingPromise = null;
  let lastSelectedModel = '';

  function nonNeg(v) {
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
  }

  function normalizeUserTuple(entry) {
    if (Array.isArray(entry)) {
      const tuple = [nonNeg(entry[0]), nonNeg(entry[1]), nonNeg(entry[2]), nonNeg(entry[3])];
      return tuple.some(v => v !== null) ? tuple : null;
    }
    if (entry && typeof entry === 'object') {
      const tuple = [
        nonNeg(entry.input ?? entry.uncached),
        nonNeg(entry.cacheRead),
        nonNeg(entry.cacheWrite),
        nonNeg(entry.output),
      ];
      return tuple.some(v => v !== null) ? tuple : null;
    }
    return null;
  }

  function parseUserRatesMap(raw) {
    let obj = raw;
    if (typeof obj === 'string') {
      if (!obj.trim()) return {};
      try { obj = JSON.parse(obj); } catch { return {}; }
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      const key = String(k || '').trim();
      if (!key) continue;
      const tuple = normalizeUserTuple(v);
      if (tuple) out[key] = tuple;
    }
    return out;
  }

  function mergeRuleLists(remoteRules) {
    if (!Array.isArray(remoteRules) || !remoteRules.length) return BUILT_IN_RULES;
    const byKey = new Map();
    const ordered = [];
    for (const r of remoteRules) {
      if (!r || typeof r !== 'object' || typeof r.key !== 'string') continue;
      byKey.set(r.key, r);
      ordered.push(r);
    }
    for (const r of BUILT_IN_RULES) {
      if (!byKey.has(r.key)) ordered.push(r);
    }
    return ordered;
  }

  function matchBuiltInRule(modelName, rules) {
    const raw = String(modelName || '').trim().toLowerCase();
    if (!raw || /byom|unknown|gpt-oss|sol|astra|perplexity|\b(?:tts|image|live|transcribe|omni)\b/.test(raw)) return null;
    const stripped = raw.replace(/^(?:word|openai|anthropic|google)\//, '');
    const aliased = PLACEHOLDER_ALIASES[stripped] || null;
    const candidates = [raw, stripped, aliased].filter(Boolean);
    const list = Array.isArray(rules) && rules.length ? rules : BUILT_IN_RULES;
    for (const rule of list) {
      if (!rule || typeof rule.key !== 'string') continue;
      const key = rule.key.toLowerCase();
      const customTest = RULE_MATCHERS[key];
      if (customTest) {
        if (candidates.some(c => customTest(c))) return rule;
      }
      const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const prefixRe = new RegExp(`^${escaped}(?:[-_\\s]|$)`);
      if (candidates.some(c => prefixRe.test(c))) return rule;
    }
    return null;
  }

  function formatMoney(usd) {
    if (typeof usd !== 'number' || !Number.isFinite(usd) || usd < 0) return '—';
    if (usd > 0 && usd < 0.0001) return '<$0.0001';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: usd > 0 && usd < 0.01 ? 4 : 2,
      maximumFractionDigits: usd > 0 && usd < 0.1 ? 4 : 2,
    }).format(usd);
  }

  function formatRate(rate) {
    if (typeof rate !== 'number' || !Number.isFinite(rate)) return '—';
    return `$${Number(rate.toFixed(4))}`;
  }

  function ensureStyles(target) {
    const doc = target?.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!doc) return;
    const rootNode = typeof target?.getRootNode === 'function' ? target.getRootNode() : doc;
    const host = rootNode && rootNode.nodeType === 11 ? rootNode : (doc.head || doc.documentElement);
    if (!host || typeof host.querySelector !== 'function') return;
    if (host.querySelector('style[data-ce-cost-style]')) return;
    const style = doc.createElement('style');
    style.setAttribute('data-ce-cost-style', '1');
    style.textContent = [
      '.cost-settings{font-size:12px}',
      '.cost-settings .cost-note{margin:6px 0 8px;font-size:11px;color:var(--pulse-muted,#8899aa)}',
      '.cost-settings .cost-model-list{display:flex;flex-direction:column;gap:4px;margin:0 0 10px}',
      '.cost-settings .cost-model-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;border:1px solid var(--pulse-separator,#384456);border-radius:7px;background:var(--pulse-control,transparent);cursor:pointer;font-size:11.5px}',
      '.cost-settings .cost-model-row:hover{background:var(--pulse-hover,#2b3544)}',
      '.cost-settings .cost-model-row[data-selected="true"]{border-color:var(--pulse-accent,#89d9c5)}',
      '.cost-settings .cost-model-left{display:flex;align-items:center;gap:6px;min-width:0;flex-wrap:wrap}',
      '.cost-settings .cost-model-name{font-weight:550;overflow:hidden;text-overflow:ellipsis}',
      '.cost-settings .cost-model-right{display:flex;align-items:center;gap:6px;flex:none;font-variant-numeric:tabular-nums}',
      '.cost-settings .cost-badge{display:inline-flex;align-items:center;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:500;border:1px solid var(--pulse-separator,#384456);color:var(--pulse-muted,#8899aa);white-space:nowrap}',
      '.cost-settings .cost-badge[data-rate-source="builtin"]{color:var(--pulse-accent,#89d9c5);border-color:color-mix(in srgb,var(--pulse-accent,#89d9c5) 45%,var(--pulse-separator,#384456))}',
      '.cost-settings .cost-badge[data-rate-source="custom"]{color:var(--pulse-warning,#f0a54a);border-color:color-mix(in srgb,var(--pulse-warning,#f0a54a) 45%,var(--pulse-separator,#384456))}',
      '.cost-settings .cost-editor-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:6px 0 8px}',
      '.cost-settings .cost-editor-bar select{flex:1 1 180px;min-width:0}',
      '.cost-settings .cost-reset-btn{padding:3px 8px;border-radius:6px;border:1px solid var(--pulse-border,#455269);background:var(--pulse-control,transparent);color:var(--pulse-foreground,inherit);font-size:11px;cursor:pointer;white-space:nowrap}',
      '.cost-settings .cost-reset-btn:hover:not(:disabled){background:var(--pulse-hover,#2b3544)}',
      '.cost-settings .cost-reset-btn:disabled{opacity:.42;cursor:default}',
      '.cost-settings .cost-field-label{display:flex;flex-direction:column;gap:1px}',
      '.cost-settings .cost-rate-hint{font-size:10px;color:var(--pulse-muted,#8899aa);font-variant-numeric:tabular-nums}',
    ].join('');
    host.append(style);
  }

  function codexCostView(usageOrSnapshot, ui, pricingOrOptions) {
    const isFullSnapshot = Boolean(
      usageOrSnapshot &&
      typeof usageOrSnapshot === 'object' &&
      !Array.isArray(usageOrSnapshot.days) &&
      usageOrSnapshot.usage &&
      typeof usageOrSnapshot.usage === 'object'
    );
    const usage = isFullSnapshot ? usageOrSnapshot.usage : usageOrSnapshot;
    const opts = pricingOrOptions && typeof pricingOrOptions === 'object' ? pricingOrOptions : {};
    const passedPricing = isFullSnapshot
      ? (usageOrSnapshot.pricing || opts.pricing || null)
      : (Array.isArray(opts.rules) ? opts : (opts.pricing || null));
    const transport = opts.transport || opts.api || globalThis.__ceTransport || null;
    const onChange = typeof opts.onChange === 'function' ? opts.onChange : null;

    const fallbackUi = typeof ui === 'function' ? ui : (_zh, en) => en;
    const activeLocale = () => {
      if (opts.locale) {
        return globalThis.__ceI18n?.normalizeLocale?.(opts.locale, 'en') || opts.locale;
      }
      if (typeof globalThis.__ceI18n?.getLocale === 'function') {
        const probe = fallbackUi('zh', 'en', 'tw');
        if (probe === 'en') return 'en';
        if (probe === 'tw') return 'zh-TW';
        const stored = globalThis.__ceI18n.getLocale();
        return stored || 'zh-CN';
      }
      return fallbackUi('zh-CN', 'en', 'zh-TW');
    };
    const tr = (key, zh, en, tw = zh) => {
      if (typeof globalThis.__ceI18n?.t === 'function') {
        const val = globalThis.__ceI18n.t(key, {}, activeLocale());
        if (typeof val === 'string' && val && val !== key) return val;
      }
      return fallbackUi(zh, en, tw);
    };

    const labels = [
      tr('cacheMiss', '未缓存输入', 'Uncached input', '未快取輸入'),
      tr('cacheRead', '缓存读取', 'Cache read', '快取讀取'),
      tr('cacheWrite', '缓存写入', 'Cache write', '快取寫入'),
      tr('reqColOutput', '输出', 'Output', '輸出'),
    ];
    const builtinBadgeLabel = () => `(${tr('builtInPricing', '内置费率', 'Built-in', '內建費率')})`;
    const customBadgeLabel = () => `(${tr('customOverride', '自定义覆盖', 'Custom override', '自訂覆蓋')})`;
    const unpricedBadgeLabel = () => `(${fallbackUi('未配置费率', 'Missing rate', '未設定費率')})`;
    const resetLabel = () => tr('resetOverride', '恢复内置费率', 'Reset to built-in', '還原內建費率');

    let rules = mergeRuleLists(passedPricing?.rules || cachedRemotePricing?.rules || null);

    let rates = {};
    if (passedPricing?.userRates) {
      rates = { ...parseUserRatesMap(passedPricing.userRates) };
    } else if (cachedRemotePricing?.userRates) {
      rates = { ...parseUserRatesMap(cachedRemotePricing.userRates) };
    }
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
        const local = parseUserRatesMap(localStorage.getItem(PREFERENCE_KEY));
        rates = { ...rates, ...local };
      }
    } catch {}

    const totals = new Map();
    const requestCounts = new Map();
    for (const day of usage?.days || []) {
      for (const [name, counts] of Object.entries(day?.models || {})) {
        const row = totals.get(name) || [0, 0, 0, 0];
        RATE_KEYS.forEach((k, i) => { row[i] += Number(counts?.[k]) || 0; });
        totals.set(name, row);
        requestCounts.set(name, (requestCounts.get(name) || 0) + (Number(counts?.requests) || 0));
      }
    }

    function persistRates() {
      const serialized = JSON.stringify(rates);
      try {
        if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
          localStorage.setItem(PREFERENCE_KEY, serialized);
        }
      } catch {}
      if (typeof transport?.call === 'function') {
        try {
          Promise.resolve(transport.call('preference', { key: PREFERENCE_KEY, value: serialized })).catch(() => {});
        } catch {}
      }
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        try {
          window.dispatchEvent(new CustomEvent('ce-rates-changed', { detail: { ...rates } }));
        } catch {}
      }
      if (onChange) {
        try { onChange({ ...rates }); } catch {}
      }
    }

    function getUserTuple(model) {
      return normalizeUserTuple(rates[model]);
    }

    function hasCustomOverride(model) {
      return getUserTuple(model) !== null;
    }

    function resolveBuiltInTuple(model) {
      const rule = matchBuiltInRule(model, rules);
      if (!rule) return null;
      const counts = totals.get(model);
      const reqs = requestCounts.get(model) || 0;
      const totalInput = counts ? (counts[0] + counts[1] + counts[2]) : 0;
      const active = rule.longAt && rule.long && reqs > 0 && (totalInput / reqs) > rule.longAt
        ? { ...rule, ...rule.long }
        : rule;
      return {
        rule,
        tuple: [
          nonNeg(active.input) ?? 0,
          nonNeg(active.cacheRead) ?? 0,
          nonNeg(active.cacheWrite) ?? 0,
          nonNeg(active.output) ?? 0,
        ],
      };
    }

    function resolveModelPricing(model) {
      const custom = getUserTuple(model);
      const builtIn = resolveBuiltInTuple(model);
      const source = custom ? 'custom' : (builtIn ? 'builtin' : 'unpriced');
      const effective = [0, 1, 2, 3].map(i => {
        if (custom && custom[i] !== null) return custom[i];
        if (builtIn) return builtIn.tuple[i];
        return null;
      });
      return { source, custom, builtIn, effective };
    }

    function computeModelCost(model) {
      const counts = totals.get(model);
      if (!counts) return { usd: null, missing: false, source: resolveModelPricing(model).source };
      const { source, effective } = resolveModelPricing(model);
      let usd = 0;
      let missing = false;
      for (let i = 0; i < 4; i++) {
        const count = counts[i];
        if (!count) continue;
        const rate = effective[i];
        if (typeof rate === 'number' && Number.isFinite(rate) && rate >= 0) {
          usd += (count * rate) / 1e6;
        } else {
          missing = true;
        }
      }
      if (missing) return { usd: null, missing: true, source };
      return { usd, missing: false, source };
    }

    const element = document.createElement('details');
    element.className = 'cost-settings';
    const summary = document.createElement('summary');
    element.append(summary);

    const units = document.createElement('p');
    units.className = 'cost-note';
    units.textContent = fallbackUi(
      '每百万 Token 的美元参考单价；内置费率自动生效，自定义填写后优先覆盖。',
      'USD per 1M tokens. Built-in reference rates apply automatically; custom values override them.',
      '每百萬 Token 的美元參考單價；內建費率自動生效，自訂填寫後優先覆蓋。'
    );
    element.append(units);

    const modelList = document.createElement('div');
    modelList.className = 'cost-model-list';
    element.append(modelList);

    const editorBar = document.createElement('div');
    editorBar.className = 'cost-editor-bar';

    const select = document.createElement('select');
    select.setAttribute('aria-label', fallbackUi('费率模型', 'Pricing model', '費率模型'));
    const modelNames = Array.from(new Set([...totals.keys(), ...Object.keys(rates)])).sort();
    for (const name of modelNames) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      select.append(opt);
    }
    if (lastSelectedModel && modelNames.includes(lastSelectedModel)) {
      select.value = lastSelectedModel;
    } else if (modelNames.length && !select.value) {
      select.value = modelNames[0];
    }

    const selectedBadge = document.createElement('span');
    selectedBadge.className = 'cost-badge';
    selectedBadge.dataset.role = 'selected-badge';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'cost-reset-btn';
    resetBtn.dataset.action = 'reset-model-rate';
    resetBtn.textContent = resetLabel();
    resetBtn.onclick = () => {
      const model = select.value;
      if (!model || !hasCustomOverride(model)) return;
      const next = { ...rates };
      delete next[model];
      rates = next;
      persistRates();
      syncEditor();
      update();
    };

    editorBar.append(select, selectedBadge, resetBtn);
    element.append(editorBar);

    const hints = [];
    const inputs = RATE_KEYS.map((_, i) => {
      const label = document.createElement('label');
      const left = document.createElement('span');
      left.className = 'cost-field-label';
      const titleSpan = document.createElement('span');
      titleSpan.textContent = labels[i];
      const hintSpan = document.createElement('small');
      hintSpan.className = 'cost-rate-hint';
      left.append(titleSpan, hintSpan);
      hints.push(hintSpan);

      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.step = 'any';
      input.dataset.rateField = RATE_KEYS[i];
      label.append(left, input);
      element.append(label);

      input.onchange = () => {
        const model = select.value;
        if (!model) return;
        if (typeof input.reportValidity === 'function' && !input.reportValidity()) return;
        const row = rates[model]?.slice?.() || [null, null, null, null];
        const parsed = input.value === '' ? null : Number(input.value);
        row[i] = (parsed !== null && Number.isFinite(parsed) && parsed >= 0) ? parsed : null;
        const next = { ...rates };
        if (row.some(v => v !== null)) {
          next[model] = row;
        } else {
          delete next[model];
        }
        rates = next;
        persistRates();
        syncEditor();
        update();
      };
      return input;
    });

    function badgeTextFor(source) {
      if (source === 'custom') return customBadgeLabel();
      if (source === 'builtin') return builtinBadgeLabel();
      return unpricedBadgeLabel();
    }

    function syncEditor() {
      const model = select.value;
      if (model) lastSelectedModel = model;
      for (const opt of Array.from(select.options || select.children || [])) {
        const info = resolveModelPricing(opt.value);
        opt.textContent = `${opt.value} ${badgeTextFor(info.source)}`;
      }
      if (!model) {
        selectedBadge.textContent = '';
        selectedBadge.dataset.rateSource = 'unpriced';
        resetBtn.disabled = true;
        inputs.forEach((el, i) => {
          el.value = '';
          el.placeholder = '';
          hints[i].textContent = '';
        });
        return;
      }
      const info = resolveModelPricing(model);
      selectedBadge.textContent = badgeTextFor(info.source);
      selectedBadge.dataset.rateSource = info.source;
      resetBtn.disabled = !hasCustomOverride(model);
      resetBtn.textContent = info.builtIn
        ? resetLabel()
        : fallbackUi('清除自定义费率', 'Clear custom rate', '清除自訂費率');

      inputs.forEach((input, i) => {
        const customVal = info.custom?.[i] ?? null;
        const builtinVal = info.builtIn?.tuple?.[i] ?? null;
        input.value = customVal !== null ? String(customVal) : '';
        input.placeholder = builtinVal !== null ? String(builtinVal) : '';
        if (customVal !== null) {
          hints[i].textContent = builtinVal !== null
            ? `${customBadgeLabel()} · ${tr('builtInPricing', '内置费率', 'Built-in', '內建費率')}: ${formatRate(builtinVal)}`
            : customBadgeLabel();
        } else if (builtinVal !== null) {
          hints[i].textContent = `${formatRate(builtinVal)} / 1M ${builtinBadgeLabel()}`;
        } else {
          hints[i].textContent = unpricedBadgeLabel();
        }
      });
    }

    function renderModelList() {
      modelList.replaceChildren();
      const sorted = Array.from(totals.keys()).sort();
      for (const name of sorted) {
        const info = resolveModelPricing(name);
        const est = computeModelCost(name);
        const row = document.createElement('div');
        row.className = 'cost-model-row';
        row.dataset.model = name;
        row.dataset.selected = String(select.value === name);

        const left = document.createElement('div');
        left.className = 'cost-model-left';
        const nameEl = document.createElement('span');
        nameEl.className = 'cost-model-name';
        nameEl.textContent = name;
        const badge = document.createElement('span');
        badge.className = 'cost-badge';
        badge.dataset.rateSource = info.source;
        badge.textContent = badgeTextFor(info.source);
        left.append(nameEl, badge);

        const right = document.createElement('div');
        right.className = 'cost-model-right';
        const costEl = document.createElement('strong');
        costEl.textContent = est.usd !== null ? formatMoney(est.usd) : '—';
        right.append(costEl);

        if (info.source === 'custom') {
          const rowReset = document.createElement('button');
          rowReset.type = 'button';
          rowReset.className = 'cost-reset-btn';
          rowReset.dataset.action = 'reset-row-rate';
          rowReset.dataset.model = name;
          rowReset.textContent = resetLabel();
          rowReset.onclick = event => {
            event.stopPropagation();
            const next = { ...rates };
            delete next[name];
            rates = next;
            persistRates();
            syncEditor();
            update();
          };
          right.append(rowReset);
        }

        row.onclick = () => {
          select.value = name;
          syncEditor();
          renderModelList();
        };

        row.append(left, right);
        modelList.append(row);
      }
    }

    function update() {
      let totalUsd = 0;
      let pricedModels = 0;
      let unpricedModels = 0;
      for (const name of totals.keys()) {
        const est = computeModelCost(name);
        if (est.missing) unpricedModels++;
        else {
          totalUsd += est.usd || 0;
          pricedModels++;
        }
      }

      const prefix = fallbackUi('本机历史费用估算', 'Estimated local history cost', '本機歷史費用估算');
      let tail = '—';
      if (totals.size) {
        if (pricedModels > 0 && unpricedModels === 0) {
          tail = `≈ ${formatMoney(totalUsd)}`;
        } else if (pricedModels > 0 && unpricedModels > 0) {
          tail = `≈ ${formatMoney(totalUsd)} (${fallbackUi(
            `${unpricedModels} 个未计价`,
            `${unpricedModels} unpriced`,
            `${unpricedModels} 個未計價`
          )})`;
        } else {
          tail = fallbackUi('费率待填写', 'Missing rates', '費率待填寫');
        }
      }
      summary.textContent = `${prefix} · ${tail}`;
      renderModelList();
    }

    select.onchange = () => {
      syncEditor();
      renderModelList();
    };

    syncEditor();
    update();

    // Hydrate authoritative server pricing rules once if not supplied inline.
    const shouldFetch = opts.fetchPricing !== false && !passedPricing && !cachedRemotePricing;
    if (shouldFetch) {
      if (!remotePricingPromise) {
        if (typeof transport?.call === 'function') {
          remotePricingPromise = Promise.resolve(transport.call('pricing')).catch(() => null);
        } else if (typeof fetch === 'function' && typeof location !== 'undefined' && /^https?:$/i.test(location.protocol || '')) {
          remotePricingPromise = fetch('/api/pricing')
            .then(r => (r.ok ? r.json() : null))
            .catch(() => null);
        }
      }
      if (remotePricingPromise) {
        remotePricingPromise.then(remote => {
          if (!remote || typeof remote !== 'object') return;
          cachedRemotePricing = remote;
          rules = mergeRuleLists(remote.rules);
          if (remote.userRates && typeof remote.userRates === 'object') {
            const parsedRemote = parseUserRatesMap(remote.userRates);
            rates = { ...parsedRemote, ...rates };
          }
          syncEditor();
          update();
        }).catch(() => {});
      }
    }

    ensureStyles(element);
    // Attach styles inside ShadowRoot once mounted if appended later.
    if (typeof queueMicrotask === 'function') {
      queueMicrotask(() => { ensureStyles(element); });
    }

    return element;
  }

  codexCostView.BUILT_IN_RULES = BUILT_IN_RULES;
  codexCostView.matchBuiltInRule = (modelName, customRules) => matchBuiltInRule(modelName, customRules);
  codexCostView.resetCache = () => { cachedRemotePricing = null; remotePricingPromise = null; lastSelectedModel = ''; };

  globalThis.codexCostView = codexCostView;
})();
