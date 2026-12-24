import test from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {consume,initial} from '../sidecars/panel/parser.mjs';
import {Store} from '../sidecars/panel/store.mjs';
import {quotaReader} from '../sidecars/panel/account-quota.mjs';

const amount=(input,cached,output=10,write=0)=>({input_tokens:input,cached_input_tokens:cached,
  cache_write_input_tokens:write,output_tokens:output,reasoning_output_tokens:2,total_tokens:input+output});
const sample=(s,id,minute,last,total)=>consume(s,{type:'token_usage_record',
  timestamp:new Date(Date.UTC(2026,11,1,0,minute)).toISOString(),
  payload:{response_id:id,turn_id:'turn-'+id,usage:last,thread_token_usage:total}});

test('resumed usage keeps latest counters and merges dated requests, including copied history',()=>{
  const store=new Store(tmpdir()),first=initial('thread'),resumed=initial('thread');
  sample(first,'a',1,amount(100,60),amount(100,60));
  sample(first,'b',2,amount(200,180),amount(300,240,20));
  sample(first,'c',3,amount(300,290),amount(600,530,30));
  sample(resumed,'c',3,amount(300,290),amount(600,530,30));
  sample(resumed,'d',4,amount(400,380),amount(1000,910,40));
  // Later non-meter events in the old file must not make its counters authoritative.
  consume(first,{type:'event_msg',timestamp:'2026-12-02T00:00:00Z',payload:{type:'notice'}});
  store.files.set('old',{state:first});store.files.set('resumed',{state:resumed});
  const s=store.detail('thread');
  assert.equal(s.total.total_tokens,1040);
  assert.equal(s.last.input_tokens,400);
  assert.equal(s.hitRate,91);
  assert.equal(s.lastHitRate,95);
  assert.equal(s.requests,4);
  assert.equal(Object.values(s.days).reduce((a,b)=>a+b,0),1040);
  assert.equal(s.sampledTokens,1040);
  assert.equal(store.snapshot().usage.totalTokens,1040);
  assert.equal(s.trend.length,4);
  // Neither ordering nor repeated reads changes accounting.
  store.files=new Map([...store.files].reverse());
  assert.deepEqual(store.detail('thread').total,s.total);
  assert.equal(store.detail('thread').requests,4);
});

test('a new rollout without requests preserves known counters and distinguishes inherited history',()=>{
  const store=new Store(tmpdir()),old=initial('thread'),empty=initial('thread');
  sample(old,'a',1,amount(100,80),amount(1000,900,50));
  consume(empty,{type:'session_meta',timestamp:'2026-12-02T00:00:00Z',payload:{id:'thread',cwd:'/new'}});
  store.files.set('old',{state:old});store.files.set('empty',{state:empty});
  const s=store.detail('thread');
  assert.equal(s.total.total_tokens,1050);
  assert.equal(s.last.input_tokens,100);
  assert.equal(s.cwd,'/new');
  assert.equal(s.sampledTokens,110);
  assert.equal(s.historyTokens,940);
});

test('zero input has an unknown hit rate rather than an observed cache miss',()=>{
  const store=new Store(tmpdir());store.files.set('empty',{state:initial('thread')});
  assert.equal(store.detail('thread').hitRate,null);
  assert.equal(store.detail('thread').lastHitRate,null);
});

test('resumed request logs and costs include unique samples from both rollouts',()=>{
  const store=new Store(tmpdir()),first=initial('thread'),resumed=initial('thread');
  first.model=resumed.model='gpt-5.4';
  sample(first,'long',1,amount(300000,0,0));
  sample(resumed,'long',1,amount(300000,0,0));
  consume(resumed,{type:'token_usage_record',timestamp:'2026-12-01T00:02:00Z',
    payload:{response_id:'short',usage:amount(1000,0,0),duration_ms:1500,time_to_first_token_ms:500}});
  store.files.set('first',{state:first});
  store.files.set('resumed',{state:resumed});
  const session=store.detail('thread');
  assert.equal(session.estimatedCost.pricedRequests,2);
  assert.equal(session.estimatedCost.totalUsd,1.5025);
  const rows=store.requestLogs({scope:'session',sessionId:'thread'}).items;
  assert.deepEqual(rows.map(row=>row.id),['short','long']);
  assert.equal(rows[0].durationMs,1500);
  assert.equal(rows[0].ttftMs,500);
});

test('request-only counters and a turn spanning files merge without adding inherited snapshots',()=>{
  const store=new Store(tmpdir()),a=initial('thread'),b=initial('thread');
  const event=(s,type,payload,time)=>consume(s,{type,payload,timestamp:time});
  for(const s of [a,b])event(s,'event_msg',{type:'task_started',turn_id:'t'},'2026-12-01T00:00:00Z');
  event(a,'token_usage_record',{turn_id:'t',response_id:'a',usage:amount(100,50,10)},'2026-12-01T00:00:01Z');
  event(b,'token_usage_record',{turn_id:'t',response_id:'b',usage:amount(200,100,30)},'2026-12-01T00:00:02Z');
  event(b,'event_msg',{type:'task_complete',turn_id:'t',duration_ms:10000},'2026-12-01T00:00:10Z');
  store.files.set('a',{state:a});store.files.set('b',{state:b});
  const s=store.detail('thread');
  assert.equal(s.total.total_tokens,340);
  assert.equal(s.completedTurns[0].usage.output_tokens,40);
  assert.equal(s.completedTurns[0].requests,2);
  assert.equal(s.completedTurns[0].hitRate,50);
  assert.equal(s.speed,4);
});

test('manual quota refresh bypasses TTL and failure cooldown and coalesces in-flight reads',async()=>{
  let calls=0,clock=100000,fail=false;
  const read=quotaReader(async()=>{calls++;if(fail)throw Error('offline');return {at:clock,value:calls};},()=>clock);
  assert.equal((await read()).value,1);
  assert.equal((await read()).value,1);
  const replies=await Promise.all([read({force:true}),read({force:true})]);
  assert.deepEqual(replies.map(r=>r.value),[2,2]);
  fail=true;await assert.rejects(read({force:true}),/offline/);
  fail=false;assert.equal((await read({force:true})).value,4);
  clock+=60000;assert.equal((await read()).value,5);
});

test('merged averages retain turns older than the 500-item display history',()=>{
  const store=new Store(tmpdir()),old=initial('thread'),resumed=initial('thread');
  for(let i=0;i<501;i++){
    const time=new Date(Date.UTC(2026,11,1,0,i)).toISOString(),turn_id=String(i);
    consume(old,{type:'event_msg',timestamp:time,payload:{type:'task_started',turn_id}});
    consume(old,{type:'token_usage_record',timestamp:time,payload:{turn_id,response_id:turn_id,usage:amount(1,0,i?10:1000)}});
    consume(old,{type:'event_msg',timestamp:time,payload:{type:'task_complete',turn_id,duration_ms:1000}});
  }
  store.files.set('old',{state:old});store.files.set('resumed',{state:resumed});
  const s=store.detail('thread');
  assert.equal(s.averageSpeed,6000/501);
  assert.equal(s.speeds.length,500);
});
