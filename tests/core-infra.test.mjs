import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';

import {
  ALLOWED_PREFERENCE_KEYS,
  DEFAULT_DASHBOARD_PREFS,
  mergeDashboardPrefs,
  normalizeDashboardPrefs,
  preferences,
  validateDashboardPrefsPatch,
} from '../compat/preferences.mjs';
import {
  BUNDLE_SCRIPTS,
  dispatchRpcMethod,
  loadBundleSources,
} from '../compat/runtime-ui.mjs';
import {
  redactHomePath,
  runCodexEnhancerCli,
} from '../compat/codex-enhancer-cli.mjs';

const REPO_ROOT = new URL('../', import.meta.url);

// Minimal DOM shim for testing browser-safe IIFEs without external dependencies.
function createFakeDom() {
  const docListeners = new Map();
  class FakeElement {
    constructor(tag, ns = null) {
      this.tagName = String(tag).toUpperCase();
      this.namespaceURI = ns;
      this.className = '';
      this.dataset = {};
      this.attrs = new Map();
      this.children = [];
      this.parentNode = null;
      this.hidden = false;
      this.tabIndex = 0;
      this._textContent = '';
      this._listeners = new Map();
      this.ownerDocument = fakeDoc;
      const props = new Map();
      this.style = {
        cssText: '',
        transform: '',
        display: '',
        background: '',
        backgroundImage: '',
        fontWeight: '',
        opacity: '',
        visibility: '',
        setProperty: (k, v) => props.set(k, String(v)),
        getPropertyValue: k => props.get(k) || '',
        removeProperty: k => props.delete(k),
        _props: props,
      };
    }
    get textContent() { return this._textContent; }
    set textContent(v) { this._textContent = String(v); }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.get(k) ?? null; }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    remove() {
      if (this.parentNode) {
        const idx = this.parentNode.children.indexOf(this);
        if (idx >= 0) this.parentNode.children.splice(idx, 1);
        this.parentNode = null;
      }
    }
    contains(node) {
      if (node === this) return true;
      return this.children.some(c => c.contains(node));
    }
    focus() { fakeDoc.activeElement = this; }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) {
      this._listeners.get(type)?.delete(fn);
    }
    dispatchEvent(event) {
      event.target ??= this;
      const path = [];
      for (let cur = this; cur; cur = cur.parentNode) path.push(cur);
      event.composedPath ??= () => path;
      for (const node of path) {
        const set = node._listeners.get(event.type);
        if (set) for (const fn of [...set]) fn(event);
      }
      return true;
    }
    querySelector(sel) {
      if (sel.includes('#panel-wp-image') && this.attrs.get('id') === 'panel-wp-image') return this;
      if (sel.includes('[data-ce-wallpaper-layer]') && Object.hasOwn(this.dataset, 'ceWallpaperLayer')) return this;
      for (const c of this.children) {
        const found = c.querySelector(sel);
        if (found) return found;
      }
      return null;
    }
  }
  const fakeDoc = {
    activeElement: null,
    defaultView: {},
    createElement: tag => new FakeElement(tag, null),
    createElementNS: (ns, tag) => new FakeElement(tag, ns),
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => {
      docListeners.get(type)?.delete(fn);
    },
    dispatchDocEvent: (type, event) => {
      const set = docListeners.get(type);
      if (set) for (const fn of [...set]) fn(event);
    },
  };
  return { FakeElement, fakeDoc };
}

