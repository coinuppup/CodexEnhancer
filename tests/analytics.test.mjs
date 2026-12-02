import assert from 'node:assert/strict';
import test from 'node:test';
import { consume, initial } from '../sidecars/panel/parser.mjs';
import {usageSummary,descendants} from '../sidecars/panel/analytics.mjs';
test('UTC+8 model buckets deduplicate dual records and cross a day boundary',()=>{
  const s=initial('root');s.model='codex';
  const usage={input_tokens:100,output_tokens:10,cached_input_tokens:60,cache_write_input_tokens:5,total_tokens:110};
  for(const [id,time] of [['a','2026-12-01T15:59:50Z'],['b','2026-12-01T16:00:01Z']]){
    const total={...usage,total_tokens:id==='a'?110:220};
    consume(s,{type:'token_usage_record',timestamp:time,payload:{usage,thread_token_usage:total,response_id:id}});
    consume(s,{type:'event_msg',timestamp:time,payload:{type:'token_count',info:{last_token_usage:usage,total_token_usage:total}}});
  }
  const a=usageSummary([s],Date.parse('2026-12-02T00:00:00Z'));
  assert.equal(a.requests,2);assert.equal(a.totalTokens,220);assert.equal(a.todayTokens,110);
  assert.deepEqual(a.days[1].models.codex,{total:110,uncached:35,cacheRead:60,cacheWrite:5,output:10,requests:1});
});
test('explicit child relation ignores unrelated sessions and cycles',()=>{
  const node=(id,parentId)=>({id,parentId,total:{total_tokens:1},requests:1});
  assert.deepEqual(descendants([node('a','c'),node('b','a'),node('c','b'),node('d')],'a').map(x=>x.id),['b','c']);
});

test('desktop snapshots after compaction retain quota and window without billing requests twice',()=>{
  const s=initial('root');
  const raw={input_tokens:100,output_tokens:20,total_tokens:120};
  for(let i=1;i<=3;i++){
    consume(s,{type:'token_usage_record',payload:{turn_id:'a',usage:raw,response_id:String(i),thread_token_usage:{total_tokens:1000+i*120}}});
    const last=i===2?{input_tokens:0,output_tokens:0,total_tokens:40}:raw;
    consume(s,{type:'event_msg',payload:{type:'token_count',info:{model_context_window:900,last_token_usage:last,total_token_usage:{total_tokens:i*120}},rate_limits:{primary:{window_minutes:300,used_percent:16}}}});
  }
  assert.equal(s.requests,3);assert.equal(s.total.total_tokens,1360);
  assert.equal(s.window,900);assert.equal(s.quota.fiveHour.used,16);
  assert.equal(usageSummary([s]).totalTokens,360);
  consume(s,{type:'event_msg',payload:{type:'task_started',turn_id:'legacy'}});
  consume(s,{type:'event_msg',payload:{type:'token_count',info:{last_token_usage:raw,total_token_usage:{total_tokens:1480}}}});
  assert.equal(s.requests,4);
});
