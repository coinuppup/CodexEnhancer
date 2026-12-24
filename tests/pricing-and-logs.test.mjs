import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  PUBLIC_PRICE_RULES,
  modelPricingRule,
  estimateTokenCost,
  estimateModelsCost,
  formatUsd,
  parseUserRates,
} from '../sidecars/panel/pricing.mjs';
import { classifySample, classifyRates } from '../sidecars/panel/rate-quality.mjs';
import { initial, consume, publicSession } from '../sidecars/panel/parser.mjs';
import {
  usageSummary,
  usageOverview,
  computeActiveDurationMs,
  deriveDailyWorkHours,
  annotateContextTrend,
  annotateAuditSpikes,
} from '../sidecars/panel/analytics.mjs';
import { queryRequestLogs } from '../sidecars/panel/request-logs.mjs';
import { summarizeLiveSessions } from '../sidecars/panel/live-sessions.mjs';
import { QuotaSnapshotStore, accountHash } from '../sidecars/panel/quota-snapshots.mjs';
import { quotaReader } from '../sidecars/panel/account-quota.mjs';
import { WallpaperStore, detectImageType, MAX_WALLPAPER_BYTES } from '../sidecars/panel/wallpaper-store.mjs';
import { apportionDotMatrix } from '../sidecars/panel/composition.mjs';
import { Store } from '../sidecars/panel/store.mjs';
import { createServer } from '../sidecars/panel/server.mjs';

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const VALID_WEBP = Buffer.concat([
  Buffer.from('RIFF'), Buffer.from([0x10, 0, 0, 0]), Buffer.from('WEBP'), Buffer.from('VP8 '),
]);

test('pricing covers OpenAI/Codex, Gemini (Neon/Carbon/Hydrogen/Argon/Helium), and Claude with longAt tiering', () => {
  assert.ok(PUBLIC_PRICE_RULES.length >= 30);
  for (const slug of [
    'gpt-5.4', 'gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-5.3-codex', 'gpt-5.2-codex',
    'gpt-5.1-codex', 'gpt-5.1-codex-mini', 'gpt-5.1-codex-max', 'gpt-5', 'gpt-5-mini',
    'gpt-4.1', 'gpt-4o', 'o3', 'o3-pro', 'o4-mini', 'codex-mini-latest',
    'gemini-4-neon', 'gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-4-argon', 'gemini-helium',
    'claude-sonnet-4.6', 'claude-opus-4.6', 'claude-haiku-4.5',
  ]) {
    const rule = modelPricingRule(slug);
    assert.ok(rule, `expected pricing rule for ${slug}`);
    assert.ok(rule.input > 0 && rule.output > 0);
  }

  // Standard vs long-context (>272k input) tier on gpt-5.4
  const shortCost = estimateTokenCost('gpt-5.4', { uncached: 100_000, cacheRead: 0, cacheWrite: 0, output: 10_000, requests: 1 });
  const longCost = estimateTokenCost('gpt-5.4', { uncached: 300_000, cacheRead: 0, cacheWrite: 0, output: 10_000, requests: 1 });
  assert.equal(Number(shortCost.inputUsd.toFixed(4)), 0.25);
  assert.equal(Number(shortCost.outputUsd.toFixed(4)), 0.15);
  assert.equal(Number(longCost.inputUsd.toFixed(4)), 1.5);
  assert.equal(Number(longCost.outputUsd.toFixed(4)), 0.225);

  // User override (ce-model-rates-v1 format) takes precedence over built-in rules
  const userRates = parseUserRates(JSON.stringify({
    'gpt-5.4': [10, 1, null, 40],
    'my-custom-codex': [3, 0.3, 0, 12],
  }));
  const overridden = estimateTokenCost('gpt-5.4', { uncached: 1_000_000, cacheRead: 1_000_000, cacheWrite: 0, output: 1_000_000, requests: 1 }, { userRates });
  assert.equal(overridden.source, 'user');
  assert.equal(overridden.isUserOverride, true);
  assert.equal(overridden.totalUsd, 51);

  const customCost = estimateTokenCost('my-custom-codex', { uncached: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 1_000_000 }, { userRates });
  assert.equal(customCost.totalUsd, 15);

  // Aggregate estimateModelsCost & formatUsd
  const agg = estimateModelsCost({
    'gpt-5.4': { uncached: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 0 },
    'unknown-local': { uncached: 500_000, cacheRead: 0, cacheWrite: 0, output: 0 },
  });
  assert.equal(agg.totalUsd, 2.5);
  assert.equal(agg.pricedModels, 1);
  assert.equal(agg.unpricedModels, 1);
  assert.equal(agg.complete, false);
  assert.equal(formatUsd(0.002), '<$0.01');
  assert.equal(formatUsd(1.234), '$1.23');
  assert.equal(formatUsd(125.6), '$126');
  assert.equal(formatUsd(0.0023, 4), '$0.0023');
});