test('preferences.mjs: allowlist, DEFAULT_DASHBOARD_PREFS, normalize & merge', async () => {
  for (const key of [
    'ce-locale',
    'ce-strip-options',
    'ce-model-rates-v1',
    'ce-dashboard-prefs',
    'ce-panel-layout',
    'ce-panel-theme',
    'ce-panel-wallpaper',
    'ce-quota-reset-mode',
    'ce-quota-reset-tz',
    'ce-quota-bar-mode',
  ]) {
    assert.ok(ALLOWED_PREFERENCE_KEYS.includes(key), `missing allowlisted key ${key}`);
  }

  assert.equal(DEFAULT_DASHBOARD_PREFS.barVisualStyle, 'pill');
  assert.equal(DEFAULT_DASHBOARD_PREFS.barPlacement, 'inline');
  assert.equal(DEFAULT_DASHBOARD_PREFS.stripMode, 'full');
  assert.deepEqual(DEFAULT_DASHBOARD_PREFS.barOrder, ['speed', 'cache', 'quota', 'context']);
  assert.deepEqual(DEFAULT_DASHBOARD_PREFS.barHidden, []);
  assert.equal(DEFAULT_DASHBOARD_PREFS.cacheChipMode, 'both');
  assert.equal(DEFAULT_DASHBOARD_PREFS.cacheHitTone, 'accent');
  assert.equal(DEFAULT_DASHBOARD_PREFS.cacheHitTiers, false);
  assert.equal(DEFAULT_DASHBOARD_PREFS.contextChipMode, 'rounds');
  assert.equal(DEFAULT_DASHBOARD_PREFS.estimatedCost, true);
  assert.equal(DEFAULT_DASHBOARD_PREFS.speedStyle, 'minimal');
  assert.equal(DEFAULT_DASHBOARD_PREFS.turnFooter, true);
  assert.equal(DEFAULT_DASHBOARD_PREFS.quotaMount, 'bar');
  assert.equal(DEFAULT_DASHBOARD_PREFS.quotaDisplay, 'both');
  assert.equal(DEFAULT_DASHBOARD_PREFS.quotaFetch, true);
  assert.equal(DEFAULT_DASHBOARD_PREFS.quotaForecast, true);
  assert.equal(DEFAULT_DASHBOARD_PREFS.quotaBarMode, 'remaining');
  assert.equal(DEFAULT_DASHBOARD_PREFS.quotaResetMode, 'countdown');
  assert.equal(DEFAULT_DASHBOARD_PREFS.quotaResetTz, 'auto');
  assert.equal(DEFAULT_DASHBOARD_PREFS.liveSessions, true);
  assert.equal(DEFAULT_DASHBOARD_PREFS.autoExpandBlocks, false);
  assert.deepEqual(DEFAULT_DASHBOARD_PREFS.autoExpandKinds, ['hooks', 'work', 'tools', 'commands']);
  assert.equal(DEFAULT_DASHBOARD_PREFS.panelLayout, 'tabs');
  assert.equal(DEFAULT_DASHBOARD_PREFS.panelTheme, 'host');
  assert.deepEqual(DEFAULT_DASHBOARD_PREFS.panelWallpaper, {
    mode: 'none',
    preset: 'aurora',
    scrim: 56,
    blur: 6,
    cardOpacity: 86,
  });

  // Normalization with legacy aliases, invalid values, and clamping
  const normalized = normalizeDashboardPrefs({
    barVisualStyle: 'invalid',
    barOrder: ['context', 'tokens'],
    barHidden: ['speed', 'cache', 'quota', 'context'], // must keep >= 1 visible
    barColors: { speed: '#AbC', token: 'not-a-color', cacheHitHigh: '#123456', unknown: '#fff' },
    cacheChipMode: 'total',
    panelTheme: 'tokyo-night',
    panelWallpaper: { type: 'preset', id: 'nebula', scrim: 5, blur: 99, cardOpacity: 120 },
    autoExpandKinds: ['thinking', 'hooks', 'bogus', 'hooks'],
  });
  assert.equal(normalized.barVisualStyle, 'pill');
  assert.deepEqual(normalized.barOrder, ['context', 'cache', 'speed', 'quota']);
  assert.equal(normalized.barHidden.length, 3);
  assert.deepEqual(normalized.barColors, { speed: '#aabbcc', cacheHitHigh: '#123456' });
  assert.equal(normalized.cacheChipMode, 'tokens');
  assert.equal(normalized.panelTheme, 'tokyo-night');
  assert.deepEqual(normalized.panelWallpaper, {
    mode: 'preset',
    preset: 'nebula',
    scrim: 20,
    blur: 18,
    cardOpacity: 95,
  });
  assert.deepEqual(normalized.autoExpandKinds, ['hooks', 'thinking']);

  // Merging preserves untouched barColors and wallpaper fields; `{}` clears colors
  const merged1 = mergeDashboardPrefs(normalized, {
    barColors: { quota: '#00ff88' },
    panelWallpaper: { scrim: 70 },
  });
  assert.deepEqual(merged1.barColors, { speed: '#aabbcc', cacheHitHigh: '#123456', quota: '#00ff88' });
  assert.equal(merged1.panelWallpaper.preset, 'nebula');
  assert.equal(merged1.panelWallpaper.scrim, 70);

  const merged2 = mergeDashboardPrefs(merged1, { barColors: { speed: '' } });
  assert.deepEqual(merged2.barColors, { cacheHitHigh: '#123456', quota: '#00ff88' });

  const cleared = mergeDashboardPrefs(merged2, { barColors: {} });
  assert.deepEqual(cleared.barColors, {});

  assert.throws(() => validateDashboardPrefsPatch({ unknownField: 1 }), /Unsupported/);
  assert.throws(() => validateDashboardPrefsPatch({ panelWallpaper: { scrim: 5 } }), /scrim/);

  // Persistence round-trip
  const dir = await mkdtemp(join(tmpdir(), 'ce-prefs-'));
  try {
    const file = join(dir, 'preferences.json');
    const store = await preferences(file);
    await store.set('ce-locale', 'zh');
    await store.set('ce-quota-reset-tz', 'china');
    assert.throws(() => store.set('ce-evil', '1'), /Unsupported preference/);
    const updated = await store.setDashboardPrefs({ panelLayout: 'scroll', speedStyle: 'bolt' });
    assert.equal(updated.panelLayout, 'scroll');
    assert.equal(updated.speedStyle, 'bolt');

    const reloaded = await preferences(file);
    assert.equal(reloaded.values['ce-locale'], 'zh');
    assert.equal(reloaded.values['ce-panel-layout'], 'scroll');
    assert.equal(reloaded.getDashboardPrefs().speedStyle, 'bolt');
    assert.equal(reloaded.getDashboardPrefs().quotaResetTz, 'china');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('i18n.js: vm.Script compile, 12 locales, backward compat, reset time, USD, language picker', async () => {
  const code = await readFile(new URL('./compat/i18n.js', REPO_ROOT), 'utf8');
  assert.doesNotMatch(code, /^\s*(import|export)\s/m, 'i18n.js must not contain top-level ESM syntax');
  const script = new vm.Script(code, { filename: 'compat/i18n.js' });

  const storage = new Map([['ce-locale', 'zh']]);
  const events = [];
  const { FakeElement, fakeDoc } = createFakeDom();
  const sandbox = {
    globalThis: null,
    Intl,
    Date,
    Math,
    Object,
    Array,
    Set,
    Map,
    Number,
    String,
    Boolean,
    RegExp,
    document: fakeDoc,
    localStorage: {
      getItem: k => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, String(v)),
    },
    window: {
      dispatchEvent: ev => events.push(ev),
    },
    CustomEvent: class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    },
  };
  sandbox.globalThis = sandbox;
  script.runInNewContext(sandbox);

  const i18n = sandbox.__ceI18n;
  assert.ok(i18n, '__ceI18n should be exported on globalThis');
  assert.equal(i18n.LOCALES.length, 12);
  const codes = i18n.LOCALES.map(l => l.code);
  for (const expected of ['en', 'zh-CN', 'zh-TW', 'ja', 'ko', 'de', 'es', 'fr', 'pt-BR', 'ru', 'tr', 'vi']) {
    assert.ok(codes.includes(expected), `missing locale ${expected}`);
  }

  // Backward-compat normalization
  assert.equal(i18n.normalizeLocale('zh'), 'zh-CN');
  assert.equal(i18n.normalizeLocale('tw'), 'zh-TW');
  assert.equal(i18n.normalizeLocale('en'), 'en');
  assert.equal(i18n.normalizeLocale('pt-br'), 'pt-BR');
  assert.equal(i18n.shortLocale('zh-CN'), 'zh');
  assert.equal(i18n.shortLocale('zh-TW'), 'tw');
  assert.equal(i18n.shortLocale('en'), 'en');
  assert.equal(i18n.shortLocale('ja'), 'ja');
  assert.equal(i18n.getLocale(), 'zh-CN');

  // Unambiguous Chinese cache labels (v1.0.31)
  assert.equal(i18n.t('cacheChipModeBoth', {}, 'zh-CN'), '总量+命中率');
  assert.equal(i18n.t('cacheChipModeHit', {}, 'zh-CN'), '仅命中率');
  assert.equal(i18n.t('cacheChipModeBoth', {}, 'zh-TW'), '總量+命中率');
  assert.equal(i18n.t('cacheChipModeHit', {}, 'zh-TW'), '僅命中率');

  // Verify key translations across all 12 locales
  for (const loc of codes) {
    assert.ok(i18n.t('compositionViewPie', {}, loc).length > 0);
    assert.ok(i18n.t('compositionCopyReport', {}, loc).length > 0);
    assert.ok(i18n.t('usageChartCurve', {}, loc).length > 0);
    assert.ok(i18n.t('panelViewRequests', {}, loc).length > 0);
    assert.ok(i18n.t('autoExpandBlocks', {}, loc).length > 0);
  }
  assert.equal(i18n.t('requestsCount', { n: 42 }, 'en'), '42 requests');

  // formatResetTime: countdown vs exact (auto / china without UTC+8 clutter)
  const now = Date.parse('2026-12-24T00:00:00Z');
  assert.equal(i18n.formatResetTime(now + (2 * 3600 + 15 * 60) * 1000, { mode: 'countdown', now }), '2h 15m');
  assert.equal(i18n.formatResetTime(now + (26 * 3600 + 5 * 60) * 1000, { mode: 'countdown', now }), '1d 2h 5m');
  assert.equal(i18n.formatResetTime(Math.floor((now + 3600 * 1000) / 1000), { mode: 'countdown', now }), '1h 0m');

  const exactChina = i18n.formatResetTime('2026-12-24T04:30:00Z', { mode: 'exact', tz: 'china', locale: 'en' });
  assert.match(exactChina, /12:30/);
  assert.doesNotMatch(exactChina, /UTC|GMT/i, 'exact time must not append UTC+8 clutter');

  // formatUsd
  assert.equal(i18n.formatUsd(0), '$0.00');
  assert.equal(i18n.formatUsd(0.0034), '$0.0034');
  assert.equal(i18n.formatUsd(1.236), '$1.24');
  assert.equal(i18n.formatUsd(1.23456, 4), '$1.2346');
  assert.equal(i18n.formatUsd(null), '—');

  // mountLanguagePicker zero-HTML-sink + keyboard navigation
  const container = new FakeElement('div');
  const changes = [];
  const picker = i18n.mountLanguagePicker(container, {
    locale: 'zh-CN',
    compact: true,
    onChange: (full, short) => changes.push([full, short]),
  });
  assert.ok(picker);
  assert.equal(picker.menu.children.length, 12);
  // Check SVG chevron + 13x13 checkmark via createElementNS
  const chevron = picker.button.children.find(c => c.namespaceURI === 'http://www.w3.org/2000/svg');
  assert.ok(chevron, 'chevron SVG must be created via createElementNS');
  assert.equal(chevron.style.transform, 'rotate(0deg)');
  const firstCheck = picker.menu.children[0].children.find(c => c.namespaceURI === 'http://www.w3.org/2000/svg');
  assert.equal(firstCheck.getAttribute('width'), '13');
  assert.equal(firstCheck.getAttribute('height'), '13');

  // Open via ArrowDown, move down, Enter selects second locale (zh-TW)
  picker.button.dispatchEvent({ type: 'keydown', key: 'ArrowDown', preventDefault() {} });
  assert.equal(picker.isOpen(), true);
  assert.equal(chevron.style.transform, 'rotate(180deg)');
  picker.menu.children[0].dispatchEvent({ type: 'keydown', key: 'ArrowDown', preventDefault() {} });
  assert.equal(fakeDoc.activeElement, picker.menu.children[1]);
  picker.menu.children[1].dispatchEvent({ type: 'keydown', key: 'Enter', preventDefault() {} });
  assert.equal(picker.isOpen(), false);
  assert.deepEqual(changes, [['zh-TW', 'tw']]);
  assert.equal(storage.get('ce-locale'), 'tw');
  assert.equal(events.at(-1)?.detail, 'tw');

  // Open then Escape closes
  picker.open();
  assert.equal(picker.isOpen(), true);
  picker.root.dispatchEvent({ type: 'keydown', key: 'Escape', preventDefault() {}, stopImmediatePropagation() {} });
  assert.equal(picker.isOpen(), false);
  picker.destroy();
});

test('theme.js: vm.Script compile, 6 themes, 4 pure-CSS wallpapers, contrast & appearance', async () => {
  const code = await readFile(new URL('./compat/theme.js', REPO_ROOT), 'utf8');
  assert.doesNotMatch(code, /^\s*(import|export)\s/m, 'theme.js must not contain top-level ESM syntax');
  const script = new vm.Script(code, { filename: 'compat/theme.js' });
  const sandbox = { globalThis: null, Math, Object, Array, Number, String, Boolean, RegExp };
  sandbox.globalThis = sandbox;
  script.runInNewContext(sandbox);

  const theme = sandbox.__ceTheme;
  assert.ok(theme, '__ceTheme should be exported on globalThis');
  assert.deepEqual(Object.keys(theme.PANEL_THEMES).sort(), ['catppuccin', 'host', 'matcha', 'nord', 'tokyo-night', 'warm-paper']);
  assert.deepEqual(Object.keys(theme.WALLPAPER_PRESETS).sort(), ['aurora', 'dawn', 'nebula', 'paper-grain']);
  for (const preset of Object.values(theme.WALLPAPER_PRESETS)) {
    assert.doesNotMatch(preset.css, /https?:\/\//i, 'wallpaper presets must have zero external URLs');
  }
  assert.equal(theme.SEG_COLORS.length, 12);

  // Contrast math and < 2.2 low-contrast host primary filtering
  assert.ok(Math.abs(theme.contrastRatio('#ffffff', '#000000') - 21) < 0.01);
  assert.equal(theme.contrastRatio('#334455', '#334455'), 1);
  assert.equal(theme.pickReadableAccent('#404754', ['#1a1c22', '#22252d'], '#85a8ff'), '#85a8ff');
  assert.equal(theme.pickReadableAccent('#7aa2f7', ['#161822', '#212536'], '#85a8ff'), '#7aa2f7');

  // Cache hit color tiers
  assert.equal(theme.resolveCacheHitColor(95, { cacheHitTiers: true, barColors: { cacheHitHigh: '#11cc44' } }), '#11cc44');
  assert.equal(theme.resolveCacheHitColor(85, { cacheHitTiers: true, barColors: { cacheHitMid: '#2288ff' } }), '#2288ff');
  assert.equal(theme.resolveCacheHitColor(75, { cacheHitTiers: true, barColors: { cacheHitLow: '#ee9900' } }), '#ee9900');
  assert.equal(theme.resolveCacheHitColor(50, { cacheHitTiers: true, barColors: { cacheHitCold: '#778899' } }), '#778899');
  assert.notEqual(
    theme.resolveCacheHitColor(85, { cacheHitTiers: false, cacheHitTone: 'semantic' }),
    theme.resolveCacheHitColor(85, { cacheHitTiers: false, cacheHitTone: 'accent' })
  );

  // applyBarColors + applyPanelAppearance on standalone element and ShadowRoot host
  const { FakeElement } = createFakeDom();
  const root = new FakeElement('html');
  theme.applyBarColors(root, { barColors: { speed: '#ff8800', quota: '#00cc88' } }, 'dark');
  assert.equal(root.style.getPropertyValue('--pulse-bar-speed'), '#ff8800');
  assert.equal(root.style.getPropertyValue('--pulse-bar-quota'), '#00cc88');
  assert.equal(root.style.getPropertyValue('--pulse-seg-0'), theme.SEG_COLORS[0]);

  const applied = theme.applyPanelAppearance(root, {
    panelTheme: 'warm-paper',
    panelWallpaper: { mode: 'preset', preset: 'aurora', scrim: 62, blur: 8, cardOpacity: 84 },
    hostTheme: 'dark',
  });
  assert.equal(applied.theme, 'light');
  assert.equal(applied.wallpaperActive, true);
  assert.equal(root.dataset.pulseTheme, 'light');
  assert.equal(root.dataset.pulsePanelTheme, 'warm-paper');
  assert.equal(root.dataset.pulseWallpaper, 'on');
  assert.equal(root.style.getPropertyValue('--pulse-wp-scrim'), '62%');
  assert.equal(root.style.getPropertyValue('--pulse-wp-blur'), '8px');
  assert.equal(root.style.getPropertyValue('--pulse-wp-card-alpha'), '84%');

  // ShadowRoot support & unsafe custom URL rejection
  const shadowHost = new FakeElement('aside');
  const shadowRoot = { host: shadowHost, querySelector: () => null };
  const badWp = theme.applyPanelAppearance(shadowRoot, {
    panelTheme: 'nord',
    panelWallpaper: { mode: 'custom', scrim: 50, blur: 4, cardOpacity: 80 },
    wallpaperUrl: 'javascript:alert(1)',
  });
  assert.equal(badWp.theme, 'dark');
  assert.equal(badWp.wallpaperActive, false);
  assert.equal(shadowHost.dataset.pulseWallpaper, 'off');
});

test('runtime-ui.mjs: bundle script order and new CDP RPC handlers', async () => {
  const paths = BUNDLE_SCRIPTS.map(s => s.path);
  assert.equal(paths[0], './i18n.js');
  assert.equal(paths[1], './theme.js');
  assert.ok(paths.includes('./auto-expand.js'));
  assert.ok(paths.indexOf('./auto-expand.js') < paths.indexOf('./injected.js'), 'auto-expand.js must load before injected.js');
  const sources = await loadBundleSources();
  assert.ok(sources.length >= 18, 'expected core bundle scripts to load');

  const dir = await mkdtemp(join(tmpdir(), 'ce-rpc-'));
  try {
    const prefs = await preferences(join(dir, 'preferences.json'));
    const store = { language: 'zh', snapshot: () => ({}), detail: () => null };
    const peerCalls = [];
    const clientA = { c: { call: async () => ({}) } };
    const clientB = { c: { call: async (m, p) => { peerCalls.push([m, p]); return {}; } } };
    const clients = new Map([['a', clientA], ['b', clientB]]);

    const baseCtx = {
      prefs,
      store,
      files: {},
      roots: [],
      granted: new Set(),
      grantDocument: null,
      loadQuota: async () => ({}),
      c: clientA.c,
      clients,
      executionContextId: 1,
    };

    // Graceful defaults when callbacks omitted
    const emptyLogs = await dispatchRpcMethod({ method: 'requestLogs', args: {} }, baseCtx);
    assert.deepEqual(emptyLogs.items, []);
    const emptyLive = await dispatchRpcMethod({ method: 'liveSessions' }, baseCtx);
    assert.equal(emptyLive.runningCount, 0);
    const emptyPricing = await dispatchRpcMethod({ method: 'pricing' }, baseCtx);
    assert.deepEqual(emptyPricing.rules, []);
    const storeFallbackPricing = await dispatchRpcMethod(
      { method: 'pricing' },
      { ...baseCtx, store: { ...store, pricing: () => ({ rules: [{ model: 'gpt-5.4-mini' }], userRates: {} }) } }
    );
    assert.equal(storeFallbackPricing.rules[0].model, 'gpt-5.4-mini');
    assert.equal(await dispatchRpcMethod({ method: 'wallpaperGet' }, baseCtx), null);
    assert.equal((await dispatchRpcMethod({ method: 'wallpaperSave', args: {} }, baseCtx)).ok, false);
    assert.equal((await dispatchRpcMethod({ method: 'wallpaperDelete' }, baseCtx)).ok, false);

    // Wired callbacks
    const wiredCtx = {
      ...baseCtx,
      requestLogs: async params => ({ items: [{ id: 'r1', scope: params.scope }], total: 1 }),
      liveSessions: async () => ({ runningCount: 2, sessions: [] }),
      pricing: async () => ({ rules: [{ model: 'gpt-5.4' }], userRates: {} }),
      wallpaperGet: async () => ({ exists: true, mime: 'image/png' }),
      wallpaperSave: async params => ({ ok: true, size: params.dataUrl?.length || 0 }),
      wallpaperDelete: async () => ({ ok: true }),
    };
    assert.equal((await dispatchRpcMethod({ method: 'requestLogs', args: { scope: 'all' } }, wiredCtx)).items[0].scope, 'all');
    assert.equal((await dispatchRpcMethod({ method: 'liveSessions' }, wiredCtx)).runningCount, 2);
    assert.equal((await dispatchRpcMethod({ method: 'pricing' }, wiredCtx)).rules[0].model, 'gpt-5.4');
    assert.equal((await dispatchRpcMethod({ method: 'wallpaperGet' }, wiredCtx)).exists, true);
    assert.equal((await dispatchRpcMethod({ method: 'wallpaperSave', args: { dataUrl: 'abc' } }, wiredCtx)).size, 3);
    assert.equal((await dispatchRpcMethod({ method: 'wallpaperDelete' }, wiredCtx)).ok, true);

    // 12-locale peer broadcast
    await dispatchRpcMethod({ method: 'preference', args: { key: 'ce-locale', value: 'ja' } }, wiredCtx);
    assert.equal(store.language, 'ja');
    assert.ok(peerCalls.some(([, p]) => p.expression.includes('__ceSyncLanguage') && p.expression.includes('"ja"')));

    await dispatchRpcMethod({ method: 'preference', args: { key: 'ce-panel-theme', value: 'nord' } }, wiredCtx);
    assert.ok(peerCalls.some(([, p]) => p.expression.includes('__ceSyncPreference') && p.expression.includes('"ce-panel-theme"')));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('codex-enhancer-cli.mjs: status, prefs get/set, partial barColors merge, path redaction', async () => {
  assert.equal(redactHomePath('/Users/alice/.codex/state.sqlite', '/Users/alice'), '~/.codex/state.sqlite');
  const dir = await mkdtemp(join(tmpdir(), 'ce-cli-'));
  try {
    const prefFile = join(dir, 'preferences.json');
    const status = await runCodexEnhancerCli(['status'], {
      home: dir,
      env: { CODEX_HOME: join(dir, '.codex') },
      preferenceFile: prefFile,
      probeHealth: async () => null,
    });
    assert.equal(status.name, 'codex-enhancer-sidecar');
    assert.equal(status.codexHome, '~/.codex');
    assert.equal(status.preferencesFile, '~/preferences.json');

    const initial = await runCodexEnhancerCli(['prefs', 'get'], { preferenceFile: prefFile });
    assert.equal(initial.panelTheme, 'host');
    assert.equal(initial.locale, 'zh-CN');

    // Set initial colors + locale
    const after1 = await runCodexEnhancerCli(
      ['prefs', 'set', JSON.stringify({ locale: 'ja', panelTheme: 'nord', barColors: { speed: '#112233', quota: '#445566' } })],
      { preferenceFile: prefFile }
    );
    assert.equal(after1.locale, 'ja');
    assert.equal(after1.panelTheme, 'nord');
    assert.deepEqual(after1.barColors, { speed: '#112233', quota: '#445566' });

    // Partial barColors merge via stdin `-`
    const after2 = await runCodexEnhancerCli(
      ['prefs', 'set', '-'],
      {
        preferenceFile: prefFile,
        readInput: async () => JSON.stringify({ barColors: { token: '#778899' } }),
      }
    );
    assert.deepEqual(after2.barColors, { speed: '#112233', quota: '#445566', token: '#778899' });

    // `{}` clears all barColors
    const after3 = await runCodexEnhancerCli(
      ['prefs', 'set', JSON.stringify({ barColors: {} })],
      { preferenceFile: prefFile }
    );
    assert.deepEqual(after3.barColors, {});

    // Invalid payloads reject cleanly
    await assert.rejects(() => runCodexEnhancerCli(['prefs', 'set', '{bad'], { preferenceFile: prefFile }), /Invalid JSON/);
    await assert.rejects(() => runCodexEnhancerCli(['prefs', 'set', JSON.stringify({ unknownKey: 1 })], { preferenceFile: prefFile }), /Unsupported/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('doctor.py: --json output, --check filtering, invalid args exit 2, read-only SQLite', async () => {
  const doctorPath = new URL('./compat/doctor.py', REPO_ROOT).pathname;
  const raw = execFileSync('python3', [doctorPath, '--json', '--check', 'runtime.os,runtime.python,runtime.node,assets.vendored'], {
    encoding: 'utf8',
  });
  const doc = JSON.parse(raw);
  assert.equal(doc.schema, 1);
  assert.equal(doc.tool, 'codex-enhancer-doctor');
  assert.equal(doc.summary.exitCode, 0);
  assert.equal(doc.summary.counts.fail, 0);
  assert.equal(doc.checks.length, 4);

  // Unknown check exits 2
  assert.throws(
    () => execFileSync('python3', [doctorPath, '--json', '--check', 'nonexistent.check'], { stdio: 'pipe' }),
    err => err.status === 2
  );

  // Verify read-only SQLite probe does not mutate state_5.sqlite
  const dir = await mkdtemp(join(tmpdir(), 'ce-doc-'));
  try {
    const dbPath = join(dir, 'state_5.sqlite');
    await mkdir(join(dir, 'sessions'), { recursive: true });
    await writeFile(join(dir, 'sessions', 's1.jsonl'), '{"type":"session_meta"}\n');
    execFileSync('python3', [
      '-c',
      "import sqlite3,sys;c=sqlite3.connect(sys.argv[1]);c.execute('create table threads(id text)');c.commit();c.close()",
      dbPath,
    ]);
    const before = await readFile(dbPath);
    const out = execFileSync('python3', [doctorPath, '--json', '--check', 'codex.state-db,codex.sessions'], {
      encoding: 'utf8',
      env: { ...process.env, CODEX_HOME: dir },
    });
    const report = JSON.parse(out);
    assert.equal(report.summary.exitCode, 0);
    assert.equal(report.checks[0].status, 'pass');
    assert.equal(report.checks[1].status, 'pass');
    assert.equal(report.checks[1].evidence.jsonlFiles, 1);
    assert.deepEqual(await readFile(dbPath), before);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
