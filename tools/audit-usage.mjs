// Read-only comparison against raw request meters, using the same byte cutoff
// as the store scan so an actively growing conversation cannot race the audit.
import {createReadStream} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../sidecars/panel/store.mjs';

const home=process.argv[2]||process.env.CODEX_HOME||join(homedir(),'.codex');
const store=new Store(home);await store.scan();
if(store.error||store.db.error)throw Error(store.error||store.db.error);
const rawThreads=new Map();
for(const [path,file]of store.files){
  const cutoff=file.offset-file.pending.length;if(!cutoff)continue;
  const lines=createInterface({input:createReadStream(path,{end:cutoff-1}),crlfDelay:Infinity});
  let id;
  for await(const line of lines){
    let r;try{r=JSON.parse(line);}catch{continue;}
    const p=r.payload||{};
    if(r.type==='session_meta')id=p.id;
    if(!id||!(r.type==='token_usage_record'||p.type==='token_usage_record')||!p.usage)continue;
    if(!rawThreads.has(id))rawThreads.set(id,{requests:new Map(),latest:null});
    const thread=rawThreads.get(id),key=p.response_id||JSON.stringify([r.timestamp,p.usage]);
    thread.requests.set(key,p.usage);
    if(p.thread_token_usage&&(!thread.latest||r.timestamp>=thread.latest.time))
      thread.latest={time:r.timestamp,total:p.thread_token_usage,last:p.usage};
  }
}
const fields=['input_tokens','cached_input_tokens','cache_write_input_tokens','output_tokens','reasoning_output_tokens','total_tokens'];
const sessions=store.sessions(),checks=[],mismatches=[];
for(const [id,raw]of rawThreads){
  const session=sessions.find(s=>s.id===id);if(!raw.latest)continue;
  const failures=[];
  for(const field of fields){
    if(session.total[field]!==Number(raw.latest.total[field]||0))failures.push('total.'+field);
    if(session.last[field]!==Number(raw.latest.last[field]||0))failures.push('last.'+field);
  }
  const expectedHit=raw.latest.total.input_tokens?100*raw.latest.total.cached_input_tokens/raw.latest.total.input_tokens:null;
  if(session.hitRate!==expectedHit)failures.push('hitRate');
  const sampled=[...raw.requests.values()].reduce((sum,u)=>sum+(u.total_tokens||0),0);
  if(session.requests<raw.requests.size)failures.push('requests');
  // Legacy-only increments have no response ID; compare request sums when all
  // observed requests have a corresponding raw request meter.
  if(session.requests===raw.requests.size&&session.sampledTokens!==sampled)failures.push('sampledTokens');
  const row={id,total:session.total.total_tokens,sampledTokens:session.sampledTokens,requests:session.requests,rawRequests:raw.requests.size,hitRate:session.hitRate,failures};
  checks.push(row);if(failures.length)mismatches.push(row);
}
const report={at:new Date().toISOString(),logFiles:store.files.size,indexedThreads:sessions.filter(s=>s.dataSource==='jsonl').length,
  checkedThreads:checks.length,mismatches,checks};
if(process.argv[3])await writeFile(process.argv[3],JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report,checks:undefined},null,2));
if(mismatches.length)process.exitCode=1;
