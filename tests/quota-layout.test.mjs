import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {win32} from 'node:path';
import {windowsDesktop} from '../compat/windows.mjs';
import {quotaReader,accountSnapshot} from '../sidecars/panel/account-quota.mjs';
import {consume,initial} from '../sidecars/panel/parser.mjs';

const renderer={Intl,Date};
for(const path of ['../assets/agy/quota-forecast.js','../sidecars/panel/quota-view.js']){
  runInNewContext(await readFile(new URL(path,import.meta.url),'utf8'),renderer);
}
const now=Date.UTC(2026,11,3,8);
const primary={usedPercent:75,windowDurationMins:300,resetsAt:now/1000+4*3600};
const weekly={usedPercent:10,windowDurationMins:10080,resetsAt:now/1000+2*86400};
test('official quota groups, forecast, distinct expiry and partial card details',()=>{
  const group={limitName:'A <pool>',limitId:'codex',primary};
  const data=accountSnapshot({rateLimits:group,rateLimitsByLimitId:{codex:group,other:{primary:weekly}},rateLimitResetCredits:{
    availableCount:3,credits:[{id:'secret-id',title:'gift <x>',status:'available',expiresAt:now/1000+86400},{status:'available',expiresAt:null}]
  }},now);
  const html=renderer.ceQuotaView.render(null,data,'zh','ready',true,now);
  assert.ok(!JSON.stringify(data).includes('secret-id'));
  for(const label of ['A &lt;pool&gt;','预计 20m 后耗尽','预计重置时剩 ~86%','3 张可用','gift &lt;x&gt;','长期有效','1 · 未提供到期明细','周额度','5h 额度'])assert.ok(html.includes(label),label);
});
test('expired samples, zero cards, missing details and absent quota are distinguishable',()=>{
  const input={rateLimits:{primary}};
  const render=(extra,at=now)=>renderer.ceQuotaView.render(null,accountSnapshot({...input,...extra},now),'en','ready',true,at);
  assert.match(render({rateLimitResetCredits:{availableCount:0,credits:[]}}),/0 available/);
  assert.match(render({rateLimitResetCredits:{availableCount:2,credits:null}}),/2 · Expiry details unavailable/);
  assert.match(render({}),/Unavailable/);
  const expired=render({},now+6*3600000);assert.match(expired,/Waiting for a new quota window/);assert.doesNotMatch(expired,/25%/);
  const invalid=accountSnapshot({rateLimits:{primary:{...primary,usedPercent:null}}});assert.equal(invalid.groups.length,0);
});
test('quota reads coalesce and expire',async()=>{
  let at=now,calls=0;
  const read=quotaReader(async()=>{calls++;return {at};},()=>at);
  await Promise.all([read(),read()]);await read();assert.equal(calls,1);
  at+=60000;await read();assert.equal(calls,2);
});
test('log quota groups survive interleaving without mixing limits or regressing timestamps',()=>{
  const s=initial('test');
  function event(id,percent,time){consume(s,{type:'event_msg',timestamp:new Date(time).toISOString(),payload:{type:'token_count',rate_limits:{
    limit_id:id,primary:{window_minutes:10080,used_percent:percent,resets_at:now/1000+86400}
  }}});}
  event('codex',12,now);event('preview',80,now+1000);event('codex',50,now-30000);
  assert.equal(s.quota.weekly.used,12);assert.equal(s.quotaGroups.preview.windows.weekly.used,80);
});
test('Windows launcher resolves explicit, per-user and Store paths including spaces and Unicode',async()=>{
  const path=String.raw`C:\应用 目录\Codex.exe`,local=String.raw`D:\用户\AppData\Local`;
  const fail=async()=>{throw Error('missing');},ok=async()=>{};
  assert.equal(await windowsDesktop({CE_CODEX_EXE:path},ok,fail),path);
  assert.equal(await windowsDesktop({LOCALAPPDATA:local},ok,fail),win32.join(local,'Programs','Codex','Codex.exe'));
  assert.equal(await windowsDesktop({},ok,async()=>path),path);
  await assert.rejects(windowsDesktop({CE_CODEX_EXE:path},fail,fail),/CE_CODEX_EXE/);
  await assert.rejects(windowsDesktop({},fail,fail),/Codex.exe/);
});

