// Read-only local per-account quota snapshot cache (.local/quota-snapshots-v1.json).
// Stores up to 16 hashed accounts (SHA-256 of creator_account_id) and sanitized quota windows;
// never persists raw account IDs, email addresses, or credentials.
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { localDirectory } from '../../compat/preferences.mjs';

const SCHEMA_VERSION = 1;
const MAX_ACCOUNTS = 16;
const MAX_GROUPS = 16;
const HASH_RE = /^[a-f0-9]{64}$/;

const cleanText = (value, max = 64) => typeof value === 'string'
  ? value.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, max)
  : '';

const isoStamp = value => {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    const ms = value < 1e12 ? value * 1000 : value;
    return new Date(ms).toISOString();
  }
  if (typeof value === 'string' && Number.isFinite(Date.parse(value))) {
    return new Date(Date.parse(value)).toISOString();
  }
  return null;
};

const pctNumber = value => (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null);

export function accountHash(accountId) {
  const cleaned = cleanText(accountId, 256);
  if (!cleaned) return null;
  if (HASH_RE.test(cleaned)) return cleaned;
  return createHash('sha256').update(cleaned).digest('hex');
}

export function maskAccountLabel(hashOrLabel) {
  const cleaned = cleanText(hashOrLabel, 64);
  if (!cleaned) return null;
  if (HASH_RE.test(cleaned)) return `acct-${cleaned.slice(0, 6)}`;
  if (cleaned.includes('***')) return cleaned.slice(0, 40);
  return `acct-${cleaned.slice(0, 6)}`;
}

function safeCodexWindow(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const used = pctNumber(raw.used);
  if (used === null) {
    if (typeof raw.remaining === 'number' && Number.isFinite(raw.remaining) && raw.remaining >= 0 && raw.remaining <= 1) {
      const derivedUsed = Math.round((1 - raw.remaining) * 1000) / 10;
      return {
        used: derivedUsed,
        remaining: raw.remaining,
        reset: raw.reset ?? (raw.resetAt ? Math.floor(Date.parse(raw.resetAt) / 1000) : null),
        resetAt: isoStamp(raw.resetAt ?? raw.reset),
        minutes: Number.isFinite(raw.minutes) ? raw.minutes : null,
      };
    }
    return null;
  }
  const resetAt = isoStamp(raw.resetAt ?? raw.reset);
  return {
    used,
    remaining: Math.max(0, Math.min(1, (100 - used) / 100)),
    reset: Number.isFinite(raw.reset) ? raw.reset : (resetAt ? Math.floor(Date.parse(resetAt) / 1000) : null),
    resetAt,
    minutes: Number.isFinite(raw.minutes) ? raw.minutes : null,
  };
}

function safeGroups(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const g of raw) {
    if (!g || typeof g !== 'object' || Array.isArray(g)) continue;
    const id = cleanText(g.id, 64);
    const name = cleanText(g.name, 64);
    if (!id || !name) continue;
    const fiveHour = safeCodexWindow(g.windows?.fiveHour ?? g.windows?.['5h']);
    const weekly = safeCodexWindow(g.windows?.weekly);
    const windows = {};
    if (fiveHour) windows.fiveHour = fiveHour;
    if (weekly) windows.weekly = weekly;
    if (!Object.keys(windows).length) continue;
    out.push({ id, name, windows });
    if (out.length >= MAX_GROUPS) break;
  }
  return out;
}

export function safeAccountQuotaEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const key = typeof raw.key === 'string' && HASH_RE.test(raw.key) ? raw.key : null;
  if (!key) return null;
  const quotaUpdatedAt = isoStamp(raw.quotaUpdatedAt ?? raw.at);
  const groups = safeGroups(raw.groups);
  if (!quotaUpdatedAt || !groups.length) return null;
  const label = maskAccountLabel(raw.label || key);
  const planTag = cleanText(raw.planTag || raw.planName || '', 24) || null;
  return {
    key,
    id: key.slice(0, 12),
    label,
    planTag,
    quotaUpdatedAt,
    groups,
  };
}

