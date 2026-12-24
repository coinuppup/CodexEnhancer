import { readMetadata } from './database.mjs';
import { localDate, usageSummary, computeDailyWorkHours, descendants } from './analytics.mjs';
import { readdir, stat, open } from 'node:fs/promises';
import { join, basename, resolve, sep } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { initial, consume, publicSession } from './parser.mjs';
import { mergeRollouts } from './resumed-usage.mjs';
import { staticBase, composition, inventoryTree } from './composition.mjs';
import { parseUserRates, serializePriceRules } from './pricing.mjs';
import { queryRequestLogs } from './request-logs.mjs';
import { summarizeLiveSessions } from './live-sessions.mjs';

const exec = promisify(execFile);

export class Store {
  constructor(home, { userRates = null, quotaSnapshots = null } = {}) {
    this.home = resolve(home);
    this.files = new Map();
    this.base = [];
    this.db = { threads: [] };
    this.scanning = false;
    this.error = null;
    this.lastDiscovery = 0;
    this.lastMeta = 0;
    this.bytesRead = 0;
    this.userRates = userRates ? parseUserRates(userRates) : null;
    this.quotaSnapshots = quotaSnapshots || null;
    this.otherAccounts = [];
  }

  setUserRates(raw) {
    const parsed = parseUserRates(raw);
    this.userRates = Object.keys(parsed).length ? parsed : null;
  }

  activeAccountId(sessionId = null) {
    const list = this.sessions();
    if (sessionId) {
      const found = list.find(s => s.id === sessionId && s.accountId);
      if (found) return found.accountId;
    }
    return list.find(s => s.accountId)?.accountId || null;
  }

  async refreshOtherAccounts(accountSessionId = null) {
    if (!this.quotaSnapshots) return [];
    try {
      const acctId = this.activeAccountId(accountSessionId);
      this.otherAccounts = await this.quotaSnapshots.otherAccounts(acctId);
    } catch {
      this.otherAccounts = [];
    }
    return this.otherAccounts;
  }

  async metadata() {
    const path = join(this.home, 'state_5.sqlite');
    try {
      try { this.db = await readMetadata(path); }
      catch (error) {
        // Node 22.0-22.12 shipped SQLite behind a flag. Preserve the
        // original Python fallback for those existing installations.
        if (error.code !== 'ERR_UNKNOWN_BUILTIN_MODULE') throw error;
        const { stdout } = await exec(process.platform === 'win32' ? 'python' : 'python3', [fileURLToPath(new URL('./database.py', import.meta.url)), path], { maxBuffer: 32 * 1024 * 1024 });
        this.db = JSON.parse(stdout);
      }
    } catch (error) { this.db = { ...this.db, error: error.message }; }
    this.lastMeta = Date.now();
    this.base = await staticBase(this.home);
  }

  async discover() {
    const paths = new Set();
    const walk = async path => {
      try {
        for (const entry of await readdir(path, { withFileTypes: true })) {
          const file = join(path, entry.name);
          if (entry.isDirectory()) await walk(file);
          else if (entry.isFile() && file.endsWith('.jsonl')) paths.add(file);
        }
      } catch (error) { if (error.code !== 'ENOENT') this.error = error.message; }
    };
    await walk(join(this.home, 'sessions'));
    await walk(join(this.home, 'archived_sessions'));
    // Database rollout references can include layouts not found by the directory walker.
    for (const row of this.db.threads) {
      const path = row.rollout_path ? resolve(row.rollout_path) : '';
      if (path.startsWith(this.home + sep) && path.endsWith('.jsonl')) {
        try { if ((await stat(path)).isFile()) paths.add(path); } catch { /* Metadata-only thread. */ }
      }
    }
    for (const file of paths) {
      if (!this.files.has(file)) {
        this.files.set(file, { offset: 0, pending: Buffer.alloc(0), mtimeMs: null, state: initial(basename(file, '.jsonl')) });
      }
    }
    for (const file of this.files.keys()) if (!paths.has(file)) this.files.delete(file);
  }

