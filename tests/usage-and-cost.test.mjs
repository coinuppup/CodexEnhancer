import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

import { initial, consume } from '../sidecars/panel/parser.mjs';
import { usageSummary } from '../sidecars/panel/analytics.mjs';
import { modelPricingRule, serializePriceRules } from '../sidecars/panel/pricing.mjs';

const USAGE_JS_URL = new URL('../assets/agy/usage.js', import.meta.url);
const USAGE_VIEW_URL = new URL('../sidecars/panel/usage-view.js', import.meta.url);
const COST_VIEW_URL = new URL('../sidecars/panel/cost-view.js', import.meta.url);
const I18N_JS_URL = new URL('../compat/i18n.js', import.meta.url);

// Minimal deterministic browser DOM harness for testing shadow DOM, keyed patching,
// events, styles, localStorage, and i18n without launching a headless browser.
function createMockDom() {
  class MockClassList {
    constructor(el) {
      this._el = el;
      this._set = new Set();
    }
    _syncFromString(str) {
      this._set = new Set(String(str || '').split(/\s+/).filter(Boolean));
    }
    _toString() {
      return [...this._set].join(' ');
    }
    add(...names) { for (const n of names) if (n) this._set.add(n); }
    remove(...names) { for (const n of names) this._set.delete(n); }
    contains(name) { return this._set.has(name); }
    toggle(name, force) {
      if (force === undefined) {
        if (this._set.has(name)) { this._set.delete(name); return false; }
        this._set.add(name); return true;
      }
      if (force) { this._set.add(name); return true; }
      this._set.delete(name); return false;
    }
  }

  class MockStyle {
    constructor() { this._props = new Map(); }
    setProperty(k, v) { this._props.set(String(k), String(v)); }
    getPropertyValue(k) { return this._props.get(String(k)) || ''; }
    removeProperty(k) { this._props.delete(String(k)); }
  }

  function makeDataset(el) {
    return new Proxy({}, {
      get(_t, prop) {
        if (typeof prop !== 'string') return undefined;
        const attr = 'data-' + prop.replace(/[A-Z]/g, m => '-' + m.toLowerCase());
        return el._attrs.has(attr) ? el._attrs.get(attr) : undefined;
      },
      set(_t, prop, value) {
        if (typeof prop !== 'string') return true;
        const attr = 'data-' + prop.replace(/[A-Z]/g, m => '-' + m.toLowerCase());
        el._attrs.set(attr, String(value));
        return true;
      },
      deleteProperty(_t, prop) {
        if (typeof prop !== 'string') return true;
        const attr = 'data-' + prop.replace(/[A-Z]/g, m => '-' + m.toLowerCase());
        el._attrs.delete(attr);
        return true;
      },
    });
  }

  function matchesSelector(el, selector) {
    if (!el || el.nodeType !== 1) return false;
    for (const rawPart of selector.split(',')) {
      const part = rawPart.trim();
      if (!part) continue;
      // Tokenize keeping '>' combinator distinct from descendant whitespace
      const tokens = part.replace(/\s*>\s*/g, ' > ').split(/\s+/).filter(Boolean);
      let idx = tokens.length - 1;
      if (!matchSimple(el, tokens[idx])) continue;
      idx--;
      let cur = el.parentNode;
      let ok = true;
      while (idx >= 0) {
        if (tokens[idx] === '>') {
          idx--;
          if (!cur || !matchSimple(cur, tokens[idx])) { ok = false; break; }
          cur = cur.parentNode;
          idx--;
        } else {
          while (cur && !matchSimple(cur, tokens[idx])) cur = cur.parentNode;
          if (!cur) { ok = false; break; }
          cur = cur.parentNode;
          idx--;
        }
      }
      if (ok) return true;
    }
    return false;
  }

  function matchSimple(el, sel) {
    if (!el || el.nodeType !== 1) return false;
    let rest = sel;
    const tagM = /^[a-zA-Z][\w-]*/.exec(rest);
    if (tagM) {
      if (el.localName !== tagM[0].toLowerCase()) return false;
      rest = rest.slice(tagM[0].length);
    }
    while (rest.length) {
      if (rest[0] === '#') {
        const m = /^#([\w-]+)/.exec(rest);
        if (!m || el.id !== m[1]) return false;
        rest = rest.slice(m[0].length);
      } else if (rest[0] === '.') {
        const m = /^\.([\w-]+)/.exec(rest);
        if (!m || !el.classList.contains(m[1])) return false;
        rest = rest.slice(m[0].length);
      } else if (rest[0] === '[') {
        const m = /^\[([\w-]+)(?:(\^?=)["']?([^"'\]]*)["']?)?\]/.exec(rest);
        if (!m) return false;
        const [, attr, op, val] = m;
        const actual = el.getAttribute(attr);
        if (!op) {
          if (actual === null) return false;
        } else if (op === '=') {
          if (actual !== val) return false;
        } else if (op === '^=') {
          if (actual === null || !actual.startsWith(val)) return false;
        }
        rest = rest.slice(m[0].length);
      } else if (rest.startsWith(':popover-open')) {
        if (!el._popoverOpen) return false;
        rest = rest.slice(':popover-open'.length);
      } else {
        return false;
      }
    }
    return true;
  }

  class MockNode {
    constructor(nodeType, doc) {
      this.nodeType = nodeType;
      this.ownerDocument = doc;
      this.parentNode = null;
      this.childNodes = [];
    }
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === this.ownerDocument || cur === this.ownerDocument?.body) return true;
        cur = cur.parentNode || cur.host || null;
      }
      return false;
    }
    getRootNode() {
      let cur = this;
      while (cur.parentNode) cur = cur.parentNode;
      return cur;
    }
    get children() { return this.childNodes.filter(c => c.nodeType === 1); }
    get firstChild() { return this.childNodes[0] || null; }
    get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { return this.children[this.children.length - 1] || null; }
    get textContent() {
      if (this.nodeType === 3) return this._text;
      return this.childNodes.map(c => c.textContent).join('');
    }
    set textContent(v) {
      const s = String(v ?? '');
      if (this.nodeType === 3) { this._text = s; return; }
      for (const c of this.childNodes) c.parentNode = null;
      this.childNodes = s ? [new MockText(s, this.ownerDocument)] : [];
      for (const c of this.childNodes) c.parentNode = this;
    }
    _attach(node) {
      if (node.nodeType === 11 && !node._isShadow) {
        const items = [...node.childNodes];
        node.childNodes = [];
        items.forEach(c => { c.parentNode = null; });
        return items;
      }
      if (node.parentNode) node.remove();
      return [node];
    }
    append(...items) {
      for (const item of items) {
        const node = typeof item === 'string' ? new MockText(item, this.ownerDocument) : item;
        if (!node) continue;
        for (const n of this._attach(node)) {
          n.parentNode = this;
          this.childNodes.push(n);
        }
      }
    }
    appendChild(node) { this.append(node); return node; }
    prepend(...items) {
      const ref = this.childNodes[0] || null;
      for (const item of items) this.insertBefore(typeof item === 'string' ? new MockText(item, this.ownerDocument) : item, ref);
    }
    insertBefore(node, ref) {
      if (!ref) { this.append(node); return node; }
      const nodes = this._attach(node);
      const idx = this.childNodes.indexOf(ref);
      if (idx < 0) { this.append(...nodes); return node; }
      for (const n of nodes) n.parentNode = this;
      this.childNodes.splice(idx, 0, ...nodes);
      return node;
    }
    replaceChildren(...items) {
      for (const c of this.childNodes) c.parentNode = null;
      this.childNodes = [];
      this.append(...items);
    }
    before(...items) {
      if (!this.parentNode) return;
      for (const item of items) this.parentNode.insertBefore(item, this);
    }
    after(...items) {
      if (!this.parentNode) return;
      const idx = this.parentNode.childNodes.indexOf(this);
      const ref = this.parentNode.childNodes[idx + 1] || null;
      for (const item of items) this.parentNode.insertBefore(item, ref);
    }
    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.childNodes.indexOf(this);
      if (idx >= 0) this.parentNode.childNodes.splice(idx, 1);
      this.parentNode = null;
    }
    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentNode;
      }
      return false;
    }
    querySelectorAll(selector) {
      const out = [];
      const walk = node => {
        for (const child of node.childNodes) {
          if (child.nodeType === 1) {
            if (matchesSelector(child, selector)) out.push(child);
            walk(child);
          }
        }
      };
      walk(this);
      return out;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    getElementById(id) {
      const walk = node => {
        for (const child of node.childNodes) {
          if (child.nodeType === 1) {
            if (child.id === id) return child;
            const found = walk(child);
            if (found) return found;
          }
        }
        return null;
      };
      return walk(this);
    }
  }

  class MockText extends MockNode {
    constructor(text, doc) {
      super(3, doc);
      this._text = String(text ?? '');
    }
  }

  class MockFragment extends MockNode {
    constructor(doc, isShadow = false, host = null) {
      super(11, doc);
      this._isShadow = isShadow;
      this.host = host;
      this._listeners = new Map();
      this.activeElement = null;
    }
    addEventListener(type, fn) {
      const list = this._listeners.get(type) || [];
      list.push(fn);
      this._listeners.set(type, list);
    }
    removeEventListener(type, fn) {
      const list = this._listeners.get(type);
      if (!list) return;
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    }
    dispatchEvent(event) {
      for (const fn of [...(this._listeners.get(event.type) || [])]) fn(event);
      return true;
    }
  }

  class MockElement extends MockNode {
    constructor(tag, doc, ns = 'http://www.w3.org/1999/xhtml') {
      super(1, doc);
      this.localName = tag.toLowerCase();
      this.tagName = tag.toUpperCase();
      this.namespaceURI = ns;
      this._attrs = new Map();
      this.classList = new MockClassList(this);
      this.style = new MockStyle();
      this.dataset = makeDataset(this);
      this._listeners = new Map();
      this.hidden = false;
      this.disabled = false;
      this.tabIndex = 0;
      this._value = '';
      this.placeholder = '';
      this.title = '';
      this.type = '';
      this.shadowRoot = null;
      this._popoverOpen = false;
      this.clientWidth = 520;
      this.clientHeight = 480;
      this.scrollWidth = 520;
      this.scrollHeight = 480;
      this.offsetWidth = 100;
      this.offsetHeight = 24;
      this.offsetTop = 0;
      this.scrollLeft = 0;
      this.scrollTop = 0;
    }
    get id() { return this._attrs.get('id') || ''; }
    set id(v) { this._attrs.set('id', String(v)); }
    get className() { return this.classList._toString(); }
    set className(v) { this.classList._syncFromString(v); this._attrs.set('class', this.className); }
    get value() {
      if (this.localName === 'select') {
        if (this._value) return this._value;
        return this.options[0]?.value || '';
      }
      return this._value;
    }
    set value(v) { this._value = String(v ?? ''); }
    get valueAsNumber() { return this._value === '' ? NaN : Number(this._value); }
    get options() { return this.children.filter(c => c.localName === 'option'); }
    add(opt) { this.append(opt); }
    reportValidity() { return true; }
    setAttribute(name, val) {
      const k = String(name);
      const s = String(val);
      if (k === 'class') { this.className = s; return; }
      if (k === 'hidden') { this.hidden = true; }
      if (k === 'disabled') { this.disabled = true; }
      this._attrs.set(k, s);
    }
    getAttribute(name) {
      const k = String(name);
      if (k === 'class') return this.className || null;
      return this._attrs.has(k) ? this._attrs.get(k) : null;
    }
    hasAttribute(name) { return this._attrs.has(String(name)); }
    removeAttribute(name) {
      const k = String(name);
      if (k === 'hidden') this.hidden = false;
      if (k === 'disabled') this.disabled = false;
      this._attrs.delete(k);
    }
    matches(sel) { return matchesSelector(this, sel); }
    closest(sel) {
      let cur = this;
      while (cur && cur.nodeType === 1) {
        if (cur.matches(sel)) return cur;
        cur = cur.parentNode;
      }
      return null;
    }
    attachShadow() {
      this.shadowRoot = new MockFragment(this.ownerDocument, true, this);
      return this.shadowRoot;
    }
    addEventListener(type, fn) {
      const list = this._listeners.get(type) || [];
      list.push(fn);
      this._listeners.set(type, list);
    }
    removeEventListener(type, fn) {
      const list = this._listeners.get(type);
      if (!list) return;
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    }
    dispatchEvent(event) {
      event.target ??= this;
      event.currentTarget = this;
      event.preventDefault ??= () => {};
      event.stopPropagation ??= () => {};
      event.stopImmediatePropagation ??= () => {};
      event.composedPath ??= () => {
        const path = [];
        let cur = this;
        while (cur) { path.push(cur); cur = cur.parentNode || cur.host || null; }
        return path;
      };
      const handler = this['on' + event.type];
      if (typeof handler === 'function') handler(event);
      for (const fn of [...(this._listeners.get(event.type) || [])]) fn(event);
      return true;
    }
    click() {
      if (this.disabled) return;
      this.dispatchEvent({ type: 'click', target: this });
    }
    focus() {
      const root = this.getRootNode();
      if (root && 'activeElement' in root) root.activeElement = this;
    }
    showPopover() { this._popoverOpen = true; }
    hidePopover() { this._popoverOpen = false; }
    getBoundingClientRect() {
      return { left: 20, top: 20, right: 540, bottom: 500, width: 520, height: 480 };
    }
    getClientRects() { return [this.getBoundingClientRect()]; }
    animate() { return { cancel() {} }; }
  }

  const doc = new MockNode(9, null);
  doc.ownerDocument = doc;
  doc.documentElement = new MockElement('html', doc);
  doc.head = new MockElement('head', doc);
  doc.body = new MockElement('body', doc);
  doc.documentElement.append(doc.head, doc.body);
  doc.append(doc.documentElement);
  doc._listeners = new Map();
  doc.createElement = tag => new MockElement(tag, doc);
  doc.createElementNS = (ns, tag) => new MockElement(tag, doc, ns);
  doc.createTextNode = text => new MockText(text, doc);
  doc.createDocumentFragment = () => new MockFragment(doc);
  doc.addEventListener = (t, fn) => { const l = doc._listeners.get(t) || []; l.push(fn); doc._listeners.set(t, l); };
  doc.removeEventListener = (t, fn) => { const l = doc._listeners.get(t); if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); } };

  const store = new Map();
  const localStorage = {
    getItem: k => (store.has(String(k)) ? store.get(String(k)) : null),
    setItem: (k, v) => { store.set(String(k), String(v)); },
    removeItem: k => { store.delete(String(k)); },
    clear: () => { store.clear(); },
  };

  const winListeners = new Map();
  const windowObj = {
    innerWidth: 1280,
    innerHeight: 800,
    location: { protocol: 'http:', href: 'http://127.0.0.1:18923/', search: '' },
    addEventListener(type, fn) {
      const list = winListeners.get(type) || [];
      list.push(fn);
      winListeners.set(type, list);
    },
    removeEventListener(type, fn) {
      const list = winListeners.get(type);
      if (!list) return;
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    dispatchEvent(event) {
      for (const fn of [...(winListeners.get(event.type) || [])]) fn(event);
      return true;
    },
  };

  class MockCustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  }
  class MockMutationObserver {
    observe() {}
    disconnect() {}
  }

  return {
    document: doc,
    window: windowObj,
    localStorage,
    CustomEvent: MockCustomEvent,
    MutationObserver: MockMutationObserver,
    location: windowObj.location,
    getComputedStyle: () => ({ getPropertyValue: () => '', visibility: 'visible' }),
    matchMedia: () => ({ matches: false }),
    performance: { now: () => Date.now() },
    Intl,
    Map,
    Set,
    Promise,
    JSON,
    Math,
    Date,
    Number,
    String,
    Array,
    Object,
    RegExp,
    Error,
    setTimeout,
    clearTimeout,
    queueMicrotask,
  };
}