export class QuotaSnapshotStore {
  constructor({ directory = localDirectory, maxAccounts = MAX_ACCOUNTS } = {}) {
    this.directory = typeof directory === 'string' && directory ? directory : null;
    this.file = this.directory ? join(this.directory, 'quota-snapshots-v1.json') : null;
    this.maxAccounts = Number.isInteger(maxAccounts) && maxAccounts > 0 ? Math.min(maxAccounts, 32) : MAX_ACCOUNTS;
    this.entries = new Map();
    this.loaded = false;
    this.loadPending = null;
    this.writeQueue = Promise.resolve();
  }

  async ensureLoaded() {
    if (this.loaded) return;
    if (this.loadPending) return this.loadPending;
    this.loadPending = (async () => {
      if (!this.file) { this.loaded = true; return; }
      try {
        const text = await readFile(this.file, 'utf8');
        if (Buffer.byteLength(text) <= 512 * 1024) {
          const parsed = JSON.parse(text);
          if (parsed?.schema === SCHEMA_VERSION && Array.isArray(parsed.accounts)) {
            for (const item of parsed.accounts) {
              const safe = safeAccountQuotaEntry(item);
              if (safe && !this.entries.has(safe.key)) this.entries.set(safe.key, safe);
              if (this.entries.size >= this.maxAccounts) break;
            }
          }
        }
      } catch {}
      this.loaded = true;
    })().finally(() => { this.loadPending = null; });
    return this.loadPending;
  }

  trim() {
    if (this.entries.size <= this.maxAccounts) return;
    const sorted = [...this.entries.values()].sort((a, b) => Date.parse(b.quotaUpdatedAt) - Date.parse(a.quotaUpdatedAt));
    this.entries.clear();
    for (const item of sorted.slice(0, this.maxAccounts)) this.entries.set(item.key, item);
  }

  async save(accountIdOrHash, snapshot = {}) {
    const key = accountHash(accountIdOrHash);
    if (!key) return null;
    await this.ensureLoaded();
    const safe = safeAccountQuotaEntry({
      key,
      label: snapshot.label || maskAccountLabel(key),
      planTag: snapshot.planTag || null,
      quotaUpdatedAt: snapshot.quotaUpdatedAt || snapshot.at || new Date().toISOString(),
      groups: snapshot.groups || [],
    });
    if (!safe) return null;
    this.entries.set(key, safe);
    this.trim();
    if (this.file && this.directory) {
      const payload = JSON.stringify({ schema: SCHEMA_VERSION, accounts: [...this.entries.values()] });
      this.writeQueue = this.writeQueue.then(async () => {
        await mkdir(this.directory, { recursive: true, mode: 0o700 });
        const tmp = `${this.file}.${process.pid}.${randomUUID()}.tmp`;
        try {
          await writeFile(tmp, payload, { encoding: 'utf8', mode: 0o600 });
          await rename(tmp, this.file);
        } catch {
          await unlink(tmp).catch(() => {});
        }
      }).catch(() => {});
      await this.writeQueue;
    }
    return safe;
  }

  async list(activeAccountIdOrHash = null) {
    await this.ensureLoaded();
    const activeKey = activeAccountIdOrHash ? accountHash(activeAccountIdOrHash) : null;
    const items = [...this.entries.values()].map(item => ({
      id: item.id,
      label: item.label,
      planTag: item.planTag,
      active: Boolean(activeKey && item.key === activeKey),
      quotaUpdatedAt: item.quotaUpdatedAt,
      groups: item.groups,
    }));
    items.sort((a, b) => (a.active ? -1 : b.active ? 1 : Date.parse(b.quotaUpdatedAt) - Date.parse(a.quotaUpdatedAt)));
    return items.slice(0, this.maxAccounts);
  }

  async otherAccounts(activeAccountIdOrHash = null) {
    const all = await this.list(activeAccountIdOrHash);
    return all.filter(item => !item.active);
  }
}