  async tail(path, file) {
    const info = await stat(path);
    file.mtimeMs = info.mtimeMs;
    if (info.size < file.offset || (file.ino && file.ino !== info.ino)) {
      file.offset = 0;
      file.pending = Buffer.alloc(0);
      file.state = initial(basename(path, '.jsonl'));
    }
    file.ino = info.ino;
    if (info.size === file.offset) return;
    const handle = await open(path, 'r');
    try {
      while (file.offset < info.size) {
        const buffer = Buffer.alloc(Math.min(262144, info.size - file.offset));
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, file.offset);
        if (!bytesRead) break;
        file.offset += bytesRead;
        this.bytesRead += bytesRead;
        const data = Buffer.concat([file.pending, buffer.subarray(0, bytesRead)]);
        let start = 0, index;
        while ((index = data.indexOf(10, start)) >= 0) {
          const line = data.subarray(start, index).toString('utf8');
          start = index + 1;
          try { if (line.trim()) consume(file.state, JSON.parse(line)); } catch { file.state.malformed++; }
        }
        file.pending = Buffer.from(data.subarray(start));
        if (file.pending.length > 16 * 1024 * 1024) { file.pending = Buffer.alloc(0); file.state.malformed++; }
        await new Promise(resolve => setImmediate(resolve));
      }
    } finally { await handle.close(); }
  }

  async scan() {
    if (this.scanning) return;
    this.scanning = true;
    this.error = null;
    try {
      if (Date.now() - this.lastMeta > 60000) await this.metadata();
      if (Date.now() - this.lastDiscovery > 30000) { await this.discover(); this.lastDiscovery = Date.now(); }
      for (const [path, file] of this.files) try { await this.tail(path, file); } catch (error) { this.error = error.message; }
      if (this.quotaSnapshots) await this.refreshOtherAccounts();
      this.updated = new Date().toISOString();
    } catch (error) { this.error = error.message; } finally { this.scanning = false; }
  }

  sessions(now = Date.now()) {
    const metadata = new Map(this.db.threads.map(row => [row.id, row])), sessions = new Map();
    const byThread = new Map();
    for (const file of this.files.values()) {
      const { state, mtimeMs } = file;
      const group = byThread.get(state.id);
      if (!group) {
        byThread.set(state.id, { mtimeMs, rollouts: [state] });
        continue;
      }
      group.rollouts.push(state);
      if (Number.isFinite(mtimeMs) && (!Number.isFinite(group.mtimeMs) || mtimeMs > group.mtimeMs)) {
        group.mtimeMs = mtimeMs;
      }
    }
    for (const [id, { mtimeMs, rollouts }] of byThread) {
      const state = mergeRollouts(rollouts);
      const meta = metadata.get(id);
      const session = publicSession(state, { now, mtimeMs, userRates: this.userRates });
      const title = meta?.title || state.title;
      const requestLogs = (session.requestLogs || []).map(entry => ({
        ...entry,
        sessionId: id,
        sessionTitle: title,
      }));
      sessions.set(id, {
        ...session,
        requestLogs,
        cwd: state.cwd || meta?.cwd,
        title,
        model: state.model === 'unknown' ? (meta?.model || state.model) : state.model,
        archived: !!meta?.archived,
        dataSource: 'jsonl',
      });
    }
    // Do not duplicate a rollout's totals across forked threads sharing its path.
    for (const row of this.db.threads) if (!sessions.has(row.id)) {
      const state = publicSession(initial(row.id), { now, userRates: this.userRates });
      sessions.set(row.id, {
        ...state,
        cwd: row.cwd,
        title: row.title || row.id,
        model: row.model || 'unknown',
        archived: !!row.archived,
        updated: new Date((Number(row.updated_at) || 0) * 1000).toISOString(),
        dataSource: 'metadata-only',
        databaseTokens: row.tokens_used ?? null,
      });
    }
    return [...sessions.values()].sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  }

  requestLogs(query = {}) {
    const sessions = this.sessions();
    return queryRequestLogs(sessions, {
      ...query,
      userRates: query?.userRates ?? this.userRates,
    });
  }

  liveSessions(now = Date.now()) {
    return summarizeLiveSessions(this.sessions(now), { now });
  }

  quotaWorkHours(now = Date.now()) {
    const day = localDate(now);
    const cached = this.quotaWorkHoursCache;
    if (cached?.day === day && cached.scan === this.updated) return cached.hours;
    const hours = computeDailyWorkHours([...this.files.values()].map(file => file.state), now);
    this.quotaWorkHoursCache = { day, scan: this.updated, hours };
    return hours;
  }

  pricing() {
    return {
      rules: serializePriceRules(),
      userRates: this.userRates ? { ...this.userRates } : {},
    };
  }

  detail(id) {
    const sessions = this.sessions();
    const session = sessions.find(s => s.id === id);
    if (!session) return null;
    const agents = descendants(sessions, id);
    const input = agents.reduce((a, v) => a + v.input, session.total.input_tokens);
    const cached = agents.reduce((a, v) => a + v.cached, session.total.cached_input_tokens);
    const today = localDate(Date.now()), month = today.slice(0, 7);
    let todayTokens = 0, monthTokens = 0;
    for (const item of sessions) for (const [day, count] of Object.entries(item.days)) {
      if (day === today) todayTokens += count;
      if (day.startsWith(month)) monthTokens += count;
    }
    const { accountId, ...safe } = session;
    return {
      ...safe,
      agents,
      todayTokens,
      monthTokens,
      groupHitRate: input ? 100 * cached / input : null,
      composition: composition(session, this.base),
      configuration: inventoryTree(this.base),
      modelIds: (this.db.session_model_ids || []).filter(row => row.session_id === id),
      attachments: (this.db.thread_attachments || []).filter(row => row.thread_id === id),
    };
  }

  snapshot(accountSessionId = null) {
    const now = Date.now();
    const sessions = this.sessions(now), days = {}, models = {};
    for (const s of sessions) {
      for (const [day, value] of Object.entries(s.days)) {
        days[day] ??= { tokens: 0, sessions: 0 };
        days[day].tokens += value;
        days[day].sessions++;
      }
      for (const [model, value] of Object.entries(s.models)) {
        models[model] = (models[model] || 0) + value;
      }
    }
    const distributions = { projects: Object.create(null), tools: Object.create(null), skills: Object.create(null) };
    for (const s of sessions) {
      if (s.dataSource === 'metadata-only') continue;
      if (s.cwd) distributions.projects[s.cwd] = (distributions.projects[s.cwd] || 0) + s.total.total_tokens;
      for (const [key, counts] of [['tools', s.toolCounts], ['skills', s.skillCounts]]) {
        for (const [name, n] of Object.entries(counts || {})) {
          distributions[key][name] = (distributions[key][name] || 0) + n;
        }
      }
    }
    const accountId = accountSessionId && sessions.find(s => s.id === accountSessionId)?.accountId;
    const pricingOpts = { userRates: this.userRates };
    const usage = usageSummary(sessions, now, pricingOpts);
    const {usageOverview:overview,dailyWorkHours} = usage;
    const live = summarizeLiveSessions(sessions, { now });

    return {
      language: this.language || 'zh',
      updated: this.updated,
      scanning: this.scanning,
      error: this.error,
      databaseError: this.db.error,
      bytesRead: this.bytesRead,
      cdp: this.cdpStatus || 'disabled',
      coverage: {
        databaseThreads: this.db.threads.length,
        logFiles: this.files.size,
        indexedSessions: sessions.filter(s => s.dataSource === 'jsonl').length,
        metadataOnly: sessions.filter(s => s.dataSource === 'metadata-only').length,
      },
      distributions,
      usage,
      usageOverview: overview,
      dailyWorkHours,
      liveSessions: live,
      pricing: this.pricing(),
      otherAccounts: Array.isArray(this.otherAccounts) ? this.otherAccounts : [],
      accountUsage: accountId ? { ...usageSummary(sessions.filter(s => s.accountId === accountId), now, pricingOpts), scope: 'account' } : null,
      days,
      models,
      sessions: sessions.map(({
        accountId: _acct, dailyModels, quotaGroups, stepCounts, checkpoints, ttft,
        toolCounts, skillCounts, audit, trend, speeds, weights, turnHistory,
        stepHistory, completedTurns, days: _days, models: _models, requestLogs, ...s
      }) => s),
    };
  }
}
