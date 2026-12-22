import {localDate, sampleUsage} from './analytics.mjs';
export const fields = ['input_tokens', 'cached_input_tokens', 'cache_write_input_tokens', 'output_tokens', 'reasoning_output_tokens', 'total_tokens'];
export const usage = (value = {}) => Object.fromEntries(fields.map(key => [key, Math.max(0, Number(value?.[key]) || 0)]));
const add = (a, b) => Object.fromEntries(fields.map(key => [key, a[key] + b[key]]));
const cap = (items, count = 500) => { if (items.length > count) items.splice(0, items.length - count); };
const anonymousTurn = Symbol('turn without ID');
const detach = value => Buffer.from(String(value).slice(0, 320)).toString();
export function quota(value) {
  const result = {};
  for (const window of [value?.primary, value?.secondary, value?.primary_window, value?.secondary_window]) {
    if (!window) continue;
    const minutes = window.windowDurationMins ?? window.window_minutes ?? window.limit_window_seconds / 60;
    const key = minutes === 300 ? 'fiveHour' : minutes === 10080 ? 'weekly' : null;
    const used=window.usedPercent??window.used_percent;
    if (key && Number.isFinite(used) && used>=0 && used<=100) result[key] = { used, reset: window.resetsAt ?? window.resets_at ?? window.reset_at, minutes };
  }
  return result;
}
export function initial(id) {
  return { id, title: id, model: 'unknown', total: usage(), last: usage(), window: null,
    turns: 0, steps: 0, compactions: 0, requests: 0, trend: [], speeds: [], turnHistory: [], stepHistory: [], completedTurns: [],
    dailyModels: Object.create(null), cacheMissSurges:0, cacheMissSurgeTokens:0, quotaGroups:Object.create(null), toolCounts:Object.create(null), skillCounts:Object.create(null), stepCounts:Object.create(null), ttft:[], checkpoints:[], audit: [], weights: {}, days: {}, models: {}, quota: {}, malformed: 0, _turnIds: new Set(), _stepIds: new Set(),
    _samples: [], _turnMetrics: new Map(), _compactionIds: new Set(), _responses: new Set(), _activeTurns: new Map(), _currentTurn: null, _pendingMeter: null, _lastLegacySignature:null, _lastSample: null, _speedOutput: 0, _speedSeconds: 0 };
}
function turnFor(s, id) { return s._activeTurns.get(id || s._currentTurn); }
function category(p) {
  if (p.type === 'reasoning') return 'Thinking';
  if (p.type === 'additional_tools') return 'Tool schemas';
  if (p.type === 'configuration_update') return 'Rules';
  if (p.type === 'message') return ['system','developer'].includes(p.role) ? 'Rules' : p.role === 'user' ? 'User' : 'Answer';
  return /output/.test(p.type) ? 'Tool results' : /call/.test(p.type) ? 'Tool calls' : 'Other';
}
export function consume(s, r) {
  const p = r.payload || {}, type = p.type, time = r.timestamp || new Date(0).toISOString();
  const turnId = p.turn_id || p.turn_attribution?.turn_id || s._currentTurn;
  s.updated = time;
  if (r.type === 'session_meta') { s.id = p.id || s.id; s.cwd = p.cwd; s.created = time;
    const spawn=p.source?.subagent?.thread_spawn;
    s.parentId=spawn?.parent_thread_id||null;
    s.accountId=p.creator_account_id||null; }
  if (type === 'task_started') {
    s._pendingMeter=null;
    const id = turnId || `anonymous-${time}`; s._currentTurn = id;
    if (!s._activeTurns.has(id)) s._activeTurns.set(id, { id, time, model: s.model, started: Date.parse(time), usage: usage(), steps: 0, compactions: 0, requests: 0, answerIds: [] });
  }
  if (r.type === 'turn_context') {
    if (!p.turn_id || !s._turnIds.has(p.turn_id)) {
      s.turns++;
      const entry = { id: p.turn_id || String(s.turns), time, model: p.model || s.model };
      if (!p.turn_id) entry[anonymousTurn] = true;
      s.turnHistory.push(entry); cap(s.turnHistory);
      if (p.turn_id) s._turnIds.add(p.turn_id);
    }
    s.model = p.model || s.model;
    const turn = turnFor(s, turnId); if (turn) turn.model = s.model;
  }
  if (p.model_context_window) s.window = p.model_context_window;
  if (r.type === 'event_msg' && type === 'item_completed') {
    const id = p.item?.id;
    if (!id || !s._stepIds.has(id)) {
      const kind=p.item?.type||'item';
      s.stepCounts[kind]=(s.stepCounts[kind]||0)+1;
      s.steps++; s.stepHistory.push({ id, turnId, type: p.item?.type || 'item', time }); cap(s.stepHistory);
      if (id) s._stepIds.add(id);
      const turn = turnFor(s, turnId);
      if (turn) { turn.steps++; if (id && /agent.?message|assistant/i.test(p.item?.type || '')) turn.answerIds.push(id); }
    }
  }
  if (r.type === 'compacted' || r.type === 'response_item' && type === 'compaction') {
    s._compactionIds.add(`${time}|${r.type}|${type}`);
    s.checkpoints.push({time,input:s.last.input_tokens,window:s.window});cap(s.checkpoints);
    s.compactions++; s.weights = {}; const turn = turnFor(s, turnId); if (turn) turn.compactions++;
  }
  if (r.type === 'response_item') {
    if(type?.endsWith('_call') && p.name) s.toolCounts[p.name]=(s.toolCounts[p.name]||0)+1;
    if(type?.endsWith('_call') && typeof p.arguments==='string'){
      for(const match of new Set([...p.arguments.matchAll(/\/([^/\s"'\\]+)\/SKILL\.md/g)].map(x=>x[1]))) s.skillCounts[match]=(s.skillCounts[match]||0)+1;
    }
    const text = JSON.stringify(p), group = category(p), weight = Math.ceil(text.length / 4);
    s.weights[group] = (s.weights[group] || 0) + weight;
    // Retain tiny independent previews, never a substring referencing a multi-MiB tool result.
    s.audit.push({ category: ['Tool calls','Tool results','Tool schemas'].includes(group) ? 'Tools' : group,
      group, type, name: p.name || p.role || type, estimate: weight, time, turnId, preview: detach(text),
      isCommand: /command|exec_command|shell|write_stdin/.test(text), isFile: /file_path|read_file|write_file|"path"|"file"/.test(text) }); cap(s.audit);
  }
  const record = r.type === 'token_usage_record' || type === 'token_usage_record';
  if (record || type === 'token_count') {
    const info = p.info || p, raw = record ? p.usage || p.last_token_usage : info.last_token_usage;
    if (p.rate_limits) {
      const raw=p.rate_limits,key=raw.limit_id||'codex',old=s.quotaGroups[key];
      if(!old||time>=old.time){
        const windows=quota(raw);
        s.quotaGroups[key]={id:key,name:raw.limit_name||(key==='codex'?'Codex':key),windows,credits:raw.credits??null,time};
        const primary=s.quotaGroups.codex||s.quotaGroups[key];
        s.quota=primary.windows;s.credits=primary.credits;s.quotaAt=primary.time;
      }
    }
    if (info.model_context_window) s.window = info.model_context_window;
    if (raw) {
      const last = usage(raw), rawTotal = record ? p.thread_token_usage : info.total_token_usage;
      const total = rawTotal ? usage(rawTotal) : null, signature = total ? JSON.stringify(total) : null;
      const pending=s._pendingMeter;
      const sameTurn=pending&&(!turnId||!pending.turnId||turnId===pending.turnId);
      // A request record is followed by a UI snapshot. After compaction the UI
      // cumulative counter can restart from a different base or report only a size.
      const echo=!record&&sameTurn&&(fields.every(k=>pending.usage[k]===last[k])||
        (!last.input_tokens&&!last.output_tokens&&total&&pending.total&&total.total_tokens<pending.total.total_tokens));
      const repeatedLegacy=!record&&signature&&signature===s._lastLegacySignature;
      const duplicate=echo||repeatedLegacy||(p.response_id&&s._responses.has(p.response_id))||
        (signature&&signature===s._lastSample?.signature);
      if(record)s._pendingMeter={turnId,usage:last,total};
      else {s._pendingMeter=null;s._lastLegacySignature=signature;}
      if (p.response_id) s._responses.add(p.response_id);
      if (!duplicate) {
        s.sampledModel=s.model;s.last = last; s.total = total || add(s.total, last); s.requests++;
        s._lastSample = { signature, time }; const turn = turnFor(s, turnId);
        // Keep compact request facts so resumed files can be merged without
        // retaining prompts or adding cumulative snapshots together.
        s._samples.push({time,turnId,responseId:p.response_id,usage:last,total,model:s.model,window:s.window});
        if (turn) { turn.usage = add(turn.usage, last); turn.requests++; turn.contextInput=last.input_tokens; turn.contextWindow=s.window; }
        s.trend.push({ time, turnId, input: last.input_tokens, delta: last.input_tokens - (s.trend.at(-1)?.input || 0), cached: last.cached_input_tokens, model: s.model }); cap(s.trend, 1000);
        const date = new Date(time);
        if (Number.isFinite(date.getTime())) {
          const day = localDate(date);
          sampleUsage(s,day,last,raw);
          s.days[day] = (s.days[day] || 0) + last.total_tokens;
        }
        s.models[s.model] = (s.models[s.model] || 0) + last.total_tokens;
      }
    }
  }
  if (type === 'task_complete') {
    const turn = turnFor(s, turnId);
    if (turn) {
      if(Number.isFinite(p.time_to_first_token_ms) && p.time_to_first_token_ms>=0){s.ttft.push(p.time_to_first_token_ms/1000);cap(s.ttft);}
      const seconds = Number.isFinite(p.duration_ms) ? p.duration_ms / 1000 : (Date.parse(time) - turn.started) / 1000;
      const value = seconds > 0 ? turn.usage.output_tokens / seconds : null;
      s._turnMetrics.set(turn.id,{time,turnId:turn.id,seconds,output:turn.usage.output_tokens,value,
        ttft:Number.isFinite(p.time_to_first_token_ms)&&p.time_to_first_token_ms>=0?p.time_to_first_token_ms/1000:null});
      if (value !== null) { s.speeds.push({ time, turnId: turn.id, seconds, output: turn.usage.output_tokens, value }); cap(s.speeds); s._speedOutput += turn.usage.output_tokens; s._speedSeconds += seconds; }
      s.completedTurns.push({ ...turn, ended: time, seconds, speed: value, contextInput: turn.contextInput ?? s.last.input_tokens, contextWindow: turn.contextWindow ?? s.window,
        quota: structuredClone(s.quota), hitRate: turn.usage.input_tokens ? 100 * turn.usage.cached_input_tokens / turn.usage.input_tokens : 0 }); cap(s.completedTurns);
      s._activeTurns.delete(turn.id); if (s._currentTurn === turn.id) s._currentTurn = null;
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

export function publicSession(s) {
  const out = Object.fromEntries(Object.entries(s).filter(([key]) => !key.startsWith('_')));
  out.hitRate = s.total.input_tokens ? 100 * s.total.cached_input_tokens / s.total.input_tokens : null;
  out.lastHitRate = s.last.input_tokens ? 100 * s.last.cached_input_tokens / s.last.input_tokens : null;
  out.sampledTokens = Object.values(s.days).reduce((sum,n)=>sum+n,0);
  out.historyTokens = Math.max(0,s.total.total_tokens-out.sampledTokens);
  out.speed = s.speeds.at(-1)?.value ?? null;
  out.averageSpeed = s._speedSeconds ? s._speedOutput / s._speedSeconds : null;
  return out;
}
