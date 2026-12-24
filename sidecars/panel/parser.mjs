import { localDate, sampleUsage, annotateContextTrend, annotateAuditSpikes } from './analytics.mjs';
import { estimateTokenCost } from './pricing.mjs';
import { classifySample } from './rate-quality.mjs';
import { extractLiveActivityFromEvent } from './live-sessions.mjs';

export const fields = ['input_tokens', 'cached_input_tokens', 'cache_write_input_tokens', 'output_tokens', 'reasoning_output_tokens', 'total_tokens'];
export const usage = (value = {}) => Object.fromEntries(fields.map(key => [key, Math.max(0, Number(value?.[key]) || 0)]));
const add = (a, b) => Object.fromEntries(fields.map(key => [key, a[key] + b[key]]));
const cap = (items, count = 500) => { if (items.length > count) items.splice(0, items.length - count); };
const anonymousTurn = Symbol('turn without ID');
const detach = value => Buffer.from(String(value).slice(0, 320)).toString();
const DEFAULT_RUNNING_WINDOW_MS = 10 * 60 * 1000;

export function quota(value) {
  const result = {};
  for (const window of [value?.primary, value?.secondary, value?.primary_window, value?.secondary_window]) {
    if (!window) continue;
    const minutes = window.windowDurationMins ?? window.window_minutes ?? window.limit_window_seconds / 60;
    const key = minutes === 300 ? 'fiveHour' : minutes === 10080 ? 'weekly' : null;
    const used = window.usedPercent ?? window.used_percent;
    if (key && Number.isFinite(used) && used >= 0 && used <= 100) {
      result[key] = { used, reset: window.resetsAt ?? window.resets_at ?? window.reset_at, minutes };
    }
  }
  return result;
}

export function initial(id) {
  return {
    id, title: id, model: 'unknown', total: usage(), last: usage(), window: null,
    turns: 0, steps: 0, compactions: 0, requests: 0, requestLogs: [],
    trend: [], speeds: [], turnHistory: [], stepHistory: [], completedTurns: [],
    dailyModels: Object.create(null), cacheMissSurges: 0, cacheMissSurgeTokens: 0,
    quotaGroups: Object.create(null), toolCounts: Object.create(null),
    skillCounts: Object.create(null), stepCounts: Object.create(null),
    ttft: [], checkpoints: [], audit: [], weights: {}, days: {}, models: {}, quota: {},
    liveActivity: null, malformed: 0,
    _turnIds: new Set(), _stepIds: new Set(), _responses: new Set(), _compactionIds: new Set(),
    _samples: [], _turnMetrics: new Map(),
    _activeTurns: new Map(), _currentTurn: null, _pendingMeter: null,
    _lastLegacySignature: null, _lastSample: null, _speedOutput: 0, _speedSeconds: 0,
    _costTotalUsd: 0, _pricedRequests: 0, _modelBuckets: Object.create(null),
  };
}

function turnFor(s, id) { return s._activeTurns.get(id || s._currentTurn); }

function category(p) {
  if (p.type === 'reasoning') return 'Thinking';
  if (p.type === 'additional_tools') return 'Tool schemas';
  if (p.type === 'configuration_update') return 'Rules';
  if (p.type === 'message') return ['system', 'developer'].includes(p.role) ? 'Rules' : p.role === 'user' ? 'User' : 'Answer';
  return /output/.test(p.type) ? 'Tool results' : /call/.test(p.type) ? 'Tool calls' : 'Other';
}

export function computeTimingMetrics(outputTokens, durationMs, ttftMs) {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return {
      durationMs: null,
      ttftMs: Number.isFinite(ttftMs) && ttftMs >= 0 ? ttftMs : null,
      decodeTps: null,
      e2eTps: null,
      rateQuality: { status: 'unavailable', reasons: [], outlier: false },
    };
  }
  const safeTtftMs = Number.isFinite(ttftMs) && ttftMs >= 0 ? ttftMs : null;
  const durationSec = durationMs / 1000;
  const ttftSec = safeTtftMs !== null ? safeTtftMs / 1000 : 0;
  const decodeSec = safeTtftMs !== null && durationMs > safeTtftMs
    ? (durationMs - safeTtftMs) / 1000
    : durationSec;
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
  const decodeTps = sample.status === 'ok' && Number.isFinite(rawDecode) && rawDecode > 0
    ? Math.round(rawDecode * 10) / 10
    : null;
  const e2eTps = sample.status === 'ok' && durationSec > 0 && outputTokens > 0
    ? Math.round((outputTokens / durationSec) * 10) / 10
    : null;
  return {
    durationMs,
    ttftMs: safeTtftMs,
    decodeTps,
    e2eTps,
    rateQuality: { status: sample.status, reasons: sample.reasons, outlier: Boolean(sample.outlier) },
  };
}

