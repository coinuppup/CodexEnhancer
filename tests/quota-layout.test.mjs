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
