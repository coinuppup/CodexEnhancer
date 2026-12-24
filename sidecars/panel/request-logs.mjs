// Per-request log query, enrichment, filtering, and pagination for Codex sessions.
import { classifySample } from './rate-quality.mjs';
import { estimateTokenCost } from './pricing.mjs';

const nonNegNum = value => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

export function roleMatchesFilter(role, filter) {
  if (!filter || filter === 'all') return true;
  if (filter === 'main') return role === 'main' || role === 'coordinator' || !role;
  if (filter === 'worker' || filter === 'subagent') {
    return role === 'worker' || role === 'subagent' || role === 'monitor' || role === 'sidecar';
  }
  return role === filter;
}

export function compareRequestOrder(a, b) {
  const aMs = Date.parse(a?.timestamp || '');
  const bMs = Date.parse(b?.timestamp || '');
  const aValid = Number.isFinite(aMs);
  const bValid = Number.isFinite(bMs);
  if (aValid !== bValid) return aValid ? -1 : 1;
  if (aValid && bValid && bMs !== aMs) return bMs - aMs;
  return String(b?.id || '').localeCompare(String(a?.id || ''));
}

export function enrichRequestRow(row, { userRates = null } = {}) {
  const inputTokens = nonNegNum(row?.inputTokens) ?? 0;
  const cachedInputTokens = nonNegNum(row?.cachedInputTokens) ?? 0;
  const cacheWriteTokens = nonNegNum(row?.cacheWriteTokens) ?? 0;
  const uncachedInputTokens = nonNegNum(row?.uncachedInputTokens) ?? Math.max(0, inputTokens - cachedInputTokens - cacheWriteTokens);
  const outputTokens = nonNegNum(row?.outputTokens) ?? 0;
  const reasoningTokens = nonNegNum(row?.reasoningTokens) ?? 0;
  const totalTokens = nonNegNum(row?.totalTokens) ?? (inputTokens + outputTokens);
  const durationMs = nonNegNum(row?.durationMs);
  const ttftMs = nonNegNum(row?.ttftMs);

  let decodeTps = row?.decodeTps ?? null;
  let e2eTps = row?.e2eTps ?? null;
  let rateQuality = row?.rateQuality ?? null;

  if (!rateQuality && durationMs !== null && durationMs > 0) {
    const durationSec = durationMs / 1000;
    const ttftSec = ttftMs !== null ? ttftMs / 1000 : 0;
    const decodeSec = ttftMs !== null && durationMs > ttftMs ? (durationMs - ttftMs) / 1000 : durationSec;
    const rawDecode = decodeSec > 0 ? outputTokens / decodeSec : null;
    const sample = classifySample({
      tps: rawDecode ?? 0,
      duration: decodeSec,
      ttft: ttftSec,
      outputTokens,
      responseTokens: outputTokens,
      toolOnly: false,
      reasons: [],
    });
    rateQuality = { status: sample.status, reasons: sample.reasons, outlier: Boolean(sample.outlier) };
    decodeTps = sample.status === 'ok' && Number.isFinite(rawDecode) && rawDecode > 0
      ? Math.round(rawDecode * 10) / 10
      : null;
    e2eTps = sample.status === 'ok' && durationSec > 0 && outputTokens > 0
      ? Math.round((outputTokens / durationSec) * 10) / 10
      : null;
  }

  const cost = estimateTokenCost(
    row?.model || '',
    {
      uncached: uncachedInputTokens,
      cacheRead: cachedInputTokens,
      cacheWrite: cacheWriteTokens,
      output: outputTokens,
      requests: 1,
    },
    { date: row?.timestamp, userRates },
  );

  const cacheHitRate = inputTokens > 0 ? cachedInputTokens / inputTokens : null;

  return {
    id: String(row?.id || ''),
    sessionId: row?.sessionId || null,
    sessionTitle: row?.sessionTitle || row?.sessionId || null,
    turnId: row?.turnId || null,
    timestamp: row?.timestamp || null,
    model: row?.model || 'unknown',
    role: row?.role || 'main',
    inputTokens,
    uncachedInputTokens,
    cachedInputTokens,
    cacheWriteTokens,
    outputTokens,
    reasoningTokens,
    totalTokens,
    cacheHitRate,
    durationMs,
    ttftMs,
    decodeTps,
    e2eTps,
    rateQuality: rateQuality || { status: 'unavailable', reasons: [], outlier: false },
    estimatedCostUsd: cost ? cost.totalUsd : null,
    rateKey: cost ? cost.rateKey : null,
    costSource: cost ? cost.source : null,
    costBreakdown: cost ? {
      inputUsd: cost.inputUsd,
      cacheReadUsd: cost.cacheReadUsd,
      cacheWriteUsd: cost.cacheWriteUsd,
      outputUsd: cost.outputUsd,
      rateKey: cost.rateKey,
      source: cost.source,
    } : null,
    priced: Boolean(cost),
  };
}

export function queryRequestLogs(sessions, query = {}) {
  const scope = query?.scope === 'session' ? 'session' : 'all';
  const sessionId = query?.sessionId || query?.conversationId || null;
  const filterModel = typeof query?.model === 'string' ? query.model.trim() : '';
  const filterRole = typeof query?.role === 'string' && query.role.trim() ? query.role.trim() : 'all';
  const pageRaw = Number(query?.page);
  const pageSizeRaw = Number(query?.pageSize);
  const safeSize = Math.max(1, Math.min(200, Number.isInteger(pageSizeRaw) && pageSizeRaw > 0 ? pageSizeRaw : 50));
  const userRates = query?.userRates || null;

  const list = Array.isArray(sessions) ? sessions : [];
  const targetSessions = scope === 'session'
    ? sessionId ? list.filter(s => s?.id === sessionId) : []
    : list;

  const modelsSet = new Set();
  const rolesSet = new Set();
  const matched = [];
  const lowerModel = filterModel.toLowerCase();

  for (const session of targetSessions) {
    const entries = Array.isArray(session?.requestLogs) ? session.requestLogs : [];
    for (const entry of entries) {
      if (!entry || !entry.id) continue;
      const model = entry.model || session.model || 'unknown';
      const role = entry.role || (session.parentId ? 'worker' : 'main');
      modelsSet.add(model);
      rolesSet.add(role);
      if (lowerModel && model.toLowerCase() !== lowerModel) continue;
      if (!roleMatchesFilter(role, filterRole)) continue;
      matched.push({
        ...entry,
        sessionId: entry.sessionId || session.id,
        sessionTitle: session.title || entry.sessionTitle || session.id,
        model,
        role,
      });
    }
  }

  matched.sort(compareRequestOrder);
  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const safePage = Math.max(1, Math.min(totalPages, Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1));
  const offset = (safePage - 1) * safeSize;
  const items = matched.slice(offset, offset + safeSize).map(row => enrichRequestRow(row, { userRates }));

  return {
    items,
    total,
    page: safePage,
    pageSize: safeSize,
    totalPages,
    models: [...modelsSet].sort().slice(0, 256),
    roles: [...rolesSet].sort(),
  };
}