async function createSandbox({ loadI18n = true, fetchImpl = null, transport = null } = {}) {
  const env = createMockDom();
  if (fetchImpl) env.fetch = fetchImpl;
  if (transport) env.__ceTransport = transport;
  const ctx = vm.createContext(env);
  ctx.globalThis = ctx;
  ctx.self = ctx;
  ctx.window.document = ctx.document;
  ctx.window.localStorage = ctx.localStorage;
  if (loadI18n) {
    vm.runInContext(await readFile(I18N_JS_URL, 'utf8'), ctx, { filename: 'compat/i18n.js' });
  }
  vm.runInContext(await readFile(USAGE_JS_URL, 'utf8'), ctx, { filename: 'assets/agy/usage.js' });
  vm.runInContext(await readFile(USAGE_VIEW_URL, 'utf8'), ctx, { filename: 'sidecars/panel/usage-view.js' });
  vm.runInContext(await readFile(COST_VIEW_URL, 'utf8'), ctx, { filename: 'sidecars/panel/cost-view.js' });
  return ctx;
}

function buildSampleUsage() {
  const s1 = initial('s1');
  consume(s1, { type: 'turn_context', timestamp: '2026-12-20T04:00:00Z', payload: { turn_id: 't1', model: 'gpt-5.4' } });
  consume(s1, { type: 'token_usage_record', timestamp: '2026-12-20T04:00:05Z', payload: { response_id: 'r1', usage: { input_tokens: 1_000_000, cached_input_tokens: 200_000, output_tokens: 100_000, total_tokens: 1_100_000 } } });
  consume(s1, { type: 'turn_context', timestamp: '2026-12-21T04:00:00Z', payload: { turn_id: 't2', model: 'gpt-5.3-codex' } });
  consume(s1, { type: 'token_usage_record', timestamp: '2026-12-21T04:00:05Z', payload: { response_id: 'r2', usage: { input_tokens: 500_000, cached_input_tokens: 450_000, output_tokens: 200_000, total_tokens: 700_000 } } });
  consume(s1, { type: 'token_usage_record', timestamp: '2026-12-21T04:01:05Z', payload: { response_id: 'r3', usage: { input_tokens: 500_000, cached_input_tokens: 450_000, output_tokens: 100_000, total_tokens: 600_000 } } });

  const s2 = initial('s2');
  consume(s2, { type: 'turn_context', timestamp: '2026-12-22T04:00:00Z', payload: { turn_id: 't3', model: 'gpt-5.4-mini' } });
  consume(s2, { type: 'token_usage_record', timestamp: '2026-12-22T04:00:05Z', payload: { response_id: 'r4', usage: { input_tokens: 400_000, cached_input_tokens: 100_000, output_tokens: 400_000, total_tokens: 800_000 } } });
  consume(s2, { type: 'turn_context', timestamp: '2026-12-22T05:00:00Z', payload: { turn_id: 't4', model: 'unknown-local-model' } });
  consume(s2, { type: 'token_usage_record', timestamp: '2026-12-22T05:00:05Z', payload: { response_id: 'r5', usage: { input_tokens: 200_000, cached_input_tokens: 0, output_tokens: 50_000, total_tokens: 250_000 } } });

  return usageSummary([s1, s2], Date.parse('2026-12-22T08:00:00Z'));
}

