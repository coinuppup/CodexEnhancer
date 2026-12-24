import { estimateTokenCost } from './pricing.mjs';

const amounts = ['total', 'uncached', 'cacheRead', 'cacheWrite', 'output', 'requests'];
const empty = () => Object.fromEntries(amounts.map(key => [key, 0]));
const rows = () => Object.create(null);
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' });
export const localDate = time => dayFormat.format(new Date(time));

export function sampleUsage(session, day, usage, raw, builtinCostUsd) {
  const byModel = session.dailyModels[day] ??= rows();
  const bucket = byModel[session.model] ??= empty();
  bucket.total += usage.total_tokens;
  bucket.cacheRead += usage.cached_input_tokens;
  bucket.cacheWrite += usage.cache_write_input_tokens;
  bucket.uncached += Math.max(0, usage.input_tokens - usage.cached_input_tokens - usage.cache_write_input_tokens);
  bucket.output += usage.output_tokens;
  bucket.requests++;
  if (Number.isFinite(builtinCostUsd)) bucket.builtinCostUsd = (bucket.builtinCostUsd ?? 0) + builtinCostUsd;
  if (raw.cached_input_tokens === 0 && usage.input_tokens >= 100000) {
    session.cacheMissSurges++;
    session.cacheMissSurgeTokens += usage.input_tokens;
  }
}

export function computeActiveDurationMs(timestamps, { gapMs = 15 * 60 * 1000, minStretchMs = 2 * 60 * 1000 } = {}) {
  if (!Array.isArray(timestamps) || !timestamps.length) return 0;
  const sorted = timestamps.filter(t => Number.isFinite(t) && t >= 0).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  let total = 0, start = sorted[0], prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const t = sorted[i];
    if (t - prev <= gapMs) prev = t;
    else { total += Math.max(minStretchMs, prev - start); start = prev = t; }
  }
  total += Math.max(minStretchMs, prev - start);
  return Math.min(86400000, total);
}

export function deriveDailyWorkHours(todayActiveMs, fallbackDayMs = []) {
  const activeMs = Number.isFinite(todayActiveMs) && todayActiveMs > 0
    ? todayActiveMs
    : (Array.isArray(fallbackDayMs) && fallbackDayMs.length
      ? fallbackDayMs.reduce((s, v) => s + v, 0) / fallbackDayMs.length
      : 0);
  if (!activeMs) return { todayActiveMs: 0, dailyWorkHours: null };
  const hours = Math.max(0.25, Math.min(24, Math.round((activeMs / 3600000) * 10) / 10));
  return {
    todayActiveMs: Number.isFinite(todayActiveMs) && todayActiveMs > 0 ? todayActiveMs : 0,
    dailyWorkHours: hours,
  };
}

export function computeDailyWorkHours(sessions, now = Date.now()) {
  const today = localDate(now);
  const byDay = new Map();
  const pushTs = (ms) => {
    if (!Number.isFinite(ms) || ms <= 0) return;
    const day = localDate(ms);
    let list = byDay.get(day);
    if (!list) { list = []; byDay.set(day, list); }
    list.push(ms);
  };

  for (const session of sessions || []) {
    if (!session || typeof session !== 'object') continue;
    for (const turn of session.completedTurns || []) {
      const start = Number.isFinite(turn.started) ? turn.started : Date.parse(turn.time || '');
      const end = Date.parse(turn.ended || '');
      pushTs(start);
      pushTs(end);
    }
    for (const entry of session.requestLogs || []) {
      pushTs(Date.parse(entry.timestamp || ''));
    }
    if (!(session.completedTurns?.length) && !(session.requestLogs?.length)) {
      for (const pt of session.trend || []) pushTs(Date.parse(pt.time || ''));
      for (const t of session.turnHistory || []) pushTs(Date.parse(t.time || ''));
    }
  }

  const todayMs = byDay.has(today) ? computeActiveDurationMs(byDay.get(today)) : 0;
  const recentDays = [...byDay.keys()]
    .filter(d => d < today)
    .sort()
    .slice(-7)
    .map(d => computeActiveDurationMs(byDay.get(d)))
    .filter(ms => ms > 0);

  return deriveDailyWorkHours(todayMs, recentDays).dailyWorkHours;
}

