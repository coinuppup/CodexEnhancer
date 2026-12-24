import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const PANEL_SCRIPTS = [
  '../sidecars/panel/app.js',
  '../compat/dashboard-drawer.js',
  '../compat/theme.js',
  '../sidecars/panel/quota-view.js',
  '../sidecars/panel/usage-view.js',
  '../sidecars/panel/cost-view.js',
];

test('panel scripts compile cleanly via new vm.Script', async () => {
  for (const rel of PANEL_SCRIPTS) {
    const code = await readFile(new URL(rel, import.meta.url), 'utf8');
    assert.doesNotThrow(() => new vm.Script(code, { filename: rel }), `Failed to compile ${rel}`);
  }
});

// Minimal HTML parser + DOM for testing sidecars/panel/app.js in pure Node.
function createMiniDom() {
  const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr', 'circle', 'line', 'polyline', 'path', 'rect']);

  class MiniEventTarget {
    constructor() { this._listeners = new Map(); }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
    dispatchEvent(ev) {
      const event = typeof ev === 'string' ? { type: ev } : ev;
      if (!event.target) event.target = this;
      const list = this._listeners.get(event.type);
      if (list) for (const fn of [...list]) fn(event);
      if (event.bubbles !== false && this.parentNode) this.parentNode.dispatchEvent(event);
      return true;
    }
  }

  class MiniClassList {
    constructor(el) { this.el = el; }
    _set() { return new Set((this.el._attrs.get('class') || '').split(/\s+/).filter(Boolean)); }
    _save(s) { this.el._attrs.set('class', [...s].join(' ')); }
    add(...names) { const s = this._set(); names.forEach(n => n && s.add(n)); this._save(s); }
    remove(...names) { const s = this._set(); names.forEach(n => s.delete(n)); this._save(s); }
    contains(n) { return this._set().has(n); }
    toggle(n, force) {
      const s = this._set();
      const on = force === undefined ? !s.has(n) : Boolean(force);
      if (on) s.add(n); else s.delete(n);
      this._save(s);
      return on;
    }
  }

  function decodeHtml(s) {
    return String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  }

  function matchSingleSelector(el, sel) {
    sel = sel.trim();
    if (!sel || !el || el.nodeType !== 1) return false;
    let rest = sel;
    const tagM = /^[a-zA-Z0-9_-]+/.exec(rest);
    if (tagM) {
      if (el.tagName.toLowerCase() !== tagM[0].toLowerCase()) return false;
      rest = rest.slice(tagM[0].length);
    }
    while (rest.length) {
      if (rest[0] === '#') {
        const m = /^#([a-zA-Z0-9_-]+)/.exec(rest);
        if (!m || el.id !== m[1]) return false;
        rest = rest.slice(m[0].length);
      } else if (rest[0] === '.') {
        const m = /^\.([a-zA-Z0-9_-]+)/.exec(rest);
        if (!m || !el.classList.contains(m[1])) return false;
        rest = rest.slice(m[0].length);
      } else if (rest[0] === '[') {
        const m = /^\[([a-zA-Z0-9_-]+)(?:(\^=|=)(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/.exec(rest);
        if (!m) return false;
        const attr = m[1], op = m[2], expected = m[3] ?? m[4] ?? m[5];
        const actual = el.getAttribute(attr);
        if (op === '=') { if (actual !== expected) return false; }
        else if (op === '^=') { if (!actual || !actual.startsWith(expected)) return false; }
        else { if (actual === null) return false; }
        rest = rest.slice(m[0].length);
      } else if (rest.startsWith(':not(')) {
        const end = rest.indexOf(')');
        if (end < 0) return false;
        const inner = rest.slice(5, end);
        if (matchSingleSelector(el, inner)) return false;
        rest = rest.slice(end + 1);
      } else {
        return false;
      }
    }
    return true;
  }

  function tokenizeSelector(part) {
    const tokens = [];
    let cur = '', bracket = 0, quote = '';
    for (let i = 0; i < part.length; i++) {
      const ch = part[i];
      if (quote) { cur += ch; if (ch === quote) quote = ''; continue; }
      if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
      if (ch === '[') { bracket++; cur += ch; continue; }
      if (ch === ']') { bracket = Math.max(0, bracket - 1); cur += ch; continue; }
      if (!bracket && ch === '>') {
        if (cur.trim()) tokens.push(cur.trim());
        tokens.push('>');
        cur = '';
        continue;
      }
      if (!bracket && /\s/.test(ch)) {
        if (cur.trim()) tokens.push(cur.trim());
        cur = '';
        continue;
      }
      cur += ch;
    }
    if (cur.trim()) tokens.push(cur.trim());
    return tokens;
  }

  function matchesSelector(el, selector) {
    for (const part of selector.split(',')) {
      const tokens = tokenizeSelector(part);
      if (!tokens.length) continue;
      if (!matchSingleSelector(el, tokens[tokens.length - 1])) continue;
      let cur = el.parentNode, ok = true;
      for (let i = tokens.length - 2; i >= 0; i--) {
        if (tokens[i] === '>') {
          i--;
          if (!cur || !matchSingleSelector(cur, tokens[i])) { ok = false; break; }
          cur = cur.parentNode;
        } else {
          while (cur && !matchSingleSelector(cur, tokens[i])) cur = cur.parentNode;
          if (!cur) { ok = false; break; }
          cur = cur.parentNode;
        }
      }
      if (ok) return true;
    }
    return false;
  }

  class MiniElement extends MiniEventTarget {
    constructor(tag) {
      super();
      this.nodeType = 1;
      this.tagName = String(tag || 'div').toUpperCase();
      this._attrs = new Map();
      this.children = [];
      this.parentNode = null;
      this._text = '';
      this.scrollTop = 0;
      this.offsetWidth = 100;
      this.classList = new MiniClassList(this);
      this.style = {
        _props: new Map(),
        setProperty(k, v) { this._props.set(k, String(v)); },
        removeProperty(k) { this._props.delete(k); },
        getPropertyValue(k) { return this._props.get(k) || ''; },
      };
      this.dataset = new Proxy({}, {
        get: (_, k) => {
          const attr = 'data-' + String(k).replace(/[A-Z]/g, m => '-' + m.toLowerCase());
          return this._attrs.has(attr) ? this._attrs.get(attr) : undefined;
        },
        set: (_, k, v) => {
          const attr = 'data-' + String(k).replace(/[A-Z]/g, m => '-' + m.toLowerCase());
          this._attrs.set(attr, String(v));
          return true;
        },
        deleteProperty: (_, k) => {
          const attr = 'data-' + String(k).replace(/[A-Z]/g, m => '-' + m.toLowerCase());
          this._attrs.delete(attr);
          return true;
        },
      });
    }
    get id() { return this._attrs.get('id') || ''; }
    set id(v) { this._attrs.set('id', String(v)); }
    get className() { return this._attrs.get('class') || ''; }
    set className(v) { this._attrs.set('class', String(v)); }
    get type() { return this._attrs.get('type') || ''; }
    get value() {
      if (this.tagName === 'SELECT' && this._value === undefined) {
        const sel = this.querySelector('option[selected]');
        return sel ? (sel.getAttribute('value') ?? '') : '';
      }
      return this._value ?? this._attrs.get('value') ?? '';
    }
    set value(v) { this._value = String(v); this._attrs.set('value', String(v)); }
    get checked() { return this._checked ?? this._attrs.has('checked'); }
    set checked(v) { this._checked = Boolean(v); if (v) this._attrs.set('checked', ''); else this._attrs.delete('checked'); }
    get open() { return this._attrs.has('open'); }
    set open(v) { if (v) this._attrs.set('open', ''); else this._attrs.delete('open'); }
    get hidden() { return this._attrs.has('hidden'); }
    set hidden(v) { if (v) this._attrs.set('hidden', ''); else this._attrs.delete('hidden'); }
    getAttribute(k) { return this._attrs.has(k) ? this._attrs.get(k) : null; }
    setAttribute(k, v) { this._attrs.set(k, String(v)); }
    removeAttribute(k) { this._attrs.delete(k); }
    hasAttribute(k) { return this._attrs.has(k); }
    append(...nodes) {
      for (const n of nodes) {
        if (typeof n === 'string') { this._text += n; continue; }
        if (!n) continue;
        if (n.parentNode) n.parentNode.children = n.parentNode.children.filter(c => c !== n);
        n.parentNode = this;
        this.children.push(n);
      }
    }
    appendChild(n) { this.append(n); return n; }
    remove() { if (this.parentNode) { this.parentNode.children = this.parentNode.children.filter(c => c !== this); this.parentNode = null; } }
    contains(n) {
      let cur = n;
      while (cur) { if (cur === this) return true; cur = cur.parentNode; }
      return false;
    }
    getRootNode() { return { activeElement: null, host: null }; }
    matches(sel) { return matchesSelector(this, sel); }
    closest(sel) {
      let cur = this;
      while (cur && cur.nodeType === 1) {
        if (cur.matches(sel)) return cur;
        cur = cur.parentNode;
      }
      return null;
    }
    scrollIntoView() { this._scrolled = true; }
    click() {
      this._clicked = true;
      this.dispatchEvent({ type: 'click', target: this, bubbles: true });
    }
    get textContent() {
      return this._text + this.children.map(c => c.textContent).join('');
    }
    set textContent(v) { this.children = []; this._text = String(v ?? ''); }
    set innerHTML(html) {
      this.children = [];
      this._text = '';
      this._rawHtml = String(html ?? '');
      parseHtmlInto(this, this._rawHtml);
    }
    get innerHTML() { return this._rawHtml || ''; }
    querySelectorAll(sel) {
      const out = [];
      const walk = node => {
        for (const ch of node.children) {
          if (ch.matches(sel)) out.push(ch);
          walk(ch);
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }

  function parseHtmlInto(root, html) {
    const stack = [root];
    const re = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9_-]+)\s*>|<([a-zA-Z0-9_-]+)((?:\s+[^<>]*?)?)(\/?)\s*>|([^<]+)/g;
    let m;
    while ((m = re.exec(html))) {
      const cur = stack[stack.length - 1];
      if (m[5] !== undefined) {
        cur._text += decodeHtml(m[5]);
      } else if (m[1]) {
        const closeTag = m[1].toUpperCase();
        for (let i = stack.length - 1; i > 0; i--) {
          if (stack[i].tagName === closeTag) { stack.length = i; break; }
        }
      } else if (m[2]) {
        const tag = m[2].toLowerCase();
        const el = new MiniElement(tag);
        const attrStr = m[3] || '';
        const attrRe = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
        let am;
        while ((am = attrRe.exec(attrStr))) {
          el._attrs.set(am[1], decodeHtml(am[2] ?? am[3] ?? am[4] ?? ''));
        }
        cur.append(el);
        if (!m[4] && !VOID.has(tag)) stack.push(el);
      }
    }
  }

  const documentElement = new MiniElement('html');
  const wpLayer = new MiniElement('div');
  wpLayer.id = 'panel-wp-image';
  wpLayer.setAttribute('data-ce-wallpaper-layer', '');
  documentElement.append(wpLayer);

  const document = new MiniEventTarget();
  document.documentElement = documentElement;
  document.body = documentElement;
  document.createElement = tag => new MiniElement(tag);
  document.querySelector = sel => documentElement.querySelector(sel);
  document.querySelectorAll = sel => documentElement.querySelectorAll(sel);
  document.getElementById = id => documentElement.querySelector('#' + id);

  const window = new MiniEventTarget();
  window.parent = window;
  window.matchMedia = () => ({ matches: false });

  return { document, window, MiniElement, documentElement };
}

function makeFixtureData() {
  const sessionA = {
    id: 'sess-alpha-001',
    title: 'Implement Context Observatory',
    model: 'gpt-5-codex',
    sampledModel: 'gpt-5-codex',
    dataSource: 'jsonl',
    archived: false,
    isRunning: true,
    updated: '2026-12-24T10:00:00Z',
    window: 200000,
    turns: 6,
    steps: 18,
    compactions: 1,
    requests: 6,
    hitRate: 78.5,
    speed: 62.4,
    averageSpeed: 54.1,
    peakTps: 88.2,
    cacheMissSurges: 1,
    estimatedCost: { totalUsd: 0.4215, pricedRequests: 6, totalRequests: 6, hasUnpriced: false },
    last: { input_tokens: 120000, output_tokens: 2400 },
    total: {
      input_tokens: 420000,
      cached_input_tokens: 330000,
      cache_write_input_tokens: 15000,
      output_tokens: 18500,
      reasoning_output_tokens: 4200,
      total_tokens: 438500,
    },
    composition: [
      { name: 'Rules', tokens: 18000, percent: 15 },
      { name: 'Tool schemas', tokens: 24000, percent: 20 },
      { name: 'Tool results', tokens: 48000, percent: 40 },
      { name: 'User', tokens: 12000, percent: 10 },
      { name: 'Answer', tokens: 18000, percent: 15 },
    ],
    configuration: [{ name: 'AGENTS.md', children: [{ path: 'AGENTS.md', estimate: 1200 }] }],
    trend: [
      { input: 30000, delta: 30000, turnId: 't1', time: '2026-12-24T09:50:00Z', pct: 15, isPeak: false },
      { input: 95000, delta: 65000, turnId: 't2', time: '2026-12-24T09:52:00Z', pct: 47.5, isPeak: false },
      { input: 186000, delta: 91000, turnId: 't3', time: '2026-12-24T09:55:00Z', pct: 93, isPeak: true, peakPct: 93 },
      { input: 72000, delta: -114000, turnId: 't4', time: '2026-12-24T09:57:00Z', pct: 36, isPeak: false },
      { input: 120000, delta: 48000, turnId: 't5', time: '2026-12-24T10:00:00Z', pct: 60, isPeak: false },
    ],
    audit: [
      { name: 'read_file big.log', category: 'Tools', estimate: 42000, preview: 'log dump', time: '2026-12-24T09:55:00Z', turnId: 't3', isFile: true, isSpike: true, spike: { kind: 'context-jump' } },
      { name: 'npm test', category: 'Tools', estimate: 4500, preview: 'ok', time: '2026-12-24T09:57:00Z', turnId: 't4', isCommand: true, isSpike: false },
      { name: 'assistant reply', category: 'Answer', estimate: 3100, preview: 'done', time: '2026-12-24T10:00:00Z', turnId: 't5', isSpike: false },
    ],
    speeds: [{ value: 48.2 }, { value: 62.4 }],
    ttft: [0.85, 0.62],
    turnHistory: [{ id: 't1', time: '09:50', model: 'gpt-5-codex' }],
    stepHistory: [{ type: 'tool', time: '09:55' }],
    quota: { fiveHour: { used: 28, reset: Math.floor(Date.now() / 1000) + 7200 }, weekly: { used: 42, reset: Math.floor(Date.now() / 1000) + 259200 } },
  };
  const sessionB = {
    ...sessionA,
    id: 'sess-beta-002',
    title: 'Archived Bug Hunt',
    model: 'claude-sonnet-4-5',
    sampledModel: 'claude-sonnet-4-5',
    archived: true,
    isRunning: false,
    updated: '2026-12-20T08:00:00Z',
    last: { input_tokens: 175000, output_tokens: 900 },
    total: { ...sessionA.total, total_tokens: 890000 },
    estimatedCost: { totalUsd: 1.95, pricedRequests: 10, totalRequests: 10, hasUnpriced: false },
  };
  const snapshot = {
    language: 'zh',
    updated: Date.now(),
    scanning: false,
    cdp: 'connected',
    coverage: { databaseThreads: 2, indexedSessions: 2, metadataOnly: 0 },
    usageOverview: {
      today: { totalTokens: 438500, requests: 6, estimatedCostUsd: 0.42 },
      week: { totalTokens: 1328500, requests: 16, estimatedCostUsd: 2.37 },
      month: { totalTokens: 2500000, requests: 40, estimatedCostUsd: 4.85 },
      allTime: { totalTokens: 5100000, requests: 90, estimatedCostUsd: 11.20 },
    },
    usage: {
      days: [{ date: '2026-12-24', total: 438500, requests: 6, models: { 'gpt-5-codex': { total: 438500, uncached: 75000, cacheRead: 330000, cacheWrite: 15000, output: 18500, requests: 6 } } }],
      models: ['gpt-5-codex', 'claude-sonnet-4-5'],
      todayTokens: 438500, weekTokens: 1328500, monthTokens: 2500000, totalTokens: 5100000, requests: 90, estimatedCostUsd: 11.20,
    },
    days: { '2026-12-24': { tokens: 438500, sessions: 1 } },
    models: { 'gpt-5-codex': 438500, 'claude-sonnet-4-5': 890000 },
    distributions: { projects: { '/repo': 438500 }, tools: { read_file: 12 }, skills: {} },
    liveSessions: { runningCount: 1, sessions: [{ id: sessionA.id, title: sessionA.title }] },
    otherAccounts: [
      { label: 'Work Team', planTag: 'Team', quotaUpdatedAt: Date.now(), windows: { fiveHour: { used: 15 }, weekly: { used: 30 } } },
    ],
    sessions: [sessionA, sessionB],
  };
  const requestLogsPage = {
    items: [
      {
        id: 'req-1', sessionId: sessionA.id, sessionTitle: sessionA.title, turnId: 't3',
        timestamp: '2026-12-24T09:55:00Z', model: 'gpt-5-codex', role: 'main',
        inputTokens: 186000, uncachedInputTokens: 36000, cachedInputTokens: 150000, cacheWriteTokens: 0,
        outputTokens: 1800, reasoningTokens: 400, totalTokens: 187800, cacheHitRate: 0.8065,
        durationMs: 24500, ttftMs: 780, decodeTps: 76.2, e2eTps: 73.5,
        rateQuality: { status: 'ok', reasons: [], outlier: false },
        estimatedCostUsd: 0.0842, rateKey: 'gpt-5-codex', costSource: 'builtin',
        costBreakdown: { inputUsd: 0.045, cacheReadUsd: 0.0212, cacheWriteUsd: 0, outputUsd: 0.018 },
      },
      {
        id: 'req-2', sessionId: sessionB.id, sessionTitle: sessionB.title, turnId: 't1',
        timestamp: '2026-12-20T08:00:00Z', model: 'claude-sonnet-4-5', role: 'worker',
        inputTokens: 40000, uncachedInputTokens: 20000, cachedInputTokens: 20000, cacheWriteTokens: 0,
        outputTokens: 600, reasoningTokens: 0, totalTokens: 40600, cacheHitRate: 0.5,
        durationMs: 10000, ttftMs: 1120, decodeTps: 67.5, e2eTps: 60,
        rateQuality: { status: 'ok', reasons: [], outlier: false },
        estimatedCostUsd: 0.0315, rateKey: 'claude-sonnet-4-5', costSource: 'builtin',
        costBreakdown: { inputUsd: 0.02, cacheReadUsd: 0.0025, cacheWriteUsd: 0, outputUsd: 0.009 },
      },
    ],
    total: 2, page: 1, pageSize: 25, totalPages: 2,
    models: ['gpt-5-codex', 'claude-sonnet-4-5'],
    roles: ['main', 'worker'],
  };
  return { sessionA, sessionB, snapshot, requestLogsPage };
}

async function bootPanel({ embedded = false, initialView = 'Session', requestLogs } = {}) {
  const dom = createMiniDom();
  const root = dom.document.createElement('main');
  root.id = 'app';
  dom.documentElement.append(root);

  const storage = new Map();
  const localStorage = {
    getItem: k => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => { storage.set(k, String(v)); },
  };
  const clipboard = { text: '', async writeText(t) { this.text = String(t); } };
  const events = [];
  const origDispatch = dom.window.dispatchEvent.bind(dom.window);
  dom.window.dispatchEvent = ev => { events.push(ev); return origDispatch(ev); };

  const fixtures = makeFixtureData();
  const calls = [];
  const transport = {
    currentId: () => fixtures.sessionA.id,
    initialView,
    theme: () => 'dark',
    close: () => { calls.push(['close']); },
    compact: () => 'Run /compact',
    async call(method, args = {}) {
      calls.push([method, args]);
      if (method === 'snapshot') return fixtures.snapshot;
      if (method === 'session') return args.id === fixtures.sessionB.id ? fixtures.sessionB : fixtures.sessionA;
      if (method === 'quota') return { planType: 'Pro', at: Date.now(), groups: [{ name: 'Codex', windows: fixtures.sessionA.quota }], otherAccounts: fixtures.snapshot.otherAccounts };
      if (method === 'requestLogs') return requestLogs ? requestLogs(args, fixtures.requestLogsPage) : fixtures.requestLogsPage;
      if (method === 'wallpaperGet') return null;
      if (method === 'wallpaperSave') return { ok: true, rev: 1, url: '/api/wallpaper?v=1' };
      if (method === 'wallpaperDelete') return { ok: true };
      return {};
    },
  };

  let usageViewCalls = 0, costViewCalls = 0, langPickerMounts = 0, lastChartLanguage = null;
  const intervals = [];
  const ctx = {
    console, setTimeout, clearTimeout,
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; },
    clearInterval: () => {},
    URLSearchParams, Intl, Date, Math, JSON, Object, Array, Set, Map, Number, String, Boolean, Promise, Error, RegExp,
    CustomEvent: class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
    FileReader: class FileReader { readAsDataURL() { setTimeout(() => { this.result = 'data:image/png;base64,iVBORw0KGgo='; this.onload?.(); }, 0); } },
    location: { search: '' },
    document: dom.document,
    window: dom.window,
    localStorage,
    navigator: { clipboard },
    fetch: async (url, init = {}) => {
      calls.push(['fetch', url, init?.method || 'GET']);
      if (url.startsWith('/api/snapshot')) return { ok: true, json: async () => fixtures.snapshot };
      if (url.startsWith('/api/session')) {
        const id = new URL('http://local' + url).searchParams.get('id');
        return { ok: true, json: async () => (id === fixtures.sessionB.id ? fixtures.sessionB : fixtures.sessionA) };
      }
      if (url.startsWith('/api/request-logs')) return { ok: true, json: async () => fixtures.requestLogsPage };
      if (url === '/api/wallpaper?meta=1') return { ok: true, json: async () => ({ exists: false }) };
      if (url.startsWith('/api/wallpaper')) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, json: async () => ({}) };
    },
    codexUsageView(opts) {
      lastChartLanguage = opts?.language || null;
      const el = dom.document.createElement('section');
      el.innerHTML = '<div id="usage-embed"><div></div></div>';
      return {
        el,
        show(parent, data, tab) { usageViewCalls++; if (el.parentNode !== parent) parent.append(el); el.dataset.tab = tab; },
        dispose() {},
      };
    },
    codexCostView() {
      costViewCalls++;
      const el = dom.document.createElement('div');
      el.className = 'cost-settings';
      el.textContent = 'Pricing rates';
      return el;
    },
    __ceI18n: {
      normalizeLocale: c => ({ zh: 'zh-CN', tw: 'zh-TW', en: 'en' }[c] || c || 'zh-CN'),
      shortLocale: c => (c === 'zh-TW' || c === 'tw' ? 'tw' : c === 'en' ? 'en' : 'zh'),
      getLocale: () => 'zh-CN',
      setLocale() {},
      t: (k, params) => (params && Object.keys(params).length ? `${k}:${JSON.stringify(params)}` : k),
      formatUsd: (v, d = 2) => '$' + Number(v).toFixed(d),
      mountLanguagePicker(container, opts) {
        langPickerMounts++;
        container.innerHTML = `<div class="ce-lang-menu"><button data-locale="zh-CN">简体</button><button data-locale="zh-TW">繁體</button><button data-locale="en">English</button></div>`;
        return { dispose() {} };
      },
    },
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);

  for (const rel of ['../compat/theme.js', '../assets/agy/quota-forecast.js', '../sidecars/panel/quota-view.js', '../sidecars/panel/app.js']) {
    const src = await readFile(new URL(rel, import.meta.url), 'utf8');
    vm.runInContext(src, ctx, { filename: rel });
  }

  const dispose = ctx.__cePanelBoot(root, embedded ? transport : null);
  await new Promise(r => setTimeout(r, 25));
  return {
    ctx, dom, root, storage, clipboard, events, calls, fixtures, dispose, intervals, transport,
    stats: () => ({ usageViewCalls, costViewCalls, langPickerMounts, lastChartLanguage }),
  };
}

test('helpers: hamiltonApportion sums to 100 cells and providerIconSvg detects providers', async () => {
  const { ctx, dispose } = await bootPanel();
  try {
    const h = ctx.__cePanelHelpers;
    const cells = h.hamiltonApportion([
      { name: 'A', tokens: 333 },
      { name: 'B', tokens: 333 },
      { name: 'C', tokens: 334 },
    ], 100);
    assert.equal(cells.length, 100);
    assert.equal(cells.filter(c => c.name === 'C').length, 34);
    assert.match(h.providerIconSvg('gpt-5-codex'), /circle/);
    assert.match(h.providerIconSvg('claude-sonnet-4-5'), /path/);
    assert.match(h.providerIconSvg('gemini-2.5-pro'), /path/);
  } finally { dispose(); }
});

test('Session view preserves 4 .card contract, #session-usage-overview, copyable CID, locale buttons, and Quota otherAccounts', async () => {
  const { root, clipboard, calls, stats, dispose } = await bootPanel({ embedded: false });
  try {
    // Critical E2E invariant from browser.test.mjs
    assert.equal(root.querySelectorAll('.card').length, 4);
    assert.equal(root.querySelector('select[aria-label="Session"]').value, 'sess-alpha-001');
    assert.equal(root.querySelector('.panel-view-tab').textContent, '每日 / 每周');
    assert.ok(stats().langPickerMounts >= 1);
    assert.ok(root.querySelector('[data-action="locale:zh"]'));
    assert.ok(root.querySelector('[data-action="locale:tw"]'));
    assert.ok(root.querySelector('[data-action="locale:en"]'));

    // 4-cell #session-usage-overview (NOT .card)
    const ov = root.querySelector('#session-usage-overview');
    assert.ok(ov);
    assert.equal(ov.classList.contains('card'), false);
    assert.equal(ov.querySelectorAll('.usage-overview-cell').length, 4);

    // Copyable Session ID chip
    const cidBtn = root.querySelector('#session-context-cid');
    assert.ok(cidBtn);
    cidBtn.click();
    await new Promise(r => setTimeout(r, 10));
    assert.equal(clipboard.text, 'sess-alpha-001');
    assert.equal(root.querySelector('#session-context-cid').dataset.copied, 'true');

    // Other Local Accounts read-only section inside #quota (planTag + quotaUpdatedAt)
    const otherAcc = root.querySelector('#quota .other-accounts-section');
    assert.ok(otherAcc);
    assert.equal(otherAcc.querySelectorAll('.other-account-row').length, 1);
    assert.equal(otherAcc.querySelector('.plan-badge')?.textContent, 'Team');
    assert.ok(otherAcc.querySelector('.other-account-bars small')?.textContent);

    // Standalone wallpaperGet uses GET /api/wallpaper?meta=1 (no HEAD 405) & index.html has inline favicon
    assert.ok(calls.some(([, url, method]) => url === '/api/wallpaper?meta=1' && method === 'GET'));
    assert.equal(calls.some(([, , method]) => method === 'HEAD'), false);
    const html = await readFile(new URL('../sidecars/panel/index.html', import.meta.url), 'utf8');
    assert.match(html, /<link rel="icon" href="data:,">/);

    // Locale switch via [data-action="locale:en"]
    root.querySelector('[data-action="locale:en"]').click();
    assert.equal(root.querySelector('.panel-view-tab').textContent, 'Daily / Weekly');
  } finally { dispose(); }
});

test('Context Composition Board: Pie/Bar/List/Map (100 cells), unit toggle, Top 5, Copy /context, Trend 200K ref & Spikes audit', async () => {
  const { root, clipboard, dispose } = await bootPanel({ embedded: false });
  try {
    // Default Pie mode with SVG donut & --pulse-seg-* colors
    assert.ok(root.querySelector('.comp-donut-svg'));
    assert.equal(root.querySelectorAll('.comp-donut-seg').length, 5);
    assert.match(root.querySelector('.comp-donut-seg').getAttribute('stroke'), /--pulse-seg-0/);

    // Switch to Bar mode
    root.querySelector('[data-action="comp-mode:bar"]').click();
    assert.ok(root.querySelector('.comp-stacked-bar'));
    assert.equal(root.querySelectorAll('.comp-bar-row').length, 5);

    // Switch to List mode
    root.querySelector('[data-action="comp-mode:list"]').click();
    assert.equal(root.querySelectorAll('.comp-list-item').length, 5);

    // Switch to Map mode (100-cell DotMatrix)
    root.querySelector('[data-action="comp-mode:map"]').click();
    assert.equal(root.querySelectorAll('.comp-dot-cell').length, 100);

    // Percent / Tokens / Both unit toggle
    root.querySelector('[data-action="comp-unit:percent"]').click();
    assert.equal(root.querySelector('.comp-legend-val').textContent.trim(), '15.0%');
    root.querySelector('[data-action="comp-unit:tokens"]').click();
    assert.equal(root.querySelector('.comp-legend-val').textContent.trim(), '18.0K');

    // Top 5 toggle & Copy /context
    root.querySelector('[data-action="comp-top5"]').click();
    assert.equal(root.querySelectorAll('.comp-top-row').length, 3);
    root.querySelector('[data-action="comp-copy"]').click();
    await new Promise(r => setTimeout(r, 10));
    assert.match(clipboard.text, /\/context/);
    assert.match(clipboard.text, /sess-alpha-001/);

    // Trend chart: 200K ref + ▲93% peak + drop line + click point to audit
    assert.ok(root.querySelector('.trend-ref-line'));
    assert.match(root.querySelector('.trend-ref-label').textContent, /200K ref/);
    assert.match(root.querySelector('.trend-peak-label').textContent, /▲93%/);
    assert.ok(root.querySelector('.trend-drop-line'));
    const peakPt = root.querySelector('.trend-pt.is-peak');
    peakPt.click();
    assert.equal(root.querySelector('#audit-details').open, true);
    const matchedAudit = root.querySelector('.audit-item[data-turn-id="t3"]');
    assert.equal(matchedAudit.open, true);
    assert.equal(matchedAudit.classList.contains('audit-flash'), true);

    // Audit Spikes filter chip
    root.querySelector('[data-action="filter:Spikes"]').click();
    const spikeRows = root.querySelectorAll('.audit-item');
    assert.equal(spikeRows.length, 1);
    assert.equal(spikeRows[0].classList.contains('is-spike'), true);
    assert.ok(spikeRows[0].querySelector('.spike-badge'));
  } finally { dispose(); }
});

test('Layout toggle (Tabs <-> Scroll Accordion with lazy-skip) & Theme/Wallpaper Appearance Popover', async () => {
  const { root, dom, storage, calls, dispose } = await bootPanel({ embedded: true });
  try {
    // Toggle to Scroll Accordion mode
    root.querySelector('#panel-layout-toggle').click();
    assert.equal(root.dataset.layout, 'scroll');
    const persisted = JSON.parse(storage.get('ce-dashboard-prefs'));
    assert.equal(persisted.panelLayout, 'scroll');

    // Collapsed section (e.g. settings) is lazy-skipped (empty body)
    const collapsedBody = root.querySelector('[data-scroll-body="settings"]');
    assert.equal(collapsedBody.hidden, true);
    assert.equal(collapsedBody.children.length, 0);

    // Expanding settings renders it and persists panelOpenSections
    root.querySelector('[data-action="sec:toggle:settings"]').click();
    assert.equal(root.querySelector('[data-scroll-body="settings"]').hidden, false);
    assert.ok(root.querySelector('.settings-view'));

    // Open Theme / Appearance Popover
    root.querySelector('#panel-appearance-toggle').click();
    const pop = root.querySelector('#panel-appearance-popover');
    assert.equal(pop.hidden, false);
    assert.equal(pop.querySelectorAll('[data-action^="ap:theme:"]').length, 6);

    // Switch theme to tokyo-night & preset wallpaper to nebula + update sliders
    pop.querySelector('[data-action="ap:theme:tokyo-night"]').click();
    assert.equal(dom.documentElement.dataset.pulsePanelTheme, 'tokyo-night');
    root.querySelector('[data-action="ap:wp-preset:nebula"]').click();
    assert.equal(dom.documentElement.dataset.pulseWallpaper, 'on');
    const blurSlider = root.querySelector('[data-ap-slider="blur"]');
    blurSlider.value = '14';
    blurSlider.dispatchEvent({ type: 'input', target: blurSlider, bubbles: true });
    assert.equal(JSON.parse(storage.get('ce-dashboard-prefs')).panelWallpaper.blur, 14);

    // Reject oversized (>4MiB) custom wallpaper upload
    const fileInput = root.querySelector('#panel-wp-file-input');
    fileInput.files = [{ size: 5 * 1024 * 1024, name: 'huge.png' }];
    fileInput.dispatchEvent({ type: 'change', target: fileInput, bubbles: true });
    await new Promise(r => setTimeout(r, 15));
    assert.ok(root.querySelector('.ap-err'));

    // Accept valid custom wallpaper upload & delete
    fileInput.files = [{ size: 1024, name: 'ok.png' }];
    fileInput.dispatchEvent({ type: 'change', target: fileInput, bubbles: true });
    await new Promise(r => setTimeout(r, 25));
    assert.ok(calls.some(([m]) => m === 'wallpaperSave'));
    root.querySelector('[data-action="ap:wp-delete"]').click();
    await new Promise(r => setTimeout(r, 15));
    assert.ok(calls.some(([m]) => m === 'wallpaperDelete'));
  } finally { dispose(); }
});

test('session-scoped Requests discard a response from the previous chat', async () => {
  const pending = new Map();
  const {ctx, dom, root, transport, fixtures, dispose} = await bootPanel({
    embedded: true,
    initialView: 'Requests',
    requestLogs(args, page) {
      if (args.scope !== 'session') return page;
      return new Promise(resolve => pending.set(args.sessionId, () => {
        resolve({...page, items: page.items.filter(row => row.sessionId === args.sessionId)});
      }));
    },
  });
  try {
    root.querySelector('[data-action="req-scope:session"]').click();
    transport.currentId = () => fixtures.sessionB.id;
    dom.window.dispatchEvent(new ctx.CustomEvent('ce-active-thread'));
    pending.get(fixtures.sessionB.id)();
    await new Promise(resolve => setImmediate(resolve));
    assert.match(root.querySelector('.req-row').textContent, /claude-sonnet-4-5/i);
    pending.get(fixtures.sessionA.id)();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(root.querySelectorAll('.req-row').length, 1);
    assert.match(root.querySelector('.req-row').textContent, /claude-sonnet-4-5/i);
  } finally { dispose(); }
});

test('Requests tab (pagination, 4-decimal cost, provider icon, 2x2 drawer), Sessions tab, Settings tab & existing views', async () => {
  const { root, storage, events, stats, intervals, dispose } = await bootPanel({ embedded: true });
  try {
    // Requests tab
    root.querySelector('[data-action="view:Requests"]').click();
    await new Promise(r => setTimeout(r, 20));
    const rows = root.querySelectorAll('.req-row');
    assert.equal(rows.length, 2);
    assert.match(rows[0].textContent, /\$0\.0842/);
    assert.ok(rows[0].querySelector('.provider-icon'));
    rows[0].click();
    assert.equal(root.querySelectorAll('.req-detail-card').length, 4);
    assert.ok(root.querySelector('.requests-detail-drawer [data-action="session:sess-alpha-001"]'));

    // Sessions tab: filter Archived + sort by Cost + 1-click inspect
    root.querySelector('[data-action="view:Sessions"]').click();
    assert.equal(root.querySelectorAll('.session-row').length, 2);
    assert.ok(root.querySelector('.live-badge'));
    assert.ok(root.querySelector('.session-fill-bar'));
    root.querySelector('[data-action="sess-status:archived"]').click();
    assert.equal(root.querySelectorAll('.session-row').length, 1);
    root.querySelector('[data-action="session:sess-beta-002"]').click();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(root.querySelector('select[aria-label="Session"]').value, 'sess-beta-002');

    // Settings tab: update prefs, verify ce-prefs-changed broadcast + ce-strip-options sync + Reset
    root.querySelector('[data-action="view:Settings"]').click();
    assert.ok(root.querySelector('.settings-view'));
    root.querySelector('[data-action="pref-set:barVisualStyle:classic"]').click();
    root.querySelector('[data-action="pref-set:speedStyle:bolt"]').click();
    root.querySelector('[data-action="pref:kind:thinking"]').click();
    const dash = JSON.parse(storage.get('ce-dashboard-prefs'));
    const strip = JSON.parse(storage.get('ce-strip-options'));
    assert.equal(dash.barVisualStyle, 'classic');
    assert.equal(strip.speedStyle, 'bolt');
    assert.ok(dash.autoExpandKinds.includes('thinking'));
    assert.ok(events.some(ev => ev.type === 'ce-prefs-changed'));

    root.querySelector('[data-action="pref:reset-all"]').click();
    assert.equal(JSON.parse(storage.get('ce-dashboard-prefs')).barVisualStyle, 'pill');

    // Quota card loads plan badge in embedded mode & 1s clock preserves Exact reset time mode
    root.querySelector('[data-action="view:Session"]').click();
    root.querySelector('[data-action="detail:quota"]').click();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(root.querySelector('#quota .plan-badge')?.textContent, 'Pro');
    root.querySelector('[data-quota-reset-mode="exact"]').click();
    const resetEl = root.querySelector('#quota [data-reset]');
    assert.ok(resetEl);
    const beforeTick = resetEl.textContent;
    assert.doesNotMatch(beforeTick, /^\d{2}:\d{2}:\d{2}$/);
    const clockTask = intervals.find(x => x.ms === 1000);
    assert.ok(clockTask);
    clockTask.fn();
    assert.equal(resetEl.textContent, beforeTick);

    // Existing Daily/Weekly, By model, Insights views mount codexUsageView & codexCostView + forward chartLanguage params
    root.querySelector('[data-action="view:Daily/Weekly"]').click();
    assert.ok(root.querySelector('#usage-embed > div'));
    assert.ok(stats().usageViewCalls >= 1);
    assert.equal(stats().lastChartLanguage.t('usageSubtitle', { requests: 6, host: 'Codex' }), 'usageSubtitle:{"requests":6,"host":"Codex"}');
    root.querySelector('[data-action="view:By model"]').click();
    assert.ok(root.querySelector('#usage-embed > div'));
    root.querySelector('[data-action="view:Insights"]').click();
    assert.ok(root.querySelector('#cost-rates .cost-settings'));
    assert.ok(stats().costViewCalls >= 1);
  } finally { dispose(); }
});