test('rate-quality classifies sustained ok samples, short bursts, and statistical outliers', () => {
  const ok = classifySample({ tps: 50, duration: 2.5, ttft: 0.4, outputTokens: 125, toolOnly: false, reasons: [] });
  assert.equal(ok.status, 'ok');

  const shortWin = classifySample({ tps: 40, duration: 0.5, ttft: 0.2, outputTokens: 20, toolOnly: false, reasons: [] });
  assert.equal(shortWin.status, 'short');
  assert.ok(shortWin.reasons.includes('short-window'));

  const burst = classifySample({ tps: 500, duration: 0.1, ttft: 3.0, outputTokens: 50, toolOnly: false, reasons: [] });
  assert.equal(burst.status, 'buffered');
  assert.ok(burst.reasons.includes('short-burst'));

  const samples = [
    ...Array.from({ length: 6 }, () => ({ profile: 'p', tps: 45, duration: 3, ttft: 0.5, outputTokens: 135, toolOnly: false, reasons: [] })),
    { profile: 'p', tps: 900, duration: 0.4, ttft: 0.5, outputTokens: 360, toolOnly: false, reasons: [] },
  ];
  classifyRates(samples);
  assert.equal(samples[6].outlier, true);
  assert.equal(samples[6].status, 'buffered');
  assert.ok(samples[6].reasons.includes('short-outlier'));
});

test('parser tracks requestLogs, estimatedCost, TPS, liveActivity, isRunning, spikes, and peakPct', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const s = initial('sess-1');
  consume(s, { type: 'session_meta', timestamp: '2026-12-24T11:55:00Z', payload: { id: 'sess-1', cwd: '/proj', creator_account_id: 'acct-raw-secret-123' } });
  consume(s, { type: 'event_msg', timestamp: '2026-12-24T11:55:05Z', payload: { type: 'task_started', turn_id: 't1' } });
  consume(s, { type: 'turn_context', timestamp: '2026-12-24T11:55:05Z', payload: { turn_id: 't1', model: 'gpt-5.4' } });
  consume(s, { type: 'response_item', timestamp: '2026-12-24T11:55:06Z', payload: { type: 'function_call', name: 'exec_command', arguments: JSON.stringify({ cmd: 'npm test' }) } });
  consume(s, {
    type: 'token_usage_record',
    timestamp: '2026-12-24T11:55:10Z',
    payload: {
      turn_id: 't1',
      response_id: 'resp-1',
      model_context_window: 200000,
      usage: { input_tokens: 100000, cached_input_tokens: 80000, cache_write_input_tokens: 0, output_tokens: 500, reasoning_output_tokens: 100, total_tokens: 100500 },
    },
  });
  consume(s, { type: 'event_msg', timestamp: '2026-12-24T11:55:15Z', payload: { type: 'task_complete', turn_id: 't1', duration_ms: 5000, time_to_first_token_ms: 1000 } });

  // Open a second turn that remains running
  consume(s, { type: 'event_msg', timestamp: '2026-12-24T11:59:00Z', payload: { type: 'task_started', turn_id: 't2' } });
  consume(s, { type: 'response_item', timestamp: '2026-12-24T11:59:10Z', payload: { type: 'reasoning', text: 'checking...' } });

  const pub = publicSession(s, { now });
  assert.equal(pub.requests, 1);
  assert.equal(pub.requestLogs.length, 1);
  assert.equal(pub.requestLogs[0].id, 'resp-1');
  assert.equal(pub.requestLogs[0].durationMs, 5000);
  assert.equal(pub.requestLogs[0].ttftMs, 1000);
  assert.equal(pub.requestLogs[0].decodeTps, 125); // 500 / 4s
  assert.equal(pub.requestLogs[0].e2eTps, 100); // 500 / 5s
  assert.equal(pub.requestLogs[0].rateQuality.status, 'ok');
  assert.ok(pub.requestLogs[0].estimatedCostUsd > 0);

  assert.equal(pub.estimatedCost.pricedRequests, 1);
  assert.equal(pub.estimatedCost.totalRequests, 1);
  assert.equal(pub.estimatedCost.hasUnpriced, false);
  assert.ok(pub.estimatedCost.totalUsd > 0);
  assert.equal(pub.decodeTps, 125);
  assert.equal(pub.peakTps, 125);
  assert.deepEqual(pub.recentTps, [125]);
  assert.equal(pub.isRunning, true);
  assert.equal(pub.liveActivity.state, 'thinking');

  // Stale timestamp (>10 min old) marks isRunning false
  assert.equal(publicSession(s, { now: now + 20 * 60 * 1000 }).isRunning, false);

  // Trend peakPct & audit spike detection
  assert.equal(pub.trend[0].pct, 50);
  assert.equal(pub.trend[0].isPeak, true);
  assert.equal(pub.trend[0].peakPct, 50);

  const spikedAudit = annotateAuditSpikes(
    [{ turnId: 't1', estimate: 100 }, { turnId: 't2', estimate: 25000 }],
    [{ turnId: 't1', time: '2026-12-24T11:55:10Z', input: 120000, cached: 0, delta: 120000 }],
  );
  assert.equal(spikedAudit[0].isSpike, true);
  assert.equal(spikedAudit[1].isSpike, true);

  const peaks = annotateContextTrend([
    { input: 60000 }, { input: 160000 }, { input: 30000 }, { input: 90000 },
  ], 200000);
  assert.equal(peaks[1].isPeak, true);
  assert.equal(peaks[1].peakPct, 80);
});

