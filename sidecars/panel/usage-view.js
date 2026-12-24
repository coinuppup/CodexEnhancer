// Keep the chart instance (date ranges, selected models, keyboard focus) across polls.
// Bridges 12-locale __ceI18n, ce-dashboard-prefs hooks, and backend estimatedCostUsd/modelCosts
// into createCodexUsageDashboard while preserving the #usage-embed selector contract.
globalThis.codexUsageView = function({
  language,
  locale,
  onScope,
  onTabChange,
  onRefresh,
  themeHost,
  prefs,
  getPrefs,
  onPrefsChange,
  showHeaderTabs = false,
} = {}) {
  const BCP47 = {
    en: 'en-US',
    'zh-CN': 'zh-CN',
    'zh-TW': 'zh-TW',
    ja: 'ja-JP',
    ko: 'ko-KR',
    de: 'de-DE',
    es: 'es-ES',
    fr: 'fr-FR',
    'pt-BR': 'pt-BR',
    ru: 'ru-RU',
    tr: 'tr-TR',
    vi: 'vi-VN',
  };

  function normalizeLocaleCode(code) {
    if (globalThis.__ceI18n?.normalizeLocale) {
      return globalThis.__ceI18n.normalizeLocale(code, 'zh-CN');
    }
    const s = String(code || '').trim().toLowerCase();
    if (!s || s === 'zh' || s === 'zh-cn' || s === 'zh-sg' || s === 'zh-hans') return 'zh-CN';
    if (s === 'tw' || s === 'zh-tw' || s === 'zh-hk' || s === 'zh-mo' || s === 'zh-hant') return 'zh-TW';
    if (s === 'pt-br' || s === 'pt') return 'pt-BR';
    const short = s.split('-')[0];
    return Object.hasOwn(BCP47, short) ? short : 'en';
  }

  function readStoredLocale() {
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
        const stored = localStorage.getItem('ce-locale');
        if (stored) return normalizeLocaleCode(stored);
      }
    } catch {}
    return null;
  }

  function readDashboardPrefs() {
    let base = {};
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
        const raw = localStorage.getItem('ce-dashboard-prefs');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) base = parsed;
        }
      }
    } catch {}
    let dynamic = null;
    if (typeof getPrefs === 'function') {
      try {
        const res = getPrefs();
        if (res && typeof res === 'object' && !Array.isArray(res)) dynamic = res;
      } catch {}
    }
    const explicit = prefs && typeof prefs === 'object' && !Array.isArray(prefs) ? prefs : null;
    return { ...base, ...(explicit || {}), ...(dynamic || {}) };
  }

  let explicitLocale = locale ? normalizeLocaleCode(locale) : null;
  let currentPrefs = readDashboardPrefs();

  const resolvedLanguage = {
    get language() {
      if (explicitLocale) return explicitLocale;
      if (typeof language === 'string' && language) return normalizeLocaleCode(language);
      if (language && typeof language === 'object') {
        const candidate = language.language || language.locale;
        if (candidate) return normalizeLocaleCode(candidate);
      }
      if (typeof globalThis.__ceI18n?.getLocale === 'function') {
        return normalizeLocaleCode(globalThis.__ceI18n.getLocale());
      }
      return readStoredLocale() || 'zh-CN';
    },
    get locale() {
      const code = this.language;
      if (language && typeof language === 'object' && typeof language.locale === 'string' && language.locale) {
        return language.locale;
      }
      return BCP47[code] || code || 'en-US';
    },
    t(key, params) {
      if (language && typeof language === 'object' && typeof language.t === 'function') {
        try {
          const custom = language.t(key, params);
          if (typeof custom === 'string' && custom && custom !== key) return custom;
        } catch {}
      }
      if (key === 'poolOther') return 'Codex';
      if (typeof globalThis.__ceI18n?.t === 'function') {
        try {
          const translated = globalThis.__ceI18n.t(key, params, this.language);
          if (typeof translated === 'string' && translated && translated !== key) return translated;
        } catch {}
      }
      return key;
    },
    formatUsd(amount, decimals) {
      if (typeof globalThis.__ceI18n?.formatUsd === 'function') {
        return globalThis.__ceI18n.formatUsd(amount, decimals);
      }
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) return '—';
      if (amount > 0 && amount < 0.01) return '<$0.01';
      if (amount >= 100) return `$${amount.toFixed(0)}`;
      return `$${amount.toFixed(decimals ?? 2)}`;
    },
    mountLanguagePicker(opts) {
      if (language && typeof language === 'object' && typeof language.mountLanguagePicker === 'function') {
        return language.mountLanguagePicker(opts);
      }
      if (typeof globalThis.__ceI18n?.mountLanguagePicker === 'function' && opts?.button?.parentNode) {
        try {
          return globalThis.__ceI18n.mountLanguagePicker(opts.button.parentNode, {
            locale: this.language,
            onChange: opts.choose,
          });
        } catch {}
      }
      return { update() {}, close() {}, dispose() {} };
    },
  };

  const el = document.createElement('section');
  el.className = 'codex-usage';

  const chart = globalThis.createCodexUsageDashboard({
    root: el,
    language: resolvedLanguage,
    hostLabel: 'Codex',
    embedded: true,
    guideDismissed: true,
    showHeaderTabs: Boolean(showHeaderTabs),
    themeHost: themeHost || document.documentElement,
    showEstimatedCost: currentPrefs.estimatedCost !== false,
    onScope,
    onTabChange,
    onRefresh,
  });

  let lastTab = null;
  let lastData = null;

  function applyPrefs(next) {
    currentPrefs = { ...readDashboardPrefs(), ...(next && typeof next === 'object' ? next : {}) };
    const showCost = currentPrefs.estimatedCost !== false;
    chart.setEstimatedCost?.(showCost);
    if (typeof onPrefsChange === 'function') {
      try { onPrefsChange(currentPrefs); } catch {}
    }
  }

  function enrichData(data, extra) {
    if (!data || typeof data !== 'object') return data;
    const mergedPrefs = readDashboardPrefs();
    currentPrefs = { ...currentPrefs, ...mergedPrefs };
    const estimatedCostUsd = extra?.estimatedCostUsd !== undefined
      ? extra.estimatedCostUsd
      : data.estimatedCostUsd;
    const modelCosts = extra?.modelCosts !== undefined
      ? extra.modelCosts
      : data.modelCosts;
    const usageOverview = extra?.usageOverview !== undefined
      ? extra.usageOverview
      : data.usageOverview;
    const showEstimatedCost = extra?.estimatedCost !== undefined
      ? Boolean(extra.estimatedCost)
      : (data.showEstimatedCost !== undefined ? Boolean(data.showEstimatedCost) : currentPrefs.estimatedCost !== false);
    return {
      ...data,
      ...(estimatedCostUsd !== undefined ? { estimatedCostUsd } : {}),
      ...(modelCosts !== undefined ? { modelCosts } : {}),
      ...(usageOverview !== undefined ? { usageOverview } : {}),
      showEstimatedCost,
    };
  }

  const onPrefsEvent = event => {
    const detail = event?.detail;
    applyPrefs(detail && typeof detail === 'object' ? detail : readDashboardPrefs());
    chart.renderIfVisible?.();
  };

  const onLanguageEvent = event => {
    if (event?.detail && explicitLocale !== null) {
      explicitLocale = normalizeLocaleCode(event.detail);
    }
    chart.renderIfVisible?.();
  };

  const onStorageEvent = event => {
    if (!event?.key || event.key === 'ce-dashboard-prefs') {
      applyPrefs(readDashboardPrefs());
      chart.renderIfVisible?.();
    } else if (event.key === 'ce-locale') {
      if (explicitLocale !== null && event.newValue) {
        explicitLocale = normalizeLocaleCode(event.newValue);
      }
      chart.renderIfVisible?.();
    }
  };

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('ce-prefs-changed', onPrefsEvent);
    window.addEventListener('ce-language', onLanguageEvent);
    window.addEventListener('storage', onStorageEvent);
  }

  return {
    el,
    chart,
    show(parent, data, tab, extra) {
      if (parent && el.parentNode !== parent) {
        parent.append(el);
        const host = themeHost || parent.getRootNode?.()?.host || document.documentElement;
        if (host) chart.setThemeHost?.(host);
      }
      if (extra?.locale) {
        explicitLocale = normalizeLocaleCode(extra.locale);
      }
      lastData = enrichData(data, extra);
      chart.update(lastData);
      if (tab && lastTab !== tab) {
        lastTab = tab;
        chart.setTab(tab);
      }
    },
    setLocale(nextLocale) {
      explicitLocale = nextLocale ? normalizeLocaleCode(nextLocale) : null;
      chart.renderIfVisible?.();
    },
    setPrefs(nextPrefs) {
      applyPrefs(nextPrefs);
      if (lastData) {
        lastData = { ...lastData, showEstimatedCost: currentPrefs.estimatedCost !== false };
        chart.update(lastData);
      }
    },
    refresh() {
      chart.renderIfVisible?.();
    },
    dispose() {
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('ce-prefs-changed', onPrefsEvent);
        window.removeEventListener('ce-language', onLanguageEvent);
        window.removeEventListener('storage', onStorageEvent);
      }
      chart.dispose();
    },
  };
};
