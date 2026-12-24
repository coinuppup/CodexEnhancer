// Browser-safe Theme, Contrast, Bar Colors & Wallpaper Appearance Engine for CodexEnhancer.
// Exports globalThis.__ceTheme. Zero external dependencies, zero external URLs.
(() => {
  const BAR_COLOR_KEYS = Object.freeze([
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

  const SEG_COLOR_KEYS = Object.freeze([
    'seg-chat',
    'seg-tool',
    'seg-system',
    'seg-rules',
    'seg-skills',
    'seg-subagents',
    'seg-plugins',
    'seg-mcp',
    'seg-thinking',
    'seg-reply',
    'seg-assistant',
    'seg-other',
  ]);

  // 12 OKLab-distinct categorical colors for context composition (Pie / Bar / List / Map).
  const SEG_COLORS_DARK = Object.freeze([
    '#2ee6a6', // 0: chat
    '#f28c38', // 1: tool
    '#94a3b8', // 2: system
    '#f05a67', // 3: rules
    '#38d97c', // 4: skills
    '#cf79f2', // 5: subagents
    '#f5b82e', // 6: plugins
    '#ec5a96', // 7: mcp
    '#a78bfa', // 8: thinking
    '#60a5fa', // 9: reply
    '#7494b8', // 10: assistant
    '#64748b', // 11: other
  ]);

  const SEG_COLORS_LIGHT = Object.freeze([
    '#0f9f74', // 0: chat
    '#d97706', // 1: tool
    '#64748b', // 2: system
    '#dc3545', // 3: rules
    '#16a34a', // 4: skills
    '#a855f7', // 5: subagents
    '#ca8a04', // 6: plugins
    '#db2777', // 7: mcp
    '#7c3aed', // 8: thinking
    '#2563eb', // 9: reply
    '#476f95', // 10: assistant
    '#475569', // 11: other
  ]);

  const SEG_COLORS = SEG_COLORS_DARK;

  // Pure CSS wallpaper presets (zero external URLs, zero data-URI dependencies).
  const WALLPAPER_PRESETS = Object.freeze({
    aurora: Object.freeze({
      id: 'aurora',
      tiled: false,
      css: 'radial-gradient(circle at 18% 14%, rgba(56,189,248,.58), transparent 48%), radial-gradient(circle at 86% 24%, rgba(167,139,250,.55), transparent 52%), radial-gradient(circle at 46% 86%, rgba(45,212,191,.45), transparent 55%), linear-gradient(160deg, #0f172a 0%, #1e1b4b 52%, #0f2933 100%)',
    }),
    dawn: Object.freeze({
      id: 'dawn',
      tiled: false,
      css: 'radial-gradient(circle at 20% 18%, rgba(251,191,36,.52), transparent 52%), radial-gradient(circle at 84% 30%, rgba(244,114,182,.44), transparent 52%), radial-gradient(circle at 48% 90%, rgba(96,165,250,.42), transparent 54%), linear-gradient(155deg, #2b1d28 0%, #3d2438 48%, #1e293b 100%)',
    }),
    nebula: Object.freeze({
      id: 'nebula',
      tiled: false,
      css: 'radial-gradient(circle at 78% 16%, rgba(129,140,248,.55), transparent 46%), radial-gradient(circle at 15% 74%, rgba(59,130,246,.48), transparent 52%), linear-gradient(170deg, #090d1a 0%, #131b35 55%, #0c1224 100%)',
    }),
    'paper-grain': Object.freeze({
      id: 'paper-grain',
      tiled: true,
      css: 'radial-gradient(rgba(136,146,164,.16) 1px, transparent 1px), linear-gradient(to right, rgba(136,146,164,.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(136,146,164,.06) 1px, transparent 1px)',
    }),
  });

  function normalizeHex(value) {
    if (typeof value !== 'string') return null;
    const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
    if (!match) return null;
    const hex = match[1].length === 3
      ? Array.from(match[1], ch => ch + ch).join('')
      : match[1];
    return `#${hex.toLowerCase()}`;
  }

  function parseColor(input) {
    if (Array.isArray(input) && input.length >= 3) {
      const rgb = input.slice(0, 3).map(Number);
      if (rgb.every(v => Number.isFinite(v) && v >= 0 && v <= 255)) return rgb;
      return null;
    }
    if (typeof input !== 'string') return null;
    const trimmed = input.trim();
    const hex = normalizeHex(trimmed);
    if (hex) {
      return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16),
      ];
    }
    const rgbMatch = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(trimmed);
    if (rgbMatch) {
      const r = Math.round(Number(rgbMatch[1]));
      const g = Math.round(Number(rgbMatch[2]));
      const b = Math.round(Number(rgbMatch[3]));
      if ([r, g, b].every(v => Number.isFinite(v) && v >= 0 && v <= 255)) {
        return [r, g, b];
      }
    }
    return null;
  }

  function rgbToHex(rgb) {
    const toHex = n => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, '0');
    return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
  }

  function mixRgb(a, b, amount) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * amount),
      Math.round(a[1] + (b[1] - a[1]) * amount),
      Math.round(a[2] + (b[2] - a[2]) * amount),
    ];
  }

  function relativeLuminance(color) {
    const rgb = parseColor(color);
    if (!rgb) return 0;
    const [r, g, b] = rgb.map(v => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrastRatio(colorA, colorB) {
    const a = parseColor(colorA);
    const b = parseColor(colorB);
    if (!a || !b) return 1;
    const l1 = relativeLuminance(a);
    const l2 = relativeLuminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function ensureReadableColor(color, surfaces, minRatio = 4.5) {
    const base = parseColor(color);
    const surfaceList = (Array.isArray(surfaces) ? surfaces : [surfaces])
      .map(parseColor)
      .filter(Boolean);
    if (!base) return null;
    if (!surfaceList.length) return rgbToHex(base);

    const passes = candidate => surfaceList.every(s => contrastRatio(candidate, s) >= minRatio);
    if (passes(base)) return rgbToHex(base);

    const white = [255, 255, 255];
    const black = [0, 0, 0];
    const score = candidate => Math.min(...surfaceList.map(s => contrastRatio(candidate, s)));
    const targetEnd = score(white) >= score(black) ? white : black;

    for (let step = 1; step <= 100; step++) {
      const mixed = mixRgb(base, targetEnd, step / 100);
      if (passes(mixed)) return rgbToHex(mixed);
    }
    return rgbToHex(targetEnd);
  }

  // Filters low-contrast host --primary tokens (< 2.2 against surfaces) and falls back cleanly.
  function pickReadableAccent(candidate, surfaces, fallback = '#85a8ff', options = {}) {
    const minPrimary = typeof options.minPrimaryContrast === 'number' ? options.minPrimaryContrast : 2.2;
    const surfaceList = (Array.isArray(surfaces) ? surfaces : [surfaces])
      .map(parseColor)
      .filter(Boolean);
    const parsedCandidate = parseColor(candidate);
    let chosen = null;

    if (parsedCandidate) {
      const ok = !surfaceList.length || surfaceList.every(s => contrastRatio(parsedCandidate, s) >= minPrimary);
      if (ok) chosen = parsedCandidate;
    }

    if (!chosen) {
      chosen = parseColor(fallback) || [133, 168, 255];
    }

    if (options.ensureTextContrast) {
      const minText = typeof options.minTextContrast === 'number' ? options.minTextContrast : 4.5;
      return ensureReadableColor(chosen, surfaceList, minText);
    }
    return rgbToHex(chosen);
  }

  function buildPalette({ id, mode, surface, panel, text, accent, claudeAccent, border, muted }) {
    const dark = mode === 'dark';
    const bgRgb = parseColor(surface);
    const cardRgb = parseColor(panel);
    const textRgb = parseColor(text);
    const accentRgb = parseColor(accent);
    const end = dark ? [255, 255, 255] : [0, 0, 0];

    const hoverRgb = mixRgb(cardRgb, end, 0.06);
    const controlRgb = mixRgb(cardRgb, end, 0.08);
    const selectedRgb = mixRgb(cardRgb, end, 0.12);
    const borderRgb = border ? parseColor(border) : mixRgb(cardRgb, textRgb, 0.24);
    const mutedRgb = muted ? parseColor(muted) : mixRgb(cardRgb, textRgb, 0.72);
    const subtleRgb = mixRgb(cardRgb, textRgb, 0.65);
    const accentSoftRgb = mixRgb(accentRgb, cardRgb, dark ? 0.84 : 0.92);
    const accentSoftText = ensureReadableColor(accentRgb, [accentSoftRgb], 4.5);
    const onAccent = contrastRatio([255, 255, 255], accentRgb) >= contrastRatio([16, 18, 20], accentRgb)
      ? '#ffffff'
      : '#101214';
    const secAccent = claudeAccent || (dark ? '#e07a5f' : '#c65d3b');
    const surfaces = [bgRgb, cardRgb, hoverRgb, controlRgb];

    return Object.freeze({
      id,
      mode,
      surface: rgbToHex(bgRgb),
      panel: rgbToHex(cardRgb),
      background: rgbToHex(bgRgb),
      card: rgbToHex(cardRgb),
      border: rgbToHex(borderRgb),
      separator: rgbToHex(mixRgb(cardRgb, textRgb, 0.14)),
      track: rgbToHex(mixRgb(cardRgb, textRgb, 0.14)),
      hover: rgbToHex(hoverRgb),
      control: rgbToHex(controlRgb),
      selected: rgbToHex(selectedRgb),
      text: ensureReadableColor(textRgb, surfaces, 4.5),
      foreground: ensureReadableColor(textRgb, surfaces, 4.5),
      muted: ensureReadableColor(mutedRgb, surfaces, 4.5),
      subtle: ensureReadableColor(subtleRgb, surfaces, 3.5),
      accent: rgbToHex(accentRgb),
      accentSoft: rgbToHex(accentSoftRgb),
      accentSoftText,
      onAccent,
      claudeAccent: secAccent,
      secondaryAccent: secAccent,
      success: ensureReadableColor(dark ? '#8bb19b' : '#347451', surfaces, 4.5),
      warning: ensureReadableColor(dark ? '#f59e0b' : '#d97706', surfaces, 4.5),
      danger: ensureReadableColor(dark ? '#e99b9b' : '#b13c3c', surfaces, 4.5),
      shadow: dark ? 'rgba(0,0,0,.38)' : 'rgba(20,35,64,.14)',
    });
  }

  const HOST_DARK = buildPalette({
    id: 'host',
    mode: 'dark',
    surface: '#141922',
    panel: '#1e242e',
    text: '#e7eaf0',
    muted: '#9da8b8',
    border: '#343c4c',
    accent: '#85a8ff',
    claudeAccent: '#e07a5f',
  });

  const HOST_LIGHT = buildPalette({
    id: 'host',
    mode: 'light',
    surface: '#f5f6f8',
    panel: '#ffffff',
    text: '#202631',
    muted: '#596575',
    border: '#ccd3df',
    accent: '#315fc4',
    claudeAccent: '#c65d3b',
  });

  const PANEL_THEMES = Object.freeze({
    host: Object.freeze({
      ...HOST_DARK,
      id: 'host',
      mode: 'auto',
      dark: HOST_DARK,
      light: HOST_LIGHT,
    }),
    'tokyo-night': buildPalette({
      id: 'tokyo-night',
      mode: 'dark',
      surface: '#161822',
      panel: '#212536',
      text: '#d5ddf8',
      accent: '#7aa2f7',
      claudeAccent: '#e0af68',
    }),
    catppuccin: buildPalette({
      id: 'catppuccin',
      mode: 'dark',
      surface: '#1b1b2b',
      panel: '#26263a',
      text: '#dce2f9',
      accent: '#cba6f7',
      claudeAccent: '#fab387',
    }),
    nord: buildPalette({
      id: 'nord',
      mode: 'dark',
      surface: '#222731',
      panel: '#2c3340',
      text: '#eceff4',
      accent: '#88c0d0',
      claudeAccent: '#d08770',
    }),
    'warm-paper': buildPalette({
      id: 'warm-paper',
      mode: 'light',
      surface: '#f5f0e6',
      panel: '#fffcf6',
      text: '#29231c',
      accent: '#b45309',
      claudeAccent: '#9a3412',
    }),
    matcha: buildPalette({
      id: 'matcha',
      mode: 'light',
      surface: '#edf4ee',
      panel: '#f9fcf9',
      text: '#1c2d23',
      accent: '#2b7a4b',
      claudeAccent: '#b45309',
    }),
  });

  function resolveTargetElement(rootEl) {
    if (!rootEl) return null;
    if (rootEl.host && rootEl.host.style) return rootEl.host;
    return rootEl;
  }

  function setOrRemoveVar(style, name, value) {
    if (!style || typeof style.setProperty !== 'function') return;
    if (value !== null && value !== undefined && value !== '') {
      if (typeof style.getPropertyValue !== 'function' || style.getPropertyValue(name) !== String(value)) {
        style.setProperty(name, String(value));
      }
    } else if (typeof style.removeProperty === 'function') {
      style.removeProperty(name);
    }
  }

  function applySegColors(el, themeMode = 'dark') {
    const target = resolveTargetElement(el);
    if (!target || !target.style) return;
    const segList = themeMode === 'light' ? SEG_COLORS_LIGHT : SEG_COLORS_DARK;
    for (let i = 0; i < segList.length; i++) {
      setOrRemoveVar(target.style, `--pulse-seg-${i}`, segList[i]);
      if (SEG_COLOR_KEYS[i]) {
        setOrRemoveVar(target.style, `--pulse-${SEG_COLOR_KEYS[i]}`, segList[i]);
      }
    }
  }

  function applyBarColors(el, prefs = {}, themeMode = 'dark') {
    const target = resolveTargetElement(el);
    if (!target || !target.style) return {};
    const rawColors = prefs && typeof prefs === 'object'
      ? (prefs.barColors && typeof prefs.barColors === 'object' ? prefs.barColors : prefs)
      : {};
    const applied = {};
    for (const key of BAR_COLOR_KEYS) {
      const clean = normalizeHex(rawColors[key]);
      setOrRemoveVar(target.style, `--pulse-bar-${key}`, clean);
      if (clean) applied[key] = clean;
    }
    applySegColors(target, themeMode);
    return applied;
  }

  function sanitizeWallpaperUrl(url) {
    if (typeof url !== 'string') return null;
    const trimmed = url.trim();
    if (!trimmed) return null;
    // Allow relative sidecar path (/api/wallpaper...), safe data:image/*, or blob:. Never allow javascript: or arbitrary remote hosts.
    if (/^\/api\/wallpaper(?:[?#][^\s"')]*)?$/i.test(trimmed)) return trimmed;
    if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(trimmed)) return trimmed;
    if (/^blob:[^\s"')]+$/i.test(trimmed)) return trimmed;
    return null;
  }

  function normalizeWallpaperConfig(wp) {
    if (!wp || typeof wp !== 'object') {
      return { mode: 'none', preset: 'aurora', scrim: 56, blur: 6, cardOpacity: 86 };
    }
    const rawMode = Object.hasOwn(wp, 'mode') ? wp.mode : wp.type;
    const rawPreset = Object.hasOwn(wp, 'preset') ? wp.preset : wp.id;
    const mode = ['none', 'preset', 'custom'].includes(rawMode) ? rawMode : 'none';
    const preset = Object.hasOwn(WALLPAPER_PRESETS, rawPreset) ? rawPreset : 'aurora';
    const clamp = (v, min, max, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : def);
    return {
      mode,
      preset,
      scrim: clamp(wp.scrim, 20, 92, 56),
      blur: clamp(wp.blur, 0, 18, 6),
      cardOpacity: clamp(wp.cardOpacity, 60, 95, 86),
    };
  }

  function applyPanelAppearance(rootEl, { panelTheme = 'host', panelWallpaper = null, hostTheme = 'dark', wallpaperUrl = null, inheritHost = false } = {}) {
    const target = resolveTargetElement(rootEl);
    if (!target || !target.style) return null;

    const themeKey = Object.hasOwn(PANEL_THEMES, panelTheme) ? panelTheme : 'host';
    const hostMode = typeof hostTheme === 'string'
      ? (hostTheme === 'light' ? 'light' : 'dark')
      : (hostTheme && hostTheme.mode === 'light' ? 'light' : 'dark');

    let tokens;
    if (themeKey === 'host') {
      const base = hostMode === 'light' ? HOST_LIGHT : HOST_DARK;
      if (hostTheme && typeof hostTheme === 'object' && hostTheme.primary) {
        const usable = pickReadableAccent(hostTheme.primary, [base.surface, base.panel], base.accent);
        tokens = buildPalette({
          id: 'host',
          mode: hostMode,
          surface: normalizeHex(hostTheme.background || hostTheme.surface) || base.surface,
          panel: normalizeHex(hostTheme.card || hostTheme.panel) || base.panel,
          text: normalizeHex(hostTheme.foreground || hostTheme.text) || base.text,
          accent: usable,
          claudeAccent: base.claudeAccent,
        });
      } else {
        tokens = base;
      }
    } else {
      tokens = PANEL_THEMES[themeKey];
    }

    const effectiveMode = tokens.mode === 'light' ? 'light' : 'dark';
    if (target.dataset) {
      target.dataset.pulseTheme = effectiveMode;
      target.dataset.pulsePanelTheme = themeKey;
      target.dataset.theme = effectiveMode;
    }

    const vars = {
      '--pulse-scheme': effectiveMode,
      '--pulse-page': tokens.surface,
      '--pulse-surface': tokens.surface,
      '--pulse-background': tokens.surface,
      '--pulse-panel': tokens.panel,
      '--pulse-card': tokens.panel,
      '--pulse-card-end': tokens.panel,
      '--pulse-border': tokens.border,
      '--pulse-separator': tokens.separator,
      '--pulse-track': tokens.track,
      '--pulse-hover': tokens.hover,
      '--pulse-control': tokens.control,
      '--pulse-selected': tokens.selected,
      '--pulse-text': tokens.text,
      '--pulse-foreground': tokens.foreground,
      '--pulse-muted': tokens.muted,
      '--pulse-subtle': tokens.subtle,
      '--pulse-accent': tokens.accent,
      '--pulse-accent-soft': tokens.accentSoft,
      '--pulse-accent-soft-text': tokens.accentSoftText,
      '--pulse-on-accent': tokens.onAccent,
      '--pulse-claude-accent': tokens.claudeAccent,
      '--pulse-secondary-accent': tokens.secondaryAccent,
      '--pulse-success': tokens.success,
      '--pulse-warning': tokens.warning,
      '--pulse-danger': tokens.danger,
      '--pulse-shadow': tokens.shadow,
      // CodexEnhancer panel aliases
      '--panel': tokens.panel,
      '--line': tokens.border,
      '--muted': tokens.muted,
      '--accent': tokens.accent,
      '--surface': tokens.control,
    };
    if (inheritHost && themeKey === 'host') {
      const nativeGroups = {
        '--color-token-bg-primary': ['--pulse-page', '--pulse-surface', '--pulse-background'],
        '--color-token-dropdown-background': ['--pulse-panel', '--pulse-card', '--pulse-card-end', '--panel'],
        '--color-token-border-default': ['--pulse-border', '--pulse-separator', '--pulse-track', '--line'],
        '--color-token-interactive-bg-secondary-hover': ['--pulse-hover', '--pulse-control', '--surface'],
        '--color-token-text-primary': ['--pulse-text', '--pulse-foreground'],
        '--color-token-text-secondary': ['--pulse-muted', '--pulse-subtle', '--muted'],
        '--color-text-accent': ['--pulse-accent', '--accent'],
        '--app-color-accent-green': ['--pulse-success'],
        '--app-color-accent-orange': ['--pulse-warning'],
        '--app-color-accent-red': ['--pulse-danger'],
      };
      for (const [native, properties] of Object.entries(nativeGroups)) {
        for (const property of properties) vars[property] = `var(${native}, ${vars[property]})`;
      }
    }
    for (const [prop, val] of Object.entries(vars)) {
      setOrRemoveVar(target.style, prop, val);
    }
    setOrRemoveVar(target.style, '--pulse-font', inheritHost && themeKey === 'host'
      ? 'var(--font-sans, Inter, system-ui, sans-serif)'
      : null);
    applySegColors(target, effectiveMode);

    const wp = normalizeWallpaperConfig(panelWallpaper);
    const safeCustomUrl = wp.mode === 'custom' ? sanitizeWallpaperUrl(wallpaperUrl || '/api/wallpaper') : null;
    const presetObj = wp.mode === 'preset' ? WALLPAPER_PRESETS[wp.preset] : null;
    const wpImageCss = presetObj
      ? presetObj.css
      : (safeCustomUrl ? `url("${safeCustomUrl}")` : null);
    const wallpaperActive = Boolean(wpImageCss);

    if (target.dataset) {
      target.dataset.pulseWallpaper = wallpaperActive ? 'on' : 'off';
    }

    if (wallpaperActive) {
      setOrRemoveVar(target.style, '--pulse-wp-image', wpImageCss);
      setOrRemoveVar(target.style, '--pulse-wp-scrim', `${wp.scrim}%`);
      setOrRemoveVar(target.style, '--pulse-wp-blur', `${wp.blur}px`);
      setOrRemoveVar(target.style, '--pulse-wp-scale', wp.blur > 0 ? '1.06' : '1');
      setOrRemoveVar(target.style, '--pulse-wp-card-alpha', `${wp.cardOpacity}%`);
      setOrRemoveVar(target.style, '--pulse-wp-head-alpha', `${Math.min(96, wp.cardOpacity + 6)}%`);
    } else {
      for (const prop of [
        '--pulse-wp-image',
        '--pulse-wp-scrim',
        '--pulse-wp-blur',
        '--pulse-wp-scale',
        '--pulse-wp-card-alpha',
        '--pulse-wp-head-alpha',
      ]) {
        setOrRemoveVar(target.style, prop, null);
      }
    }

    // Update optional backdrop layer inside standalone document or ShadowRoot.
    const container = rootEl.shadowRoot || (typeof rootEl.querySelector === 'function' ? rootEl : null);
    const wpLayer = container?.querySelector?.('[data-ce-wallpaper-layer], #panel-wp-image') || null;
    if (wpLayer && wpLayer.style) {
      wpLayer.style.backgroundImage = wallpaperActive ? wpImageCss : '';
      if (wpLayer.dataset) {
        if (presetObj?.tiled) wpLayer.dataset.wpTile = 'true';
        else delete wpLayer.dataset.wpTile;
      }
    }

    return {
      theme: effectiveMode,
      panelTheme: themeKey,
      wallpaperActive,
      wallpaper: wp,
      tokens,
    };
  }

  globalThis.__ceTheme = Object.freeze({
    PANEL_THEMES,
    WALLPAPER_PRESETS,
    SEG_COLORS,
    SEG_COLORS_DARK,
    SEG_COLORS_LIGHT,
    SEG_COLOR_KEYS,
    BAR_COLOR_KEYS,
    parseColor,
    relativeLuminance,
    contrastRatio,
    ensureReadableColor,
    pickReadableAccent,
    applyBarColors,
    applySegColors,
    applyPanelAppearance,
  });
})();