test('analytics usageOverview, dailyWorkHours, and composition DotMatrix apportionment', () => {
  const s = initial('a');
  s.model = 'gpt-5.4';
  consume(s, { type: 'turn_context', timestamp: '2026-12-24T01:00:00Z', payload: { turn_id: 't1', model: 'gpt-5.4' } });
  consume(s, {
    type: 'token_usage_record',
    timestamp: '2026-12-24T01:00:00Z',
    payload: { response_id: 'r1', usage: { input_tokens: 1_000_000, cached_input_tokens: 0, output_tokens: 100_000, total_tokens: 1_100_000 } },
  });
  consume(s, {
    type: 'token_usage_record',
    timestamp: '2026-12-24T03:00:00Z',
    payload: { response_id: 'r2', usage: { input_tokens: 500_000, cached_input_tokens: 400_000, output_tokens: 50_000, total_tokens: 550_000 } },
  });

  const now = Date.parse('2026-12-24T04:00:00Z');
  const summary = usageSummary([s], now);
  const overview = usageOverview([s], now);
  assert.equal(overview.today.requests, 2);
  assert.equal(overview.today.totalTokens, 1_650_000);
  assert.equal(overview.today.inputTokens, 1_500_000);
  assert.equal(overview.today.cachedTokens, 400_000);
  assert.equal(overview.today.outputTokens, 150_000);
  assert.ok(overview.today.estimatedCostUsd > 0);
  assert.ok(summary.estimatedCostUsd > 0);
  assert.equal(summary.modelCosts['gpt-5.4'].priced, true);

  // Active duration & daily work hours
  const activeMs = computeActiveDurationMs([0, 5 * 60_000, 10 * 60_000, 90 * 60_000, 120 * 60_000]);
  assert.ok(activeMs > 0);
  assert.equal(deriveDailyWorkHours(2 * 3600_000).dailyWorkHours, 2);
  assert.equal(deriveDailyWorkHours(0, [4 * 3600_000, 6 * 3600_000]).dailyWorkHours, 5);
  assert.equal(deriveDailyWorkHours(0, []).dailyWorkHours, null);

  // DotMatrix Hamilton apportionment always sums to 100
  const cells = apportionDotMatrix([
    { name: 'User', tokens: 33 },
    { name: 'Tools', tokens: 33 },
    { name: 'Answer', tokens: 34 },
  ], 100);
  assert.equal(cells.reduce((a, c) => a + c.cells, 0), 100);
});