export function consume(s, r) {
  const p = r.payload || {}, type = p.type, time = r.timestamp || new Date(0).toISOString();
  const turnId = p.turn_id || p.turn_attribution?.turn_id || s._currentTurn;
  s.updated = time;

  const activity = extractLiveActivityFromEvent(r);
  if (activity && activity.state !== 'idle') s.liveActivity = activity;

  if (r.type === 'session_meta') {
    s.id = p.id || s.id;
    s.cwd = p.cwd;
    s.created = time;
    const spawn = p.source?.subagent?.thread_spawn;
    s.parentId = spawn?.parent_thread_id || null;
    s.accountId = p.creator_account_id || null;
  }
  if (type === 'task_started') {
    s._pendingMeter = null;
    const id = turnId || `anonymous-${time}`;
    s._currentTurn = id;
    if (!s._activeTurns.has(id)) {
      s._activeTurns.set(id, {
        id, time, model: s.model, started: Date.parse(time),
        usage: usage(), steps: 0, compactions: 0, requests: 0, answerIds: [],
      });
    }
  }
  if (r.type === 'turn_context') {
    if (!p.turn_id || !s._turnIds.has(p.turn_id)) {
      s.turns++;
      const entry = { id: p.turn_id || String(s.turns), time, model: p.model || s.model };
      if (!p.turn_id) entry[anonymousTurn] = true;
      s.turnHistory.push(entry);
      cap(s.turnHistory);
      if (p.turn_id) s._turnIds.add(p.turn_id);
    }
    s.model = p.model || s.model;
    const turn = turnFor(s, turnId);
    if (turn) turn.model = s.model;
  }
  if (p.model_context_window) s.window = p.model_context_window;
  if (r.type === 'event_msg' && type === 'item_completed') {
    const id = p.item?.id;
    if (!id || !s._stepIds.has(id)) {
      const kind = p.item?.type || 'item';
      s.stepCounts[kind] = (s.stepCounts[kind] || 0) + 1;
      s.steps++;
      s.stepHistory.push({ id, turnId, type: p.item?.type || 'item', time });
      cap(s.stepHistory);
      if (id) s._stepIds.add(id);
      const turn = turnFor(s, turnId);
      if (turn) {
        turn.steps++;
        if (id && /agent.?message|assistant/i.test(p.item?.type || '')) turn.answerIds.push(id);
      }
    }
  }
  if (r.type === 'compacted' || (r.type === 'response_item' && type === 'compaction')) {
    s._compactionIds.add(`${time}|${r.type}|${type}`);
    s.checkpoints.push({ time, input: s.last.input_tokens, window: s.window });
    cap(s.checkpoints);
    s.compactions++;
    s.weights = {};
    const turn = turnFor(s, turnId);
    if (turn) turn.compactions++;
  }
  if (r.type === 'response_item') {
    if (type?.endsWith('_call') && p.name) s.toolCounts[p.name] = (s.toolCounts[p.name] || 0) + 1;
    if (type?.endsWith('_call') && typeof p.arguments === 'string') {
      for (const match of new Set([...p.arguments.matchAll(/\/([^/\s"'\\]+)\/SKILL\.md/g)].map(x => x[1]))) {
        s.skillCounts[match] = (s.skillCounts[match] || 0) + 1;
      }
    }
    const text = JSON.stringify(p), group = category(p), weight = Math.ceil(text.length / 4);
    s.weights[group] = (s.weights[group] || 0) + weight;
    // Retain tiny independent previews, never a substring referencing a multi-MiB tool result.
    s.audit.push({
      category: ['Tool calls', 'Tool results', 'Tool schemas'].includes(group) ? 'Tools' : group,
      group, type, name: p.name || p.role || type, estimate: weight, time, turnId, preview: detach(text),
      isCommand: /command|exec_command|shell|write_stdin/.test(text),
      isFile: /file_path|read_file|write_file|"path"|"file"/.test(text),
    });
    cap(s.audit);
  }
  const record = r.type === 'token_usage_record' || type === 'token_usage_record';
  if (record || type === 'token_count') {
    const info = p.info || p, raw = record ? p.usage || p.last_token_usage : info.last_token_usage;
    if (p.rate_limits) {
      const rawLimits = p.rate_limits, key = rawLimits.limit_id || 'codex', old = s.quotaGroups[key];
      if (!old || time >= old.time) {
        const windows = quota(rawLimits);
        s.quotaGroups[key] = { id: key, name: rawLimits.limit_name || (key === 'codex' ? 'Codex' : key), windows, credits: rawLimits.credits ?? null, time };
        const primary = s.quotaGroups.codex || s.quotaGroups[key];
        s.quota = primary.windows;
        s.credits = primary.credits;
        s.quotaAt = primary.time;
      }
    }
    if (info.model_context_window) s.window = info.model_context_window;
    if (raw) {
      const last = usage(raw), rawTotal = record ? p.thread_token_usage : info.total_token_usage;
      const total = rawTotal ? usage(rawTotal) : null, signature = total ? JSON.stringify(total) : null;
      const pending = s._pendingMeter;
      const sameTurn = pending && (!turnId || !pending.turnId || turnId === pending.turnId);
      // A request record is followed by a UI snapshot. After compaction the UI
      // cumulative counter can restart from a different base or report only a size.
      const echo = !record && sameTurn && (fields.every(k => pending.usage[k] === last[k]) ||
        (!last.input_tokens && !last.output_tokens && total && pending.total && total.total_tokens < pending.total.total_tokens));
      const repeatedLegacy = !record && signature && signature === s._lastLegacySignature;
      const duplicate = echo || repeatedLegacy || (p.response_id && s._responses.has(p.response_id)) ||
        (signature && signature === s._lastSample?.signature);
      if (record) s._pendingMeter = { turnId, usage: last, total };
      else { s._pendingMeter = null; s._lastLegacySignature = signature; }
      if (p.response_id) s._responses.add(p.response_id);
      if (!duplicate) {
        s.sampledModel = s.model;
        s.last = last;
        s.total = total || add(s.total, last);
        s.requests++;
        s._lastSample = { signature, time };
        const turn = turnFor(s, turnId);
        if (turn) {
          turn.usage = add(turn.usage, last);
          turn.requests++;
          turn.contextInput = last.input_tokens;
          turn.contextWindow = s.window;
        }
        s.trend.push({
          time, turnId, input: last.input_tokens,
          delta: last.input_tokens - (s.trend.at(-1)?.input || 0),
          cached: last.cached_input_tokens, model: s.model,
        });
        cap(s.trend, 1000);

        const uncachedInputTokens = Math.max(0, last.input_tokens - last.cached_input_tokens - last.cache_write_input_tokens);
        const mb = s._modelBuckets[s.model] ??= { uncached: 0, cacheRead: 0, cacheWrite: 0, output: 0, requests: 0 };
        mb.uncached += uncachedInputTokens;
        mb.cacheRead += last.cached_input_tokens;
        mb.cacheWrite += last.cache_write_input_tokens;
        mb.output += last.output_tokens;
        mb.requests++;

        const cost = estimateTokenCost(
          s.model,
          { uncached: uncachedInputTokens, cacheRead: last.cached_input_tokens, cacheWrite: last.cache_write_input_tokens, output: last.output_tokens, requests: 1 },
          { date: time },
        );
        if (cost) {
          mb.builtinCostUsd = (mb.builtinCostUsd ?? 0) + cost.totalUsd;
          mb.builtinPricedRequests = (mb.builtinPricedRequests ?? 0) + 1;
          s._costTotalUsd += cost.totalUsd;
          s._pricedRequests++;
        }

        const timing = computeTimingMetrics(
          last.output_tokens,
          Number.isFinite(p.duration_ms) ? p.duration_ms : null,
          Number.isFinite(p.time_to_first_token_ms) ? p.time_to_first_token_ms : null,
        );

        const reqEntry = {
          id: p.response_id || `${s.id}:${s.requests}:${time}`,
          sessionId: s.id,
          sessionTitle: s.title,
          turnId: turnId || null,
          timestamp: time,
          model: s.model,
          role: s.parentId ? 'worker' : 'main',
          inputTokens: last.input_tokens,
          uncachedInputTokens,
          cachedInputTokens: last.cached_input_tokens,
          cacheWriteTokens: last.cache_write_input_tokens,
          outputTokens: last.output_tokens,
          reasoningTokens: last.reasoning_output_tokens,
          totalTokens: last.total_tokens,
          cacheHitRate: last.input_tokens > 0 ? last.cached_input_tokens / last.input_tokens : null,
          durationMs: timing.durationMs,
          ttftMs: timing.ttftMs,
          decodeTps: timing.decodeTps,
          e2eTps: timing.e2eTps,
          rateQuality: timing.rateQuality,
          estimatedCostUsd: cost ? cost.totalUsd : null,
          rateKey: cost ? cost.rateKey : null,
        };
        s.requestLogs.push(reqEntry);
        cap(s.requestLogs, 500);
        s._samples.push({
          time, turnId, responseId: p.response_id, usage: last, total,
          model: s.model, window: s.window, durationMs: timing.durationMs, ttftMs: timing.ttftMs,
        });

        const date = new Date(time);
        if (Number.isFinite(date.getTime())) {
          const day = localDate(date);
          sampleUsage(s, day, last, raw, cost?.totalUsd);
          s.days[day] = (s.days[day] || 0) + last.total_tokens;
        }
        s.models[s.model] = (s.models[s.model] || 0) + last.total_tokens;
      }
    }
  }
  if (type === 'task_complete') {
    const turn = turnFor(s, turnId);
    if (turn) {
      const ttftMs = Number.isFinite(p.time_to_first_token_ms) && p.time_to_first_token_ms >= 0 ? p.time_to_first_token_ms : null;
      if (ttftMs !== null) { s.ttft.push(ttftMs / 1000); cap(s.ttft); }
      const durationMs = Number.isFinite(p.duration_ms) ? p.duration_ms : (Date.parse(time) - turn.started);
      const seconds = Number.isFinite(durationMs) ? durationMs / 1000 : 0;
      const value = seconds > 0 ? turn.usage.output_tokens / seconds : null;
      const timing = computeTimingMetrics(turn.usage.output_tokens, durationMs, ttftMs);
      const decodeSeconds = ttftMs !== null && durationMs > ttftMs ? (durationMs - ttftMs) / 1000 : seconds;
      const decodeValue = decodeSeconds > 0 ? turn.usage.output_tokens / decodeSeconds : value;
      s._turnMetrics.set(turn.id, { time, turnId: turn.id, seconds, output: turn.usage.output_tokens, ttftMs });

      if (value !== null) {
        s.speeds.push({
          time, turnId: turn.id, seconds, output: turn.usage.output_tokens, value,
          decodeValue, ttftMs, rateQuality: timing.rateQuality,
        });
        cap(s.speeds);
        s._speedOutput += turn.usage.output_tokens;
        s._speedSeconds += seconds;
      }

      // Backfill timing onto the latest request log entry of this turn when absent.
      for (let i = s.requestLogs.length - 1; i >= 0; i--) {
        const entry = s.requestLogs[i];
        if (entry.turnId === turn.id && entry.durationMs === null) {
          const entryTiming = computeTimingMetrics(entry.outputTokens, durationMs, ttftMs);
          // The displayed request log is the capped tail of the metered samples.
          const sample = s._samples.at(i - s.requestLogs.length);
          sample.durationMs = entryTiming.durationMs;
          sample.ttftMs = entryTiming.ttftMs;
          entry.durationMs = entryTiming.durationMs;
          entry.ttftMs = entryTiming.ttftMs;
          entry.decodeTps = entryTiming.decodeTps;
          entry.e2eTps = entryTiming.e2eTps;
          entry.rateQuality = entryTiming.rateQuality;
          break;
        }
      }

      s.completedTurns.push({
        ...turn, ended: time, seconds, speed: value, decodeSpeed: decodeValue,
        rateQuality: timing.rateQuality,
        contextInput: turn.contextInput ?? s.last.input_tokens,
        contextWindow: turn.contextWindow ?? s.window,
        quota: structuredClone(s.quota),
        hitRate: turn.usage.input_tokens ? 100 * turn.usage.cached_input_tokens / turn.usage.input_tokens : 0,
      });
      cap(s.completedTurns);
      s._activeTurns.delete(turn.id);
      if (s._currentTurn === turn.id) s._currentTurn = null;
    }
    if (s._activeTurns.size === 0) {
      s.liveActivity = { state: 'idle', label: 'Idle', tool: null, updatedAt: time };
    }
  }
}

export function mergeTurnStats(rollouts) {
  const ids = new Set(), recorded = new Map(), anonymous = [];
  let anonymousCount = 0;
  for (const rollout of rollouts) {
    // Full ID sets survive even when older entries age out of the display history.
    for (const id of rollout._turnIds) ids.add(id);
    anonymousCount += rollout.turns - rollout._turnIds.size;
    for (const turn of rollout.turnHistory) {
      if (turn[anonymousTurn]) {
        anonymous.push(turn);
        continue;
      }
      const previous = recorded.get(turn.id);
      if (!previous || turn.time < previous.time) recorded.set(turn.id, turn);
    }
  }
  const turnHistory = [...recorded.values(), ...anonymous].sort((a, b) => String(a.time).localeCompare(String(b.time)));
  cap(turnHistory);
  return { turns: ids.size + anonymousCount, turnHistory };
}

function computeEstimatedCost(s, userRates = null) {
  if (!userRates || !Object.keys(userRates).length) {
    return {
      totalUsd: s._pricedRequests > 0 ? s._costTotalUsd : null,
      pricedRequests: s._pricedRequests,
      totalRequests: s.requests,
      hasUnpriced: s.requests > s._pricedRequests,
    };
  }
  let totalUsd = 0, pricedRequests = 0;
  for (const [model, bucket] of Object.entries(s._modelBuckets || {})) {
    if (!bucket || !bucket.requests) continue;
    const est = estimateTokenCost(model, bucket, { userRates });
    if (est) {
      totalUsd += est.isUserOverride ? est.totalUsd : bucket.builtinCostUsd ?? est.totalUsd;
      pricedRequests += est.isUserOverride ? bucket.requests : bucket.builtinPricedRequests ?? bucket.requests;
    }
  }
  return {
    totalUsd: pricedRequests > 0 ? totalUsd : null,
    pricedRequests,
    totalRequests: s.requests,
    hasUnpriced: s.requests > pricedRequests,
  };
}

export function publicSession(s, { now = Date.now(), mtimeMs = null, runningWindowMs = DEFAULT_RUNNING_WINDOW_MS, userRates = null } = {}) {
  const out = Object.fromEntries(Object.entries(s).filter(([key]) => !key.startsWith('_')));
  out.hitRate = s.total.input_tokens ? 100 * s.total.cached_input_tokens / s.total.input_tokens : null;
  out.lastHitRate = s.last.input_tokens ? 100 * s.last.cached_input_tokens / s.last.input_tokens : null;
  out.sampledTokens = Object.values(s.days).reduce((sum,n)=>sum+n,0);
  out.historyTokens = Math.max(0,s.total.total_tokens-out.sampledTokens);
  out.speed = s.speeds.at(-1)?.value ?? null;
  out.averageSpeed = s._speedSeconds ? s._speedOutput / s._speedSeconds : null;

  // TPS metrics: decodeTps, peakTps, recentTps (last 16 finite positive samples)
  const speedSamples = (s.speeds || []).map(item => ({
    tps: Number.isFinite(item.decodeValue) && item.decodeValue > 0 ? item.decodeValue : item.value,
    ok: item.rateQuality?.status === 'ok',
  })).filter(item => Number.isFinite(item.tps) && item.tps > 0);

  const reqSamples = !speedSamples.length
    ? (s.requestLogs || []).map(r => ({
      tps: r.decodeTps ?? r.e2eTps,
      ok: r.rateQuality?.status === 'ok',
    })).filter(item => Number.isFinite(item.tps) && item.tps > 0)
    : [];

  const allSamples = speedSamples.length ? speedSamples : reqSamples;
  const okSamples = allSamples.filter(item => item.ok);
  const peakPool = okSamples.length ? okSamples : allSamples;

  out.decodeTps = allSamples.length ? Math.round(allSamples.at(-1).tps * 10) / 10 : null;
  out.peakTps = peakPool.length ? Math.round(Math.max(...peakPool.map(x => x.tps)) * 10) / 10 : null;
  out.recentTps = allSamples.slice(-16).map(x => Math.round(x.tps * 10) / 10);

  out.estimatedCost = computeEstimatedCost(s, userRates);

  const activeTurns = s._activeTurns?.size || 0;
  const refMs = Number.isFinite(mtimeMs) ? mtimeMs : Date.parse(s.updated || '');
  const isFresh = Number.isFinite(refMs) && (now - refMs) <= runningWindowMs;
  out.activeTurns = activeTurns;
  out.isRunning = activeTurns > 0 && isFresh;
  out.liveActivity = s.liveActivity || null;

  out.trend = annotateContextTrend(s.trend, s.window);
  out.audit = annotateAuditSpikes(s.audit, s.trend, s.checkpoints);

  return out;
}