test('all 3 browser scripts compile cleanly with vm.Script', async () => {
  for (const [label, url] of [
    ['assets/agy/usage.js', USAGE_JS_URL],
    ['sidecars/panel/usage-view.js', USAGE_VIEW_URL],
    ['sidecars/panel/cost-view.js', COST_VIEW_URL],
  ]) {
    const source = await readFile(url, 'utf8');
    assert.doesNotThrow(() => new vm.Script(source, { filename: label }));
  }
});

test('pure helpers extracted from usage.js: monotonic Bézier, peak detection, tooltip placement, tier merge', async () => {
  const source = await readFile(USAGE_JS_URL, 'utf8');
  const chartBlock = source.match(/\/\/ usage-chart-helpers:start[\s\S]*?\/\/ usage-chart-helpers:end/)?.[0];
  const tierBlock = source.match(/\/\/ usage-model-tiers:start[\s\S]*?\/\/ usage-model-tiers:end/)?.[0];
  assert.ok(chartBlock, 'usage-chart-helpers marker block must exist');
  assert.ok(tierBlock, 'usage-model-tiers marker block must exist');

  const helpers = vm.runInNewContext(`${chartBlock}\n${tierBlock}\n({ usageChartHelpers, usageTierHelpers })`);
  const { buildSmoothBezierPath, placeTooltip, summarizeTooltipModels, presetRange } = helpers.usageChartHelpers;
  const { mergeModelTiers, baseModelName } = helpers.usageTierHelpers;

  // Monotonic Bézier + automatic peak detection
  const pts = [
    { x: 10, y: 140, value: 10, label: '12/1' },
    { x: 50, y: 20, value: 500, label: '12/2' },
    { x: 90, y: 140, value: 10, label: '12/3' },
  ];
  const bez = buildSmoothBezierPath(pts, 150);
  assert.ok(bez.linePath.startsWith('M 10 140 C '));
  assert.ok(bez.areaPath.endsWith('L 10 150 Z'));
  assert.equal(bez.peak.index, 1);
  assert.equal(bez.peak.value, 500);
  assert.equal(bez.peak.label, '12/2');
  // Every control point Y must stay within [20, 140] (no overshoot)
  for (const [, yStr] of bez.linePath.matchAll(/C [\d.]+ ([\d.]+), [\d.]+ ([\d.]+),/g)) {
    const y = Number(yStr);
    assert.ok(y >= 20 && y <= 140, `control point y=${y} overshot segment`);
  }

  // Side-placed tooltip prefers right/left over covering the bar
  const bounds = { left: 0, top: 0, right: 600, bottom: 400 };
  const barLeft = { left: 60, right: 90, top: 100, bottom: 260, width: 30, height: 160 };
  const barRight = { left: 520, right: 550, top: 100, bottom: 260, width: 30, height: 160 };
  const tip = { width: 180, height: 120 };
  const posR = placeTooltip(barLeft, tip, bounds);
  assert.equal(posR.side, 'right');
  assert.ok(posR.left >= barLeft.right, 'tooltip must not cover bar');
  const posL = placeTooltip(barRight, tip, bounds);
  assert.equal(posL.side, 'left');
  assert.ok(posL.left + tip.width <= barRight.left, 'tooltip must not cover bar on right edge');

  // Tooltip model cap preserves activeModel
  const many = Array.from({ length: 9 }, (_, i) => [`m${i}`, { total: (9 - i) * 100 }]);
  const capped = summarizeTooltipModels(many, 'm8', 6);
  assert.equal(capped.visible.length, 6);
  assert.ok(capped.visible.some(([m]) => m === 'm8'));
  assert.equal(capped.restCount, 3);

  // Merge model tiers
  assert.equal(baseModelName('GPT-5.4 (High)'), 'GPT-5.4');
  const { merged, changed } = mergeModelTiers(
    {
      'GPT-5.4': { total: 100, requests: 1, uncached: 50, cacheRead: 30, cacheWrite: 0, output: 20 },
      'GPT-5.4 (High)': { total: 200, requests: 2, uncached: 100, cacheRead: 60, cacheWrite: 0, output: 40 },
    },
    n => n,
    baseModelName
  );
  assert.equal(changed, true);
  assert.equal(merged['GPT-5.4'].total, 300);
  assert.equal(merged['GPT-5.4'].tiers.High.total, 200);
  assert.deepEqual({ ...presetRange('90d', '2026-12-22') }, { from: '2026-09-24', to: '2026-12-22' });
});