test('usage rollups retain the per-request price of mixed context sizes', () => {
  const session = initial('mixed-context');
  session.model = 'gpt-5.4';
  for (const [i, input] of [300000, 1000].entries()) {
    consume(session, {
      type: 'token_usage_record',
      timestamp: `2026-12-24T0${i + 1}:00:00Z`,
      payload: { response_id: `mixed-${i}`, usage: { input_tokens: input, total_tokens: input } },
    });
  }
  const now = Date.parse('2026-12-24T04:00:00Z');
  const summary = usageSummary([session], now);
  assert.equal(summary.estimatedCostUsd, 1.5025);
  assert.equal(summary.days[0].models['gpt-5.4'].estimatedCostUsd, 1.5025);
  assert.equal(summary.modelCosts['gpt-5.4'].estimatedCostUsd, 1.5025);
  assert.equal(usageOverview([session], now).today.estimatedCostUsd, 1.5025);
  assert.equal(usageSummary([session], now, {userRates: {'gpt-5.4': [1, 0, 0, 0]}}).estimatedCostUsd, 0.301);
  assert.equal(queryRequestLogs([session], {scope: 'session'}).total, 0);
});

test('requestLogs filtering/pagination and liveSessions summarization', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const root = initial('root');
  consume(root, { type: 'session_meta', timestamp: '2026-12-24T11:50:00Z', payload: { id: 'root', cwd: '/repo' } });
  consume(root, { type: 'event_msg', timestamp: '2026-12-24T11:58:00Z', payload: { type: 'task_started', turn_id: 'rt1' } });
  consume(root, { type: 'turn_context', timestamp: '2026-12-24T11:58:00Z', payload: { turn_id: 'rt1', model: 'gpt-5.4' } });
  consume(root, { type: 'token_usage_record', timestamp: '2026-12-24T11:58:10Z', payload: { response_id: 'req-root', model_context_window: 200000, usage: { input_tokens: 50000, output_tokens: 200, total_tokens: 50200 } } });

  const child = initial('child');
  consume(child, { type: 'session_meta', timestamp: '2026-12-24T11:58:20Z', payload: { id: 'child', source: { subagent: { thread_spawn: { parent_thread_id: 'root' } } } } });
  consume(child, { type: 'event_msg', timestamp: '2026-12-24T11:58:21Z', payload: { type: 'task_started', turn_id: 'ct1' } });
  consume(child, { type: 'turn_context', timestamp: '2026-12-24T11:58:21Z', payload: { turn_id: 'ct1', model: 'gpt-5.4-mini' } });
  consume(child, { type: 'token_usage_record', timestamp: '2026-12-24T11:58:25Z', payload: { response_id: 'req-child', usage: { input_tokens: 10000, output_tokens: 100, total_tokens: 10100 } } });

  const sessions = [publicSession(root, { now }), publicSession(child, { now })];

  const all = queryRequestLogs(sessions, { scope: 'all', page: 1, pageSize: 1 });
  assert.equal(all.total, 2);
  assert.equal(all.items.length, 1);
  assert.equal(all.items[0].id, 'req-child'); // newest first
  assert.deepEqual(all.models, ['gpt-5.4', 'gpt-5.4-mini']);
  assert.deepEqual(all.roles, ['main', 'worker']);

  const bySession = queryRequestLogs(sessions, { scope: 'session', sessionId: 'root' });
  assert.equal(bySession.total, 1);
  assert.equal(bySession.items[0].id, 'req-root');

  const byRole = queryRequestLogs(sessions, { scope: 'all', role: 'worker' });
  assert.equal(byRole.total, 1);
  assert.equal(byRole.items[0].id, 'req-child');

  const live = summarizeLiveSessions(sessions, { now });
  assert.equal(live.runningCount, 1);
  assert.equal(live.sessions[0].id, 'root');
  assert.equal(live.sessions[0].subagentCount, 1);
  assert.equal(live.sessions[0].subagentRunning, 1);
  assert.equal(live.sessions[0].contextPct, 25);
});