function aggregateUsageDays(sessions, options) {
  const dates = new Map(), modelCosts = rows();
  for (const session of sessions || []) {
    for (const [date, models] of Object.entries(session.dailyModels || {})) {
      if (!dates.has(date)) dates.set(date, { date, models: rows(), total: 0, requests: 0, estimatedCostUsd: null });
      const day = dates.get(date);
      for (const [model, counts] of Object.entries(models)) {
        const bucket = day.models[model] ??= empty();
        for (const key of amounts) bucket[key] += counts[key] || 0;
        day.total += counts.total || 0;
        day.requests += counts.requests || 0;

        const estimate = estimateTokenCost(model, counts, { ...options, date });
        const overall = modelCosts[model] ??= { estimatedCostUsd: null, rateKey: null, priced: false, source: null };
        if (!estimate) continue;
        // Built-in tiers and cutover dates were evaluated for each request as it was read.
        // User overrides are linear, so they can use the aggregated token counts.
        const cost = estimate.isUserOverride ? estimate.totalUsd : counts.builtinCostUsd ?? estimate.totalUsd;
        bucket.estimatedCostUsd = (bucket.estimatedCostUsd ?? 0) + cost;
        day.estimatedCostUsd = (day.estimatedCostUsd ?? 0) + cost;
        overall.estimatedCostUsd = (overall.estimatedCostUsd ?? 0) + cost;
        overall.rateKey = estimate.rateKey;
        overall.priced = true;
        overall.source = estimate.source;
      }
    }
  }
  const days = [...dates.values()].sort((a, b) => a.date.localeCompare(b.date));
  for (const day of days) if (!day.total && day.estimatedCostUsd === null) day.estimatedCostUsd = 0;
  return { days, modelCosts };
}

function summarizePeriod(days, predicate) {
  const counts = empty();
  let cost = null;
  for (const day of days) {
    if (!predicate(day.date)) continue;
    for (const model of Object.values(day.models)) {
      for (const key of amounts) counts[key] += model[key];
    }
    if (day.total && day.estimatedCostUsd !== null) cost = (cost ?? 0) + day.estimatedCostUsd;
  }
  return {
    totalTokens: counts.total,
    inputTokens: counts.uncached + counts.cacheRead + counts.cacheWrite,
    cachedTokens: counts.cacheRead,
    cacheWriteTokens: counts.cacheWrite,
    outputTokens: counts.output,
    requests: counts.requests,
    estimatedCostUsd: cost ?? (counts.total === 0 ? 0 : null),
  };
}

function summarizeUsagePeriods(days, today, weekStart, monthPrefix) {
  return {
    today: summarizePeriod(days, d => d === today),
    week: summarizePeriod(days, d => d >= weekStart && d <= today),
    month: summarizePeriod(days, d => d.startsWith(monthPrefix) && d <= today),
    allTime: summarizePeriod(days, () => true),
  };
}

