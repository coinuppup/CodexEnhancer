import { projectFiles } from './project-files.mjs';
import { preferences } from './preferences.mjs';
import { quotaReader } from '../sidecars/panel/account-quota.mjs';
import { readFile, realpath } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export const BINDING = '__codexEnhancerCallV1';
const run = promisify(execFile);

async function openCodexThread(id) {
  const url = `codex://threads/${id}`;
  if (process.platform === 'darwin') {
    await run('/usr/bin/open', ['-b', 'com.openai.codex', url], { timeout: 5000 });
  } else if (process.platform === 'win32') {
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Start-Process -FilePath '${url}'`],
      { windowsHide: true, timeout: 5000 });
  } else {
    throw new Error('Open this conversation from the Codex sidebar.');
  }
}

const SUPPORTED_LOCALE_VALUES = new Set([
  'en',
  'zh',
  'tw',
  'zh-CN',
  'zh-TW',
  'ja',
  'ko',
  'de',
  'es',
  'fr',
  'pt-BR',
  'ru',
  'tr',
  'vi',
]);

export const BUNDLE_SCRIPTS = Object.freeze([
  { path: './i18n.js', optional: false },
  { path: './theme.js', optional: false },
  { path: '../assets/agy/quota-forecast.js', optional: false },
  { path: '../sidecars/panel/quota-view.js', optional: false },
  { path: './inline-panel.js', optional: false },
  { path: './strip-options.js', optional: false },
  { path: './composer.js', optional: false },
  { path: './auto-expand.js', optional: true },
  { path: './injected.js', optional: false },
  { path: './pdf-links.js', optional: false },
  { path: '../assets/agy/usage.js', optional: false },
  { path: '../sidecars/panel/usage-view.js', optional: false },
  { path: '../sidecars/panel/cost-view.js', optional: false },
  { path: '../sidecars/panel/app.js', optional: false },
  { path: './dashboard-drawer.js', optional: false },
  { path: './composer-drag.js', optional: false },
  { path: './file-palette.js', optional: false },
  { path: './document-bridge.js', optional: false },
  { path: './turn-cards.js', optional: false },
]);

async function readScriptEntry(entry) {
  try {
    return await readFile(new URL(entry.path, import.meta.url), 'utf8');
  } catch (error) {
    if (entry.optional && error?.code === 'ENOENT') return '';
    throw error;
  }
}

export async function loadBundleSources() {
  const parts = await Promise.all(BUNDLE_SCRIPTS.map(readScriptEntry));
  return parts.filter(Boolean);
}

function composerOrigin(url, fixtureOrigin) {
  const page = new URL(url);
  if (page.protocol === 'app:') return page.hostname === '-';
  return page.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(page.hostname) && page.origin === fixtureOrigin;
}

export function validTarget(target, port, fixtureOrigin = null) {
  try {
    const ws = new URL(target.webSocketDebuggerUrl);
    return target.type === 'page'
      && ws.protocol === 'ws:'
      && ['127.0.0.1', 'localhost'].includes(ws.hostname)
      && Number(ws.port) === port
      && composerOrigin(target.url, fixtureOrigin);
  } catch {
    return false;
  }
}

export class Connection {
  constructor(ws, onEvent) {
    this.ws = ws;
    this.pending = new Map();
    this.id = 0;
    ws.addEventListener('message', e => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.id) {
        const p = this.pending.get(m.id);
        if (p) {
          clearTimeout(p.timer);
          this.pending.delete(m.id);
          m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
        }
      } else {
        onEvent(m);
      }
    });
    ws.addEventListener('close', () => this.dispose());
  }

  call(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('CDP timeout: ' + method));
      }, 5000);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (e) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(e);
      }
    });
  }

  dispose() {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error('CDP disconnected'));
    }
    this.pending.clear();
  }
}

export async function dispatchRpcMethod(q, ctx) {
  const {
    prefs,
    store,
    files,
    roots,
    granted,
    grantDocument,
    loadQuota,
    openThread = openCodexThread,
    requestLogs,
    liveSessions,
    pricing,
    wallpaperGet,
    wallpaperSave,
    wallpaperDelete,
    c,
    clients,
    executionContextId,
  } = ctx;

  if (q.method === 'preference') {
    await prefs.set(q.args?.key, q.args?.value);
    if (q.args.key === 'ce-locale' && SUPPORTED_LOCALE_VALUES.has(q.args.value)) {
      store.language = q.args.value;
      for (const peer of clients.values()) {
        if (peer.c !== c) {
          void peer.c.call('Runtime.evaluate', {
            expression: 'globalThis.__ceSyncLanguage?.(' + JSON.stringify(store.language) + ')',
          }).catch(() => {});
        }
      }
    } else {
      for (const peer of clients.values()) {
        if (peer.c !== c) {
          void peer.c.call('Runtime.evaluate', {
            expression: `globalThis.__ceSyncPreference?.(${JSON.stringify(q.args.key)},${JSON.stringify(q.args.value)})`,
          }).catch(() => {});
        }
      }
    }
    return true;
  }
  if (q.method === 'preferences') return prefs.values;
  if (q.method === 'ping') return true;
  if (q.method === 'fileProjects') return await files.projects(q.args?.thread ? store.detail(q.args.thread)?.cwd : null, q.args?.workspace);
  if (q.method === 'projectFolder') return await files.list(q.args);
  if (q.method === 'chooseProjectFolder') return await files.choose();
  if (q.method === 'openThread') {
    const id = q.args?.id;
    if (typeof id !== 'string' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)) throw new Error('Invalid conversation ID');
    await openThread(id);
    return true;
  }
  if (q.method === 'parentProjectFolder') return files.parent(q.args);
  if (q.method === 'removeProjectFolder') { await files.remove(q.args?.root); return true; }
  if (q.method === 'restoreProjectFolders') { await files.restore(); return true; }
  if (q.method === 'openLinkedPdf') {
    const path = q.args?.path;
    if (typeof path !== 'string' || !path.toLowerCase().endsWith('.pdf') || !grantDocument) throw new Error('Not a PDF');
    const resolved = await realpath(path);
    if (!resolved.toLowerCase().endsWith('.pdf')) throw new Error('Not a PDF');
    return await grantDocument(resolved, roots, granted);
  }
  if (q.method === 'snapshot') return store.snapshot(q.args?.session);
  if (q.method === 'session') return store.detail(q.args?.id);
  if (q.method === 'filePaths') {
    const count = q.args?.count;
    if (!Number.isInteger(count) || count < 1 || count > 100) throw new Error('Invalid file count');
    const data = [];
    for (let index = 0; index < count; index++) {
      const object = await c.call('Runtime.evaluate', {
        expression: `globalThis.__ceDroppedFiles?.[${index}]`,
        contextId: executionContextId,
      });
      if (!object.result?.objectId) throw new Error('File object unavailable');
      try {
        const file = await c.call('DOM.getFileInfo', { objectId: object.result.objectId });
        if (!file.path) throw new Error('Native file path unavailable');
        const path = await realpath(file.path);
        granted.add(path);
        data.push(path);
      } finally {
        await c.call('Runtime.releaseObject', { objectId: object.result.objectId }).catch(() => {});
      }
    }
    return data;
  }
  if (q.method === 'openDocument') {
    if (!grantDocument) throw new Error('Document reader unavailable');
    return await grantDocument(q.args?.path, roots, granted);
  }
  if (q.method === 'quota') return await loadQuota(q.args?.force===true?{force:true}:undefined);
  if (q.method === 'requestLogs') {
    if (typeof requestLogs === 'function') return await requestLogs(q.args || {});
    if (typeof store.requestLogs === 'function') return await store.requestLogs(q.args || {});
    return { items: [], total: 0, page: 1, pageSize: 50, models: [], roles: [] };
  }
  if (q.method === 'liveSessions') {
    if (typeof liveSessions === 'function') return await liveSessions();
    if (typeof store.liveSessions === 'function') return await store.liveSessions();
    return { runningCount: 0, sessions: [] };
  }
  if (q.method === 'pricing') {
    if (typeof pricing === 'function') return await pricing();
    if (typeof store.pricing === 'function') return await store.pricing();
    return { rules: [], userRates: {} };
  }
  if (q.method === 'wallpaperGet') {
    if (typeof wallpaperGet === 'function') return await wallpaperGet();
    return null;
  }
  if (q.method === 'wallpaperSave') {
    if (typeof wallpaperSave === 'function') return await wallpaperSave(q.args || {});
    return { ok: false, error: 'Wallpaper store unavailable' };
  }
  if (q.method === 'wallpaperDelete') {
    if (typeof wallpaperDelete === 'function') return await wallpaperDelete();
    return { ok: false };
  }
  throw new Error('Unknown method');
}

export async function startRuntime(store, {
  port = 9229,
  roots = [],
  grantDocument = null,
  hostOrigin = null,
  preferenceFile,
  files = projectFiles({ roots }),
  loadQuota = quotaReader(),
  openThread = openCodexThread,
  requestLogs = null,
  liveSessions = null,
  pricing = null,
  wallpaperGet = null,
  wallpaperSave = null,
  wallpaperDelete = null,
} = {}) {
  const prefs = await preferences(preferenceFile);
  store.language = prefs.values['ce-locale'] || 'zh';
  const clients = new Map();
  let stopped = false, busy = false, lastDiagnostic;

  const css = (await Promise.all(
    ['../assets/agy/cards.css', './inline.css', '../sidecars/panel/quota.css']
      .map(path => readFile(new URL(path, import.meta.url), 'utf8'))
  )).join('\n');
  const dashboardCss = (await Promise.all(
    ['styles.css', 'quota.css']
      .map(f => readFile(new URL('../sidecars/panel/' + f, import.meta.url), 'utf8'))
  )).join('\n');
  const bundleParts = await loadBundleSources();
  const bundleBody = bundleParts.join('\n');

  const pageGuard = `window===window.top && (${composerOrigin.toString()})(location.href,${JSON.stringify(hostOrigin)})`;
  const makeSource = () => `(()=>{if(!(${pageGuard}))return;
 const boot=async()=>{globalThis.__ceCleanup?.();const saved=await new Promise(resolve=>{
  const previous=globalThis.__ceResolve,key='boot-'+crypto.getRandomValues(new Uint32Array(2)).join('-');
  const defaults=${JSON.stringify(prefs.values)};
  const finish=value=>{clearTimeout(timer);if(globalThis.__ceResolve===receive)globalThis.__ceResolve=previous;resolve(value||defaults);};
  const receive=(id,data,error)=>id===key?finish(data):previous?.(id,data,error);
  const timer=setTimeout(()=>finish(defaults),2500);
  globalThis.__ceResolve=receive;
  try{globalThis.__codexEnhancerCallV1(JSON.stringify({id:key,method:'preferences'}));}catch{finish(defaults);}});const localStorage={getItem:key=>saved[key]??null,setItem:(key,value)=>{saved[key]=String(value);void globalThis.__ceTransport.call('preference',{key,value:String(value)}).catch(error=>console.warn(error.message));}}; globalThis.__ceSyncLanguage=value=>{if(saved['ce-locale']===value)return;saved['ce-locale']=value;window.dispatchEvent(new CustomEvent('ce-language',{detail:value}));};globalThis.__ceSyncPreference=(key,value)=>{if(saved[key]===value)return;saved[key]=value;window.dispatchEvent(new CustomEvent('ce-prefs-changed',{detail:{key,value}}));};globalThis.__ceAssets=${JSON.stringify({ css, dashboardCss })};\n${bundleBody}\n
 globalThis.__ceReconcile();
 };
 const start=()=>globalThis.__ceBoot??=boot().finally(()=>{delete globalThis.__ceBoot;});
 return document.readyState==='loading'
   ?new Promise((resolve,reject)=>document.addEventListener('DOMContentLoaded',()=>start().then(resolve,reject),{once:true}))
   :start();
 })();`;

  async function connect(t) {
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { ws.close(); reject(new Error('Connect timeout')); }, 4000);
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
      ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('WebSocket failed')); }, { once: true });
    });
    if (stopped) { ws.close(); throw new Error('Runtime stopping'); }
    const granted = new Set();
    let c;
    c = new Connection(ws, async e => {
      if (e.method !== 'Runtime.bindingCalled' || e.params.name !== BINDING) return;
      let q;
      try {
        const trusted = await c.call('Runtime.evaluate', {
          expression: pageGuard,
          returnByValue: true,
          contextId: e.params.executionContextId,
        });
        if (!trusted.result?.value) return;
        q = JSON.parse(e.params.payload);
        if (typeof q.id !== 'string' || q.id.length > 100) return;
        const data = await dispatchRpcMethod(q, {
          prefs,
          store,
          files,
          roots,
          granted,
          grantDocument,
          loadQuota,
          openThread,
          requestLogs,
          liveSessions,
          pricing,
          wallpaperGet,
          wallpaperSave,
          wallpaperDelete,
          c,
          clients,
          executionContextId: e.params.executionContextId,
        });
        await c.call('Runtime.evaluate', {
          expression: `globalThis.__ceResolve?.(${JSON.stringify(q.id)},${JSON.stringify(data ?? null)},null)`,
          contextId: e.params.executionContextId,
        });
      } catch (error) {
        if (q?.id) {
          await c.call('Runtime.evaluate', {
            expression: `globalThis.__ceResolve?.(${JSON.stringify(q.id)},null,${JSON.stringify(error.message)})`,
            contextId: e.params.executionContextId,
          }).catch(() => {});
        }
      }
    });
    const client = { c, ws };
    clients.set(t.id, client);
    ws.addEventListener('close', () => { if (clients.get(t.id) === client) clients.delete(t.id); });
    try {
      const source = makeSource();
      await c.call('Runtime.enable');
      await c.call('Page.enable');
      await c.call('Runtime.addBinding', { name: BINDING });
      const registration = await c.call('Page.addScriptToEvaluateOnNewDocument', { source });
      client.registration = registration.identifier;
      const result = await c.call('Runtime.evaluate', { expression: source, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    } catch (e) {
      await disconnect(t.id, client);
      throw e;
    }
  }

  async function disconnect(id, client) {
    if (clients.get(id) === client) clients.delete(id);
    const { c, ws, registration } = client;
    if (registration) await c.call('Page.removeScriptToEvaluateOnNewDocument', { identifier: registration }).catch(() => {});
    await c.call('Runtime.removeBinding', { name: BINDING }).catch(() => {});
    ws.close();
    c.dispose();
  }

  async function rendererState(client) {
    const expression = `(async()=>await globalThis.__ceTransport?.call('ping',{},1500)
    ?globalThis.__ceMountState?.():null)()`;
    const response = await client.c.call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    const state = response.result?.value;
    if (!Number.isInteger(state?.visible) || !Number.isInteger(state?.mounted)) {
      throw new Error('Renderer bridge did not acknowledge initialization');
    }
    return state;
  }

  async function check(target) {
    const client = clients.get(target.id);
    if (client) {
      try { return await rendererState(client); }
      catch { await disconnect(target.id, client); }
    }
    if (stopped) return null;
    await connect(target);
    return rendererState(clients.get(target.id));
  }

  function report(status, detail) {
    store.cdpStatus = status;
    const diagnostic = detail || status;
    if (diagnostic !== lastDiagnostic) {
      lastDiagnostic = diagnostic;
      console.log('[CDP] ' + diagnostic);
    }
  }

  async function tick() {
    if (stopped || busy) return;
    busy = true;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(3000) });
      if (!response.ok) throw new Error('Debug target list returned ' + response.status);
      const targets = (await response.json()).filter(t => validTarget(t, port, hostOrigin));
      const results = await Promise.allSettled(targets.map(check));
      const states = results.flatMap(result => (result.status === 'fulfilled' && result.value ? [result.value] : []));
      const visible = states.reduce((count, state) => count + state.visible, 0);
      const mounted = states.reduce((count, state) => count + state.mounted, 0);
      store.mountStatus = { targets: targets.length, ready: states.length, visible, mounted };
      const failure = results.find(result => result.status === 'rejected');
      const status = states.length ? 'connected' : targets.length ? 'offline: bridge unavailable' : 'no eligible page';
      report(
        status,
        `${status}; pages ${states.length}/${targets.length}; composers ${mounted}/${visible}`
          + (failure ? ' · ' + String(failure.reason?.message || failure.reason).split('\n')[0] : '')
      );
    } catch (e) {
      store.mountStatus = null;
      report('offline: debug endpoint unavailable', 'Debug endpoint unavailable: ' + (e.cause?.code || e.message));
    } finally {
      busy = false;
    }
  }

  await tick();
  const timer = setInterval(tick, 3000);
  return async () => {
    stopped = true;
    clearInterval(timer);
    await Promise.all([...clients].map(async ([id, client]) => {
      await client.c.call('Runtime.evaluate', { expression: 'globalThis.__ceCleanup?.()' }).catch(() => {});
      await disconnect(id, client);
    }));
  };
}
