import manifest from '../../package.json' with { type: 'json' };
import { access } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { windowsDesktop } from '../../compat/windows.mjs';
import { quota } from './parser.mjs';

async function cliPath() {
  if (process.env.CE_CODEX_CLI) return process.env.CE_CODEX_CLI;
  const candidates = [];
  if (process.platform === 'darwin') {
    candidates.push('/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex', '/Applications/Codex.app/Contents/Resources/codex');
  }
  if (process.platform === 'win32') {
    const desktop = await windowsDesktop().catch(() => null);
    if (desktop) {
      candidates.push(join(dirname(desktop), 'resources', 'codex.exe'), join(dirname(desktop), 'resources', 'codex-cli', 'bin', 'codex.exe'));
    }
  }
  for (const executable of candidates) {
    try { await access(executable); return executable; } catch {}
  }
  return process.platform === 'win32' ? 'codex.exe' : 'codex';
}

export function accountSnapshot(reply, now = Date.now()) {
  if (!reply?.rateLimits) throw Error('Codex did not return rate limits');
  const entries = new Map(Object.entries(reply.rateLimitsByLimitId || {}));
  const main = reply.rateLimits.limitId || 'codex';
  if (!entries.has(main)) entries.set(main, reply.rateLimits);
  const groups = [...entries].filter(([, group]) => group).map(([id, group]) => ({
    id,
    name: group.limitName || (id === 'codex' ? 'Codex' : id),
    windows: quota(group),
    credits: group.credits ?? null,
  })).filter(g => Object.keys(g.windows).length || g.credits);
  groups.sort((a, b) => Number(b.id === main) - Number(a.id === main));
  const summary = reply.rateLimitResetCredits;
  const resetCards = Number.isSafeInteger(summary?.availableCount) && summary.availableCount >= 0 ? {
    count: summary.availableCount,
    details: Array.isArray(summary.credits) ? summary.credits.filter(c => c?.status === 'available').map(c => ({
      title: typeof c.title === 'string' ? c.title : null,
      expires: c.expiresAt === null ? null : Number.isSafeInteger(c.expiresAt) ? c.expiresAt : undefined,
    })) : null,
  } : null;
  return { groups, resetCards, at: now };
}

// Use the installed Codex client's read-only app-server command over stdio.
// Never open a listener or read credentials. Drop backend IDs before rendering.
export async function readAccountQuota() {
  const executable = await cliPath();
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['app-server'], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    const lines = createInterface({ input: child.stdout });
    let done = false;
    const finish = (error, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      lines.close();
      child.stdin.end();
      child.kill();
      error ? reject(error) : resolve(value);
    };
    const timer = setTimeout(() => finish(Error('Codex quota read timed out')), 10000);
    const send = message => child.stdin.write(JSON.stringify(message) + '\n');
    child.once('error', e => finish(e));
    child.stdin.on('error', e => finish(e));
    child.once('exit', () => finish(Error('Codex quota reader exited')));
    lines.on('line', line => {
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      if (msg.id !== 1 && msg.id !== 2) return;
      if (msg.error) return finish(Error('Codex quota read unavailable'));
      if (msg.id === 1) {
        send({ method: 'initialized' });
        send({ id: 2, method: 'account/rateLimits/read', params: {} });
      } else {
        try { finish(null, accountSnapshot(msg.result)); } catch (error) { finish(error); }
      }
    });
    send({
      id: 1,
      method: 'initialize',
      params: { clientInfo: { name: 'codex-enhancer', title: 'CodexEnhancer', version: manifest.version }, capabilities: { experimentalApi: true } },
    });
  });
}

export function quotaReader(read = readAccountQuota, now = Date.now, { snapshotStore = null, getAccountId = null } = {}) {
  let pending, cached, lastError = null, retryAfter = 0;

  async function withOtherAccounts(payload, activeId) {
    if (!snapshotStore) return payload;
    try {
      const otherAccounts = await snapshotStore.otherAccounts(activeId);
      return { ...payload, otherAccounts };
    } catch {
      return { ...payload, otherAccounts: [] };
    }
  }

  return ({force=false}={}) => {
    if (pending) return pending;
    const activeId = typeof getAccountId === 'function' ? getAccountId() : null;
    if (now() >= retryAfter && !force && cached && now() - cached.at < 60000) {
      return withOtherAccounts({ ...cached, degraded: false, error: null }, activeId);
    }
    if (!force && now() < retryAfter) {
      const fallback = cached
        ? { ...cached, degraded: true, error: lastError || 'Codex quota read unavailable' }
        : { groups: [], resetCards: null, at: now(), degraded: true, error: lastError || 'Codex quota read unavailable' };
      return withOtherAccounts(fallback, activeId);
    }
    pending = Promise.resolve().then(() => read()).then(async result => {
      cached = result;
      lastError = null;
      retryAfter = 0;
      const acctId = typeof getAccountId === 'function' ? getAccountId() : null;
      if (snapshotStore && acctId && Array.isArray(result?.groups) && result.groups.length) {
        await snapshotStore.save(acctId, result).catch(() => {});
      }
      return withOtherAccounts({ ...result, degraded: false, error: null }, acctId);
    }, async error => {
      retryAfter = now() + 15000;
      lastError = error?.message || 'Codex quota read unavailable';
      if (force) throw error;
      const acctId = typeof getAccountId === 'function' ? getAccountId() : null;
      const fallback = cached
        ? { ...cached, degraded: true, error: lastError }
        : { groups: [], resetCards: null, at: now(), degraded: true, error: lastError };
      return withOtherAccounts(fallback, acctId);
    }).finally(() => { pending = null; });
    return pending;
  };
}