test('QuotaSnapshotStore hashes account IDs and quotaReader returns degraded cached fallback', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ce-quota-snap-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const store = new QuotaSnapshotStore({ directory: dir, maxAccounts: 16 });
  const rawAcctA = 'raw-account-email@example.com';
  const rawAcctB = 'second-account-secret-id';
  const snapA = { at: Date.UTC(2026, 11, 24, 10), groups: [{ id: 'codex', name: 'Codex', windows: { fiveHour: { used: 30, reset: 1800000000, minutes: 300 } } }] };
  const snapB = { at: Date.UTC(2026, 11, 24, 9), groups: [{ id: 'codex', name: 'Codex', windows: { weekly: { used: 55, reset: 1800500000, minutes: 10080 } } }] };

  await store.save(rawAcctA, snapA);
  await store.save(rawAcctB, snapB);

  const fileText = await readFile(join(dir, 'quota-snapshots-v1.json'), 'utf8');
  assert.ok(!fileText.includes(rawAcctA));
  assert.ok(!fileText.includes(rawAcctB));
  assert.ok(fileText.includes(accountHash(rawAcctA)));

  // Reload from disk and verify otherAccounts
  const reloaded = new QuotaSnapshotStore({ directory: dir });
  const others = await reloaded.otherAccounts(rawAcctA);
  assert.equal(others.length, 1);
  assert.equal(others[0].id, accountHash(rawAcctB).slice(0, 12));

  // quotaReader returns degraded: true with cached windows when read fails
  let now = Date.UTC(2026, 11, 24, 10, 0);
  let fail = false;
  const read = quotaReader(async () => {
    if (fail) throw new Error('codex app-server timed out');
    return { groups: snapA.groups, resetCards: null, at: now };
  }, () => now, { snapshotStore: reloaded, getAccountId: () => rawAcctA });

  const okRes = await read();
  assert.equal(okRes.degraded, false);
  assert.equal(okRes.groups.length, 1);
  assert.equal(okRes.otherAccounts.length, 1);

  fail = true;
  now += 61_000;
  const degradedRes = await read();
  assert.equal(degradedRes.degraded, true);
  assert.match(degradedRes.error, /timed out/);
  assert.equal(degradedRes.groups[0].windows.fiveHour.used, 30);
  assert.equal(degradedRes.otherAccounts.length, 1);
});

test('WallpaperStore validates magic bytes, enforces 4 MiB limit, and saves/removes atomically', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ce-wp-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  assert.equal(detectImageType(VALID_PNG).mime, 'image/png');
  assert.equal(detectImageType(VALID_WEBP).mime, 'image/webp');
  assert.equal(detectImageType(Buffer.from('not an image file')), null);

  const wp = new WallpaperStore({ dir });
  assert.equal(await wp.read(), null);

  const saved = await wp.saveFromBase64(`data:image/png;base64,${VALID_PNG.toString('base64')}`);
  assert.equal(saved.ok, true);
  assert.equal(saved.mime, 'image/png');

  const loaded = await wp.read();
  assert.equal(loaded.mime, 'image/png');
  assert.deepEqual(loaded.buffer, VALID_PNG);

  await assert.rejects(wp.saveBuffer(Buffer.from('<html>evil</html>')), /Unsupported/);
  await assert.rejects(wp.saveBuffer(Buffer.alloc(MAX_WALLPAPER_BYTES + 1)), /4 MiB/);

  // Replacing PNG with WebP cleans up old file
  await wp.saveBuffer(VALID_WEBP);
  assert.equal((await wp.read()).mime, 'image/webp');

  await wp.remove();
  assert.equal(await wp.read(), null);
});