function usageDates(now) {
  const today = localDate(now), monday = new Date(today + 'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  return { today, weekStart: monday.toISOString().slice(0, 10), monthPrefix: today.slice(0, 7) };
}

export function usageOverview(sessions, now = Date.now(), options = {}) {
  const { today, weekStart, monthPrefix } = usageDates(now);
  const { days } = aggregateUsageDays(sessions, options);
  return summarizeUsagePeriods(days, today, weekStart, monthPrefix);
}

export function usageSummary(sessions, now = Date.now(), options = {}) {
  const { today, weekStart, monthPrefix } = usageDates(now);
  const { days, modelCosts } = aggregateUsageDays(sessions, options);
  const sum = predicate => days.reduce((n, d) => n + (predicate(d.date) ? d.total : 0), 0);
  const totalTokens = sum(() => true);
  const overview = summarizeUsagePeriods(days, today, weekStart, monthPrefix);

  return {
    days,
    models: Object.keys(modelCosts),
    scope: 'local',
    today,
    firstDate: days[0]?.date,
    timeZone: 'Asia/Shanghai',
    todayTokens: sum(d => d === today),
    weekTokens: sum(d => d >= weekStart && d <= today),
    monthTokens: sum(d => d.startsWith(monthPrefix)),
    totalTokens,
    requests: days.reduce((n, d) => n + d.requests, 0),
    estimatedCostUsd: overview.allTime.estimatedCostUsd,
    modelCosts,
    usageOverview: overview,
    dailyWorkHours: computeDailyWorkHours(sessions, now),
  };
}

export function annotateContextTrend(trend, windowSize) {
  if (!Array.isArray(trend) || !trend.length) return [];
  const win = Number.isFinite(windowSize) && windowSize > 0 ? windowSize : null;
  let maxInput = -1;
  let maxIdx = -1;
  const out = trend.map((pt, idx) => {
    const input = Number(pt?.input) || 0;
    const pct = win ? Math.round((input / win) * 1000) / 10 : null;
    if (input > maxInput) { maxInput = input; maxIdx = idx; }
    return { ...pt, pct, isPeak: false, peakPct: null };
  });
  if (maxIdx >= 0 && out[maxIdx].pct !== null) {
    out[maxIdx].isPeak = true;
    out[maxIdx].peakPct = out[maxIdx].pct;
  }
  // Also annotate pre-compaction / sharp-drop local peaks (>= 25% drop to next point).
  for (let i = 0; i < out.length - 1; i++) {
    const cur = out[i].input || 0;
    const next = out[i + 1].input || 0;
    if (cur >= 20000 && next < cur * 0.75) {
      out[i].isPeak = true;
      out[i].peakPct = out[i].pct;
    }
  }
  return out;
}

export function annotateAuditSpikes(audit, trend = [], checkpoints = []) {
  if (!Array.isArray(audit) || !audit.length) return [];
  const turnSpikes = new Map();
  const compactionTimes = (checkpoints || []).map(c => Date.parse(c?.time || '')).filter(Number.isFinite);

  let prev = null;
  for (const pt of trend || []) {
    const input = Number(pt?.input) || 0;
    const cached = Number(pt?.cached) || 0;
    const delta = Number(pt?.delta) || 0;
    const uncached = Math.max(0, input - cached);
    const hitRatio = input > 0 ? cached / input : null;
    const ptMs = Date.parse(pt?.time || '');
    const prevMs = prev ? Date.parse(prev.time || '') : null;
    const sawCompaction = prevMs !== null && Number.isFinite(ptMs) && compactionTimes.some(t => t > prevMs && t <= ptMs);

    let spike = null;
    const warmPrior = prev !== null && ((prev.cached || 0) >= 40000 || (prev.input || 0) >= 50000);
    if (warmPrior && input >= 50000 && uncached >= 50000 && hitRatio !== null && hitRatio < 0.5) {
      if (sawCompaction) spike = { kind: 'cache-miss', cause: 'post-compaction', uncachedTokens: uncached };
      else if (pt.model && prev.model && pt.model !== prev.model) {
        spike = { kind: 'cache-miss', cause: 'model-switch', uncachedTokens: uncached, fromModel: prev.model, toModel: pt.model };
      } else if (prevMs !== null && Number.isFinite(ptMs) && (ptMs - prevMs) >= 120000) {
        spike = { kind: 'cache-miss', cause: 'idle-gap', uncachedTokens: uncached, idleSeconds: Math.round((ptMs - prevMs) / 1000) };
      } else {
        spike = { kind: 'cache-miss', cause: 'uncached', uncachedTokens: uncached };
      }
    } else if ((prev !== null && delta >= 20000) || (prev === null && input >= 100000)) {
      spike = { kind: 'context-jump', cause: 'delta', deltaTokens: delta || input };
    }
    if (spike && pt.turnId) turnSpikes.set(pt.turnId, spike);
    prev = pt;
  }

  return audit.map(entry => {
    const turnSpike = entry?.turnId ? turnSpikes.get(entry.turnId) || null : null;
    const itemSpike = !turnSpike && (Number(entry?.estimate) || 0) >= 20000
      ? { kind: 'context-jump', cause: 'large-item', deltaTokens: Number(entry.estimate) }
      : null;
    const spike = turnSpike || itemSpike;
    const isSpike = Boolean(spike);
    return {
      ...entry,
      spike,
      isSpike,
      spikes: isSpike,
    };
  });
}

export function descendants(sessions, id) {
  const children = new Map();
  for (const item of sessions) if (item.parentId) {
    if (!children.has(item.parentId)) children.set(item.parentId, []);
    children.get(item.parentId).push(item);
  }
  const seen = new Set([id]), pending = [...(children.get(id) || [])], result = [];
  while (pending.length) {
    const item = pending.pop(); if (seen.has(item.id)) continue;
    seen.add(item.id);
    result.push({
      id: item.id,
      title: item.title,
      model: item.model,
      tokens: item.total.total_tokens,
      input: item.total.input_tokens || 0,
      cached: item.total.cached_input_tokens || 0,
      output: item.total.output_tokens || 0,
      write: item.total.cache_write_input_tokens || 0,
      requests: item.requests,
    });
    pending.push(...(children.get(item.id) || []));
  }
  return result;
}
