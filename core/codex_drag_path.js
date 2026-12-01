/**
 * Codex Drag & Drop Local Path Referencer & Document Quick Previewer
 * 专属定制于 macOS Codex (OpenAI Codex Desktop)
 * 存放位置: /Users/coinupup/Documents/CodexEnhancer/core/codex_drag_path.js
 */
(function() {
  'use strict';
  if (window.__codexDragPathInstalled) return;
  window.__codexDragPathInstalled = true;

  console.log('[CodexEnhancer] Global Drag & Drop Unlocker & Path Referencer Active.');

  // 1. 注入轻量样式：包含大图 380px 约束以及拖拽悬停高亮提示
  const style = document.createElement('style');
  style.id = 'codex-enhancer-core-styles';
  style.textContent = `
    .conversation-turn img:not([alt*="avatar"]),
    [data-message-author-role] img:not([alt*="avatar"]) {
      max-height: 380px !important;
      object-fit: contain !important;
      cursor: zoom-in;
      border-radius: 8px;
      transition: transform 0.15s ease;
    }
    .conversation-turn img:not([alt*="avatar"]):hover {
      box-shadow: 0 4px 12px rgba(0,0,0,0.12);
    }
    /* 拖拽文件进入时给输入框赋予发光微边框反馈 */
    .codex-drop-active {
      outline: 2px dashed #10a37f !important;
      outline-offset: 2px !important;
      background: rgba(16, 163, 127, 0.05) !important;
      transition: all 0.15s ease !important;
    }
    /* 拖拽文档后在输入框附近显示的快速阅读胶囊 */
    #codex-quick-read-pill {
      position: fixed;
      z-index: 99999;
      background: #10a37f;
      color: #ffffff;
      padding: 6px 14px;
      border-radius: 20px;
      font-size: 13px;
      font-weight: 500;
      box-shadow: 0 4px 16px rgba(16, 163, 127, 0.4);
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 6px;
      transition: all 0.2s ease;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    #codex-quick-read-pill:hover {
      background: #0d8a6a;
      transform: translateY(-1px);
      box-shadow: 0 6px 20px rgba(16, 163, 127, 0.5);
    }
  `;
  document.head ? document.head.appendChild(style) : document.addEventListener('DOMContentLoaded', () => document.head.appendChild(style));

  // 2. 辅助函数：向目标输入框光标位置安全注入文本并同步 React State
  function insertTextAtTarget(el, text) {
    el.focus();
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? el.value.length;
      const prevVal = el.value;
      const nextVal = prevVal.slice(0, start) + text + prevVal.slice(end);

      // 通过原型链 setter 绕过 React 对 value 的属性劫持
      const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
      if (descriptor && descriptor.set) {
        descriptor.set.call(el, nextVal);
      } else {
        el.value = nextVal;
      }

      el.selectionStart = el.selectionEnd = start + text.length;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      // 针对 contenteditable 或富文本输入框 (ProseMirror / Lexical / Slate)
      let success = false;
      try {
        success = document.execCommand('insertText', false, text);
      } catch (err) {}
      if (!success) {
        el.dispatchEvent(new InputEvent('beforeinput', {
          inputType: 'insertText',
          data: text,
          bubbles: true,
          cancelable: true
        }));
      }
    }
  }

  // 3. 显示快速阅读胶囊
  let activeQuickPill = null;
  function showQuickReadPill(filePath, targetEl) {
    if (activeQuickPill) activeQuickPill.remove();
    const ext = filePath.split('.').pop().toLowerCase();
    if (!['pdf', 'xlsx', 'xls', 'docx', 'pptx', 'csv', 'tsv'].includes(ext)) return;

    const fileName = filePath.split('/').pop();
    const pill = document.createElement('div');
    pill.id = 'codex-quick-read-pill';
    pill.innerHTML = `<span>📖</span> <span>深度阅读: ${fileName.length > 20 ? fileName.slice(0, 18) + '...' : fileName}</span>`;
    
    // 定位在输入框上方
    const rect = targetEl.getBoundingClientRect();
    pill.style.left = `${Math.max(16, rect.left)}px`;
    pill.style.top = `${Math.max(16, rect.top - 42)}px`;

    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (typeof window.__codexOpenDocumentViewer === 'function') {
        window.__codexOpenDocumentViewer(filePath);
      } else {
        alert('正在加载文档阅读器内核，请稍候...');
      }
      pill.remove();
      activeQuickPill = null;
    });

    document.body.appendChild(pill);
    activeQuickPill = pill;

    setTimeout(() => {
      if (activeQuickPill === pill) {
        pill.remove();
        activeQuickPill = null;
      }
    }, 8000);
  }

  // 4. 【核心修复 1】：全局解除系统禁止拖拽限制（彻底杜绝“拖不动”与 🚫 禁止图标）
  // 必须在 window 的捕获阶段无条件放行文件拖拽悬停，告诉操作系统允许接收 Drop
  window.addEventListener('dragenter', (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      const composer = document.querySelector('#prompt-textarea, textarea, [contenteditable="true"], [role="textbox"]');
      if (composer) composer.classList.add('codex-drop-active');
    }
  }, true);

  window.addEventListener('dragover', (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  }, true);

  window.addEventListener('dragleave', (e) => {
    // 鼠标离开窗口或输入区时移除高亮边框
    if (!e.relatedTarget || e.relatedTarget.nodeName === 'HTML') {
      const composer = document.querySelector('.codex-drop-active');
      if (composer) composer.classList.remove('codex-drop-active');
    }
  }, true);

  // 5. 【核心修复 2】：宽松命中 Drop 拦截器（无论落在输入框内还是输入框附近，均自动填入）
  window.addEventListener('drop', (e) => {
    const composerActive = document.querySelector('.codex-drop-active');
    if (composerActive) composerActive.classList.remove('codex-drop-active');

    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) return;

    // 智能探测输入框：优先当前命中目标，其次自动寻址页面可见的 prompt 区域
    let composer = e.target.closest('#prompt-textarea, textarea, [contenteditable="true"], input[type="text"], [role="textbox"]');
    if (!composer) {
      composer = document.querySelector('#prompt-textarea, textarea, [contenteditable="true"], [role="textbox"]');
    }
    if (!composer) return; // 若实在没有输入框则保留原生逻辑

    // 彻底阻止原生把文件作为附件上传
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    const paths = [];
    let lastDocPath = null;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      let p = null;
      // 优先调用 Codex 原生暴露在 window 的 electronBridge
      if (window.electronBridge && typeof window.electronBridge.getPathForFile === 'function') {
        try { p = window.electronBridge.getPathForFile(file); } catch (_) {}
      }
      if (!p && file.path) p = file.path;

      if (p) {
        // 自动标准化 POSIX 路径，带有空格的路径自动包裹双引号
        p = p.replace(/\\/g, '/');
        const formatted = p.includes(' ') ? `"${p}"` : p;
        paths.push(formatted);
        lastDocPath = p;
      }
    }

    if (paths.length > 0) {
      insertTextAtTarget(composer, paths.join(' ') + ' ');
      if (lastDocPath) {
        showQuickReadPill(lastDocPath, composer);
      }
    }
  }, true);

  // 6. 聊天中本地路径点击支持：点击本地文件路径自动唤起阅读器
  document.addEventListener('click', (e) => {
    const target = e.target;
    if (!target) return;
    const text = (target.textContent || '').trim();
    if (text.startsWith('/') && /\.(pdf|xlsx|xls|docx|pptx|csv|tsv)$/i.test(text)) {
      if (typeof window.__codexOpenDocumentViewer === 'function') {
        e.preventDefault();
        e.stopPropagation();
        window.__codexOpenDocumentViewer(text);
      }
    }
  }, true);

})();
