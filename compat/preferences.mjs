import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const localDirectory = fileURLToPath(new URL('../.local/', import.meta.url));

export const ALLOWED_PREFERENCE_KEYS = Object.freeze([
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
]);

const keys = new Set(ALLOWED_PREFERENCE_KEYS);

export const BAR_CARDS = Object.freeze(['speed', 'cache', 'quota', 'context']);
export const BAR_VISUAL_STYLES = Object.freeze(['pill', 'classic']);
export const BAR_PLACEMENTS = Object.freeze(['inline', 'footer', 'topbar']);
export const STRIP_MODES = Object.freeze(['full', 'minimal']);
export const BAR_COLOR_KEYS = Object.freeze([
  'speed',
  'token',
  'quota',
  'context',
  'cacheHit',
  'cacheHitHigh',
  'cacheHitMid',
  'cacheHitLow',
  'cacheHitCold',
]);
export const CACHE_CHIP_MODES = Object.freeze(['both', 'tokens', 'hit']);
export const CACHE_HIT_TONES = Object.freeze(['accent', 'semantic']);
export const CONTEXT_CHIP_MODES = Object.freeze(['rounds', 'label', 'compact']);
export const SPEED_STYLES = Object.freeze(['minimal', 'bolt']);
export const QUOTA_MOUNTS = Object.freeze(['bar', 'left']);
export const QUOTA_DISPLAYS = Object.freeze(['both', 'auto', 'compact', 'weekly']);
export const QUOTA_BAR_MODES = Object.freeze(['remaining', 'used']);
export const QUOTA_RESET_MODES = Object.freeze(['countdown', 'exact']);
export const QUOTA_RESET_TZS = Object.freeze(['auto', 'china']);
export const AUTO_EXPAND_KINDS = Object.freeze(['hooks', 'work', 'tools', 'commands', 'thinking']);
export const DEFAULT_AUTO_EXPAND_KINDS = Object.freeze(['hooks', 'work', 'tools', 'commands']);
export const PANEL_LAYOUTS = Object.freeze(['tabs', 'scroll']);
export const PANEL_THEMES = Object.freeze(['host', 'tokyo-night', 'catppuccin', 'nord', 'warm-paper', 'matcha']);
export const PANEL_WALLPAPER_MODES = Object.freeze(['none', 'preset', 'custom']);
export const PANEL_WALLPAPER_PRESETS = Object.freeze(['aurora', 'dawn', 'nebula', 'paper-grain']);
export const DEFAULT_PANEL_OPEN_SECTIONS = Object.freeze(['session', 'quota', 'composition', 'usage']);

export const DEFAULT_PANEL_WALLPAPER = Object.freeze({
  mode: 'none',
  preset: 'aurora',
  scrim: 56,
  blur: 6,
  cardOpacity: 86,
});

export const DEFAULT_DASHBOARD_PREFS = Object.freeze({
  barVisualStyle: 'pill',
  barPlacement: 'inline',
  stripMode: 'full',
  barOrder: Object.freeze([...BAR_CARDS]),
  barHidden: Object.freeze([]),
  barColors: Object.freeze({}),
  cacheChipMode: 'both',
  cacheHitTone: 'accent',
  cacheHitTiers: false,
  contextChipMode: 'rounds',
  estimatedCost: true,
  speedStyle: 'minimal',
  turnFooter: true,
  quotaMount: 'bar',
  quotaDisplay: 'both',
  quotaFetch: true,
  quotaForecast: true,
  quotaBarMode: 'remaining',
  quotaResetMode: 'countdown',
  quotaResetTz: 'auto',
  liveSessions: true,
  autoExpandBlocks: false,
  autoExpandKinds: Object.freeze([...DEFAULT_AUTO_EXPAND_KINDS]),
  panelLayout: 'tabs',
  panelOpenSections: Object.freeze([...DEFAULT_PANEL_OPEN_SECTIONS]),
  panelTheme: 'host',
  panelWallpaper: DEFAULT_PANEL_WALLPAPER,
});

export const DASHBOARD_PREF_KEYS = Object.freeze(Object.keys(DEFAULT_DASHBOARD_PREFS));

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function normalizeHexColor(value) {
  if (typeof value !== 'string') return null;
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return null;
  const hex = match[1].length === 3
    ? Array.from(match[1], ch => ch + ch).join('')
    : match[1];
  return `#${hex.toLowerCase()}`;
}

