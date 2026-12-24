// Runs both in a ShadowRoot panel (via CDP) and as a standalone HTTP asset.
(() => {
  const PANEL_THEMES = [
    { key: 'host', zh: '跟随宿主', en: 'Follow Host', tw: '跟隨宿主', swatch: '#60a5fa' },
    { key: 'tokyo-night', zh: '东京夜', en: 'Tokyo Night', tw: '東京夜', swatch: '#7aa2f7' },
    { key: 'catppuccin', zh: '摩卡拿铁', en: 'Catppuccin', tw: '摩卡拿鐵', swatch: '#cba6f7' },
    { key: 'nord', zh: '北欧冰蓝', en: 'Nord', tw: '北歐冰藍', swatch: '#88c0d0' },
    { key: 'warm-paper', zh: '暖纸', en: 'Warm Paper', tw: '暖紙', swatch: '#d97706' },
    { key: 'matcha', zh: '抹茶', en: 'Matcha', tw: '抹茶', swatch: '#3d9970' },
  ];
  const WALLPAPER_PRESETS = [
    { key: 'aurora', zh: '极光', en: 'Aurora', tw: '極光' },
    { key: 'dawn', zh: '晨曦', en: 'Dawn', tw: '晨曦' },
    { key: 'nebula', zh: '星云', en: 'Nebula', tw: '星雲' },
    { key: 'paper-grain', zh: '纸纹', en: 'Paper Grain', tw: '紙紋' },
  ];
  const BAR_CARDS = ['speed', 'cache', 'quota', 'context'];
  const BAR_COLOR_KEYS = [
    'speed', 'token', 'quota', 'context', 'cacheHit',
    'cacheHitHigh', 'cacheHitMid', 'cacheHitLow', 'cacheHitCold',
  ];
  const AUTO_EXPAND_KINDS = ['hooks', 'work', 'tools', 'commands', 'thinking'];
  const SCROLL_SECTIONS = [
    'session', 'quota', 'composition', 'usage', 'requests', 'sessions', 'insights', 'settings',
  ];
  const MAX_WALLPAPER_BYTES = 4 * 1024 * 1024;

  const DEFAULT_PREFS = {
    barVisualStyle: 'pill',
    barPlacement: 'inline',
    stripMode: 'full',
    barOrder: ['speed', 'cache', 'quota', 'context'],
    barHidden: [],
    barColors: {},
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
    autoExpandKinds: ['hooks', 'work', 'tools', 'commands'],
    panelLayout: 'tabs',
    panelOpenSections: ['session', 'quota', 'composition', 'usage'],
    panelTheme: 'host',
    panelWallpaper: { mode: 'none', preset: 'aurora', scrim: 56, blur: 6, cardOpacity: 86 },
  };

  const LS = {
    get(key) { try { return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null; } catch { return null; } },
    set(key, val) { try { if (typeof localStorage !== 'undefined') localStorage.setItem(key, String(val)); } catch {} },
  };

  function cloneDefaults() {
    return {
      ...DEFAULT_PREFS,
      barOrder: [...DEFAULT_PREFS.barOrder],
      barHidden: [...DEFAULT_PREFS.barHidden],
      barColors: {},
      autoExpandKinds: [...DEFAULT_PREFS.autoExpandKinds],
      panelOpenSections: [...DEFAULT_PREFS.panelOpenSections],
      panelWallpaper: { ...DEFAULT_PREFS.panelWallpaper },
    };
  }

  function readPrefs() {
    const base = cloneDefaults();
    let dash = {}, legacy = {};
    try { dash = JSON.parse(LS.get('ce-dashboard-prefs') || '{}') || {}; } catch {}
    try { legacy = JSON.parse(LS.get('ce-strip-options') || '{}') || {}; } catch {}
    const merged = { ...base, ...legacy, ...dash };
    merged.barOrder = Array.isArray(merged.barOrder) && merged.barOrder.length
      ? [...new Set([...merged.barOrder.map(x => (x === 'tokens' ? 'cache' : x)).filter(x => BAR_CARDS.includes(x)), ...BAR_CARDS])]
      : [...BAR_CARDS];
    merged.barHidden = Array.isArray(merged.barHidden)
      ? [...new Set(merged.barHidden.map(x => (x === 'tokens' ? 'cache' : x)).filter(x => BAR_CARDS.includes(x)))]
      : [];
    merged.barColors = merged.barColors && typeof merged.barColors === 'object' ? { ...merged.barColors } : {};
    merged.autoExpandKinds = Array.isArray(merged.autoExpandKinds)
      ? [...new Set(merged.autoExpandKinds.filter(k => AUTO_EXPAND_KINDS.includes(k)))]
      : [...DEFAULT_PREFS.autoExpandKinds];
    merged.panelOpenSections = Array.isArray(merged.panelOpenSections)
      ? [...new Set(merged.panelOpenSections.filter(k => SCROLL_SECTIONS.includes(k)))]
      : [...DEFAULT_PREFS.panelOpenSections];
    if (!['tabs', 'scroll'].includes(merged.panelLayout)) {
      const alt = LS.get('ce-panel-layout');
      merged.panelLayout = alt === 'scroll' ? 'scroll' : 'tabs';
    }
    if (!PANEL_THEMES.some(x => x.key === merged.panelTheme)) {
      const alt = LS.get('ce-panel-theme');
      merged.panelTheme = PANEL_THEMES.some(x => x.key === alt) ? alt : 'host';
    }
    let wp = merged.panelWallpaper;
    if (!wp || typeof wp !== 'object') {
      try { wp = JSON.parse(LS.get('ce-panel-wallpaper') || 'null'); } catch {}
    }
    merged.panelWallpaper = {
      mode: ['none', 'preset', 'custom'].includes(wp?.mode) ? wp.mode : 'none',
      preset: WALLPAPER_PRESETS.some(x => x.key === wp?.preset) ? wp.preset : 'aurora',
      scrim: Number.isFinite(Number(wp?.scrim)) ? Math.min(95, Math.max(0, Math.round(Number(wp.scrim)))) : 56,
      blur: Number.isFinite(Number(wp?.blur)) ? Math.min(30, Math.max(0, Math.round(Number(wp.blur)))) : 6,
      cardOpacity: Number.isFinite(Number(wp?.cardOpacity)) ? Math.min(100, Math.max(30, Math.round(Number(wp.cardOpacity)))) : 86,
    };
    const qBar = LS.get('ce-quota-bar-mode');
    if (!dash.quotaBarMode && ['remaining', 'used'].includes(qBar)) merged.quotaBarMode = qBar;
    const qReset = LS.get('ce-quota-reset-mode');
    if (!dash.quotaResetMode && ['countdown', 'exact'].includes(qReset)) merged.quotaResetMode = qReset;
    const qTz = LS.get('ce-quota-reset-tz');
    if (!dash.quotaResetTz && ['auto', 'china'].includes(qTz)) merged.quotaResetTz = qTz;
    return merged;
  }

  function writePrefs(nextPrefs) {
    LS.set('ce-dashboard-prefs', JSON.stringify(nextPrefs));
    LS.set('ce-panel-layout', nextPrefs.panelLayout);
    LS.set('ce-panel-theme', nextPrefs.panelTheme);
    LS.set('ce-panel-wallpaper', JSON.stringify(nextPrefs.panelWallpaper));
    LS.set('ce-quota-bar-mode', nextPrefs.quotaBarMode);
    LS.set('ce-quota-reset-mode', nextPrefs.quotaResetMode);
    LS.set('ce-quota-reset-tz', nextPrefs.quotaResetTz);
    let existingLegacy = {};
    try { existingLegacy = JSON.parse(LS.get('ce-strip-options') || '{}') || {}; } catch {}
    const legacy = {
      ...existingLegacy,
      barVisualStyle: nextPrefs.barVisualStyle,
      barPlacement: nextPrefs.barPlacement,
      stripMode: nextPrefs.stripMode,
      barOrder: nextPrefs.barOrder,
      barHidden: nextPrefs.barHidden,
      barColors: nextPrefs.barColors,
      cacheChipMode: nextPrefs.cacheChipMode,
      cacheHitTone: nextPrefs.cacheHitTone,
      cacheHitTiers: nextPrefs.cacheHitTiers,
      contextChipMode: nextPrefs.contextChipMode,
      estimatedCost: nextPrefs.estimatedCost,
      speedStyle: nextPrefs.speedStyle,
      turnFooter: nextPrefs.turnFooter,
      quotaMount: nextPrefs.quotaMount,
      quotaDisplay: nextPrefs.quotaDisplay,
      quotaFetch: nextPrefs.quotaFetch,
      quotaForecast: nextPrefs.quotaForecast,
      quotaBarMode: nextPrefs.quotaBarMode,
      quotaResetMode: nextPrefs.quotaResetMode,
      quotaResetTz: nextPrefs.quotaResetTz,
      liveSessions: nextPrefs.liveSessions,
      autoExpandBlocks: nextPrefs.autoExpandBlocks,
      autoExpandKinds: nextPrefs.autoExpandKinds,
    };
    LS.set('ce-strip-options', JSON.stringify(legacy));
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
      try { window.dispatchEvent(new CustomEvent('ce-prefs-changed', { detail: nextPrefs })); } catch {}
      try { window.dispatchEvent(new CustomEvent('ce-dashboard-prefs', { detail: nextPrefs })); } catch {}
      try { window.dispatchEvent(new CustomEvent('ce-strip-options', { detail: legacy })); } catch {}
    }
    return nextPrefs;
  }

  function esc(x) {
    return String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function num(x) { return Number(x || 0).toLocaleString(); }
  function shortNum(x) {
    const n = Number(x || 0);
    if (!Number.isFinite(n)) return '0';
    const abs = Math.abs(n);
    if (abs >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (abs >= 1e3) return (n / 1e3).toFixed(1) + 'K';
    return String(Math.round(n));
  }
  function fmt(x, d = 1) { return x == null || !Number.isFinite(Number(x)) ? '—' : Number(x).toFixed(d); }
  function fmtUsd(amount, decimals = 2) {
    if (amount == null || !Number.isFinite(Number(amount))) return '—';
    const v = Number(amount);
    if (globalThis.__ceI18n?.formatUsd) {
      try { return globalThis.__ceI18n.formatUsd(v, decimals); } catch {}
    }
    return '$' + v.toFixed(decimals);
  }
  function fmtTime(iso, withDate = false) {
    if (!iso) return '—';
    const ms = typeof iso === 'number' ? iso : Date.parse(iso);
    if (!Number.isFinite(ms)) return String(iso);
    const d = new Date(ms);
    const pad = n => String(n).padStart(2, '0');
    const hms = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    return withDate ? `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hms}` : hms;
  }
  function providerIconSvg(model) {
    const m = String(model || '').toLowerCase();
    if (/claude|anthropic/.test(m)) {
      return '<svg class="provider-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M9.6 2.2h-1.8l-4 11.6h1.9l.8-2.5h4.1l.8 2.5h1.9L9.6 2.2zm-2.5 7.4L8.6 4.8l1.5 4.8H7.1z"/></svg>';
    }
    if (/gemini|google/.test(m)) {
      return '<svg class="provider-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 1.5c.8 3.6 2.9 5.7 6.5 6.5-3.6.8-5.7 2.9-6.5 6.5-.8-3.6-2.9-5.7-6.5-6.5 3.6-.8 5.7-2.9 6.5-6.5z"/></svg>';
    }
    if (/gpt|o1|o3|o4|codex|openai/.test(m)) {
      return '<svg class="provider-icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/></svg>';
    }
    return '<svg class="provider-icon" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
  }
  function hamiltonApportion(items, totalCells = 100) {
    const list = (items || []).filter(x => Number(x.tokens || x.percent || 0) > 0);
    const total = list.reduce((a, x) => a + Number(x.tokens || x.percent || 0), 0);
    if (!list.length || total <= 0) return [];
    const exact = list.map((x, idx) => {
      const quota = (Number(x.tokens || x.percent || 0) / total) * totalCells;
      return { item: x, idx, floor: Math.floor(quota), rem: quota - Math.floor(quota) };
    });
    let used = exact.reduce((a, x) => a + x.floor, 0);
    const remOrder = [...exact].sort((a, b) => b.rem - a.rem || a.idx - b.idx);
    for (let i = 0; used < totalCells && i < remOrder.length; i++, used++) remOrder[i].floor++;
    const cells = [];
    for (const row of exact) {
      for (let i = 0; i < row.floor; i++) cells.push(row.item);
    }
    return cells.slice(0, totalCells);
  }
  async function copyToClipboard(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try { await navigator.clipboard.writeText(text); return true; } catch {}
    }
    if (typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand?.('copy');
        ta.remove();
        return Boolean(ok);
      } catch {}
    }
    return false;
  }

  globalThis.__cePanelHelpers = {
    DEFAULT_PREFS,
    PANEL_THEMES,
    WALLPAPER_PRESETS,
    BAR_CARDS,
    BAR_COLOR_KEYS,
    AUTO_EXPAND_KINDS,
    SCROLL_SECTIONS,
    readPrefs,
    writePrefs,
    hamiltonApportion,
    providerIconSvg,
  };

  globalThis.__cePanelBoot = function boot(root, transport) {
    const embedded = !!transport;
    root = root || (typeof document !== 'undefined' ? document.getElementById('app') : null);
    if (!root) return () => {};
    const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
    const inside = typeof window !== 'undefined' && params.get('embedded') === '1' && window.parent !== window;

    const api = transport || {
      async call(method, args = {}) {
        if (method === 'snapshot') {
          const r = await fetch('/api/snapshot?session=' + encodeURIComponent(args.session ?? selected ?? ''));
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }
        if (method === 'session') {
          const r = await fetch('/api/session?id=' + encodeURIComponent(args.id || ''));
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }
        if (method === 'requestLogs') {
          const qs = new URLSearchParams();
          if (args.scope) qs.set('scope', args.scope);
          if (args.sessionId) qs.set('sessionId', args.sessionId);
          if (args.model) qs.set('model', args.model);
          if (args.role) qs.set('role', args.role);
          if (args.page) qs.set('page', String(args.page));
          if (args.pageSize) qs.set('pageSize', String(args.pageSize));
          const r = await fetch('/api/request-logs?' + qs.toString());
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }
        if (method === 'liveSessions') {
          const r = await fetch('/api/live-sessions');
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }
        if (method === 'pricing') {
          const r = await fetch('/api/pricing');
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }
        if (method === 'wallpaperGet') {
          const r = await fetch('/api/wallpaper?meta=1');
          if (!r.ok) return null;
          const body = await r.json().catch(() => null);
          return body?.exists ? { ok: true, ...body, url: body.url || ('/api/wallpaper?v=' + (body.rev || Date.now())) } : null;
        }
        if (method === 'wallpaperSave') {
          const r = await fetch('/api/wallpaper', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dataUrl: args.dataUrl }),
          });
          const body = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(body.error || 'HTTP ' + r.status);
          return body;
        }
        if (method === 'wallpaperDelete') {
          const r = await fetch('/api/wallpaper', { method: 'DELETE' });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json().catch(() => ({ ok: true }));
        }
        throw new Error('Unsupported method: ' + method);
      },
    };

    const normalizeShort = code => {
      if (globalThis.__ceI18n?.shortLocale) return globalThis.__ceI18n.shortLocale(code);
      if (code === 'zh-TW' || code === 'tw') return 'tw';
      if (code === 'zh-CN' || code === 'zh') return 'zh';
      return code === 'en' ? 'en' : 'en';
    };
    const normalizeFull = code => {
      if (globalThis.__ceI18n?.normalizeLocale) return globalThis.__ceI18n.normalizeLocale(code, 'zh-CN');
      if (code === 'tw' || code === 'zh-TW') return 'zh-TW';
      if (code === 'zh' || code === 'zh-CN') return 'zh-CN';
      return code || 'en';
    };

    let rawLocale = LS.get('ce-locale') || (globalThis.__ceI18n?.getLocale?.() || 'zh');
    if (inside && params.get('locale')) rawLocale = params.get('locale');
    let locale = normalizeShort(rawLocale);
    let fullLocaleCode = normalizeFull(rawLocale);

    let prefs = readPrefs();
    let view = transport?.initialView || 'Session';
    let selected = transport?.currentId?.() || params.get('session') || null;
    let snapshot = null;
    let session = null;
    let mode = 'Total';
    let compMode = 'pie';
    let compUnit = 'both';
    let compTop5 = false;
    let compCopied = false;
    let cidCopied = false;
    let filter = 'All';
    let auditTab = 'Steps';
    let heat = 'Tokens';
    let query = '';
    let period = 'Daily';
    let disposed = false;
    let busy = false;
    let quotaAccount = null;
    let lastRoute = null;
    let stickyNotice = '';
    let quotaState = 'idle';
    let quotaGeneration = 0;
    let detailTab = 'speed';
    let scope = 'local';
    let usageChart = null;
    let pageLimit = 50;
    let appearanceOpen = false;
    let appearanceErr = '';
    let customWallpaperUrl = null;
    let hasCustomWallpaper = false;
    let headerLangDispose = null;
    let settingsLangDispose = null;

    // Requests tab state
    let reqScope = 'all';
    let reqModel = '';
    let reqRole = 'all';
    let reqPage = 1;
    let reqPageSize = 25;
    let reqData = null;
    let reqLoading = false;
    let reqRevision = 0;
    let reqError = '';
    let reqSelectedId = null;

    // Sessions tab state
    let sessStatus = 'all';
    let sessSort = 'recent';
    let sessQuery = '';

    root.classList.add(embedded ? 'embedded-dashboard' : 'standalone-dashboard');

    const ui = (zh, en, tw = zh) => (locale === 'en' ? en : locale === 'tw' ? tw : zh);
    const tx = (i18nKey, zh, en, tw = zh) => {
      if (globalThis.__ceI18n?.t) {
        try {
          const hit = globalThis.__ceI18n.t(i18nKey, {}, fullLocaleCode);
          if (hit && hit !== i18nKey) return hit;
        } catch {}
      }
      return ui(zh, en, tw);
    };
    const label = key => ({
      'Daily/Weekly': ui('每日 / 每周', 'Daily / Weekly', '每日 / 每週'),
      'By model': ui('按模型', 'By model', '按模型'),
      Session: ui('当前会话', 'Session', '目前對話'),
      Requests: ui('请求记录', 'Requests', '請求紀錄'),
      Sessions: ui('会话列表', 'Sessions', '工作階段'),
      Insights: ui('全局洞察', 'Insights', '全域洞察'),
      Settings: ui('设置', 'Settings', '設定'),
      Files: ui('文件', 'Files', '檔案'),
      Commands: ui('命令', 'Commands', '指令'),
      Steps: ui('步骤', 'Steps', '步驟'),
      All: ui('全部', 'All', '全部'),
      Spikes: ui('异常飙升', 'Spikes', '異常飆升'),
      Thinking: ui('推理', 'Thinking', '推理'),
      Tools: ui('工具', 'Tools', '工具'),
      Answer: ui('回答', 'Answer', '回答'),
      User: ui('用户', 'User', '使用者'),
      Total: ui('总量', 'Total', '總量'),
      Delta: ui('增量', 'Delta', '增量'),
      Rules: ui('规则', 'Rules', '規則'),
      Other: ui('其他', 'Other', '其他'),
      Unattributed: ui('未归因', 'Unattributed', '未歸因'),
      'Tool results': ui('工具结果', 'Tool results', '工具結果'),
      'Tool calls': ui('工具调用', 'Tool calls', '工具呼叫'),
      'Tool schemas': ui('工具定义', 'Tool definitions', '工具定義'),
    })[key] || key;

    const chartLanguage = {
      get language() { return fullLocaleCode; },
      t(key, params) {
        return ({
          language: ui('语言', 'Language', '語言'),
          usageScopeLocal: ui('本机', 'Local', '本機'),
          usageScopeAccount: ui('当前会话账号', 'Session account', '目前帳號'),
          poolOther: 'Codex',
        })[key] || (globalThis.__ceI18n?.t?.(key, params || {}, fullLocaleCode) || key);
      },
    };

    const dict = {
      en: {
        title: 'Context Observatory', context: 'Context', used: 'used', rounds: 'turns', steps: 'steps',
        compact: 'Compact', compression: 'compactions', composition: 'Context composition',
        estimated: 'Estimated allocation, normalized to official input tokens. Installed configuration is not proof of loaded context.',
        cache: 'Average cache hit rate', trend: 'Context trend', requests: 'requests', tokens: 'Token · Cache',
        quota: 'Quota', speed: 'Speed', latest: 'Conversation', average: 'Session average',
        read: 'Cache read', miss: 'Uncached input', output: 'Output', reasoning: 'Reasoning output (included)',
        reset: 'Resets', empty: 'No local session data yet', search: 'Search sessions', settings: 'Settings',
        position: 'Position', refresh: 'Refresh quota', list: 'List', bar: 'Bars', today: 'Today',
        month: 'This month', notice: 'Turn speed includes tool and wait time.', unknown: 'Unknown',
        configuration: 'Installed configuration (not loaded context)',
        metadata: 'Only database metadata is available for this thread. Request-level usage is unknown.',
        coverage: 'Coverage', indexed: 'with logs', metadataOnly: 'metadata only', countdown: 'Time to reset',
        expired: 'Awaiting updated quota', reader: 'PDF / Office', connection: 'Desktop connection',
        last7: 'Last 7 days', activity: 'Activity', cacheWrite: 'Cache write', turnSteps: 'Turns / Steps',
        allThreads: 'Threads', model: 'Model', tokensLabel: 'Tokens',
        settingsText: 'Read-only local data · Asia/Shanghai · refresh every 5s',
        reconnect: 'Check connection', offline: 'Desktop not connected',
        help: 'To show the inline dashboard, quit ChatGPT normally, then open CodexEnhancer (Debug).app. Local stats and the reader are ready here.',
        active: 'Desktop connected', close: 'Close', sessions: 'Choose conversation',
        drop: 'Drop a PDF or Office file anywhere to read', compositionShort: 'Estimated from visible log content',
      },
      zh: {
        title: '上下文观测台', context: '上下文', used: '已用', rounds: '轮', steps: '步',
        compact: '压缩', compression: '次压缩', composition: '上下文构成',
        estimated: '估算分配，按官方输入 Token 归一化。已安装配置不等于实际加载上下文。',
        cache: '平均缓存命中率', trend: '上下文趋势', requests: '次请求', tokens: 'Token · 缓存',
        quota: '配额', speed: '输出速度', latest: '当前查看', average: '会话均速',
        read: '缓存读取', miss: '未命中输入', output: '输出', reasoning: '推理输出（已包含）',
        reset: '重置', empty: '暂无本地会话数据', search: '搜索会话', settings: '设置',
        position: '位置', refresh: '刷新配额', list: '清单', bar: '条形', today: '今日',
        month: '本月', notice: '回合速度包含工具与等待时间。', unknown: '未知',
        configuration: '已安装配置（不等于已加载上下文）',
        metadata: '此线程只有数据库元数据，缺少可关联的本地日志；请求级用量未知。',
        coverage: '数据覆盖', indexed: '有日志', metadataOnly: '仅元数据', countdown: '重置倒计时',
        expired: '等待更新配额', reader: 'PDF / Office 阅读', connection: '桌面连接',
        last7: '最近 7 天', activity: '活跃日历', cacheWrite: '缓存写入', turnSteps: '轮次 / 步数',
        allThreads: '全部线程', model: '模型', tokensLabel: 'Token',
        settingsText: '只读本地数据 · 上海时区 · 每 5 秒刷新',
        reconnect: '检查连接', offline: '聊天内增强尚未连接',
        help: '要在聊天内显示看板，请正常退出 ChatGPT，再通过 CodexEnhancer (Debug).app 打开。这里的本地统计和阅读器可直接使用。',
        active: '聊天内增强已连接', close: '收起', sessions: '选择对话',
        drop: '将 PDF 或 Office 文件拖到页面即可阅读', compositionShort: '根据可见日志内容估算',
      },
      tw: {
        title: '上下文觀測台', context: '上下文', used: '已用', rounds: '輪', steps: '步',
        compact: '壓縮', compression: '次壓縮', composition: '上下文構成',
        estimated: '估算分配，按官方輸入 Token 歸一化。已安裝設定不等於實際載入上下文。',
        cache: '平均快取命中率', trend: '上下文趨勢', requests: '次請求', tokens: 'Token · 快取',
        quota: '配額', speed: '輸出速度', latest: '目前檢視', average: '工作階段均速',
        read: '快取讀取', miss: '未命中輸入', output: '輸出', reasoning: '推理輸出（已包含）',
        reset: '重設', empty: '暫無本機工作階段資料', search: '搜尋工作階段', settings: '設定',
        position: '位置', refresh: '重新整理配額', list: '清單', bar: '長條', today: '今日',
        month: '本月', notice: '回合速度包含工具與等待時間。', unknown: '未知',
        configuration: '已安裝設定（不等於已載入上下文）',
        metadata: '此工作階段只有資料庫中繼資料，缺少可關聯的本機日誌；請求級用量未知。',
        coverage: '資料涵蓋', indexed: '有日誌', metadataOnly: '僅中繼資料', countdown: '重設倒數',
        expired: '等待更新配額', reader: 'PDF / Office 閱讀', connection: '桌面連線',
        last7: '最近 7 天', activity: '活躍日曆', cacheWrite: '快取寫入', turnSteps: '輪次 / 步數',
        allThreads: '全部工作階段', model: '模型', tokensLabel: 'Token',
        settingsText: '唯讀本機資料 · 上海時區 · 每 5 秒更新',
        reconnect: '檢查連線', offline: '聊天內增強尚未連線',
        help: '要在聊天內顯示看板，請正常退出 ChatGPT，再透過 CodexEnhancer (Debug).app 開啟。這裡的本機統計和閱讀器可直接使用。',
        active: '聊天內增強已連線', close: '收起', sessions: '選擇對話',
        drop: '將 PDF 或 Office 檔案拖到頁面即可閱讀', compositionShort: '根據可見日誌內容估算',
      },
    };
    const t = k => dict[locale]?.[k] || dict.en[k] || k;
    const button = (text, action, active = false, cls = '') =>
      `<button type="button"${cls ? ` class="${cls}"` : ''} data-action="${action}" aria-pressed="${active}">${text}</button>`;
    const metric = (a, b) => `<div class="metric"><span>${a}</span><strong>${b}</strong></div>`;

    function applyAppearance(wallpaperUrlOverride) {
      if (wallpaperUrlOverride !== undefined) customWallpaperUrl = wallpaperUrlOverride;
      const wpUrl = prefs.panelWallpaper.mode === 'custom' ? customWallpaperUrl : null;
      if (transport?.applyAppearance) {
        transport.applyAppearance(wpUrl);
        return;
      }
      if (globalThis.__ceTheme?.applyPanelAppearance && typeof document !== 'undefined') {
        const hostTheme = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)')?.matches ? 'light' : 'dark';
        globalThis.__ceTheme.applyPanelAppearance(document.documentElement, {
          panelTheme: prefs.panelTheme,
          panelWallpaper: prefs.panelWallpaper,
          hostTheme,
          wallpaperUrl: wpUrl,
        });
      }
    }

    function updatePrefs(patch, { rerender = true } = {}) {
      const next = {
        ...prefs,
        ...patch,
        panelWallpaper: patch.panelWallpaper ? { ...prefs.panelWallpaper, ...patch.panelWallpaper } : prefs.panelWallpaper,
        barColors: patch.barColors ? { ...patch.barColors } : prefs.barColors,
      };
      prefs = writePrefs(next);
      if (patch.panelTheme !== undefined || patch.panelWallpaper !== undefined) applyAppearance();
      if (rerender) render();
    }

    function chart(values, chartLabel) {
      if (!values.length) return `<p class="muted">${t('empty')}</p>`;
      const min = Math.min(0, ...values), max = Math.max(1, ...values);
      const pts = values.map((v, i) => `${(i * 600 / Math.max(1, values.length - 1)).toFixed(1)},${(88 - (v - min) / (max - min) * 80).toFixed(1)}`).join(' ');
      return `<svg class="chart" viewBox="0 0 600 96" preserveAspectRatio="none" role="img" aria-label="${esc(chartLabel)}"><title>${esc(chartLabel)}: ${values.length} samples, ${fmt(min)}–${fmt(max)}</title><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
    }

    function usageOverviewHtml() {
      if (!snapshot) return '';
      const ov = snapshot.usageOverview || snapshot.usage?.usageOverview || null;
      const u = snapshot.usage || {};
      const cells = [
        { key: 'today', label: ui('今日', 'Today', '今日'), data: ov?.today || { totalTokens: u.todayTokens ?? 0, requests: 0, estimatedCostUsd: null } },
        { key: 'week', label: ui('本周', 'This week', '本週'), data: ov?.week || { totalTokens: u.weekTokens ?? 0, requests: 0, estimatedCostUsd: null } },
        { key: 'month', label: ui('本月', 'This month', '本月'), data: ov?.month || { totalTokens: u.monthTokens ?? 0, requests: 0, estimatedCostUsd: null } },
        { key: 'allTime', label: ui('累计', 'All time', '累計'), data: ov?.allTime || { totalTokens: u.totalTokens ?? 0, requests: u.requests ?? 0, estimatedCostUsd: u.estimatedCostUsd ?? null } },
      ];
      return `<section id="session-usage-overview" class="session-usage-overview" aria-label="${esc(ui('用量总览', 'Usage overview', '用量總覽'))}">
        <div class="usage-overview-head">
          <span class="usage-overview-title">${ui('全局用量总览', 'Usage overview', '全域用量總覽')}</span>
          <div class="usage-overview-links">
            <button type="button" class="usage-overview-link" data-action="view:Daily/Weekly">${label('Daily/Weekly')}</button>
            <button type="button" class="usage-overview-link" data-action="view:By model">${label('By model')}</button>
          </div>
        </div>
        <div class="usage-overview-grid">${cells.map(c => {
          const toks = Number(c.data?.totalTokens || 0);
          const costHtml = prefs.estimatedCost !== false && c.data?.estimatedCostUsd != null
            ? `<span class="usage-overview-cost">${esc(fmtUsd(c.data.estimatedCostUsd, 2))}</span>`
            : '';
          return `<div class="usage-overview-cell" data-overview-period="${c.key}">
            <span class="usage-overview-label">${esc(c.label)}</span>
            <div class="usage-overview-val"><strong title="${num(toks)} tokens">${esc(shortNum(toks))}</strong>${costHtml}</div>
          </div>`;
        }).join('')}</div>
      </section>`;
    }

    function formatCompValue(tokens, pct) {
      if (compUnit === 'percent') return `${fmt(pct)}%`;
      if (compUnit === 'tokens') return shortNum(tokens);
      return `${fmt(pct)}% · ${shortNum(tokens)}`;
    }

    function buildContextReport(s) {
      const pct = s.window ? fmt(s.last.input_tokens / s.window * 100) + '%' : '—';
      const lines = [
        `/context — ${s.title || s.id}`,
        `Session ID: ${s.id}`,
        `Model: ${s.sampledModel || s.model || 'unknown'}`,
        `Context: ${num(s.last.input_tokens)} / ${s.window ? num(s.window) : '—'} tokens (${pct})`,
        `Turns: ${s.turns} · Steps: ${s.steps} · Compactions: ${s.compactions} · Cache Hit: ${fmt(s.hitRate)}%`,
        '',
        'Composition:',
        ...(s.composition || []).map(g => `- ${label(g.name)}: ${num(g.tokens)} tokens (${fmt(g.percent)}%)`),
      ];
      return lines.join('\n');
    }

    function compositionBoardHtml(s) {
      const cats = (s.composition || []).map((g, i) => ({
        ...g,
        segKey: String(g.key || g.name || `seg-${i}`),
        colorVar: `var(--pulse-seg-${i % 12})`,
        labelText: label(g.name),
      }));
      const totalTokens = cats.reduce((a, g) => a + Number(g.tokens || 0), 0);
      const usedPct = s.window ? (s.last.input_tokens / s.window * 100) : 100;

      const legendHtml = `<div class="comp-legend">${cats.map(g => `
        <div class="comp-legend-row" data-seg-key="${esc(g.segKey)}">
          <span class="comp-legend-left"><span class="comp-swatch" style="background:${g.colorVar}"></span><span class="comp-legend-name">${esc(g.labelText)}</span></span>
          <span class="comp-legend-val">${esc(formatCompValue(g.tokens, g.percent))}</span>
        </div>`).join('')}</div>`;

      let bodyHtml = '';
      if (!cats.length || totalTokens <= 0) {
        bodyHtml = `<p class="muted">${t('empty')}</p>`;
      } else if (compMode === 'pie') {
        const r = 52, circ = 2 * Math.PI * r;
        let offset = 0;
        const arcs = cats.map(g => {
          const frac = Math.max(0, Number(g.tokens || 0) / totalTokens);
          const len = frac * circ;
          const seg = `<circle class="comp-donut-seg" data-seg-key="${esc(g.segKey)}" cx="70" cy="70" r="${r}" fill="none" stroke="${g.colorVar}" stroke-width="16" stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 70 70)"><title>${esc(g.labelText)}: ${num(g.tokens)} (${fmt(g.percent)}%)</title></circle>`;
          offset += len;
          return seg;
        }).join('');
        bodyHtml = `<div class="comp-pie-wrap">
          <div class="comp-donut-box">
            <svg class="comp-donut-svg" viewBox="0 0 140 140" role="img" aria-label="${esc(t('composition'))}">
              <circle cx="70" cy="70" r="${r}" fill="none" stroke="var(--pulse-track)" stroke-width="16"/>
              ${arcs}
            </svg>
            <div class="comp-donut-center" data-default-pct="${esc(fmt(usedPct) + '%')}" data-default-sub="${esc(shortNum(s.last.input_tokens))}">
              <strong>${fmt(usedPct)}%</strong>
              <span>${shortNum(s.last.input_tokens)}</span>
            </div>
          </div>
          ${legendHtml}
        </div>`;
      } else if (compMode === 'bar') {
        bodyHtml = `<div class="comp-stacked-bar" role="img" aria-label="${esc(t('composition'))}">${cats.map(g =>
          `<div class="comp-stacked-seg" data-seg-key="${esc(g.segKey)}" style="width:${Math.max(0, Number(g.percent || 0)).toFixed(2)}%;background:${g.colorVar}" title="${esc(g.labelText)}: ${esc(formatCompValue(g.tokens, g.percent))}"></div>`
        ).join('')}</div>
        <div class="comp-bar-rows">${cats.map(g => `
          <div class="comp-bar-row" data-seg-key="${esc(g.segKey)}">
            <div class="comp-bar-row-head"><span><span class="comp-swatch" style="background:${g.colorVar};display:inline-block;margin-right:6px;vertical-align:middle"></span>${esc(g.labelText)}</span><span>${esc(formatCompValue(g.tokens, g.percent))}</span></div>
            <div class="comp-bar-track"><div class="comp-bar-fill" style="width:${Math.min(100, Math.max(0, Number(g.percent || 0))).toFixed(2)}%;background:${g.colorVar}"></div></div>
          </div>`).join('')}</div>`;
      } else if (compMode === 'map') {
        const rawMatrix = Array.isArray(s.composition?.dotMatrix) ? s.composition.dotMatrix
          : (Array.isArray(s.compositionDotMatrix) ? s.compositionDotMatrix : null);
        let cells;
        if (rawMatrix && rawMatrix.length) {
          const byKey = new Map(cats.map(c => [c.segKey, c]));
          const byName = new Map(cats.map(c => [c.name, c]));
          cells = rawMatrix.slice(0, 100).map((entry, idx) => {
            const key = typeof entry === 'string' ? entry : (entry?.key || entry?.name || '');
            return byKey.get(key) || byName.get(key) || cats[idx % cats.length];
          });
        } else {
          cells = hamiltonApportion(cats, 100);
        }
        while (cells.length < 100 && cats.length) cells.push(cats[cats.length - 1]);
        bodyHtml = `<div class="comp-map-wrap">
          <div class="comp-dot-matrix" role="img" aria-label="100-cell context map">${cells.slice(0, 100).map((c, idx) =>
            `<span class="comp-dot-cell" data-seg-key="${esc(c.segKey)}" style="background:${c.colorVar}" title="#${idx + 1} · ${esc(c.labelText)} (${fmt(c.percent)}%)"></span>`
          ).join('')}</div>
          ${legendHtml}
        </div>`;
      } else {
        bodyHtml = cats.map(g => `<details class="comp-list-item" data-seg-key="${esc(g.segKey)}"><summary><span class="comp-swatch" style="background:${g.colorVar};display:inline-block;margin-right:6px;vertical-align:middle"></span>${esc(g.labelText)} · ${esc(formatCompValue(g.tokens, g.percent))}</summary>${g.children?.length ? `<div class="tree">${g.children.map(x => `<div>${esc(x.path)} · ≈${num(x.estimate)}</div>`).join('')}</div>` : `<p class="muted">${t('estimated')}</p>`}</details>`).join('');
      }

      let top5Html = '';
      if (compTop5) {
        const topItems = [...(s.audit || [])]
          .sort((a, b) => (Number(b.estimate) || 0) - (Number(a.estimate) || 0))
          .slice(0, 5);
        top5Html = `<div class="comp-top-items">
          <strong>${ui('体积 Top 5 明细', 'Top 5 largest items', '體積 Top 5 明細')}</strong>
          ${topItems.length ? topItems.map(item => `<div class="comp-top-row"><span>${esc(item.name || item.category || 'item')}</span><strong>≈${esc(shortNum(item.estimate))}</strong></div>`).join('') : `<p class="muted">${t('empty')}</p>`}
        </div>`;
      }

      return `<div class="comp-board" data-comp-mode="${compMode}">
        <div class="comp-head">
          <h3>${t('composition')}</h3>
          <div class="comp-controls">
            <div class="seg-group" role="group" aria-label="View mode">
              ${[['pie', ui('饼图', 'Pie', '圓餅')], ['bar', ui('条形', 'Bar', '長條')], ['list', ui('清单', 'List', '清單')], ['map', ui('矩阵', 'Map', '矩陣')]].map(([k, lbl]) =>
                `<button type="button" class="seg-btn" data-action="comp-mode:${k}" aria-pressed="${compMode === k}">${lbl}</button>`
              ).join('')}
            </div>
            <div class="seg-group" role="group" aria-label="Unit">
              ${[['percent', '%'], ['tokens', 'Tok'], ['both', ui('全部', 'Both', '全部')]].map(([k, lbl]) =>
                `<button type="button" class="seg-btn" data-action="comp-unit:${k}" aria-pressed="${compUnit === k}">${lbl}</button>`
              ).join('')}
            </div>
            <button type="button" class="seg-btn" data-action="comp-top5" aria-pressed="${compTop5}">Top 5</button>
            <button type="button" class="comp-copy-btn" data-action="comp-copy" data-copied="${compCopied}">${compCopied ? ui('已复制', 'Copied', '已複製') : 'Copy /context'}</button>
          </div>
        </div>
        <p class="muted estimate-note" title="${t('estimated')}">≈ ${t('compositionShort')}</p>
        ${bodyHtml}
        ${top5Html}
      </div>`;
    }

    function trendChartHtml(s) {
      const trend = Array.isArray(s.trend) ? s.trend : [];
      if (!trend.length) return `<p class="muted">${t('empty')}</p>`;
      const vals = trend.map(x => Number(mode === 'Total' ? x.input : x.delta) || 0);
      const showRef = mode === 'Total' && (Math.max(...vals, 0) >= 40000 || (s.window && s.window >= 200000));
      const min = Math.min(0, ...vals);
      const max = Math.max(1, ...vals, showRef ? 200000 : 0);
      const padL = 10, padR = 10, padT = 22, padB = 14, W = 600, H = 132;
      const plotW = W - padL - padR, plotH = H - padT - padB;
      const xOf = i => padL + (trend.length > 1 ? (i * plotW / (trend.length - 1)) : plotW / 2);
      const yOf = v => padT + plotH - ((v - min) / (max - min)) * plotH;

      const poly = vals.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
      let refSvg = '';
      if (showRef) {
        const refY = yOf(200000);
        refSvg = `<line class="trend-ref-line" x1="${padL}" y1="${refY.toFixed(1)}" x2="${W - padR}" y2="${refY.toFixed(1)}"/>
          <text class="trend-ref-label" x="${W - padR - 4}" y="${Math.max(11, refY - 4).toFixed(1)}" text-anchor="end">200K ref</text>`;
      }

      let dropsSvg = '', peaksSvg = '', dotsSvg = '';
      trend.forEach((pt, i) => {
        const x = xOf(i), y = yOf(vals[i]);
        const next = trend[i + 1];
        const isDrop = mode === 'Total' && next && (pt.input || 0) >= 20000 && (next.input || 0) < (pt.input || 0) * 0.75;
        const pct = pt.peakPct ?? pt.pct ?? (s.window ? Math.round(((pt.input || 0) / s.window) * 1000) / 10 : null);
        const isPeak = Boolean(pt.isPeak || isDrop);
        if (isDrop) {
          dropsSvg += `<line class="trend-drop-line" x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${H - padB}"/>`;
        }
        if (isPeak && pct != null && mode === 'Total') {
          peaksSvg += `<text class="trend-peak-label" x="${x.toFixed(1)}" y="${Math.max(12, y - 8).toFixed(1)}" text-anchor="middle">▲${Math.round(pct)}%</text>`;
        }
        dotsSvg += `<circle class="trend-pt${isPeak ? ' is-peak' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${isPeak ? 4.2 : 3.2}" data-action="trend-pt" data-trend-idx="${i}" data-turn-id="${esc(pt.turnId || '')}" data-time="${esc(pt.time || '')}"><title>#${i + 1} · ${num(vals[i])} toks${pct != null ? ` (${fmt(pct)}%)` : ''}${pt.time ? ' · ' + fmtTime(pt.time) : ''}</title></circle>`;
      });

      return `<svg class="trend-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('trend'))}">
        ${refSvg}${dropsSvg}
        <polyline points="${poly}" fill="none" stroke="var(--pulse-accent)" stroke-width="2" vector-effect="non-scaling-stroke"/>
        ${peaksSvg}${dotsSvg}
      </svg>`;
    }

    function auditItems(s) {
      return (s.audit || [])
        .filter(x => {
          if (filter === 'All') return true;
          if (filter === 'Spikes') return Boolean(x.isSpike || x.spikes || x.spike || (Number(x.estimate) || 0) >= 20000);
          return x.category === filter;
        })
        .filter(x => auditTab === 'Steps' || (auditTab === 'Commands' && x.isCommand) || (auditTab === 'Files' && x.isFile))
        .sort((a, b) => (Number(b.estimate) || 0) - (Number(a.estimate) || 0));
    }

    function timing(s) {
      const values = [...(s.ttft || [])].sort((a, b) => a - b), n = values.length;
      const median = n ? (values[(n - 1) >> 1] + values[n >> 1]) / 2 : null;
      return metric('TTFT · P50', fmt(median) + ' s') +
        metric('TTFT · ' + ui('最近', 'Latest', '最近'), fmt(s.ttft?.at(-1)) + ' s') +
        metric(ui('回合峰值', 'Peak end-to-end', '回合峰值'), fmt(s.peakTps ?? (s.speeds?.length ? Math.max(...s.speeds.map(x => x.value)) : null)) + ' tok/s');
    }

    function sessionExtras(s) {
      const costRow = prefs.estimatedCost !== false && s.estimatedCost?.totalUsd != null
        ? metric(ui('估算费用', 'Est. cost', '估算費用'), fmtUsd(s.estimatedCost.totalUsd, 4))
        : '';
      return '<small>' + ui('当前对话累计 · 子任务单列', 'Current thread total · subagents listed separately', '目前對話累計 · 子任務另列') + '</small>' +
        (s.historyTokens ? metric(ui('未覆盖日期的历史用量', 'History without dated samples', '未涵蓋日期的歷史用量'), num(s.historyTokens)) : '') +
        costRow +
        metric(ui('大额零缓存请求', 'Zero-cache requests ≥100K', '大額零快取請求'), num(s.cacheMissSurges)) +
        (s.agents?.length ? '<details><summary>' + ui('本会话及子任务', 'Session and subagents', '本對話與子任務') + ' · ' + num(s.total.total_tokens + s.agents.reduce((a, x) => a + x.tokens, 0)) + ' Token</summary>' + s.agents.map(x => metric(esc(x.title), num(x.tokens))).join('') + '</details>' : '') +
        (s.credits ? metric(ui('账户余额', 'Credits', '帳戶餘額'), s.credits.unlimited ? '∞' : esc(s.credits.balance ?? '—')) : '');
    }

    function quotaPlanBadge(s) {
      const plan = quotaAccount?.planTag || quotaAccount?.planType || quotaAccount?.plan || quotaAccount?.tier || s?.planTag || s?.planType || s?.plan || null;
      return plan ? `<span class="plan-badge">${esc(String(plan))}</span>` : '';
    }

    function otherAccountsHtml() {
      const list = Array.isArray(quotaAccount?.otherAccounts) && quotaAccount.otherAccounts.length
        ? quotaAccount.otherAccounts
        : (Array.isArray(snapshot?.otherAccounts) ? snapshot.otherAccounts : []);
      if (!list.length) return '';
      return `<details class="other-accounts-section">
        <summary>${ui('其他本地账号配额', 'Other local accounts', '其他本機帳號配額')} (${list.length})</summary>
        <p class="other-accounts-hint">${ui('只读缓存快照，不执行账号切换', 'Read-only cached snapshots · no account switching', '唯讀快取快照，不執行帳號切換')}</p>
        <div class="other-accounts-list">${list.map(acc => {
          const w = acc?.groups?.[0]?.windows || acc?.windows || {};
          const p5 = w.fiveHour ? Math.max(0, Math.min(100, Math.round(100 - Number(w.fiveHour.used || 0)))) : null;
          const pw = w.weekly ? Math.max(0, Math.min(100, Math.round(100 - Number(w.weekly.used || 0)))) : null;
          const plan = acc.planTag || acc.planType || acc.plan || '';
          const updatedAt = acc.quotaUpdatedAt || acc.at;
          const title = acc.label || acc.email || acc.accountHash?.slice(0, 8) || 'Account';
          return `<div class="other-account-row">
            <div class="other-account-head"><strong>${esc(title)}</strong>${plan ? `<span class="plan-badge">${esc(plan)}</span>` : ''}</div>
            <div class="other-account-bars">
              <span>5h: ${p5 != null ? p5 + '%' : '—'}</span>
              <span>${ui('周', 'Wk', '週')}: ${pw != null ? pw + '%' : '—'}</span>
              ${updatedAt ? `<small class="muted">${esc(fmtTime(updatedAt, true))}</small>` : ''}
            </div>
          </div>`;
        }).join('')}</div>
      </details>`;
    }

    function quotaCardBodyHtml(s) {
      const cleanAccount = quotaAccount ? { ...quotaAccount, otherAccounts: [] } : null;
      const quotaOpts = {
        barMode: prefs.quotaBarMode,
        resetMode: prefs.quotaResetMode,
        resetTz: prefs.quotaResetTz,
        showForecast: prefs.quotaForecast,
        quotaFetch: prefs.quotaFetch,
        dailyWorkHours: snapshot?.dailyWorkHours,
        showControls: true,
      };
      const mainHtml = globalThis.ceQuotaView
        ? globalThis.ceQuotaView.render(s, cleanAccount, locale, quotaState, embedded, Date.now(), quotaOpts)
        : `<p class="muted">${t('empty')}</p>`;
      return mainHtml + otherAccountsHtml();
    }

    function contextCardHtml(s, hidden = false) {
      const spikesCount = (s.audit || []).filter(x => x.isSpike || x.spikes || x.spike || (Number(x.estimate) || 0) >= 20000).length;
      return `<article id="context" class="card detail-card" data-selected="${detailTab === 'context'}"${hidden ? ' hidden' : ''}>
        <h2>${t('context')} <span class="tag">${esc(s.sampledModel || s.model)}</span></h2>
        <div class="big">${s.window ? fmt(s.last.input_tokens / s.window * 100) : '—'}% <small>${t('used')}</small></div>
        <p>${num(s.last.input_tokens)} / ${s.window ? num(s.window) : '—'} toks</p>
        <progress max="${s.window || 1}" value="${s.last.input_tokens}"></progress>
        <div class="row">${button(`${s.turns} ${t('rounds')} · ${s.steps} ${t('steps')}`, 'drawer')}${button(t('compact'), 'compact')}<span>${s.compactions} ${t('compression')}</span></div>
        <details id="drawer"><summary>${t('turnSteps')}</summary>${(s.turnHistory || []).map(x => metric(`${esc(x.id)} · ${esc(x.time)}`, esc(x.model))).join('')}${(s.stepHistory || []).map(x => metric(esc(x.type), esc(x.time))).join('')}</details>
        ${compositionBoardHtml(s)}
        <details><summary>${t('configuration')}</summary>${(s.configuration || []).map(g => `<details><summary>${esc(label(g.name))} · ${g.children.length}</summary><div class="tree">${g.children.map(x => `<div>${esc(x.path)} · ≈${num(x.estimate)}</div>`).join('')}</div></details>`).join('')}</details>
        ${metric(t('cache'), fmt(s.hitRate) + '%')}
        <h3>${t('trend')} · ${s.requests} ${t('requests')}</h3>
        <div class="row">${button(label('Total'), 'Total', mode === 'Total')}${button(label('Delta'), 'Delta', mode === 'Delta')}</div>
        ${trendChartHtml(s)}
        <details id="audit-details"><summary>${ui('使用明细', 'Usage audit', '使用明細')}</summary>
          <nav class="row">${['Files', 'Commands', 'Steps'].map(x => button(label(x), 'audit:' + x, auditTab === x)).join('')}</nav>
          <nav class="row">${['All', 'Spikes', 'Thinking', 'Tools', 'Answer', 'User'].map(x => button(x === 'Spikes' && spikesCount ? `${label(x)} (${spikesCount})` : label(x), 'filter:' + x, filter === x)).join('')}</nav>
          <small class="muted">${t('estimated')} · ${ui('最近 500 项', 'Latest 500 items', '最近 500 項')}</small>
          <div class="audit">${auditItems(s).map((x, i) => {
            const isSpike = Boolean(x.isSpike || x.spikes || x.spike || (Number(x.estimate) || 0) >= 20000);
            return `<details class="audit-item${isSpike ? ' is-spike' : ''}" data-audit-idx="${i}" data-turn-id="${esc(x.turnId || '')}" data-time="${esc(x.time || '')}"><summary>${esc(x.name)} · ≈${num(x.estimate)} toks${isSpike ? ` <span class="spike-badge">⚡ ${esc(x.spike?.kind || ui('飙升', 'Spike', '飆升'))}</span>` : ''}</summary><p>${esc(x.preview)}</p><small>${esc(x.time)}</small></details>`;
          }).join('') || t('empty')}</div>
        </details>
      </article>`;
    }

    function sessionView() {
      if (!session) return usageOverviewHtml() + `<p class="muted">${t('empty')}</p>`;
      if (session.dataSource === 'metadata-only') {
        return usageOverviewHtml() + `<article class="card"><h2>${esc(session.title)}</h2><p>${t('metadata')}</p><p>${t('model')}: ${esc(session.model)}</p></article>`;
      }
      const s = session, u = s.total;
      const quotaSummary = globalThis.ceQuotaView
        ? Object.entries(globalThis.ceQuotaView.windows(s, quotaAccount)).map(([key, w]) => (key === 'weekly' ? ui('周', 'Wk', '週') : '5h') + ' ' + fmt(100 - w.used) + '%').join(' · ') || '—'
        : '—';
      const chips = [
        ['speed', fmt(s.speed) + ' tok/s'],
        ['tokens', num(u.total_tokens)],
        ['quota', quotaSummary],
        ['context', s.window ? fmt(100 * s.last.input_tokens / s.window) + '%' : '—'],
      ];
      const stripHtml = `<nav class="status-strip">${chips.map(([k, v]) =>
        `<button type="button" class="metric-chip" data-action="detail:${k}" aria-pressed="${detailTab === k}"><span>${t(k)}</span><strong>${esc(v)}</strong></button>`
      ).join('')}</nav>`;

      const tokensHtml = `<article class="card detail-card" id="tokens" data-selected="${detailTab === 'tokens'}"${detailTab !== 'tokens' ? ' hidden' : ''}>
        <h2>${t('tokens')}</h2>
        <div class="big">${num(u.total_tokens)}</div>
        ${metric(t('read'), num(u.cached_input_tokens))}
        ${metric(t('miss'), num(Math.max(0, u.input_tokens - u.cached_input_tokens - u.cache_write_input_tokens)))}
        ${metric(t('cacheWrite'), num(u.cache_write_input_tokens))}
        ${metric(t('output'), num(u.output_tokens))}
        ${metric(t('reasoning'), num(u.reasoning_output_tokens))}
        ${metric(t('cache'), fmt(s.hitRate) + '%')}
        ${metric(ui('最新请求命中率', 'Latest request cache hit', '最新請求命中率'), s.lastHitRate == null ? '—' : fmt(s.lastHitRate) + '%')}
        ${sessionExtras(s)}
        <nav class="row">${button(t('today'), 'today')}${button(t('month'), 'month')}</nav>
      </article>`;

      const quotaHtml = `<article id="quota" class="card detail-card" data-selected="${detailTab === 'quota'}"${detailTab !== 'quota' ? ' hidden' : ''}>
        <h2>${t('quota')} ${quotaPlanBadge(s)}</h2>
        ${quotaCardBodyHtml(s)}
      </article>`;

      const speedHtml = `<article id="speed" class="card detail-card" data-selected="${detailTab === 'speed'}"${detailTab !== 'speed' ? ' hidden' : ''}>
        <h2>${t('speed')}</h2>
        <div class="big">${fmt(s.speed)} <small>tok/s</small></div>
        ${metric(t('average'), fmt(s.averageSpeed) + ' tok/s')}
        ${timing(s)}
        <small class="muted">${t('notice')}</small>
        ${chart((s.speeds || []).map(x => x.value), t('speed'))}
      </article>`;

      return `${usageOverviewHtml()}${stripHtml}<div class="card-stage session-detail">${contextCardHtml(s, detailTab !== 'context')}${tokensHtml}${quotaHtml}${speedHtml}</div>`;
    }

    async function loadRequests() {
      if (disposed) return;
      const request = ++reqRevision;
      reqLoading = true;
      reqError = '';
      try {
        const data = await api.call('requestLogs', {
          scope: reqScope,
          sessionId: reqScope === 'session' ? selected : null,
          model: reqModel,
          role: reqRole,
          page: reqPage,
          pageSize: reqPageSize,
        });
        if (request === reqRevision && !disposed) reqData = data;
      } catch (err) {
        if (request === reqRevision && !disposed) reqError = err?.message || 'Failed to load request logs';
      } finally {
        if (request === reqRevision && !disposed) {
          reqLoading = false;
          render();
        }
      }
    }

    function refreshSessionRequests() {
      if (reqScope !== 'session') return;
      const reload = reqLoading || reqData || view === 'Requests' ||
        (prefs.panelLayout === 'scroll' && prefs.panelOpenSections.includes('requests'));
      reqData = null;
      reqSelectedId = null;
      reqPage = 1;
      if (reload) void loadRequests();
    }

    function requestsView() {
      const items = reqData?.items || [];
      const models = reqData?.models || [];
      const total = reqData?.total ?? 0;
      const totalPages = Math.max(1, reqData?.totalPages ?? 1);
      const curPage = Math.min(totalPages, Math.max(1, reqData?.page ?? reqPage));
      const selectedRow = items.find(r => r.id === reqSelectedId) || null;

      let detailDrawer = '';
      if (selectedRow) {
        const cb = selectedRow.costBreakdown || {};
        const rq = selectedRow.rateQuality || {};
        detailDrawer = `<div class="requests-detail-drawer" role="region" aria-label="${esc(ui('请求详情', 'Request details', '請求詳情'))}">
          <div class="requests-detail-head">
            <strong>${providerIconSvg(selectedRow.model)} ${esc(selectedRow.model)} · ${esc(fmtTime(selectedRow.timestamp, true))}</strong>
            <div class="row">
              ${selectedRow.sessionId ? `<button type="button" data-action="session:${esc(selectedRow.sessionId)}">${ui('查看所属会话', 'Inspect session', '檢視所屬對話')}</button>` : ''}
              <button type="button" data-action="req:close-detail">${t('close')}</button>
            </div>
          </div>
          <div class="requests-detail-body">
            <div class="req-detail-card">
              <div class="req-detail-sec">${ui('上下文标识', 'Identity & Context', '上下文識別')}</div>
              <div class="req-detail-row"><span class="req-detail-k">${label('Session')}</span><span class="req-detail-v" title="${esc(selectedRow.sessionTitle || '')}">${esc(selectedRow.sessionTitle || '—')}</span></div>
              <div class="req-detail-row"><span class="req-detail-k">Session ID</span><span class="req-detail-v">${esc(selectedRow.sessionId || '—')}</span></div>
              <div class="req-detail-row"><span class="req-detail-k">Turn ID</span><span class="req-detail-v">${esc(selectedRow.turnId || '—')}</span></div>
              <div class="req-detail-row"><span class="req-detail-k">${ui('角色', 'Role', '角色')}</span><span class="req-detail-v">${esc(selectedRow.role || 'main')}</span></div>
            </div>
            <div class="req-detail-card">
              <div class="req-detail-sec">${ui('Token 明细', 'Token Breakdown', 'Token 明細')}</div>
              <div class="req-detail-row"><span class="req-detail-k">${ui('新输入', 'New Input', '新輸入')}</span><span class="req-detail-v">${num(selectedRow.uncachedInputTokens)}</span></div>
              <div class="req-detail-row"><span class="req-detail-k">${t('read')}</span><span class="req-detail-v">${num(selectedRow.cachedInputTokens)}</span></div>
              <div class="req-detail-row"><span class="req-detail-k">${t('cacheWrite')}</span><span class="req-detail-v">${num(selectedRow.cacheWriteTokens)}</span></div>
              <div class="req-detail-row"><span class="req-detail-k">${t('output')}</span><span class="req-detail-v">${num(selectedRow.outputTokens)} (${num(selectedRow.reasoningTokens)} ${label('Thinking')})</span></div>
              <div class="req-detail-row"><span class="req-detail-k">${ui('缓存命中', 'Cache Hit', '快取命中')}</span><span class="req-detail-v">${selectedRow.cacheHitRate != null ? fmt(selectedRow.cacheHitRate * 100) + '%' : '—'}</span></div>
            </div>
            <div class="req-detail-card">
              <div class="req-detail-sec">${ui('费用拆解', 'Cost Breakdown', '費用拆解')}</div>
              <div class="req-detail-row"><span class="req-detail-k">${ui('估算总计', 'Est. Total', '估算總計')}</span><span class="req-detail-v">${fmtUsd(selectedRow.estimatedCostUsd, 4)}</span></div>
              <div class="req-detail-row"><span class="req-detail-k">${ui('输入费用', 'Input', '輸入費用')}</span><span class="req-detail-v">${fmtUsd(cb.inputUsd, 4)}</span></div>
              <div class="req-detail-row"><span class="req-detail-k">${ui('缓存读取', 'Cache Read', '快取讀取')}</span><span class="req-detail-v">${fmtUsd(cb.cacheReadUsd, 4)}</span></div>
              <div class="req-detail-row"><span class="req-detail-k">${t('output')}</span><span class="req-detail-v">${fmtUsd(cb.outputUsd, 4)}</span></div>
              <div class="req-detail-note">${esc(selectedRow.rateKey || ui('未定价模型', 'Unpriced model', '未定價模型'))}${selectedRow.costSource ? ' · ' + esc(selectedRow.costSource) : ''}</div>
            </div>
            <div class="req-detail-card">
              <div class="req-detail-sec">${ui('速度与时延', 'Performance & Timing', '速度與延遲')}</div>
              <div class="req-detail-row"><span class="req-detail-k">Decode TPS</span><span class="req-detail-v">${selectedRow.decodeTps != null ? fmt(selectedRow.decodeTps) + ' tok/s' : '—'}</span></div>
              <div class="req-detail-row"><span class="req-detail-k">E2E TPS</span><span class="req-detail-v">${selectedRow.e2eTps != null ? fmt(selectedRow.e2eTps) + ' tok/s' : '—'}</span></div>
              <div class="req-detail-row"><span class="req-detail-k">TTFT</span><span class="req-detail-v">${selectedRow.ttftMs != null ? fmt(selectedRow.ttftMs / 1000, 2) + ' s' : '—'}</span></div>
              <div class="req-detail-row"><span class="req-detail-k">${ui('耗时', 'Duration', '耗時')}</span><span class="req-detail-v">${selectedRow.durationMs != null ? fmt(selectedRow.durationMs / 1000, 2) + ' s' : '—'}</span></div>
              <div class="req-detail-note">Quality: ${esc(rq.status || 'unavailable')}${rq.reasons?.length ? ' (' + esc(rq.reasons.join(', ')) + ')' : ''}</div>
            </div>
          </div>
        </div>`;
      }

      return `<article class="card requests-card">
        <div class="requests-toolbar">
          <h2>${label('Requests')} <span class="tag">${num(total)}</span></h2>
          <div class="requests-filters">
            <div class="seg-group" role="group" aria-label="Scope">
              <button type="button" class="seg-btn" data-action="req-scope:all" aria-pressed="${reqScope === 'all'}">${ui('全部会话', 'All', '全部工作階段')}</button>
              <button type="button" class="seg-btn" data-action="req-scope:session" aria-pressed="${reqScope === 'session'}">${ui('当前会话', 'Session', '目前對話')}</button>
            </div>
            <select data-req-filter="model" aria-label="${t('model')}">
              <option value="">${ui('全部模型', 'All models', '全部模型')}</option>
              ${models.map(m => `<option value="${esc(m)}" ${reqModel === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
            </select>
            <select data-req-filter="role" aria-label="Role">
              <option value="all" ${reqRole === 'all' ? 'selected' : ''}>${ui('全部角色', 'All roles', '全部角色')}</option>
              <option value="main" ${reqRole === 'main' ? 'selected' : ''}>${ui('主对话', 'Main', '主對話')}</option>
              <option value="worker" ${reqRole === 'worker' ? 'selected' : ''}>${ui('子任务', 'Subagent', '子任務')}</option>
            </select>
            <button type="button" data-action="req:refresh">${ui('刷新', 'Refresh', '重新整理')}</button>
          </div>
        </div>
        ${reqError ? `<p class="notice">${esc(reqError)}</p>` : ''}
        ${reqLoading && !reqData ? `<p class="muted">${ui('正在加载请求记录…', 'Loading request logs…', '正在載入請求紀錄…')}</p>` : ''}
        <div class="table-wrap"><table class="table">
          <thead><tr>
            <th>${ui('时间', 'Time', '時間')}</th>
            <th>${t('model')}</th>
            <th>${ui('估算费用', 'Est. Cost', '估算費用')}</th>
            <th>${ui('新输入', 'New Input', '新輸入')}</th>
            <th>${t('output')}</th>
            <th>${ui('缓存命中', 'Cache Hit%', '快取命中')}</th>
            <th>${t('speed')}</th>
            <th>TTFT</th>
          </tr></thead>
          <tbody>${items.length ? items.map(r => {
            const hitPct = r.cacheHitRate != null ? fmt(r.cacheHitRate * 100) + '%' : '—';
            const spd = r.decodeTps ?? r.e2eTps;
            return `<tr class="req-row" data-action="req-select:${esc(r.id)}" aria-selected="${reqSelectedId === r.id}">
              <td>${esc(fmtTime(r.timestamp, true))}</td>
              <td><div class="req-model-cell">${providerIconSvg(r.model)}<span class="req-model-name" title="${esc(r.model)}">${esc(r.model)}</span>${r.role && r.role !== 'main' ? `<span class="role-pill">${esc(r.role)}</span>` : ''}</div></td>
              <td>${esc(fmtUsd(r.estimatedCostUsd, 4))}</td>
              <td>${esc(shortNum(r.uncachedInputTokens))}</td>
              <td>${esc(shortNum(r.outputTokens))}</td>
              <td><span class="cache-pill">${esc(hitPct)}</span></td>
              <td>${spd != null ? esc(fmt(spd) + ' t/s') : '—'}</td>
              <td>${r.ttftMs != null ? esc(fmt(r.ttftMs / 1000, 2) + 's') : '—'}</td>
            </tr>`;
          }).join('') : `<tr><td colspan="8" class="muted">${t('empty')}</td></tr>`}</tbody>
        </table></div>
        ${detailDrawer}
        <div class="requests-pagination">
          <button type="button" data-action="req:page:prev" ${curPage <= 1 ? 'disabled' : ''}>${ui('上一页', 'Prev', '上一頁')}</button>
          <span class="muted">${curPage} / ${totalPages} · ${num(total)} ${t('requests')}</span>
          <button type="button" data-action="req:page:next" ${curPage >= totalPages ? 'disabled' : ''}>${ui('下一页', 'Next', '下一頁')}</button>
        </div>
      </article>`;
    }

    function sessionsView() {
      const liveIds = new Set((snapshot?.liveSessions?.sessions || []).map(x => x.id));
      const list = (snapshot?.sessions || []).filter(s => {
        if (sessStatus === 'active' && s.archived) return false;
        if (sessStatus === 'archived' && !s.archived) return false;
        if (sessQuery.trim()) {
          const q = sessQuery.trim().toLowerCase();
          const hay = `${s.title || ''} ${s.model || ''} ${s.id || ''} ${s.cwd || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const pctOf = s => (s.window && s.last?.input_tokens ? Math.min(100, (s.last.input_tokens / s.window) * 100) : 0);
      const costOf = s => Number(s.estimatedCost?.totalUsd ?? -1);
      const sorted = [...list].sort((a, b) => {
        if (sessSort === 'tokens') return (b.total?.total_tokens || 0) - (a.total?.total_tokens || 0);
        if (sessSort === 'context') return pctOf(b) - pctOf(a);
        if (sessSort === 'cost') return costOf(b) - costOf(a);
        return String(b.updated || '').localeCompare(String(a.updated || ''));
      });

      return `<article class="card sessions-card">
        <div class="sessions-toolbar">
          <div class="seg-group" role="group" aria-label="Status">
            ${[['all', ui('全部', 'All', '全部')], ['active', ui('活跃', 'Active', '活躍')], ['archived', ui('已归档', 'Archived', '已封存')]].map(([k, lbl]) =>
              `<button type="button" class="seg-btn" data-action="sess-status:${k}" aria-pressed="${sessStatus === k}">${lbl}</button>`
            ).join('')}
          </div>
          <select data-sess-sort aria-label="Sort">
            ${[['recent', ui('按最近更新', 'Recent', '按最近更新')], ['tokens', ui('按 Token 量', 'Tokens', '按 Token 量')], ['context', ui('按上下文占比', 'Context', '按上下文占比')], ['cost', ui('按估算费用', 'Cost', '按估算費用')]].map(([k, lbl]) =>
              `<option value="${k}" ${sessSort === k ? 'selected' : ''}>${lbl}</option>`
            ).join('')}
          </select>
          <input type="search" data-sess-search aria-label="${t('search')}" placeholder="${t('search')}" value="${esc(sessQuery)}">
        </div>
        <div class="sessions-list">${sorted.length ? sorted.slice(0, pageLimit).map(s => {
          const isLive = Boolean(s.isRunning || liveIds.has(s.id));
          const pct = pctOf(s);
          const lvl = pct >= 85 ? 'danger' : pct >= 65 ? 'warn' : 'ok';
          const costStr = prefs.estimatedCost !== false && s.estimatedCost?.totalUsd != null ? fmtUsd(s.estimatedCost.totalUsd, 4) : null;
          return `<div class="session-row${s.id === selected ? ' is-current' : ''}">
            <div class="session-row-top">
              <div class="session-row-title">
                <strong title="${esc(s.title)}">${esc(s.title || s.id)}</strong>
                ${isLive ? `<span class="live-badge"><span class="live-dot"></span>${ui('运行中', 'Live', '執行中')}</span>` : ''}
                ${s.archived ? `<span class="tag">${ui('归档', 'Archived', '封存')}</span>` : ''}
              </div>
              <button type="button" data-action="session:${esc(s.id)}">${ui('查看会话', 'Inspect', '檢視對話')}</button>
            </div>
            <div class="session-row-meta">
              <span>${esc(s.sampledModel || s.model || 'unknown')}</span>
              <span>${s.dataSource === 'metadata-only' ? t('metadataOnly') : num(s.total?.total_tokens || 0) + ' toks'}</span>
              ${costStr ? `<span>${esc(costStr)}</span>` : ''}
              <span>${s.turns || 0} ${t('rounds')} · ${s.steps || 0} ${t('steps')}</span>
              <span>${esc(fmtTime(s.updated, true))}</span>
            </div>
            ${s.window ? `<div class="session-fill-wrap">
              <div class="session-fill-track"><div class="session-fill-bar" style="width:${pct.toFixed(1)}%" data-level="${lvl}"></div></div>
              <span>${fmt(pct)}%</span>
            </div>` : ''}
          </div>`;
        }).join('') : `<p class="muted">${t('empty')}</p>`}</div>
        ${sorted.length > pageLimit ? button(ui('显示更多', 'Show more', '顯示更多'), 'more') : ''}
      </article>`;
    }

    function segPref(key, options) {
      return `<div class="seg-group" role="group">${options.map(([v, lbl]) =>
        `<button type="button" class="seg-btn" data-action="pref-set:${key}:${v}" aria-pressed="${prefs[key] === v}">${lbl}</button>`
      ).join('')}</div>`;
    }

    function boolPref(key, title, desc = '') {
      return `<label class="setting-row"><span class="setting-label"><strong>${title}</strong>${desc ? `<small>${desc}</small>` : ''}</span><input type="checkbox" data-pref-bool="${key}" ${prefs[key] ? 'checked' : ''}></label>`;
    }

    function settingsView() {
      const cardNames = {
        speed: ui('速度', 'Speed', '速度'),
        cache: ui('Token / 缓存', 'Token / Cache', 'Token / 快取'),
        quota: ui('配额', 'Quota', '配額'),
        context: ui('上下文', 'Context', '上下文'),
      };
      const colorNames = {
        speed: ui('速度', 'Speed', '速度'),
        token: ui('Token', 'Token', 'Token'),
        quota: ui('配额', 'Quota', '配額'),
        context: ui('上下文', 'Context', '上下文'),
        cacheHit: ui('缓存命中', 'Cache hit', '快取命中'),
        cacheHitHigh: ui('命中高', 'Hit high', '命中高'),
        cacheHitMid: ui('命中中', 'Hit mid', '命中中'),
        cacheHitLow: ui('命中低', 'Hit low', '命中低'),
        cacheHitCold: ui('未命中', 'Hit cold', '未命中'),
      };
      const kindNames = {
        hooks: ui('钩子', 'Hooks', '鉤子'),
        work: ui('工作步骤', 'Work', '工作步驟'),
        tools: ui('工具调用', 'Tools', '工具呼叫'),
        commands: ui('命令执行', 'Commands', '指令執行'),
        thinking: ui('推理过程', 'Thinking', '推理過程'),
      };

      return `<div class="settings-view">
        <section class="settings-group">
          <h2>${ui('状态栏与卡片', 'Status Bar & Chips', '狀態列與卡片')}</h2>
          <div class="setting-row"><span class="setting-label"><strong>${ui('状态栏样式', 'Bar style', '狀態列樣式')}</strong></span>${segPref('barVisualStyle', [['pill', 'Pill'], ['classic', 'Classic']])}</div>
          <div class="setting-row"><span class="setting-label"><strong>${ui('状态栏位置', 'Bar placement', '狀態列位置')}</strong></span>${segPref('barPlacement', [['inline', ui('输入框内', 'Inline', '輸入框內')], ['footer', ui('底部', 'Footer', '底部')], ['topbar', ui('顶部', 'Topbar', '頂部')]])}</div>
          <div class="setting-row"><span class="setting-label"><strong>${ui('显示密度', 'Strip mode', '顯示密度')}</strong></span>${segPref('stripMode', [['full', ui('完整', 'Full', '完整')], ['minimal', ui('精简', 'Minimal', '精簡')]])}</div>
          <div class="setting-row"><span class="setting-label"><strong>${ui('缓存芯片显示', 'Cache chip mode', '快取晶片顯示')}</strong></span>${segPref('cacheChipMode', [['both', ui('双显', 'Both', '雙顯')], ['tokens', 'Tokens'], ['hit', 'Hit%']])}</div>
          <div class="setting-row"><span class="setting-label"><strong>${ui('缓存配色风格', 'Cache hit tone', '快取配色風格')}</strong></span>${segPref('cacheHitTone', [['accent', ui('主题色', 'Accent', '主題色')], ['semantic', ui('语义色', 'Semantic', '語義色')]])}</div>
          ${boolPref('cacheHitTiers', ui('缓存命中分级着色', 'Cache hit tier colors', '快取命中分級著色'), ui('按命中率区间使用不同颜色', 'Color cache hit rate by high/mid/low/cold tiers', '依命中率區間使用不同顏色'))}
          <div class="setting-row"><span class="setting-label"><strong>${ui('上下文芯片样式', 'Context chip mode', '上下文晶片樣式')}</strong></span>${segPref('contextChipMode', [['rounds', ui('轮次', 'Rounds', '輪次')], ['label', ui('标签', 'Label', '標籤')], ['compact', ui('紧凑', 'Compact', '緊湊')]])}</div>
          <div class="setting-label"><strong>${ui('芯片顺序与可见性', 'Bar card order & visibility', '晶片順序與可見性')}</strong></div>
          <div class="bar-order-list">${prefs.barOrder.map((card, i) => {
            const visible = !prefs.barHidden.includes(card);
            return `<div class="bar-order-item">
              <label><input type="checkbox" data-pref-card-vis="${card}" ${visible ? 'checked' : ''}> ${esc(cardNames[card] || card)}</label>
              <div class="row">
                <button type="button" class="ap-btn" data-action="pref:order-up:${card}" ${i === 0 ? 'disabled' : ''}>↑</button>
                <button type="button" class="ap-btn" data-action="pref:order-down:${card}" ${i === prefs.barOrder.length - 1 ? 'disabled' : ''}>↓</button>
              </div>
            </div>`;
          }).join('')}</div>
          <div class="setting-label"><strong>${ui('自定义状态栏颜色', 'Custom bar colors', '自訂狀態列顏色')}</strong></div>
          <div class="color-grid">${BAR_COLOR_KEYS.map(ck => {
            const val = prefs.barColors?.[ck] || '';
            return `<div class="color-slot">
              <span>${esc(colorNames[ck] || ck)}</span>
              <input type="color" data-pref-color="${ck}" value="${esc(val || '#60a5fa')}">
              ${val ? `<button type="button" class="ap-btn" data-action="pref:color-clear:${ck}" title="Clear">×</button>` : ''}
            </div>`;
          }).join('')}</div>
        </section>

        <section class="settings-group">
          <h2>${ui('速度、费用与对话页脚', 'Speed, Cost & Live Sessions', '速度、費用與對話頁尾')}</h2>
          <div class="setting-row"><span class="setting-label"><strong>${ui('速度展示样式', 'Speed style', '速度展示樣式')}</strong></span>${segPref('speedStyle', [['minimal', ui('极简', 'Minimal', '極簡')], ['bolt', ui('闪电标', 'Bolt', '閃電標')]])}</div>
          ${boolPref('estimatedCost', ui('显示估算费用 (USD)', 'Show estimated cost (USD)', '顯示估算費用 (USD)'))}
          ${boolPref('turnFooter', ui('显示每轮底部摘要', 'Show turn summary footer', '顯示每輪底部摘要'))}
          ${boolPref('liveSessions', ui('显示活跃运行中会话', 'Show live running sessions', '顯示活躍執行中工作階段'))}
        </section>

        <section class="settings-group">
          <h2>${ui('配额显示与预测', 'Quota Display & Forecast', '配額顯示與預測')}</h2>
          <div class="setting-row"><span class="setting-label"><strong>${ui('配额挂载位置', 'Quota mount', '配額掛載位置')}</strong></span>${segPref('quotaMount', [['bar', ui('状态栏', 'Bar', '狀態列')], ['left', ui('侧边', 'Left', '側邊')]])}</div>
          <div class="setting-row"><span class="setting-label"><strong>${ui('配额窗口模式', 'Quota display', '配額視窗模式')}</strong></span>${segPref('quotaDisplay', [['both', 'Both'], ['auto', 'Auto'], ['compact', 'Compact'], ['weekly', 'Weekly']])}</div>
          ${boolPref('quotaFetch', ui('自动拉取账号配额', 'Auto-fetch account quota', '自動拉取帳號配額'))}
          ${boolPref('quotaForecast', ui('配额消耗速率预测', 'Show quota pace forecast', '顯示配額消耗速率預測'))}
          <div class="setting-row"><span class="setting-label"><strong>${ui('进度条模式', 'Quota bar mode', '進度條模式')}</strong></span>${segPref('quotaBarMode', [['remaining', ui('剩余', 'Remaining', '剩餘')], ['used', ui('已用', 'Used', '已用')]])}</div>
          <div class="setting-row"><span class="setting-label"><strong>${ui('重置时间显示', 'Reset time format', '重設時間顯示')}</strong></span>${segPref('quotaResetMode', [['countdown', ui('倒计时', 'Countdown', '倒數')], ['exact', ui('精确时间', 'Exact', '精確時間')]])}</div>
          <div class="setting-row"><span class="setting-label"><strong>${ui('时区', 'Reset timezone', '時區')}</strong></span>${segPref('quotaResetTz', [['auto', ui('跟随系统', 'Auto', '跟隨系統')], ['china', 'Asia/Shanghai']])}</div>
        </section>

        <section class="settings-group">
          <h2>${ui('自动展开对话折叠块', 'Auto-Expand Blocks', '自動展開對話折疊塊')}</h2>
          ${boolPref('autoExpandBlocks', ui('启用自动展开', 'Enable auto-expand blocks', '啟用自動展開'))}
          <div class="kinds-row">${AUTO_EXPAND_KINDS.map(k =>
            `<button type="button" class="seg-btn" data-action="pref:kind:${k}" aria-pressed="${prefs.autoExpandKinds.includes(k)}">${esc(kindNames[k] || k)}</button>`
          ).join('')}</div>
        </section>

        <section class="settings-group">
          <h2>${ui('面板布局、语言与重置', 'Layout, Language & Reset', '面板佈局、語言與重設')}</h2>
          <div class="setting-row"><span class="setting-label"><strong>${ui('面板布局模式', 'Panel layout mode', '面板佈局模式')}</strong></span>${segPref('panelLayout', [['tabs', ui('标签页', 'Tabs', '分頁')], ['scroll', ui('折叠长页', 'Scroll', '折疊長頁')]])}</div>
          <div class="setting-row"><span class="setting-label"><strong>${ui('界面语言 (12 种)', 'Interface language (12 locales)', '介面語言 (12 種)')}</strong></span><div class="settings-lang-slot"></div></div>
          <div class="setting-row"><span class="setting-label"><strong>${ui('恢复默认设置', 'Reset to defaults', '恢復預設設定')}</strong><small>${ui('重置所有状态栏、配额、主题与布局偏好', 'Reset bar, quota, theme, and layout preferences', '重設所有狀態列、配額、主題與佈局偏好')}</small></span><button type="button" class="ap-btn is-danger" data-action="pref:reset-all">${ui('恢复默认', 'Reset defaults', '恢復預設')}</button></div>
        </section>
      </div>`;
    }

    function distributionList() {
      const d = snapshot.distributions || {};
      return '<article class="card"><h2>' + ui('使用分布', 'Usage distribution', '使用分布') + '</h2>' + [['projects', ui('项目 · Token', 'Projects · tokens', '專案 · Token')], ['tools', ui('工具调用', 'Tool calls', '工具呼叫')], ['skills', ui('技能文件引用', 'Skill file references', '技能檔案引用')]].map(([key, title]) => '<details><summary>' + title + '</summary>' + Object.entries(d[key] || {}).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([name, v]) => metric(esc(name), num(v))).join('') + '</details>').join('') + '</article>';
    }

    function insightsView() {
      const sessions = (snapshot.sessions || []).filter(s => (s.title + ' ' + s.model).toLowerCase().includes(query.toLowerCase()));
      const days = Object.entries(snapshot.days || {}).sort(([a], [b]) => a.localeCompare(b));
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
      const seven = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date(Date.now() - (6 - i) * 86400000)));
      if ((view === 'By model' || view === 'Daily/Weekly') && globalThis.codexUsageView) return '<div id="usage-chart"></div>';
      if (view === 'By model') return `<article class="card"><h2>By model</h2>${Object.entries(snapshot.models || {}).sort((a, b) => b[1] - a[1]).map(([m, v]) => metric(esc(m), num(v))).join('')}</article>`;
      const aggregates = {};
      for (const [d, v] of days) {
        const date = new Date(d + 'T12:00:00Z');
        if (period === 'Weekly') date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
        const key = period === 'Weekly' ? date.toISOString().slice(0, 10) : d;
        aggregates[key] = (aggregates[key] || 0) + v.tokens;
      }
      return `<div class="grid"><article class="card"><h2>${t('last7')}</h2>${chart(seven.map(d => snapshot.days[d]?.tokens || 0), 'Last 7 days tokens')}${seven.map(d => metric(d, num(snapshot.days[d]?.tokens))).join('')}</article><article class="card"><h2>${t('activity')}</h2><nav class="row">${button('Tokens', 'heat:Tokens', heat === 'Tokens')}${button(label('Sessions'), 'heat:Sessions', heat === 'Sessions')}</nav><div class="heatmap">${Array.from({ length: 91 }, (_, i) => {
        const date = new Date(Date.now() - (90 - i) * 86400000), d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(date), value = snapshot.days[d]?.[heat.toLowerCase()] || 0, max = Math.max(1, ...days.map(([, v]) => v[heat.toLowerCase()]));
        return `<div class="heat" aria-label="${d}: ${num(value)} ${heat}" title="${d}: ${num(value)} ${heat}" style="background:${value ? '#347a64' : '#29313e'};opacity:${value ? .35 + .65 * Math.sqrt(value / max) : 1}">${d.slice(-2)}</div>`;
      }).join('')}</div>${metric(t('today'), num(snapshot.days[today]?.tokens))}${metric(t('month'), num(days.filter(([d]) => d.startsWith(today.slice(0, 7))).reduce((a, [, v]) => a + v.tokens, 0)))}</article></div>${view === 'Daily/Weekly' ? `<article class="card"><nav class="row">${button('Daily', 'period:Daily', period === 'Daily')}${button('Weekly', 'period:Weekly', period === 'Weekly')}</nav>${Object.entries(aggregates).reverse().map(([d, v]) => metric(d, num(v))).join('')}</article>` : ''}<article class="card"><h2>${t('allThreads')} · ${sessions.length}</h2><input type="search" data-insights-search aria-label="${t('search')}" placeholder="${t('search')}" value="${esc(query)}"><div class="table-wrap"><table class="table"><thead><tr><th>${label('Session')}</th><th>${t('model')}</th><th>${t('tokensLabel')}</th></tr></thead><tbody>${sessions.sort((a, b) => b.total.total_tokens - a.total.total_tokens).slice(0, pageLimit).map(s => `<tr><td>${button(esc(s.title), 'session:' + s.id)}</td><td>${esc(s.model)}</td><td>${s.dataSource === 'metadata-only' ? t('metadataOnly') : num(s.total.total_tokens)}</td></tr>`).join('')}</tbody></table></div>${sessions.length > pageLimit ? button(ui('显示更多', 'Show more', '顯示更多'), 'more') : ''}</article>${distributionList()}<article class="card" id="cost-rates"></article>`;
    }

    function scrollSectionHtml(id, titleText, metaText, bodyFn) {
      const isOpen = prefs.panelOpenSections.includes(id);
      return `<section class="scroll-section" data-scroll-sec="${id}">
        <button type="button" class="scroll-sec-head" data-action="sec:toggle:${id}" aria-expanded="${isOpen}">
          <svg class="scroll-sec-chev" viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M6 4l4 4-4 4"/></svg>
          <span class="scroll-sec-title">${esc(titleText)}</span>
          ${metaText ? `<span class="scroll-sec-meta">${esc(metaText)}</span>` : ''}
        </button>
        <div class="scroll-sec-body" data-scroll-body="${id}"${isOpen ? '' : ' hidden'}>${isOpen ? bodyFn() : ''}</div>
      </section>`;
    }

    function scrollModeHtml() {
      const s = session;
      const hasDetail = s && s.dataSource !== 'metadata-only';
      const usageMeta = snapshot?.usage?.totalTokens != null ? shortNum(snapshot.usage.totalTokens) + ' toks' : '';
      const ctxMeta = hasDetail && s.window ? fmt(s.last.input_tokens / s.window * 100) + '%' : '';
      const sessMeta = snapshot?.sessions ? String(snapshot.sessions.length) : '';
      const reqMeta = reqData?.total != null ? String(reqData.total) : '';

      return usageOverviewHtml() + [
        scrollSectionHtml('session', ui('当前会话概览', 'Session overview', '目前對話概覽'), hasDetail ? `${num(s.total.total_tokens)} toks · ${fmt(s.speed)} t/s` : '', () => {
          if (!s) return `<p class="muted">${t('empty')}</p>`;
          if (!hasDetail) return `<article class="card"><h2>${esc(s.title)}</h2><p>${t('metadata')}</p></article>`;
          const u = s.total;
          return `<div class="grid">
            <article class="card" id="tokens"><h2>${t('tokens')}</h2><div class="big">${num(u.total_tokens)}</div>${metric(t('read'), num(u.cached_input_tokens))}${metric(t('miss'), num(Math.max(0, u.input_tokens - u.cached_input_tokens - u.cache_write_input_tokens)))}${metric(t('cacheWrite'), num(u.cache_write_input_tokens))}${metric(t('output'), num(u.output_tokens))}${metric(t('reasoning'), num(u.reasoning_output_tokens))}${metric(t('cache'), fmt(s.hitRate) + '%')}${sessionExtras(s)}</article>
            <article class="card" id="speed"><h2>${t('speed')}</h2><div class="big">${fmt(s.speed)} <small>tok/s</small></div>${metric(t('average'), fmt(s.averageSpeed) + ' tok/s')}${timing(s)}${chart((s.speeds || []).map(x => x.value), t('speed'))}</article>
          </div>`;
        }),
        scrollSectionHtml('quota', t('quota'), quotaAccount?.planTag || quotaAccount?.planType || '', () =>
          `<article class="card" id="quota"><h2>${t('quota')} ${quotaPlanBadge(s)}</h2>${quotaCardBodyHtml(s)}</article>`
        ),
        scrollSectionHtml('composition', t('composition'), ctxMeta, () =>
          hasDetail ? contextCardHtml(s, false) : `<p class="muted">${t('empty')}</p>`
        ),
        scrollSectionHtml('usage', `${label('Daily/Weekly')} · ${label('By model')}`, usageMeta, () =>
          globalThis.codexUsageView ? '<div id="usage-chart"></div>' : insightsView()
        ),
        scrollSectionHtml('requests', label('Requests'), reqMeta, () => requestsView()),
        scrollSectionHtml('sessions', label('Sessions'), sessMeta, () => sessionsView()),
        scrollSectionHtml('insights', label('Insights'), '', () => {
          const prevView = view; view = 'Insights'; const h = insightsView(); view = prevView; return h;
        }),
        scrollSectionHtml('settings', label('Settings'), '', () => settingsView()),
      ].join('');
    }

    function appearancePopoverHtml() {
      const wp = prefs.panelWallpaper;
      const wpActive = wp.mode !== 'none';
      return `<div id="panel-appearance-popover" class="panel-appearance-popover" role="dialog" aria-label="${esc(ui('主题与壁纸', 'Theme & Wallpaper', '主題與桌布'))}"${appearanceOpen ? '' : ' hidden'}>
        <div class="ap-head">
          <strong>${ui('外观与壁纸', 'Theme & Wallpaper', '外觀與桌布')}</strong>
          <div class="ap-head-actions">
            <button type="button" class="ap-btn" data-action="ap:reset">${ui('重置', 'Reset', '重設')}</button>
            <button type="button" class="ap-btn" data-action="ap:close">×</button>
          </div>
        </div>
        <div class="ap-sec">
          <span class="ap-label">${ui('配色主题', 'Color Theme', '配色主題')}</span>
          <div class="ap-presets">${PANEL_THEMES.map(th =>
            `<button type="button" class="ap-chip" data-action="ap:theme:${th.key}" aria-pressed="${prefs.panelTheme === th.key}"><span class="ap-dot" style="background:${th.swatch}"></span><span>${esc(ui(th.zh, th.en, th.tw))}</span></button>`
          ).join('')}</div>
        </div>
        <div class="ap-sec">
          <span class="ap-label">${ui('背景壁纸', 'Wallpaper', '背景桌布')}</span>
          <div class="ap-row">
            <button type="button" class="ap-btn" data-action="ap:wp-mode:none" aria-pressed="${wp.mode === 'none'}">${ui('无', 'None', '無')}</button>
            ${WALLPAPER_PRESETS.map(p =>
              `<button type="button" class="ap-btn" data-action="ap:wp-preset:${p.key}" aria-pressed="${wp.mode === 'preset' && wp.preset === p.key}">${esc(ui(p.zh, p.en, p.tw))}</button>`
            ).join('')}
          </div>
          <div class="ap-row">
            <button type="button" class="ap-btn" data-action="ap:wp-upload" aria-pressed="${wp.mode === 'custom'}">${ui('上传图片 (≤4MB)', 'Upload image (≤4MiB)', '上傳圖片 (≤4MB)')}</button>
            <input type="file" id="panel-wp-file-input" accept="image/*" hidden>
            ${(hasCustomWallpaper || wp.mode === 'custom') ? `<button type="button" class="ap-btn is-danger" data-action="ap:wp-delete">${ui('删除壁纸', 'Delete', '刪除桌布')}</button>` : ''}
          </div>
          ${appearanceErr ? `<p class="ap-err" role="alert">${esc(appearanceErr)}</p>` : ''}
        </div>
        <div class="ap-sliders"${wpActive ? '' : ' hidden'}>
          <label class="ap-slider">
            <span class="ap-slider-head"><span>${ui('遮罩浓度', 'Scrim', '遮罩濃度')}</span><strong>${wp.scrim}%</strong></span>
            <input type="range" min="0" max="95" step="1" value="${wp.scrim}" data-ap-slider="scrim">
          </label>
          <label class="ap-slider">
            <span class="ap-slider-head"><span>${ui('背景模糊', 'Blur', '背景模糊')}</span><strong>${wp.blur}px</strong></span>
            <input type="range" min="0" max="30" step="1" value="${wp.blur}" data-ap-slider="blur">
          </label>
          <label class="ap-slider">
            <span class="ap-slider-head"><span>${ui('卡片不透明度', 'Card Opacity', '卡片不透明度')}</span><strong>${wp.cardOpacity}%</strong></span>
            <input type="range" min="30" max="100" step="1" value="${wp.cardOpacity}" data-ap-slider="cardOpacity">
          </label>
        </div>
      </div>`;
    }

    function setLocale(nextCode) {
      fullLocaleCode = normalizeFull(nextCode);
      locale = normalizeShort(fullLocaleCode);
      const persist = globalThis.__ceI18n?.shortLocale ? fullLocaleCode : locale;
      LS.set('ce-locale', persist);
      globalThis.__ceI18n?.setLocale?.(fullLocaleCode);
      if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
        try { window.dispatchEvent(new CustomEvent('ce-language', { detail: locale })); } catch {}
      }
      render();
    }

    function mountLangSlot(slot, isHeader) {
      if (!slot) return null;
      slot.innerHTML = '';
      const i18n = globalThis.__ceI18n;
      let handle = null;
      if (i18n?.mountLanguagePicker) {
        try {
          handle = i18n.mountLanguagePicker(slot, {
            locale: fullLocaleCode,
            compact: isHeader,
            onChange: next => setLocale(next),
          });
          const map = { 'zh-CN': 'zh', 'zh-TW': 'tw', en: 'en' };
          for (const [loc, sh] of Object.entries(map)) {
            const btn = slot.querySelector(`[data-locale="${loc}"]`);
            if (btn && !btn.dataset.action) btn.dataset.action = 'locale:' + sh;
          }
        } catch {}
      }
      if (!slot.querySelector('[data-action="locale:zh"]')) {
        const fallback = document.createElement('span');
        fallback.className = 'seg-group';
        if (handle) fallback.hidden = true;
        fallback.innerHTML = [['zh', '简'], ['tw', '繁'], ['en', 'EN']].map(([code, lbl]) =>
          `<button type="button" class="seg-btn" data-action="locale:${code}" aria-pressed="${locale === code}">${lbl}</button>`
        ).join('');
        slot.append(fallback);
      }
      return handle;
    }

    function bindCompositionHover() {
      const board = root.querySelector('.comp-board');
      if (!board) return;
      const center = board.querySelector('.comp-donut-center');
      const setHover = key => {
        if (!key) {
          delete board.dataset.hoverSeg;
          for (const el of board.querySelectorAll('.is-hl')) el.classList.remove('is-hl');
          if (center) {
            const strong = center.querySelector('strong'), sub = center.querySelector('span');
            if (strong) strong.textContent = center.dataset.defaultPct || '';
            if (sub) sub.textContent = center.dataset.defaultSub || '';
          }
          return;
        }
        board.dataset.hoverSeg = key;
        for (const el of board.querySelectorAll('[data-seg-key]')) {
          el.classList.toggle('is-hl', el.dataset.segKey === key);
        }
        if (center && session?.composition) {
          const hit = session.composition.find((g, i) => String(g.key || g.name || `seg-${i}`) === key);
          if (hit) {
            const strong = center.querySelector('strong'), sub = center.querySelector('span');
            if (strong) strong.textContent = fmt(hit.percent) + '%';
            if (sub) sub.textContent = label(hit.name);
          }
        }
      };
      board.addEventListener('pointerover', ev => {
        const target = ev.target?.closest?.('[data-seg-key]');
        if (target && board.contains(target)) setHover(target.dataset.segKey);
      });
      board.addEventListener('pointerleave', () => setHover(null));
    }

    function flashEl(el, cls = 'card-flash') {
      if (!el) return;
      el.classList.remove(cls);
      void el.offsetWidth;
      el.classList.add(cls);
      setTimeout(() => el.classList.remove(cls), 950);
    }

    function jumpToSection(secId, targetSelector = null) {
      if (prefs.panelLayout === 'scroll') {
        if (!prefs.panelOpenSections.includes(secId)) {
          updatePrefs({ panelOpenSections: [...prefs.panelOpenSections, secId] });
        }
        const target = (targetSelector && root.querySelector(targetSelector)) || root.querySelector(`[data-scroll-sec="${secId}"]`);
        if (target) {
          target.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
          flashEl(target);
        }
      } else if (targetSelector) {
        const target = root.querySelector(targetSelector);
        if (target) {
          target.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
          flashEl(target);
        }
      }
    }

    function render() {
      if (disposed) return;
      headerLangDispose?.dispose?.(); headerLangDispose = null;
      settingsLangDispose?.dispose?.(); settingsLangDispose = null;

      const opened = new Set([...root.querySelectorAll('details[open]')].map(el => el.id || el.querySelector('summary')?.textContent));
      const scrollTop = root.scrollTop;
      const connected = embedded || snapshot?.cdp === 'connected';
      root.dataset.layout = prefs.panelLayout;

      const cidShort = session?.id ? (session.id.length > 14 ? session.id.slice(0, 12) + '…' : session.id) : '';
      const views = ['Daily/Weekly', 'By model', 'Session', 'Requests', 'Sessions', 'Insights', 'Settings'];

      let mainBody = t('empty');
      if (snapshot) {
        if (prefs.panelLayout === 'scroll') {
          mainBody = scrollModeHtml();
        } else if (view === 'Session') {
          mainBody = sessionView();
        } else if (view === 'Requests') {
          mainBody = requestsView();
        } else if (view === 'Sessions') {
          mainBody = sessionsView();
        } else if (view === 'Settings') {
          mainBody = settingsView();
        } else {
          mainBody = insightsView();
        }
      } else if (view === 'Settings') {
        mainBody = settingsView();
      }

      const apActive = appearanceOpen || prefs.panelTheme !== 'host' || prefs.panelWallpaper.mode !== 'none';
      root.innerHTML = `<header class="dashboard-header">
        <div class="header-brand"><h1>Codex · ${ui('用量仪表盘', 'Dashboard', '用量儀表板')}</h1></div>
        <div class="header-actions">
          <button type="button" id="panel-layout-toggle" class="header-btn" data-action="layout:toggle" data-layout="${prefs.panelLayout}" aria-pressed="${prefs.panelLayout === 'scroll'}" title="${esc(ui('切换标签页 / 折叠长页模式', 'Toggle Tabs / Scroll Accordion layout', '切換分頁 / 折疊長頁模式'))}">${prefs.panelLayout === 'scroll' ? ui('长页', 'Scroll', '長頁') : ui('分页', 'Tabs', '分頁')}</button>
          <button type="button" id="panel-appearance-toggle" class="header-btn" data-action="appearance:toggle" data-active="${apActive}" aria-expanded="${appearanceOpen}">${ui('主题', 'Theme', '主題')}</button>
          <div class="header-lang-slot"></div>
          ${embedded ? button(t('close'), 'close', false, 'header-btn') : ''}
        </div>
        ${appearancePopoverHtml()}
      </header>
      ${!embedded ? `<div class="connection-state ${connected ? 'connected' : 'disconnected'}" role="status"><div><strong><span class="status-dot"></span>${t(connected ? 'active' : 'offline')}</strong>${!connected ? `<p>${t('help')}</p>` : ''}</div>${button(t('reconnect'), 'reconnect')}</div>` : ''}
      <nav class="panel-view-switch" aria-label="Views">${views.map(x => `<button type="button" class="panel-view-tab" data-action="view:${x}" aria-pressed="${view === x}">${label(x)}</button>`).join('')}</nav>
      <div class="session-picker">
        <div class="session-picker-info">
          <small>${t('latest')}</small>
          <div class="session-picker-title-row">
            <strong title="${esc(session?.title)}">${esc(session?.title || t('sessions'))}</strong>
            ${session?.id ? `<button type="button" id="session-context-cid" data-action="copy-cid" data-cid="${esc(session.id)}" data-copied="${cidCopied}" title="${esc(session.id)}">${cidCopied ? ui('已复制 ID', 'Copied ID', '已複製 ID') : esc(cidShort)}</button>` : ''}
          </div>
        </div>
        <select aria-label="Session"><option value="">${t('sessions')}</option>${(snapshot?.sessions || []).map(s => `<option value="${esc(s.id)}" ${selected === s.id ? 'selected' : ''}>${esc(String(s.title || s.id).slice(0, 80))}</option>`).join('')}</select>
      </div>
      <div id="notice" role="status">${esc(stickyNotice)}</div>
      ${snapshot?.scanning ? '<p class="muted">' + ui('正在索引本地记录…', 'Indexing local history…', '正在索引本機紀錄…') + '</p>' : ''}
      ${snapshot?.error || snapshot?.databaseError ? `<p class="notice">${esc(snapshot.error || snapshot.databaseError)}</p>` : ''}
      ${mainBody}
      <footer>
        <details><summary>${t('coverage')}</summary><p>${t('settingsText')}</p><p>${t('connection')}: ${esc(snapshot?.cdp || '—')}</p><p>${t('coverage')}: ${snapshot?.coverage?.databaseThreads ?? '—'} DB · ${snapshot?.coverage?.indexedSessions ?? '—'} ${t('indexed')} · ${snapshot?.coverage?.metadataOnly ?? '—'} ${t('metadataOnly')}</p></details>
        <small class="footer-time">${esc(snapshot?.updated ? new Date(snapshot.updated).toLocaleTimeString() : '')}</small>
      </footer>${!embedded ? `<p class="drop-hint">${t('drop')}</p>` : ''}`;

      headerLangDispose = mountLangSlot(root.querySelector('.header-lang-slot'), true);
      settingsLangDispose = mountLangSlot(root.querySelector('.settings-lang-slot'), false);
      bindCompositionHover();

      const cost = root.querySelector('#cost-rates');
      if (cost && snapshot && globalThis.codexCostView) {
        cost.append(globalThis.codexCostView(snapshot.usage, ui, { locale: fullLocaleCode, transport: api }));
      }

      const slot = root.querySelector('#usage-chart');
      if (slot && snapshot && globalThis.codexUsageView) {
        if (usageChart && usageChart._layout !== prefs.panelLayout) {
          usageChart.dispose?.();
          usageChart = null;
        }
        if (!usageChart) {
          usageChart = globalThis.codexUsageView({
            language: chartLanguage,
            themeHost: transport?.drawerHost || (typeof document !== 'undefined' ? document.documentElement : null),
            showHeaderTabs: prefs.panelLayout === 'scroll',
            onRefresh: refresh,
            onScope: async next => { scope = next; render(); },
            onTabChange: tab => {
              if (prefs.panelLayout !== 'scroll') {
                view = tab === 'details' ? 'By model' : 'Daily/Weekly';
                render();
              }
            },
          });
          usageChart._layout = prefs.panelLayout;
        }
        const data = scope === 'account'
          ? (snapshot.accountUsage || { ...snapshot.usage, scope: 'account', accountAvailable: false, days: [], models: [], requests: 0, firstDate: null, todayTokens: null, weekTokens: null, monthTokens: null, totalTokens: null })
          : snapshot.usage;
        usageChart.show(slot, data, view === 'By model' ? 'details' : 'overview', {
          locale: fullLocaleCode,
          usageOverview: snapshot.usageOverview,
          estimatedCost: prefs.estimatedCost !== false,
        });
      }

      for (const el of root.querySelectorAll('details')) {
        const key = el.id || el.querySelector('summary')?.textContent;
        if (opened.has(key)) el.open = true;
      }
      root.scrollTop = scrollTop;
    }

    const notice = message => {
      stickyNotice = message;
      const el = root.querySelector('#notice');
      if (el) { el.textContent = message; el.className = 'notice'; }
    };

    async function loadQuota(force = false) {
      if (!embedded || quotaState === 'loading') return;
      const generation = quotaGeneration;
      quotaState = 'loading';
      render();
      try {
        const value = await api.call('quota', force ? { force: true } : undefined);
        if (disposed || generation !== quotaGeneration) return;
        quotaAccount = value;
        quotaState = 'ready';
      } catch {
        if (disposed || generation !== quotaGeneration) return;
        quotaState = 'error';
      }
      render();
    }

    async function loadWallpaperState() {
      try {
        const wp = await api.call('wallpaperGet');
        if (disposed) return;
        if (wp && (wp.dataUrl || wp.url)) {
          hasCustomWallpaper = true;
          customWallpaperUrl = wp.dataUrl || wp.url;
          if (prefs.panelWallpaper.mode === 'custom') applyAppearance(customWallpaperUrl);
        }
      } catch {}
    }

    async function handleWallpaperFile(file) {
      if (!file) return;
      appearanceErr = '';
      if (file.size > MAX_WALLPAPER_BYTES) {
        appearanceErr = ui('图片超过 4 MiB 上限，请选择更小的文件。', 'Image exceeds 4 MiB limit.', '圖片超過 4 MiB 上限。');
        render();
        return;
      }
      try {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read file'));
          reader.readAsDataURL(file);
        });
        const res = await api.call('wallpaperSave', { dataUrl });
        if (disposed) return;
        hasCustomWallpaper = true;
        customWallpaperUrl = embedded ? dataUrl : (res?.url || dataUrl);
        safeUpdatePrefs({ panelWallpaper: { ...prefs.panelWallpaper, mode: 'custom' } });
        applyAppearance(customWallpaperUrl);
      } catch (err) {
        appearanceErr = err?.message || ui('壁纸上传失败', 'Wallpaper upload failed', '桌布上傳失敗');
        render();
      }
    }

    let revision = 0;
    function followThread() {
      const id = transport?.currentId?.() || null;
      if (!embedded || id === lastRoute) return;
      lastRoute = id; selected = id; session = null; quotaAccount = null;
      quotaState = 'idle'; quotaGeneration++; revision++; busy = false;
      refreshSessionRequests();
      render();
      void refresh();
    }

    async function refresh() {
      if (busy || disposed) return;
      const request = revision;
      busy = true;
      try {
        const next = await api.call('snapshot', { session: selected });
        if (disposed || revision !== request) return;
        snapshot = next;
        if (!embedded && !LS.get('ce-locale') && ['en', 'zh', 'tw'].includes(next.language)) {
          locale = next.language;
          fullLocaleCode = normalizeFull(next.language);
        }
        if (!selected && !embedded && !inside) {
          const normal = (next.sessions || []).find(s => s.dataSource !== 'metadata-only' && s.model !== 'codex-auto-review' && !/^guardian review$/i.test(s.title));
          selected = (normal || (next.sessions || []).find(s => s.dataSource !== 'metadata-only') || next.sessions?.[0])?.id || null;
          if (selected) refreshSessionRequests();
        }
        const id = selected;
        const detail = id && (next.sessions || []).some(s => s.id === id) ? await api.call('session', { id }) : null;
        if (disposed || revision !== request || selected !== id) return;
        const initialLoad = !session;
        session = detail;
        const focus = root.getRootNode?.()?.activeElement;
        if (initialLoad || !focus?.matches?.('select,input,textarea') || !root.contains(focus)) render();
      } catch (e) {
        if (!disposed && revision === request) notice((e?.message || 'Error') + ' · retrying in 5s');
      } finally {
        if (revision === request) busy = false;
      }
    }

    async function chooseSession(id) {
      const request = ++revision;
      const changed = selected !== (id || null);
      busy = false; selected = id || null; quotaAccount = null; quotaState = 'idle'; quotaGeneration++; session = null;
      if (changed) {
        refreshSessionRequests();
        if (reqScope === 'session') render();
      }
      const detail = id ? await api.call('session', { id }) : null;
      if (disposed || request !== revision) return;
      session = detail;
      render();
      void refresh();
    }

    let syncingPrefs = false;
    const origUpdatePrefs = updatePrefs;
    function safeUpdatePrefs(patch, opts) {
      syncingPrefs = true;
      try { origUpdatePrefs(patch, opts); } finally { syncingPrefs = false; }
    }

    function scrollToAuditFromTrend(el) {
      const turnId = el.dataset.turnId || '';
      const time = el.dataset.time || '';
      const idx = Number(el.dataset.trendIdx || 0);
      if (filter !== 'All' || auditTab !== 'Steps') {
        filter = 'All'; auditTab = 'Steps';
        render();
      }
      const auditBox = root.querySelector('#audit-details');
      if (auditBox) auditBox.open = true;
      const items = [...root.querySelectorAll('.audit-item')];
      let target = (turnId && items.find(x => x.dataset.turnId === turnId))
        || (time && items.find(x => x.dataset.time === time))
        || items[Math.min(idx, Math.max(0, items.length - 1))];
      if (target) {
        target.open = true;
        target.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        flashEl(target, 'audit-flash');
      }
    }

    const onClick = async e => {
      const qBarBtn = e.target.closest?.('[data-quota-bar-mode]');
      if (qBarBtn) { safeUpdatePrefs({ quotaBarMode: qBarBtn.dataset.quotaBarMode }); return; }
      const qResetBtn = e.target.closest?.('[data-quota-reset-mode]');
      if (qResetBtn) { safeUpdatePrefs({ quotaResetMode: qResetBtn.dataset.quotaResetMode }); return; }
      const qTzBtn = e.target.closest?.('[data-quota-reset-tz]');
      if (qTzBtn) { safeUpdatePrefs({ quotaResetTz: qTzBtn.dataset.quotaResetTz }); return; }

      const actionEl = e.target.closest?.('[data-action]');
      if (!actionEl) {
        if (appearanceOpen && !e.target.closest?.('#panel-appearance-popover, #panel-appearance-toggle')) {
          appearanceOpen = false;
          render();
        }
        return;
      }
      const a = actionEl.dataset.action;
      try {
        if (a === 'layout:toggle') {
          safeUpdatePrefs({ panelLayout: prefs.panelLayout === 'scroll' ? 'tabs' : 'scroll' });
          if (prefs.panelLayout === 'scroll' && prefs.panelOpenSections.includes('requests') && !reqData) void loadRequests();
          return;
        }
        if (a === 'appearance:toggle') { appearanceOpen = !appearanceOpen; appearanceErr = ''; render(); return; }
        if (a === 'ap:close') { appearanceOpen = false; render(); return; }
        if (a === 'ap:reset') {
          appearanceErr = '';
          safeUpdatePrefs({ panelTheme: 'host', panelWallpaper: { ...DEFAULT_PREFS.panelWallpaper } });
          return;
        }
        if (a.startsWith('ap:theme:')) { safeUpdatePrefs({ panelTheme: a.slice(9) }); return; }
        if (a === 'ap:wp-mode:none') { safeUpdatePrefs({ panelWallpaper: { ...prefs.panelWallpaper, mode: 'none' } }); return; }
        if (a.startsWith('ap:wp-preset:')) { safeUpdatePrefs({ panelWallpaper: { ...prefs.panelWallpaper, mode: 'preset', preset: a.slice(13) } }); return; }
        if (a === 'ap:wp-upload') { root.querySelector('#panel-wp-file-input')?.click(); return; }
        if (a === 'ap:wp-delete') {
          await api.call('wallpaperDelete');
          hasCustomWallpaper = false; customWallpaperUrl = null; appearanceErr = '';
          safeUpdatePrefs({ panelWallpaper: { ...prefs.panelWallpaper, mode: 'none' } });
          applyAppearance(null);
          return;
        }
        if (a.startsWith('sec:toggle:')) {
          const secId = a.slice(11);
          const set = new Set(prefs.panelOpenSections);
          if (set.has(secId)) set.delete(secId); else set.add(secId);
          safeUpdatePrefs({ panelOpenSections: [...set] });
          if (set.has(secId)) {
            if (secId === 'quota' && embedded) void loadQuota();
            if (secId === 'requests' && !reqData) void loadRequests();
          }
          return;
        }
        if (a === 'copy-cid' && session?.id) {
          await copyToClipboard(session.id);
          cidCopied = true; render();
          setTimeout(() => { if (!disposed) { cidCopied = false; render(); } }, 1800);
          return;
        }
        if (a.startsWith('comp-mode:')) { compMode = a.slice(10); render(); return; }
        if (a.startsWith('comp-unit:')) { compUnit = a.slice(10); render(); return; }
        if (a === 'comp-top5') { compTop5 = !compTop5; render(); return; }
        if (a === 'comp-copy' && session) {
          await copyToClipboard(buildContextReport(session));
          compCopied = true; render();
          setTimeout(() => { if (!disposed) { compCopied = false; render(); } }, 1800);
          return;
        }
        if (a === 'list' || a === 'bars') { compMode = a === 'bars' ? 'bar' : 'list'; render(); return; }
        if (a === 'trend-pt') { scrollToAuditFromTrend(actionEl); return; }
        if (a.startsWith('detail:')) {
          detailTab = a.slice(7);
          render();
          if (detailTab === 'quota' && embedded) void loadQuota();
          jumpToSection(detailTab === 'quota' ? 'quota' : detailTab === 'context' ? 'composition' : 'session', '#' + detailTab);
          return;
        }
        if (a.startsWith('view:')) {
          view = a.slice(5);
          if (prefs.panelLayout === 'scroll') {
            const secMap = { 'Daily/Weekly': 'usage', 'By model': 'usage', Session: 'session', Requests: 'requests', Sessions: 'sessions', Insights: 'insights', Settings: 'settings' };
            jumpToSection(secMap[view] || 'session');
          } else {
            render();
          }
          if (view === 'Requests') void loadRequests();
          return;
        }
        if (a.startsWith('locale:')) { setLocale(a.slice(7)); return; }
        if (a.startsWith('audit:')) { auditTab = a.slice(6); render(); return; }
        if (a.startsWith('filter:')) { filter = a.slice(7); render(); return; }
        if (a.startsWith('heat:')) { heat = a.slice(5); render(); return; }
        if (a.startsWith('period:')) { period = a.slice(7); render(); return; }
        if (a.startsWith('session:')) {
          view = 'Session';
          await chooseSession(a.slice(8));
          if (prefs.panelLayout === 'scroll') jumpToSection('session');
          return;
        }
        if (a.startsWith('req-scope:')) { reqScope = a.slice(10); reqPage = 1; reqSelectedId = null; reqData = null; void loadRequests(); render(); return; }
        if (a.startsWith('req-select:')) { const id = a.slice(11); reqSelectedId = reqSelectedId === id ? null : id; render(); return; }
        if (a === 'req:close-detail') { reqSelectedId = null; render(); return; }
        if (a === 'req:refresh') { void loadRequests(); return; }
        if (a === 'req:page:prev' && reqPage > 1) { reqPage--; void loadRequests(); return; }
        if (a === 'req:page:next' && (!reqData || reqPage < (reqData.totalPages || 1))) { reqPage++; void loadRequests(); return; }
        if (a.startsWith('sess-status:')) { sessStatus = a.slice(12); render(); return; }
        if (a.startsWith('pref-set:')) {
          const [, k, v] = a.split(':');
          safeUpdatePrefs({ [k]: v });
          return;
        }
        if (a.startsWith('pref:order-up:') || a.startsWith('pref:order-down:')) {
          const isUp = a.startsWith('pref:order-up:');
          const card = a.slice(isUp ? 14 : 16);
          const arr = [...prefs.barOrder];
          const idx = arr.indexOf(card);
          const swap = isUp ? idx - 1 : idx + 1;
          if (idx >= 0 && swap >= 0 && swap < arr.length) {
            [arr[idx], arr[swap]] = [arr[swap], arr[idx]];
            safeUpdatePrefs({ barOrder: arr });
          }
          return;
        }
        if (a.startsWith('pref:color-clear:')) {
          const ck = a.slice(17);
          const colors = { ...prefs.barColors };
          delete colors[ck];
          safeUpdatePrefs({ barColors: colors });
          return;
        }
        if (a.startsWith('pref:kind:')) {
          const kind = a.slice(10);
          const set = new Set(prefs.autoExpandKinds);
          if (set.has(kind)) set.delete(kind); else set.add(kind);
          safeUpdatePrefs({ autoExpandKinds: AUTO_EXPAND_KINDS.filter(k => set.has(k)) });
          return;
        }
        if (a === 'pref:reset-all') {
          safeUpdatePrefs(cloneDefaults());
          return;
        }
        if (a === 'more') { pageLimit += 50; render(); return; }
        if (a === 'Total' || a === 'Delta') { mode = a; render(); return; }
        if (a === 'drawer') { const d = root.querySelector('#drawer'); if (d) d.open = !d.open; return; }
        if (a === 'compact') { notice(transport?.compact ? transport.compact() : 'Open the desktop composer and type /compact'); return; }
        if (a === 'close') { transport?.close?.(); return; }
        if (a === 'reconnect') { await refresh(); return; }
        if (a === 'today' || a === 'month') { view = 'Daily/Weekly'; render(); return; }
        if (a === 'quota') { await loadQuota(true); return; }
      } catch (err) {
        notice(err?.message || String(err));
      }
    };

    const onChange = async e => {
      const target = e.target;
      if (target.matches?.('.session-picker select')) { await chooseSession(target.value); return; }
      if (target.matches?.('#panel-wp-file-input')) { await handleWallpaperFile(target.files?.[0]); target.value = ''; return; }
      if (target.matches?.('[data-req-filter="model"]')) { reqModel = target.value; reqPage = 1; void loadRequests(); return; }
      if (target.matches?.('[data-req-filter="role"]')) { reqRole = target.value; reqPage = 1; void loadRequests(); return; }
      if (target.matches?.('[data-sess-sort]')) { sessSort = target.value; render(); return; }
      if (target.matches?.('[data-sess-search]')) { sessQuery = target.value; render(); return; }
      if (target.matches?.('[data-insights-search]') || target.type === 'search') { query = target.value; render(); return; }
      if (target.matches?.('[data-pref-bool]')) { safeUpdatePrefs({ [target.dataset.prefBool]: Boolean(target.checked) }); return; }
      if (target.matches?.('[data-pref-card-vis]')) {
        const card = target.dataset.prefCardVis;
        const hidden = new Set(prefs.barHidden);
        if (target.checked) hidden.delete(card); else hidden.add(card);
        safeUpdatePrefs({ barHidden: [...hidden] });
        return;
      }
      if (target.matches?.('[data-pref-color]')) {
        safeUpdatePrefs({ barColors: { ...prefs.barColors, [target.dataset.prefColor]: target.value } });
        return;
      }
    };

    const onInput = e => {
      const target = e.target;
      if (target.matches?.('[data-ap-slider]')) {
        const key = target.dataset.apSlider;
        const val = Number(target.value);
        prefs = writePrefs({ ...prefs, panelWallpaper: { ...prefs.panelWallpaper, [key]: val } });
        const strong = target.closest?.('.ap-slider')?.querySelector('strong');
        if (strong) strong.textContent = key === 'blur' ? `${val}px` : `${val}%`;
        applyAppearance();
      }
    };

    const onKeyDown = e => {
      if (e.key === 'Escape' && appearanceOpen) {
        appearanceOpen = false;
        render();
      }
    };

    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', onInput);
    if (typeof document !== 'undefined') document.addEventListener('keydown', onKeyDown);

    const onLanguageChanged = e => {
      if (!e?.detail) return;
      const nextFull = normalizeFull(e.detail);
      const nextShort = normalizeShort(nextFull);
      if (nextFull === fullLocaleCode && nextShort === locale) return;
      fullLocaleCode = nextFull;
      locale = nextShort;
      render();
    };
    const onExternalPrefs = () => {
      if (syncingPrefs) return;
      prefs = readPrefs();
      applyAppearance();
      render();
    };
    const onRatesChanged = () => { void refresh(); };
    const onStorage = e => {
      if (!e?.key || e.key === 'ce-dashboard-prefs' || e.key === 'ce-strip-options') onExternalPrefs();
      else if (e.key === 'ce-locale' && e.newValue) onLanguageChanged({ detail: e.newValue });
    };

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('ce-language', onLanguageChanged);
      window.addEventListener('ce-active-thread', followThread);
      window.addEventListener('ce-prefs-changed', onExternalPrefs);
      window.addEventListener('ce-dashboard-prefs', onExternalPrefs);
      window.addEventListener('ce-rates-changed', onRatesChanged);
      window.addEventListener('storage', onStorage);
    }

    lastRoute = transport?.currentId?.() || null;
    applyAppearance();
    render();
    void refresh();
    void loadWallpaperState();
    if (view === 'Requests') void loadRequests();

    const timer = setInterval(refresh, 5000);
    const clock = setInterval(() => {
      const qv = globalThis.ceQuotaView;
      if (!qv?.formatReset && !qv?.countdown) return;
      for (const el of root.querySelectorAll('[data-reset]')) {
        const sec = Number(el.dataset.reset);
        el.textContent = qv.formatReset
          ? qv.formatReset(sec, el.dataset.resetMode || 'countdown', el.dataset.resetTz || 'auto', fullLocaleCode)
          : qv.countdown(sec);
      }
    }, 1000);

    return () => {
      disposed = true;
      headerLangDispose?.dispose?.();
      settingsLangDispose?.dispose?.();
      usageChart?.dispose?.();
      clearInterval(timer);
      clearInterval(clock);
      root.removeEventListener('click', onClick);
      root.removeEventListener('change', onChange);
      root.removeEventListener('input', onInput);
      if (typeof document !== 'undefined') document.removeEventListener('keydown', onKeyDown);
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('ce-language', onLanguageChanged);
        window.removeEventListener('ce-active-thread', followThread);
        window.removeEventListener('ce-prefs-changed', onExternalPrefs);
        window.removeEventListener('ce-dashboard-prefs', onExternalPrefs);
        window.removeEventListener('ce-rates-changed', onRatesChanged);
        window.removeEventListener('storage', onStorage);
      }
    };
  };

  if (typeof document !== 'undefined' && document.querySelector('[data-codex-enhancer-standalone]')) {
    globalThis.__cePanelBoot(document.querySelector('[data-codex-enhancer-standalone]'), null);
  }
})();