test('HTTP server exposes request-logs, live-sessions, pricing, wallpaper CRUD, and compat static routes safely', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ce-srv-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  await mkdir(join(dir, 'sessions'));
  await writeFile(
    join(dir, 'sessions', 's1.jsonl'),
    [
      JSON.stringify({ type: 'session_meta', timestamp: new Date().toISOString(), payload: { id: 's1', cwd: '/proj' } }),
      JSON.stringify({ type: 'event_msg', timestamp: new Date().toISOString(), payload: { type: 'task_started', turn_id: 't1' } }),
      JSON.stringify({ type: 'turn_context', timestamp: new Date().toISOString(), payload: { turn_id: 't1', model: 'gpt-5.4' } }),
      JSON.stringify({ type: 'token_usage_record', timestamp: new Date().toISOString(), payload: { response_id: 'r1', usage: { input_tokens: 1000, output_tokens: 200, total_tokens: 1200 } } }),
    ].join('\n') + '\n',
  );

  const store = new Store(dir);
  await store.scan();
  const wpStore = new WallpaperStore({ dir: join(dir, 'wallpapers') });
  const server = createServer(store, { wallpaperStore: wpStore });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(r => server.close(r));
  });

  // Enriched snapshot
  const snap = await (await fetch(`${base}/api/snapshot`)).json();
  assert.ok(snap.usageOverview?.today);
  assert.equal(snap.liveSessions.runningCount, 1);
  assert.ok(Array.isArray(snap.pricing.rules));
  assert.equal(snap.sessions[0].requestLogs, undefined); // not bloated in snapshot

  // Request logs API
  const logs = await (await fetch(`${base}/api/request-logs?scope=all&model=gpt-5.4`)).json();
  assert.equal(logs.total, 1);
  assert.equal(logs.items[0].id, 'r1');

  // Live sessions API
  const live = await (await fetch(`${base}/api/live-sessions`)).json();
  assert.equal(live.runningCount, 1);
  assert.equal(live.sessions[0].id, 's1');

  // Pricing API
  const pricing = await (await fetch(`${base}/api/pricing`)).json();
  assert.ok(pricing.rules.some(r => r.key === 'gpt-5.4'));

  // Wallpaper GET (404), HEAD (404), GET ?meta=1 (200 exists:false) -> POST -> HEAD/meta=1/GET (200) -> DELETE -> GET (404)
  assert.equal((await fetch(`${base}/api/wallpaper`)).status, 404);
  assert.equal((await fetch(`${base}/api/wallpaper`, { method: 'HEAD' })).status, 404);
  const metaMissing = await fetch(`${base}/api/wallpaper?meta=1`);
  assert.equal(metaMissing.status, 200);
  assert.deepEqual(await metaMissing.json(), { exists: false });

  const postRes = await fetch(`${base}/api/wallpaper`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ dataUrl: `data:image/png;base64,${VALID_PNG.toString('base64')}` }),
  });
  assert.equal(postRes.status, 200);
  const headWp = await fetch(`${base}/api/wallpaper`, { method: 'HEAD' });
  assert.equal(headWp.status, 200);
  assert.equal(headWp.headers.get('content-type'), 'image/png');
  assert.equal(Number(headWp.headers.get('content-length')), VALID_PNG.length);
  const metaPresent = await fetch(`${base}/api/wallpaper?meta=1`);
  assert.equal(metaPresent.status, 200);
  const metaJson = await metaPresent.json();
  assert.equal(metaJson.exists, true);
  assert.equal(metaJson.mime, 'image/png');
  assert.equal(metaJson.bytes, VALID_PNG.length);
  assert.match(metaJson.url, /^\/api\/wallpaper\?v=\d+$/);

  const getWp = await fetch(`${base}/api/wallpaper`);
  assert.equal(getWp.status, 200);
  assert.equal(getWp.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await getWp.arrayBuffer()), VALID_PNG);

  // Raw binary image POST works and replaces PNG with WebP
  const rawPost = await fetch(`${base}/api/wallpaper`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/webp', Origin: base },
    body: VALID_WEBP,
  });
  assert.equal(rawPost.status, 200);
  const getWp2 = await fetch(`${base}/api/wallpaper`);
  assert.equal(getWp2.status, 200);
  assert.equal(getWp2.headers.get('content-type'), 'image/webp');
  assert.deepEqual(Buffer.from(await getWp2.arrayBuffer()), VALID_WEBP);

  // Oversized wallpaper rejected with 413
  const bigRes = await fetch(`${base}/api/wallpaper`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/png', Origin: base },
    body: Buffer.alloc(MAX_WALLPAPER_BYTES + 16),
  });
  assert.equal(bigRes.status, 413);

  // Cross-origin POST rejected
  const evilPost = await fetch(`${base}/api/wallpaper`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ dataUrl: `data:image/png;base64,${VALID_PNG.toString('base64')}` }),
  });
  assert.equal(evilPost.status, 403);

  // DELETE wallpaper
  const delRes = await fetch(`${base}/api/wallpaper`, { method: 'DELETE', headers: { Origin: base } });
  assert.equal(delRes.status, 200);
  assert.equal((await fetch(`${base}/api/wallpaper`)).status, 404);

  // Non-wallpaper POST remains 405 Read-only
  assert.equal((await fetch(`${base}/api/pricing`, { method: 'POST' })).status, 405);

  // /compat/i18n.js & /compat/theme.js respond cleanly (200 if created, 404 if not yet created)
  const i18nStatus = (await fetch(`${base}/compat/i18n.js`)).status;
  const themeStatus = (await fetch(`${base}/compat/theme.js`)).status;
  assert.ok([200, 404].includes(i18nStatus));
  assert.ok([200, 404].includes(themeStatus));
});
