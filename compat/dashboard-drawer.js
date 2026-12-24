// Mount in the chat window. The sidecar supplies data, not a second window.
globalThis.installCodexDashboardDrawer = transport => {
  let host, dispose, previousFocus, stopThemeSync;

  function readAppearancePrefs() {
    let dash = {};
    try { dash = JSON.parse(localStorage.getItem('ce-dashboard-prefs') || '{}') || {}; } catch {}
    const panelTheme = dash.panelTheme || localStorage.getItem('ce-panel-theme') || 'host';
    let panelWallpaper = dash.panelWallpaper || null;
    if (!panelWallpaper) {
      try { panelWallpaper = JSON.parse(localStorage.getItem('ce-panel-wallpaper') || 'null'); } catch {}
    }
    return { panelTheme, panelWallpaper };
  }

  function applyDrawerAppearance(targetHost, wallpaperUrl) {
    if (!targetHost || !globalThis.__ceTheme?.applyPanelAppearance) return;
    const { panelTheme, panelWallpaper } = readAppearancePrefs();
    const hostTheme = transport.theme?.() || 'dark';
    globalThis.__ceTheme.applyPanelAppearance(targetHost, {
      panelTheme,
      panelWallpaper,
      hostTheme,
      inheritHost: (transport.options?.theme || 'auto') === 'auto',
      wallpaperUrl: wallpaperUrl || targetHost.dataset.ceWallpaperUrl || null,
    });
  }

  const close = () => {
    if (!host) return;
    stopThemeSync?.(); stopThemeSync = null;
    dispose?.(); host.remove(); host = null; dispose = null;
    document.removeEventListener('keydown', onKey);
    previousFocus?.focus({ preventScroll: true });
  };

  function onKey(event) {
    if (event.key !== 'Escape' || document.querySelector('#ce-document-reader')) return;
    if (host?.shadowRoot?.querySelector('#panel-appearance-popover:not([hidden]), .ce-lang-menu:not([hidden])')) return;
    close();
  }

  transport.openDashboard = (initialView = 'Session', currentId = transport.currentId) => {
    if (host) close();
    transport.close();
    previousFocus = document.activeElement?.shadowRoot?.activeElement || document.activeElement;
    host = document.createElement('aside');
    host.id = 'codex-enhancer-dashboard';
    host.setAttribute('aria-label', 'Codex Dashboard');
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = (globalThis.__ceAssets?.dashboardCss || '') +
      ':host{position:fixed;inset:8px 8px 8px auto;width:min(640px,calc(100vw - 16px));z-index:2147483002;background:var(--pulse-background,var(--panel,#141922));color:var(--pulse-foreground,#e7eaf0);border:1px solid var(--pulse-border,var(--line,#343c4c));border-radius:12px;box-shadow:0 12px 44px var(--pulse-shadow,rgba(0,0,0,.42));overflow:hidden;container-type:inline-size;container-name:ce-panel;isolation:isolate}' +
      ':host([data-pulse-wallpaper="on"]) .panel-wp-backdrop{display:block;position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden;background:var(--pulse-background,var(--panel,#141922))}' +
      '#app{position:relative;z-index:1;height:100%;overflow:auto;padding:14px 16px;overscroll-behavior:contain;background:transparent}';

    const wpBackdrop = document.createElement('div');
    wpBackdrop.className = 'panel-wp-backdrop';
    wpBackdrop.setAttribute('aria-hidden', 'true');
    const wpImage = document.createElement('div');
    wpImage.id = 'panel-wp-image';
    wpImage.className = 'panel-wp-image';
    wpImage.dataset.ceWallpaperLayer = '';
    const wpScrim = document.createElement('div');
    wpScrim.className = 'panel-wp-scrim';
    wpBackdrop.append(wpImage, wpScrim);

    const main = document.createElement('section');
    main.id = 'app';
    main.tabIndex = -1;
    shadow.append(style, wpBackdrop, main);
    document.body.append(host);

    applyDrawerAppearance(host);

    const onTheme = () => applyDrawerAppearance(host);
    const onPrefs = () => applyDrawerAppearance(host);
    window.addEventListener('ce-theme', onTheme);
    window.addEventListener('ce-dashboard-prefs', onPrefs);
    window.addEventListener('ce-prefs-changed', onPrefs);
    stopThemeSync = () => {
      window.removeEventListener('ce-theme', onTheme);
      window.removeEventListener('ce-dashboard-prefs', onPrefs);
      window.removeEventListener('ce-prefs-changed', onPrefs);
    };

    dispose = globalThis.__cePanelBoot(main, {
      ...transport,
      close,
      initialView,
      currentId,
      drawerHost: host,
      applyAppearance: wallpaperUrl => {
        if (wallpaperUrl !== undefined && host) {
          if (wallpaperUrl) host.dataset.ceWallpaperUrl = wallpaperUrl;
          else delete host.dataset.ceWallpaperUrl;
        }
        applyDrawerAppearance(host, wallpaperUrl);
      },
    });
    main.focus({ preventScroll: true });
    document.addEventListener('keydown', onKey);
  };

  return () => { close(); delete transport.openDashboard; };
};