function clampInt(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function normalizeBarCardKey(value) {
  if (value === 'tokens') return 'cache';
  return BAR_CARDS.includes(value) ? value : null;
}

function normalizeBarOrder(value) {
  if (!Array.isArray(value)) return [...BAR_CARDS];
  const seen = new Set();
  const out = [];
  for (const raw of value) {
    const key = normalizeBarCardKey(raw);
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  for (const card of BAR_CARDS) {
    if (!seen.has(card)) out.push(card);
  }
  return out;
}

function normalizeBarHidden(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of value) {
    const key = normalizeBarCardKey(raw);
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  // Keep at least 1 card visible.
  if (out.length >= BAR_CARDS.length) {
    return out.slice(0, BAR_CARDS.length - 1);
  }
  return out;
}

export function normalizeBarColors(value) {
  const out = {};
  if (!isPlainObject(value)) return out;
  for (const key of BAR_COLOR_KEYS) {
    if (!Object.hasOwn(value, key)) continue;
    const clean = normalizeHexColor(value[key]);
    if (clean) out[key] = clean;
  }
  return out;
}

function normalizeAutoExpandKinds(value) {
  if (!Array.isArray(value)) return [...DEFAULT_AUTO_EXPAND_KINDS];
  const set = new Set();
  for (const item of value) {
    if (AUTO_EXPAND_KINDS.includes(item)) set.add(item);
  }
  return AUTO_EXPAND_KINDS.filter(k => set.has(k));
}

function normalizePanelOpenSections(value) {
  if (!Array.isArray(value)) return [...DEFAULT_PANEL_OPEN_SECTIONS];
  const seen = new Set();
  const out = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    if (!clean || clean.length > 64 || !/^[a-z0-9_-]+$/i.test(clean)) continue;
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function normalizePanelWallpaper(value, base = DEFAULT_PANEL_WALLPAPER) {
  const fallback = isPlainObject(base) ? base : DEFAULT_PANEL_WALLPAPER;
  if (!isPlainObject(value)) {
    return {
      mode: PANEL_WALLPAPER_MODES.includes(fallback.mode) ? fallback.mode : DEFAULT_PANEL_WALLPAPER.mode,
      preset: PANEL_WALLPAPER_PRESETS.includes(fallback.preset) ? fallback.preset : DEFAULT_PANEL_WALLPAPER.preset,
      scrim: clampInt(fallback.scrim, 20, 92, DEFAULT_PANEL_WALLPAPER.scrim),
      blur: clampInt(fallback.blur, 0, 18, DEFAULT_PANEL_WALLPAPER.blur),
      cardOpacity: clampInt(fallback.cardOpacity, 60, 95, DEFAULT_PANEL_WALLPAPER.cardOpacity),
    };
  }
  const rawMode = Object.hasOwn(value, 'mode') ? value.mode : value.type;
  const rawPreset = Object.hasOwn(value, 'preset') ? value.preset : value.id;
  const mode = PANEL_WALLPAPER_MODES.includes(rawMode)
    ? rawMode
    : (PANEL_WALLPAPER_MODES.includes(fallback.mode) ? fallback.mode : DEFAULT_PANEL_WALLPAPER.mode);
  const preset = PANEL_WALLPAPER_PRESETS.includes(rawPreset)
    ? rawPreset
    : (PANEL_WALLPAPER_PRESETS.includes(fallback.preset) ? fallback.preset : DEFAULT_PANEL_WALLPAPER.preset);
  const scrim = clampInt(value.scrim, 20, 92, clampInt(fallback.scrim, 20, 92, DEFAULT_PANEL_WALLPAPER.scrim));
  const blur = clampInt(value.blur, 0, 18, clampInt(fallback.blur, 0, 18, DEFAULT_PANEL_WALLPAPER.blur));
  const cardOpacity = clampInt(value.cardOpacity, 60, 95, clampInt(fallback.cardOpacity, 60, 95, DEFAULT_PANEL_WALLPAPER.cardOpacity));
  return { mode, preset, scrim, blur, cardOpacity };
}

function pickEnum(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function pickBool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

export function normalizeDashboardPrefs(raw) {
  let input = raw;
  if (typeof raw === 'string') {
    try {
      input = JSON.parse(raw);
    } catch {
      input = null;
    }
  }
  const src = isPlainObject(input) ? input : {};
  const rawCacheMode = src.cacheChipMode === 'total' ? 'tokens' : src.cacheChipMode;
  return {
    barVisualStyle: pickEnum(src.barVisualStyle, BAR_VISUAL_STYLES, DEFAULT_DASHBOARD_PREFS.barVisualStyle),
    barPlacement: pickEnum(src.barPlacement, BAR_PLACEMENTS, DEFAULT_DASHBOARD_PREFS.barPlacement),
    stripMode: pickEnum(src.stripMode, STRIP_MODES, DEFAULT_DASHBOARD_PREFS.stripMode),
    barOrder: normalizeBarOrder(src.barOrder),
    barHidden: normalizeBarHidden(src.barHidden),
    barColors: normalizeBarColors(src.barColors),
    cacheChipMode: pickEnum(rawCacheMode, CACHE_CHIP_MODES, DEFAULT_DASHBOARD_PREFS.cacheChipMode),
    cacheHitTone: pickEnum(src.cacheHitTone, CACHE_HIT_TONES, DEFAULT_DASHBOARD_PREFS.cacheHitTone),
    cacheHitTiers: pickBool(src.cacheHitTiers, DEFAULT_DASHBOARD_PREFS.cacheHitTiers),
    contextChipMode: pickEnum(src.contextChipMode, CONTEXT_CHIP_MODES, DEFAULT_DASHBOARD_PREFS.contextChipMode),
    estimatedCost: pickBool(src.estimatedCost, DEFAULT_DASHBOARD_PREFS.estimatedCost),
    speedStyle: pickEnum(src.speedStyle, SPEED_STYLES, DEFAULT_DASHBOARD_PREFS.speedStyle),
    turnFooter: pickBool(src.turnFooter, DEFAULT_DASHBOARD_PREFS.turnFooter),
    quotaMount: pickEnum(src.quotaMount, QUOTA_MOUNTS, DEFAULT_DASHBOARD_PREFS.quotaMount),
    quotaDisplay: pickEnum(src.quotaDisplay, QUOTA_DISPLAYS, DEFAULT_DASHBOARD_PREFS.quotaDisplay),
    quotaFetch: pickBool(src.quotaFetch, DEFAULT_DASHBOARD_PREFS.quotaFetch),
    quotaForecast: pickBool(src.quotaForecast, DEFAULT_DASHBOARD_PREFS.quotaForecast),
    quotaBarMode: pickEnum(src.quotaBarMode, QUOTA_BAR_MODES, DEFAULT_DASHBOARD_PREFS.quotaBarMode),
    quotaResetMode: pickEnum(src.quotaResetMode, QUOTA_RESET_MODES, DEFAULT_DASHBOARD_PREFS.quotaResetMode),
    quotaResetTz: pickEnum(src.quotaResetTz, QUOTA_RESET_TZS, DEFAULT_DASHBOARD_PREFS.quotaResetTz),
    liveSessions: pickBool(src.liveSessions, DEFAULT_DASHBOARD_PREFS.liveSessions),
    autoExpandBlocks: pickBool(src.autoExpandBlocks, DEFAULT_DASHBOARD_PREFS.autoExpandBlocks),
    autoExpandKinds: normalizeAutoExpandKinds(src.autoExpandKinds),
    panelLayout: pickEnum(src.panelLayout, PANEL_LAYOUTS, DEFAULT_DASHBOARD_PREFS.panelLayout),
    panelOpenSections: normalizePanelOpenSections(src.panelOpenSections),
    panelTheme: pickEnum(src.panelTheme, PANEL_THEMES, DEFAULT_DASHBOARD_PREFS.panelTheme),
    panelWallpaper: normalizePanelWallpaper(src.panelWallpaper),
  };
}

export function mergeDashboardPrefs(current, patch) {
  const base = normalizeDashboardPrefs(current);
  if (!isPlainObject(patch)) return base;

  const next = { ...base };
  if (Object.hasOwn(patch, 'barVisualStyle') && BAR_VISUAL_STYLES.includes(patch.barVisualStyle)) next.barVisualStyle = patch.barVisualStyle;
  if (Object.hasOwn(patch, 'barPlacement') && BAR_PLACEMENTS.includes(patch.barPlacement)) next.barPlacement = patch.barPlacement;
  if (Object.hasOwn(patch, 'stripMode') && STRIP_MODES.includes(patch.stripMode)) next.stripMode = patch.stripMode;
  if (Object.hasOwn(patch, 'barOrder') && Array.isArray(patch.barOrder)) next.barOrder = normalizeBarOrder(patch.barOrder);
  if (Object.hasOwn(patch, 'barHidden') && Array.isArray(patch.barHidden)) next.barHidden = normalizeBarHidden(patch.barHidden);

  if (Object.hasOwn(patch, 'barColors') && isPlainObject(patch.barColors)) {
    const patchEntries = Object.entries(patch.barColors);
    if (patchEntries.length === 0) {
      next.barColors = {};
    } else {
      const merged = { ...base.barColors };
      for (const [k, v] of patchEntries) {
        if (!BAR_COLOR_KEYS.includes(k)) continue;
        if (v === null || v === undefined || v === '') {
          delete merged[k];
        } else {
          const clean = normalizeHexColor(v);
          if (clean) merged[k] = clean;
        }
      }
      next.barColors = merged;
    }
  }

  if (Object.hasOwn(patch, 'cacheChipMode')) {
    const normalizedMode = patch.cacheChipMode === 'total' ? 'tokens' : patch.cacheChipMode;
    if (CACHE_CHIP_MODES.includes(normalizedMode)) next.cacheChipMode = normalizedMode;
  }
  if (Object.hasOwn(patch, 'cacheHitTone') && CACHE_HIT_TONES.includes(patch.cacheHitTone)) next.cacheHitTone = patch.cacheHitTone;
  if (Object.hasOwn(patch, 'cacheHitTiers') && typeof patch.cacheHitTiers === 'boolean') next.cacheHitTiers = patch.cacheHitTiers;
  if (Object.hasOwn(patch, 'contextChipMode') && CONTEXT_CHIP_MODES.includes(patch.contextChipMode)) next.contextChipMode = patch.contextChipMode;
  if (Object.hasOwn(patch, 'estimatedCost') && typeof patch.estimatedCost === 'boolean') next.estimatedCost = patch.estimatedCost;
  if (Object.hasOwn(patch, 'speedStyle') && SPEED_STYLES.includes(patch.speedStyle)) next.speedStyle = patch.speedStyle;
  if (Object.hasOwn(patch, 'turnFooter') && typeof patch.turnFooter === 'boolean') next.turnFooter = patch.turnFooter;
  if (Object.hasOwn(patch, 'quotaMount') && QUOTA_MOUNTS.includes(patch.quotaMount)) next.quotaMount = patch.quotaMount;
  if (Object.hasOwn(patch, 'quotaDisplay') && QUOTA_DISPLAYS.includes(patch.quotaDisplay)) next.quotaDisplay = patch.quotaDisplay;
  if (Object.hasOwn(patch, 'quotaFetch') && typeof patch.quotaFetch === 'boolean') next.quotaFetch = patch.quotaFetch;
  if (Object.hasOwn(patch, 'quotaForecast') && typeof patch.quotaForecast === 'boolean') next.quotaForecast = patch.quotaForecast;
  if (Object.hasOwn(patch, 'quotaBarMode') && QUOTA_BAR_MODES.includes(patch.quotaBarMode)) next.quotaBarMode = patch.quotaBarMode;
  if (Object.hasOwn(patch, 'quotaResetMode') && QUOTA_RESET_MODES.includes(patch.quotaResetMode)) next.quotaResetMode = patch.quotaResetMode;
  if (Object.hasOwn(patch, 'quotaResetTz') && QUOTA_RESET_TZS.includes(patch.quotaResetTz)) next.quotaResetTz = patch.quotaResetTz;
  if (Object.hasOwn(patch, 'liveSessions') && typeof patch.liveSessions === 'boolean') next.liveSessions = patch.liveSessions;
  if (Object.hasOwn(patch, 'autoExpandBlocks') && typeof patch.autoExpandBlocks === 'boolean') next.autoExpandBlocks = patch.autoExpandBlocks;
  if (Object.hasOwn(patch, 'autoExpandKinds') && Array.isArray(patch.autoExpandKinds)) next.autoExpandKinds = normalizeAutoExpandKinds(patch.autoExpandKinds);
  if (Object.hasOwn(patch, 'panelLayout') && PANEL_LAYOUTS.includes(patch.panelLayout)) next.panelLayout = patch.panelLayout;
  if (Object.hasOwn(patch, 'panelOpenSections') && Array.isArray(patch.panelOpenSections)) next.panelOpenSections = normalizePanelOpenSections(patch.panelOpenSections);
  if (Object.hasOwn(patch, 'panelTheme') && PANEL_THEMES.includes(patch.panelTheme)) next.panelTheme = patch.panelTheme;
  if (Object.hasOwn(patch, 'panelWallpaper') && isPlainObject(patch.panelWallpaper)) {
    next.panelWallpaper = normalizePanelWallpaper(patch.panelWallpaper, base.panelWallpaper);
  }

  return normalizeDashboardPrefs(next);
}

export function validateDashboardPrefsPatch(patch) {
  if (!isPlainObject(patch) || Object.keys(patch).length === 0) {
    throw new Error('Preference patch must be a non-empty JSON object');
  }
  const unknown = Object.keys(patch).filter(k => !DASHBOARD_PREF_KEYS.includes(k));
  if (unknown.length > 0) {
    throw new Error(`Unsupported preference field(s): ${unknown.join(', ')}`);
  }
  const enumChecks = [
    ['barVisualStyle', BAR_VISUAL_STYLES],
    ['barPlacement', BAR_PLACEMENTS],
    ['stripMode', STRIP_MODES],
    ['cacheChipMode', CACHE_CHIP_MODES],
    ['cacheHitTone', CACHE_HIT_TONES],
    ['contextChipMode', CONTEXT_CHIP_MODES],
    ['speedStyle', SPEED_STYLES],
    ['quotaMount', QUOTA_MOUNTS],
    ['quotaDisplay', QUOTA_DISPLAYS],
    ['quotaBarMode', QUOTA_BAR_MODES],
    ['quotaResetMode', QUOTA_RESET_MODES],
    ['quotaResetTz', QUOTA_RESET_TZS],
    ['panelLayout', PANEL_LAYOUTS],
    ['panelTheme', PANEL_THEMES],
  ];
  for (const [field, allowed] of enumChecks) {
    if (Object.hasOwn(patch, field) && !allowed.includes(patch[field])) {
      throw new Error(`Invalid ${field}: expected one of ${allowed.join(', ')}`);
    }
  }
  const boolFields = [
    'cacheHitTiers',
    'estimatedCost',
    'turnFooter',
    'quotaFetch',
    'quotaForecast',
    'liveSessions',
    'autoExpandBlocks',
  ];
  for (const field of boolFields) {
    if (Object.hasOwn(patch, field) && typeof patch[field] !== 'boolean') {
      throw new Error(`Invalid ${field}: expected boolean`);
    }
  }
  if (Object.hasOwn(patch, 'barOrder')) {
    const v = patch.barOrder;
    if (!Array.isArray(v) || v.length !== BAR_CARDS.length || new Set(v).size !== BAR_CARDS.length || v.some(k => !BAR_CARDS.includes(k))) {
      throw new Error(`Invalid barOrder: must be a permutation of ${BAR_CARDS.join(', ')}`);
    }
  }
  if (Object.hasOwn(patch, 'barHidden')) {
    const v = patch.barHidden;
    if (!Array.isArray(v) || v.length >= BAR_CARDS.length || new Set(v).size !== v.length || v.some(k => !BAR_CARDS.includes(k))) {
      throw new Error('Invalid barHidden: must be a proper subset of bar cards');
    }
  }
  if (Object.hasOwn(patch, 'barColors')) {
    const v = patch.barColors;
    if (!isPlainObject(v)) throw new Error('Invalid barColors: expected object');
    for (const [k, color] of Object.entries(v)) {
      if (!BAR_COLOR_KEYS.includes(k)) throw new Error(`Invalid barColors key: ${k}`);
      if (color === null || color === undefined || color === '') continue;
      if (!normalizeHexColor(color)) throw new Error(`Invalid hex color for barColors.${k}`);
    }
  }
  if (Object.hasOwn(patch, 'autoExpandKinds')) {
    const v = patch.autoExpandKinds;
    if (!Array.isArray(v) || new Set(v).size !== v.length || v.some(k => !AUTO_EXPAND_KINDS.includes(k))) {
      throw new Error(`Invalid autoExpandKinds: expected subset of ${AUTO_EXPAND_KINDS.join(', ')}`);
    }
  }
  if (Object.hasOwn(patch, 'panelOpenSections')) {
    const v = patch.panelOpenSections;
    if (!Array.isArray(v) || v.some(item => typeof item !== 'string' || !item.trim() || !/^[a-z0-9_-]+$/i.test(item.trim()))) {
      throw new Error('Invalid panelOpenSections: expected array of section ids');
    }
  }
  if (Object.hasOwn(patch, 'panelWallpaper')) {
    const v = patch.panelWallpaper;
    if (!isPlainObject(v)) throw new Error('Invalid panelWallpaper: expected object');
    const allowedWpKeys = ['mode', 'type', 'preset', 'id', 'scrim', 'blur', 'cardOpacity'];
    for (const k of Object.keys(v)) {
      if (!allowedWpKeys.includes(k)) throw new Error(`Invalid panelWallpaper field: ${k}`);
    }
    const mode = Object.hasOwn(v, 'mode') ? v.mode : v.type;
    if (mode !== undefined && !PANEL_WALLPAPER_MODES.includes(mode)) {
      throw new Error(`Invalid panelWallpaper.mode: expected one of ${PANEL_WALLPAPER_MODES.join(', ')}`);
    }
    const preset = Object.hasOwn(v, 'preset') ? v.preset : v.id;
    if (preset !== undefined && !PANEL_WALLPAPER_PRESETS.includes(preset)) {
      throw new Error(`Invalid panelWallpaper.preset: expected one of ${PANEL_WALLPAPER_PRESETS.join(', ')}`);
    }
    for (const [field, min, max] of [['scrim', 20, 92], ['blur', 0, 18], ['cardOpacity', 60, 95]]) {
      if (Object.hasOwn(v, field)) {
        const n = v[field];
        if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) {
          throw new Error(`Invalid panelWallpaper.${field}: expected number in ${min}..${max}`);
        }
      }
    }
  }
  return true;
}

export async function preferences(path = join(localDirectory, 'preferences.json')) {
  let values = {};
  let pending = Promise.resolve();
  try {
    const saved = JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
    if (isPlainObject(saved)) {
      for (const [key, value] of Object.entries(saved)) {
        if (keys.has(key) && typeof value === 'string') values[key] = value;
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Could not read CodexEnhancer preferences');
  }

  function persist() {
    pending = pending.catch(() => {}).then(async () => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(tmp, JSON.stringify(values), { mode: 0o600 });
      await rename(tmp, path);
    });
    return pending;
  }

  return {
    values,
    set(key, value) {
      if (!keys.has(key) || typeof value !== 'string' || value.length > 65536) {
        throw new Error('Unsupported preference');
      }
      values[key] = value;
      return persist();
    },
    getDashboardPrefs() {
      const base = normalizeDashboardPrefs(values['ce-dashboard-prefs']);
      if (values['ce-panel-layout'] && PANEL_LAYOUTS.includes(values['ce-panel-layout'])) {
        base.panelLayout = values['ce-panel-layout'];
      }
      if (values['ce-panel-theme'] && PANEL_THEMES.includes(values['ce-panel-theme'])) {
        base.panelTheme = values['ce-panel-theme'];
      }
      if (values['ce-panel-wallpaper']) {
        try {
          base.panelWallpaper = normalizePanelWallpaper(JSON.parse(values['ce-panel-wallpaper']), base.panelWallpaper);
        } catch {}
      }
      if (values['ce-quota-reset-mode'] && QUOTA_RESET_MODES.includes(values['ce-quota-reset-mode'])) {
        base.quotaResetMode = values['ce-quota-reset-mode'];
      }
      if (values['ce-quota-reset-tz'] && QUOTA_RESET_TZS.includes(values['ce-quota-reset-tz'])) {
        base.quotaResetTz = values['ce-quota-reset-tz'];
      }
      if (values['ce-quota-bar-mode'] && QUOTA_BAR_MODES.includes(values['ce-quota-bar-mode'])) {
        base.quotaBarMode = values['ce-quota-bar-mode'];
      }
      return base;
    },
    async setDashboardPrefs(patch) {
      const merged = mergeDashboardPrefs(this.getDashboardPrefs(), patch);
      values['ce-dashboard-prefs'] = JSON.stringify(merged);
      values['ce-panel-layout'] = merged.panelLayout;
      values['ce-panel-theme'] = merged.panelTheme;
      values['ce-panel-wallpaper'] = JSON.stringify(merged.panelWallpaper);
      values['ce-quota-reset-mode'] = merged.quotaResetMode;
      values['ce-quota-reset-tz'] = merged.quotaResetTz;
      values['ce-quota-bar-mode'] = merged.quotaBarMode;
      await persist();
      return merged;
    },
  };
}