test('usage chart: #usage-embed contract, keyed DOM patching, Bars|Curve + peak-badge + >90d shortcut, ratio-bar, sortable Est. Cost table, sqrt heatmap', async () => {
  const ctx = await createSandbox({ loadI18n: true });
  ctx.__ceI18n.setLocale('en');

  const mount = ctx.document.createElement('div');
  ctx.document.body.append(mount);

  const view = ctx.codexUsageView({
    locale: 'en',
    onRefresh: async () => {},
  });

  const usage = buildSampleUsage();
  view.show(mount, usage, 'details');

  // Preserve #usage-embed > div shadowRoot contract
  const embedHost = mount.querySelector('#usage-embed > div');
  assert.ok(embedHost?.shadowRoot, 'expected #usage-embed > div with shadowRoot');
  const sr = embedHost.shadowRoot;
  assert.equal(sr.getElementById('title').textContent, 'Token usage');

  // Ratio bar (3-color New input / Cache read / Output)
  assert.equal(sr.getElementById('ratio-strip').hidden, false);
  const wUncached = parseFloat(sr.getElementById('ratio-seg-uncached').style.width);
  const wCache = parseFloat(sr.getElementById('ratio-seg-cache').style.width);
  const wOut = parseFloat(sr.getElementById('ratio-seg-output').style.width);
  assert.ok(wUncached > 0 && wCache > 0 && wOut > 0);
  assert.ok(Math.abs(wUncached + wCache + wOut - 100) < 0.2, 'ratio bar widths must sum to 100%');

  // Pool strip routes OpenAI/Codex models (gpt-5.4, gpt-5.3-codex, gpt-5.4-mini) to Codex pool, NOT Claude / 3p
  const poolText = sr.getElementById('pool-strip').textContent;
  assert.match(poolText, /Codex/);
  assert.doesNotMatch(poolText, /Claude \/ 3p/);

  // Est. Cost column & KPI metric-cost visible from usageSummary() modelCosts
  const headText = sr.getElementById('table-head').textContent;
  assert.match(headText, /Est\. cost/);
  assert.match(headText, /Calls/);
  const costSortBtn = sr.querySelector('[data-table-sort="cost"]');
  assert.equal(costSortBtn.hidden, false);
  assert.ok(sr.getElementById('totals').textContent.includes('$'), 'KPI totals should display estimated cost');

  // Capture DOM node references before in-place refresh and sort
  const rowRefsBefore = new Map(
    sr.getElementById('table-body').children.map(tr => [tr.dataset.model, tr])
  );
  const totalCardRefsBefore = [...sr.getElementById('totals').children];
  assert.equal(rowRefsBefore.size, 4);

  // Default sort = Tokens descending: GPT-5.3 Codex (1.3M) > GPT-5.4 (1.1M) > GPT-5.4 Mini (800K) > unknown-local-model (250K)
  const getOrder = () => sr.getElementById('table-body').children.map(tr => tr.dataset.model);
  assert.deepEqual(getOrder(), ['GPT-5.3 Codex', 'GPT-5.4', 'GPT-5.4 Mini', 'unknown-local-model']);

  // Sort by Est. Cost: GPT-5.3 Codex ($4.5325) > GPT-5.4 ($3.55) > GPT-5.4 Mini ($2.0325) > unknown-local-model (unpriced last)
  costSortBtn.click();
  assert.equal(costSortBtn.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(getOrder(), ['GPT-5.3 Codex', 'GPT-5.4', 'GPT-5.4 Mini', 'unknown-local-model']);
  // Verify exact DOM identity preserved (keyed in-place patching)
  for (const tr of sr.getElementById('table-body').children) {
    assert.strictEqual(tr, rowRefsBefore.get(tr.dataset.model), 'row DOM node should be patched in-place');
  }

  // Sort by Output: GPT-5.4 Mini (400k) > GPT-5.3 Codex (300k) > GPT-5.4 (100k) > unknown-local-model (50k)
  sr.querySelector('[data-table-sort="output"]').click();
  assert.deepEqual(getOrder(), ['GPT-5.4 Mini', 'GPT-5.3 Codex', 'GPT-5.4', 'unknown-local-model']);

  // Sort by Cache hit: GPT-5.3 Codex (90%) > GPT-5.4 Mini (25%) > GPT-5.4 (20%) > unknown-local-model (0%)
  sr.querySelector('[data-table-sort="hit"]').click();
  assert.deepEqual(getOrder(), ['GPT-5.3 Codex', 'GPT-5.4 Mini', 'GPT-5.4', 'unknown-local-model']);

  // Click sortable <th> column header to toggle ascending/descending in-place
  const callsTh = sr.querySelector('th[data-sort-col="requests"]');
  assert.ok(callsTh);
  callsTh.click();
  assert.equal(callsTh.getAttribute('aria-sort'), 'descending');
  assert.equal(getOrder()[0], 'GPT-5.3 Codex'); // 2 calls vs 1 call
  callsTh.click();
  assert.equal(callsTh.getAttribute('aria-sort'), 'ascending');
  assert.equal(getOrder()[3], 'GPT-5.3 Codex');

  // Live refresh preserves KPI card DOM identity (zero flicker)
  const updatedUsage = { ...usage, todayTokens: usage.todayTokens + 50_000, totalTokens: usage.totalTokens + 50_000 };
  view.show(mount, updatedUsage, 'details');
  const totalCardRefsAfter = [...sr.getElementById('totals').children];
  totalCardRefsBefore.forEach((node, i) => assert.strictEqual(totalCardRefsAfter[i], node));

  // Bars | Curve toggle + monotonic Bézier gradient SVG + peak-badge
  const curveBtn = sr.querySelector('[data-chart-mode="curve"]');
  curveBtn.click();
  assert.equal(curveBtn.getAttribute('aria-pressed'), 'true');
  assert.ok(sr.querySelector('.curve-stage'), 'expected .curve-stage');
  assert.ok(sr.querySelector('svg.curve-svg'), 'expected svg.curve-svg');
  assert.ok(sr.getElementById('usage-curve-grad'), 'expected linearGradient #usage-curve-grad');
  assert.ok(sr.querySelector('path.curve-area'), 'expected curve area path');
  assert.ok(sr.querySelector('path.curve-line'), 'expected curve line path');
  const peakBadge = sr.querySelector('.peak-badge');
  assert.ok(peakBadge, 'expected automatic .peak-badge');
  assert.match(peakBadge.textContent, /1\.3M/);

  // >90d heatmap shortcut in Curve mode
  const longSpanUsage = {
    ...usage,
    firstDate: '2026-08-01',
    days: [
      { date: '2026-08-01', models: { 'gpt-5.4': { total: 500_000, uncached: 400_000, cacheRead: 50_000, cacheWrite: 0, output: 50_000, requests: 1 } } },
      ...usage.days,
    ],
  };
  view.show(mount, longSpanUsage, 'details');
  sr.querySelector('[data-period="month"]').click();
  const heatHint = sr.getElementById('curve-heat-hint');
  assert.equal(heatHint.hidden, false, '>90d curve should show calendar heatmap shortcut');
  heatHint.click();
  assert.equal(sr.getElementById('overview').hidden, false, 'clicking >90d shortcut switches to overview heatmap');

  // sqrt heatmap scaling: 25% of max => level 2 (sqrt(0.25)*4 = 2), 100% => level 4
  const sqrtUsage = {
    scope: 'local',
    today: '2026-12-22',
    firstDate: '2026-12-20',
    timeZone: 'Asia/Shanghai',
    todayTokens: 1000,
    weekTokens: 1250,
    monthTokens: 1250,
    totalTokens: 1250,
    requests: 2,
    models: ['gpt-5.4'],
    days: [
      { date: '2026-12-21', models: { 'gpt-5.4': { total: 250, uncached: 200, cacheRead: 0, cacheWrite: 0, output: 50, requests: 1 } } },
      { date: '2026-12-22', models: { 'gpt-5.4': { total: 1000, uncached: 800, cacheRead: 0, cacheWrite: 0, output: 200, requests: 1 } } },
    ],
  };
  view.show(mount, sqrtUsage, 'overview');
  const heatButtons = sr.getElementById('heat').children;
  const levels = heatButtons.map(b => b.dataset.level).filter(l => l !== '0');
  assert.ok(levels.includes('2'), '25% of max should map to level 2 under sqrt scaling');
  assert.ok(levels.includes('4'), '100% of max should map to level 4');

  // ce-dashboard-prefs hook: estimatedCost=false hides cost column & cost sort dynamically
  view.show(mount, usage, 'details');
  assert.equal(sr.querySelector('[data-table-sort="cost"]').hidden, false);
  ctx.localStorage.setItem('ce-dashboard-prefs', JSON.stringify({ estimatedCost: false }));
  ctx.window.dispatchEvent(new ctx.CustomEvent('ce-prefs-changed', { detail: { estimatedCost: false } }));
  assert.equal(sr.querySelector('[data-table-sort="cost"]').hidden, true);
  assert.doesNotMatch(sr.getElementById('table-head').textContent, /Est\. cost/);

  ctx.localStorage.setItem('ce-dashboard-prefs', JSON.stringify({ estimatedCost: true }));
  ctx.window.dispatchEvent(new ctx.CustomEvent('ce-prefs-changed', { detail: { estimatedCost: true } }));
  assert.equal(sr.querySelector('[data-table-sort="cost"]').hidden, false);

  view.dispose();
});

test('usage chart supports all 12 locales via __ceI18n and graceful fallback without __ceI18n', async () => {
  const ctx = await createSandbox({ loadI18n: true });
  const mount = ctx.document.createElement('div');
  ctx.document.body.append(mount);
  const usage = buildSampleUsage();
  const view = ctx.codexUsageView({ onRefresh: async () => {} });
  view.show(mount, usage, 'details');
  const sr = mount.querySelector('#usage-embed > div').shadowRoot;

  for (const loc of ctx.__ceI18n.LOCALES) {
    view.setLocale(loc.code);
    const title = sr.getElementById('title').textContent;
    const curveLbl = sr.querySelector('[data-chart-mode="curve"]').textContent;
    assert.ok(title && title !== 'usageOverviewTitle', `locale ${loc.code} title must translate`);
    assert.ok(curveLbl && curveLbl !== 'usageChartCurve', `locale ${loc.code} curve button must translate`);
  }
  view.dispose();

  // Fallback mode WITHOUT globalThis.__ceI18n and WITH legacy minimal chartLanguage
  const bareCtx = await createSandbox({ loadI18n: false });
  const bareMount = bareCtx.document.createElement('div');
  bareCtx.document.body.append(bareMount);
  const legacyLang = {
    get language() { return 'zh-CN'; },
    t(key) { return ({ poolOther: 'Codex' })[key] || key; },
  };
  const bareView = bareCtx.codexUsageView({ language: legacyLang, onRefresh: async () => {} });
  bareView.show(bareMount, usage, 'details');
  const bareSr = bareMount.querySelector('#usage-embed > div').shadowRoot;
  assert.equal(bareSr.getElementById('title').textContent, '用量统计');
  assert.equal(bareSr.querySelector('[data-chart-mode="curve"]').textContent, '曲线');
  assert.match(bareSr.getElementById('table-body').textContent, /GPT-5\.4/);
  bareView.dispose();
});

test('usage chart merges Codex & Claude model tiers and sums normalized modelCosts', async () => {
  const ctx = await createSandbox({ loadI18n: true });
  const mount = ctx.document.createElement('div');
  ctx.document.body.append(mount);
  const data = {
    scope: 'local',
    today: '2026-12-22',
    firstDate: '2026-12-22',
    timeZone: 'Asia/Shanghai',
    todayTokens: 300_000,
    weekTokens: 300_000,
    monthTokens: 300_000,
    totalTokens: 300_000,
    requests: 2,
    models: ['gpt-5.4', 'gpt-5.4-high'],
    estimatedCostUsd: 3.0,
    modelCosts: {
      'gpt-5.4': { estimatedCostUsd: 1.0, rateKey: 'gpt-5.4', priced: true, source: 'builtin' },
      'gpt-5.4-high': { estimatedCostUsd: 2.0, rateKey: 'gpt-5.4', priced: true, source: 'builtin' },
    },
    days: [{
      date: '2026-12-22',
      estimatedCostUsd: 3.0,
      models: {
        'gpt-5.4': { total: 100_000, uncached: 80_000, cacheRead: 10_000, cacheWrite: 0, output: 10_000, requests: 1 },
        'gpt-5.4-high': { total: 200_000, uncached: 160_000, cacheRead: 20_000, cacheWrite: 0, output: 20_000, requests: 1 },
      },
    }],
  };
  const view = ctx.codexUsageView({ locale: 'en', onRefresh: async () => {} });
  view.show(mount, data, 'details');
  const sr = mount.querySelector('#usage-embed > div').shadowRoot;

  // Merged by default: 1 row with $3.00 combined cost and 2 tiers badge
  assert.equal(sr.getElementById('table-body').children.length, 1);
  assert.match(sr.getElementById('table-body').textContent, /GPT-5\.4.*2 tiers.*\$3\.00/);

  // Toggle merge off -> 2 separate rows ($2.00 and $1.00)
  sr.getElementById('tier-merge-toggle').click();
  assert.equal(sr.getElementById('table-body').children.length, 2);
  assert.match(sr.getElementById('table-body').textContent, /\$2\.00/);
  assert.match(sr.getElementById('table-body').textContent, /\$1\.00/);
  view.dispose();
});

test('cost-view: built-in OpenAI/Codex pricing out of the box, (Built-in) vs (Custom override) badges, ce-model-rates-v1 priority, Reset to built-in', async () => {
  const rpcCalls = [];
  const transport = {
    call: async (method, args) => {
      rpcCalls.push({ method, args });
      if (method === 'pricing') return { rules: serializePriceRules(), userRates: {} };
      return true;
    },
  };
  const ctx = await createSandbox({ loadI18n: true, transport });
  ctx.__ceI18n.setLocale('en');
  ctx.codexCostView.resetCache();

  // Verify rule matching parity with backend pricing.mjs for major OpenAI/Codex, Gemini & Claude slugs
  const serverRules = serializePriceRules();
  for (const slug of [
    'gpt-5.4', 'gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-5.3-codex', 'gpt-5.2-codex',
    'gpt-5.1-codex', 'gpt-5.1-codex-mini', 'gpt-5.1-codex-max', 'gpt-5', 'gpt-5-mini',
    'codex-mini-latest', 'gpt-4.1', 'gpt-4o', 'o3', 'o3-pro', 'o4-mini',
    'gemini-4-neon', 'gemini-4-carbon', 'gemini-4-hydrogen', 'claude-sonnet-4.6', 'claude-opus-4.6',
  ]) {
    const backendRule = modelPricingRule(slug);
    const clientRule = ctx.codexCostView.matchBuiltInRule(slug, serverRules);
    assert.ok(clientRule, `expected client rule for ${slug}`);
    assert.equal(clientRule.key, backendRule.key, `rule key mismatch for ${slug}`);
    assert.equal(clientRule.input, backendRule.input, `input rate mismatch for ${slug}`);
    assert.equal(clientRule.output, backendRule.output, `output rate mismatch for ${slug}`);
  }

  const ui = (_zh, en) => en;
  const usage = {
    days: [{
      date: '2026-12-22',
      models: {
        // 1M uncached * $2.50 + 1M cacheRead * $0.25 + 1M output * $15.00 = $17.75
        'gpt-5.4': { total: 3_000_000, uncached: 1_000_000, cacheRead: 1_000_000, cacheWrite: 0, output: 1_000_000, requests: 10 },
        // 1M uncached * $1.75 + 0 cacheRead + 1M output * $14.00 = $15.75
        'gpt-5.3-codex': { total: 2_000_000, uncached: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 1_000_000, requests: 10 },
      },
    }],
  };

  const el = ctx.codexCostView(usage, ui, { pricing: { rules: serverRules, userRates: {} }, transport });
  assert.equal(el.className, 'cost-settings');

  // Out-of-the-box built-in total: $17.75 + $15.75 = $33.50 (NO "Missing rates"!)
  const summary = el.querySelector('summary');
  assert.doesNotMatch(summary.textContent, /Missing rates/i);
  assert.match(summary.textContent, /\$33\.50/);

  // Both models display (Built-in) badge
  const rows = el.querySelectorAll('.cost-model-row');
  assert.equal(rows.length, 2);
  for (const row of rows) {
    const badge = row.querySelector('.cost-badge');
    assert.equal(badge.dataset.rateSource, 'builtin');
    assert.match(badge.textContent, /\(Built-in\)/);
  }

  // Select gpt-5.4 and verify Reset button is disabled when using built-in
  const select = el.querySelector('select');
  select.value = 'gpt-5.4';
  select.dispatchEvent({ type: 'change' });
  const resetBtn = el.querySelector('[data-action="reset-model-rate"]');
  assert.equal(resetBtn.disabled, true);
  assert.equal(el.querySelector('[data-role="selected-badge"]').dataset.rateSource, 'builtin');

  // Enter a custom override for gpt-5.4 uncached input: $10/1M (was $2.50 -> +$7.50 => $41.00 total)
  const uncachedInput = el.querySelector('input[data-rate-field="uncached"]');
  uncachedInput.value = '10';
  uncachedInput.dispatchEvent({ type: 'change' });

  // Verify persistence in ce-model-rates-v1, badge flip to (Custom override), higher priority cost, and Reset enabled
  const saved = JSON.parse(ctx.localStorage.getItem('ce-model-rates-v1'));
  assert.deepEqual(saved['gpt-5.4'], [10, null, null, null]);
  assert.match(summary.textContent, /\$41\.00/);
  assert.equal(el.querySelector('[data-role="selected-badge"]').dataset.rateSource, 'custom');
  assert.match(el.querySelector('[data-role="selected-badge"]').textContent, /\(Custom override\)/);
  assert.equal(resetBtn.disabled, false);
  assert.ok(rpcCalls.some(c => c.method === 'preference' && c.args.key === 'ce-model-rates-v1'));

  // Click per-model "Reset to built-in" button -> restores $33.50 and (Built-in) badge
  resetBtn.click();
  const afterReset = JSON.parse(ctx.localStorage.getItem('ce-model-rates-v1'));
  assert.equal(afterReset['gpt-5.4'], undefined);
  assert.match(summary.textContent, /\$33\.50/);
  assert.equal(el.querySelector('[data-role="selected-badge"]').dataset.rateSource, 'builtin');
  assert.match(el.querySelector('[data-role="selected-badge"]').textContent, /\(Built-in\)/);
  assert.equal(resetBtn.disabled, true);
});

test('cost-view: works with legacy 2-arg call + async /api/pricing hydration and mixed unpriced models', async () => {
  let fetchedPricing = 0;
  const fetchImpl = async url => {
    if (url === '/api/pricing') {
      fetchedPricing++;
      return { ok: true, json: async () => ({ rules: serializePriceRules(), userRates: {} }) };
    }
    return { ok: false };
  };
  const ctx = await createSandbox({ loadI18n: false, fetchImpl });
  ctx.codexCostView.resetCache();

  const ui = (_zh, en) => en;
  const usage = {
    days: [{
      date: '2026-12-22',
      models: {
        'gpt-5.4-mini': { total: 1_000_000, uncached: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 0, requests: 1 },
        'my-private-model': { total: 1_000_000, uncached: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 0, requests: 1 },
      },
    }],
  };

  // Legacy 2-argument invocation (exactly how existing app.js calls codexCostView(snapshot.usage, ui))
  const el = ctx.codexCostView(usage, ui);
  // Immediately shows $0.75 for gpt-5.4-mini + (1 unpriced) without waiting for network
  assert.match(el.querySelector('summary').textContent, /\$0\.75.*1 unpriced/);

  await new Promise(r => setTimeout(r, 10));
  assert.equal(fetchedPricing, 1, 'should hydrate /api/pricing once');

  // Second render reuses cached remote pricing (no duplicate fetch)
  ctx.codexCostView(usage, ui);
  await new Promise(r => setTimeout(r, 10));
  assert.equal(fetchedPricing, 1, 'cached /api/pricing should prevent repeated fetches');

  // Adding a custom rate for my-private-model resolves the unpriced warning completely
  const select = el.querySelector('select');
  select.value = 'my-private-model';
  select.dispatchEvent({ type: 'change' });
  const uncachedInput = el.querySelector('input[data-rate-field="uncached"]');
  uncachedInput.value = '2';
  uncachedInput.dispatchEvent({ type: 'change' });
  assert.match(el.querySelector('summary').textContent, /\$2\.75/);
  assert.doesNotMatch(el.querySelector('summary').textContent, /unpriced/i);
});