test('native SQLite loads Unicode metadata read-only and keeps missing tables empty',async()=>{
  const {DatabaseSync}=await import('node:sqlite');
  const {readMetadata}=await import('../sidecars/panel/database.mjs');
  const {mkdtemp,rm}=await import('node:fs/promises');
  const {join}=await import('node:path');
  const {tmpdir}=await import('node:os');
  const dir=await mkdtemp(join(tmpdir(),'ce-db-')),file=join(dir,'用量 数据.sqlite');
  try{
    const db=new DatabaseSync(file);
    try{db.exec("CREATE TABLE threads(id TEXT,title TEXT); INSERT INTO threads VALUES ('1','测试')");}finally{db.close();}
    const before=await readFile(file),data=await readMetadata(file);
    assert.equal(data.threads[0].title,'测试');assert.deepEqual(data.session_model_ids,[]);
    assert.deepEqual(await readFile(file),before);
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('weekly forecast scales with dailyWorkHours and emits paceBadge + cycleRemaining',()=>{
  const base=Date.UTC(2026,11,10,8,0,0);
  // 2 days elapsed out of 7-day window (5 days left), 35% used.
  const win={used:35,minutes:10080,reset:base/1000+5*86400};
  const f24=renderer.ceQuotaForecast.forecast(win,base,base,{dailyWorkHours:24});
  assert.equal(f24.status,'early');
  assert.equal(f24.paceBadge,'runs-out-early');
  assert.ok(f24.cycleRemaining>0.7&&f24.cycleRemaining<0.73);
  // With 8h/day work hours, 2 full days elapsed = 16 work hours, 5 days left = 40 work hours -> same ratio on whole days,
  // test mid-day (elapsed 1.25 days = 1 day + 6h): at 8h/day, effElapsed = 8+6 = 14h vs wall 30h -> slower projected burn!
  const midWin={used:25,minutes:10080,reset:base/1000+5.75*86400};
  const mid24=renderer.ceQuotaForecast.forecast(midWin,base,base,{dailyWorkHours:24});
  const mid8=renderer.ceQuotaForecast.forecast(midWin,base,base,{dailyWorkHours:8});
  assert.ok(mid8.projected<mid24.projected,'8h/day scales active work hours differently from 24h wall clock');
  const comfortable=renderer.ceQuotaForecast.forecast({used:10,minutes:10080,reset:base/1000+3.5*86400},base,base);
  assert.equal(comfortable.paceBadge,'comfortable');
  const tight=renderer.ceQuotaForecast.forecast({used:45,minutes:10080,reset:base/1000+3.5*86400},base,base);
  assert.equal(tight.paceBadge,'tight');
});

test('dual-half-ring ringView supports 5h+weekly dual mode, weekly-only fallback, and independent severity',()=>{
  const dual=renderer.ceQuotaForecast.ringView({fiveHour:{used:92,minutes:300},weekly:{used:20,minutes:10080}},'both');
  assert.equal(dual.dual,true);
  assert.equal(dual.fiveLevel,'danger');
  assert.equal(dual.weekLevel,'ok');
  const weekOnly=renderer.ceQuotaForecast.ringView({weekly:{used:80,minutes:10080}},'both');
  assert.equal(weekOnly.dual,false);
  assert.equal(weekOnly.show,'weekly');
  assert.equal(weekOnly.weekLevel,'warn');
});

test('quota view renders [Left | Used], .track-pace hairline, linked reset-time/TZ controls, forecast toggle, and degraded banner',()=>{
  const group={limitName:'Codex',limitId:'codex',primary,secondary:weekly};
  const data={...accountSnapshot({rateLimits:group},now),degraded:true,error:'CLI timeout'};
  // Countdown mode: TZ toggle must NOT appear
  const htmlCountdown=renderer.ceQuotaView.render(null,data,'zh','ready',true,now,{barMode:'used',resetMode:'countdown',resetTz:'auto',showForecast:true});
  assert.match(htmlCountdown,/quota-degraded/);
  assert.match(htmlCountdown,/CLI timeout/);
  assert.match(htmlCountdown,/track-pace/);
  assert.match(htmlCountdown,/data-quota-bar-mode="used" aria-pressed="true"/);
  assert.match(htmlCountdown,/75%/);
  assert.doesNotMatch(htmlCountdown,/data-quota-reset-tz/);
  // Exact mode + China TZ: TZ toggle appears, no UTC+8 clutter
  const htmlExact=renderer.ceQuotaView.render(null,data,'en','ready',true,now,{barMode:'remaining',resetMode:'exact',resetTz:'china',showForecast:false});
  assert.match(htmlExact,/data-quota-reset-tz="china" aria-pressed="true"/);
  assert.doesNotMatch(htmlExact,/UTC\+8/);
  // When showForecast is false, no duplicate countdown or quota-estimate below bar
  assert.doesNotMatch(htmlExact,/quota-estimate/);
  assert.doesNotMatch(htmlExact,/quota-reset-exact/);
});
