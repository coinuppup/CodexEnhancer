// Summarizes currently running/active Codex sessions from Store state.

const cleanLine = (value, max = 96) =>
  String(value || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

const COMMAND_TOOL_RE = /command|exec_command|shell|terminal|write_stdin|bash|run_/i;

function extractArgSnippet(rawArgs) {
  if (!rawArgs) return '';
  if (typeof rawArgs === 'object') {
    return cleanLine(
      rawArgs.toolSummary || rawArgs.cmd || rawArgs.command || rawArgs.CommandLine ||
      rawArgs.path || rawArgs.file_path || rawArgs.pattern || '',
      80,
    );
  }
  if (typeof rawArgs === 'string') {
    const trimmed = rawArgs.trim();
    if (trimmed.startsWith('{')) {
      try {
        return extractArgSnippet(JSON.parse(trimmed));
      } catch {
        const m = /"(?:toolSummary|cmd|command|CommandLine|path|file_path|pattern)"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(trimmed);
        if (m) return cleanLine(m[1].replace(/\\n/g, ' ').replace(/\\"/g, '"'), 80);
      }
    }
    return cleanLine(trimmed, 80);
  }
  return '';
}

export function extractLiveActivityFromEvent(event) {
  if (!event || typeof event !== 'object') return null;
  const p = event.payload || {};
  const type = p.type;
  const updatedAt = event.timestamp || new Date().toISOString();

  if (type === 'task_started') {
    return { state: 'running', label: 'Running', tool: null, updatedAt };
  }
  if (type === 'task_complete') {
    return { state: 'idle', label: 'Idle', tool: null, updatedAt };
  }
  if (event.type === 'response_item') {
    if (type === 'reasoning') {
      return { state: 'thinking', label: 'Thinking', tool: null, updatedAt };
    }
    if (typeof type === 'string' && type.endsWith('_call') && p.name) {
      const tool = cleanLine(p.name, 48);
      const isCmd = COMMAND_TOOL_RE.test(tool);
      const snippet = extractArgSnippet(p.arguments);
      return {
        state: isCmd ? 'command' : 'tool',
        label: snippet || tool,
        tool,
        updatedAt,
      };
    }
    if (type === 'message' && p.role === 'assistant') {
      return { state: 'responding', label: 'Responding', tool: null, updatedAt };
    }
  }
  return null;
}

export function summarizeLiveSessions(sessions, { now = Date.now(), limit = 16 } = {}) {
  const list = Array.isArray(sessions) ? sessions : [];
  const subByParent = new Map();
  for (const s of list) {
    if (!s?.parentId) continue;
    let bucket = subByParent.get(s.parentId);
    if (!bucket) { bucket = []; subByParent.set(s.parentId, bucket); }
    bucket.push(s);
  }

  const running = list
    .filter(s => s && s.isRunning === true && !s.parentId)
    .sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')))
    .slice(0, limit);

  const items = running.map(s => {
    const subs = subByParent.get(s.id) || [];
    const runningSubs = subs.filter(sub => sub.isRunning === true);
    const input = s.last?.input_tokens || 0;
    const windowSize = s.window || 0;
    const contextPct = windowSize > 0 ? Math.round((input / windowSize) * 1000) / 10 : null;
    const startedMs = Date.parse(s.created || s.updated || '');
    const durationSec = Number.isFinite(startedMs) ? Math.max(0, Math.floor((now - startedMs) / 1000)) : null;

    return {
      id: s.id,
      title: cleanLine(s.title || s.id, 80) || s.id,
      cwd: s.cwd || null,
      model: s.model || 'unknown',
      updatedAt: s.updated || null,
      startedAt: s.created || s.updated || null,
      durationSec,
      activeTurns: Number.isInteger(s.activeTurns) ? s.activeTurns : 1,
      turns: s.turns || 0,
      steps: s.steps || 0,
      contextPct,
      contextPercent: contextPct !== null ? Math.round(contextPct) : null,
      decodeTps: s.decodeTps ?? s.speed ?? null,
      tps: s.decodeTps ?? s.speed ?? null,
      activity: s.liveActivity || { state: 'running', label: 'Running', tool: null, updatedAt: s.updated || null },
      subagentCount: subs.length,
      subagentRunning: runningSubs.length,
      subagents: subs.slice(0, 8).map(sub => ({
        id: sub.id,
        title: cleanLine(sub.title || sub.id, 64) || sub.id,
        model: sub.model || 'unknown',
        running: Boolean(sub.isRunning),
        activity: sub.liveActivity || null,
      })),
    };
  });

  return {
    runningCount: items.length,
    updatedAt: new Date(now).toISOString(),
    sessions: items,
  };
}
