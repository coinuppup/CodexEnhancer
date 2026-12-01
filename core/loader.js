/**
 * Codex Enhancer Master Runtime Loader
 * 部署位置: /Users/coinupup/Documents/CodexEnhancer/core/loader.js
 */
(function() {
  'use strict';
  if (window.__codexEnhancerLoaded) return;
  window.__codexEnhancerLoaded = true;

  console.log('[CodexEnhancer] Master Runtime Loader initializing...');

  const MODULES = [
    '/Users/coinupup/Documents/CodexEnhancer/core/codex_drag_path.js',
    '/Users/coinupup/Documents/CodexEnhancer/core/office_router.js',
    '/Users/coinupup/Documents/CodexEnhancer/core/chat_enhancer.js'
  ];

  async function loadModule(modulePath) {
    try {
      let code = null;
      if (window.antigravityFS && typeof window.antigravityFS.readFileText === 'function') {
        code = await window.antigravityFS.readFileText(modulePath);
      } else if (window.codexEnhancerFS && typeof window.codexEnhancerFS.readFileText === 'function') {
        code = await window.codexEnhancerFS.readFileText(modulePath);
      }

      if (code) {
        const script = document.createElement('script');
        script.textContent = code + `\n//# sourceURL=file://${modulePath}`;
        document.documentElement.appendChild(script);
        script.remove();
        console.log('[CodexEnhancer] Loaded module:', modulePath.split('/').pop());
      } else {
        console.warn('[CodexEnhancer] Empty or unavailable module:', modulePath);
      }
    } catch (err) {
      console.error('[CodexEnhancer] Failed loading module:', modulePath, err);
    }
  }

  async function startAll() {
    for (const mod of MODULES) {
      await loadModule(mod);
    }
    console.log('[CodexEnhancer] All core modules initiated successfully.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startAll, { once: true });
  } else {
    void startAll();
  }
})();
