import {computeTimingMetrics,consume,fields,initial,mergeTurnStats,usage} from './parser.mjs';

const byTime=(a,b)=>String(a.updated||'').localeCompare(String(b.updated||''));
const latest=(items,key)=>[...items].sort((a,b)=>String(key(a)||'').localeCompare(String(key(b)||''))).at(-1);

// Each rollout may start with an inherited thread total, copied request history,
// or no usage at all. Only dated per-request facts are additive across files.
export function mergeRollouts(rollouts) {
  if(rollouts.length===1)return rollouts[0];
  const ordered=[...rollouts].sort(byTime),recent=ordered.at(-1);
  const metered=latest(rollouts,s=>s._lastSample?.time);
  const result={...recent,...mergeTurnStats(rollouts)};
  for(const key of ['cwd','accountId','parentId'])result[key]=latest(rollouts.filter(s=>s[key]),s=>s.created||s.updated)?.[key];
  result.created=ordered.map(s=>s.created).filter(Boolean).sort()[0];
  const meter=initial(recent.id),samples=rollouts.flatMap(s=>s._samples)
    .sort((a,b)=>a.time.localeCompare(b.time)||String(a.responseId||'').localeCompare(String(b.responseId||'')));
  meter.parentId=result.parentId;
  for(const sample of samples){
    meter.model=sample.model;
    consume(meter,{type:'token_usage_record',timestamp:sample.time,payload:{turn_id:sample.turnId,
      response_id:sample.responseId,usage:sample.usage,thread_token_usage:sample.total,
      model_context_window:sample.window,duration_ms:sample.durationMs,time_to_first_token_ms:sample.ttftMs}});
  }
  for(const key of ['requests','days','models','dailyModels','cacheMissSurges','cacheMissSurgeTokens','trend',
    'requestLogs','_samples','_modelBuckets','_pricedRequests','_costTotalUsd'])result[key]=meter[key];
  // Choose by the latest accepted meter timestamp, never request count or a
  // later unrelated notice. Empty resumed files must not erase known usage.
  for(const key of ['total','last','sampledModel','_lastSample'])result[key]=meter[key];
  result.window=meter.window??metered?.window??recent.window;
  result.quotaGroups=Object.create(null);
  for(const s of ordered)for(const [id,group] of Object.entries(s.quotaGroups)){
    if(!result.quotaGroups[id]||group.time>=result.quotaGroups[id].time)result.quotaGroups[id]=group;
  }
  const primary=result.quotaGroups.codex||latest(Object.values(result.quotaGroups),g=>g.time);
  if(primary){result.quota=primary.windows;result.credits=primary.credits;result.quotaAt=primary.time;}
  const unique=(key,id,time,limit=500)=>{
    const entries=new Map();
    for(const s of ordered)for(const item of s[key])entries.set(item[id]||JSON.stringify(item),item);
    return [...entries.values()].sort((a,b)=>String(a[time]).localeCompare(String(b[time]))).slice(-limit);
  };
  result.stepHistory=unique('stepHistory','id','time');
  const stepIds=new Set(rollouts.flatMap(s=>[...s._stepIds]));
  result.steps=stepIds.size+rollouts.reduce((sum,s)=>sum+s.steps-s._stepIds.size,0);
  result.checkpoints=unique('checkpoints','time','time');
  result.compactions=new Set(rollouts.flatMap(s=>[...s._compactionIds])).size;
  result.completedTurns=unique('completedTurns','id','ended');
  const turnSamples=new Map();
  for(const sample of meter._samples){
    if(!sample.turnId)continue;
    if(!turnSamples.has(sample.turnId))turnSamples.set(sample.turnId,{usage:usage(),requests:0});
    const turn=turnSamples.get(sample.turnId);
    for(const key of fields)turn.usage[key]+=sample.usage[key];
    turn.requests++;turn.last=sample.usage;
  }
  result.completedTurns=result.completedTurns.map(turn=>{
    const samples=turnSamples.get(turn.id);if(!samples)return turn;
    return {...turn,usage:samples.usage,requests:samples.requests,contextInput:samples.last.input_tokens,
      hitRate:samples.usage.input_tokens?100*samples.usage.cached_input_tokens/samples.usage.input_tokens:null,
      speed:turn.seconds>0?samples.usage.output_tokens/turn.seconds:null};
  });
  const metrics=new Map();
  for(const s of ordered)for(const [id,metric]of s._turnMetrics){
    if(!metrics.has(id)||metric.time>=metrics.get(id).time)metrics.set(id,metric);
  }
  const allMetrics=[...metrics.values()].sort((a,b)=>a.time.localeCompare(b.time));
  const speeds=allMetrics.filter(metric=>metric.seconds>0).map(metric=>{
    const output=turnSamples.get(metric.turnId)?.usage.output_tokens??metric.output;
    const durationMs=metric.seconds*1000;
    const timing=computeTimingMetrics(output,durationMs,metric.ttftMs);
    const decodeSeconds=metric.ttftMs!==null&&durationMs>metric.ttftMs?(durationMs-metric.ttftMs)/1000:metric.seconds;
    return {...metric,output,value:output/metric.seconds,decodeValue:output/decodeSeconds,rateQuality:timing.rateQuality};
  });
  result.speeds=speeds.slice(-500);
  result._speedOutput=speeds.reduce((sum,s)=>sum+s.output,0);
  result._speedSeconds=speeds.reduce((sum,s)=>sum+s.seconds,0);
  result.ttft=allMetrics.filter(m=>m.ttftMs!==null).map(m=>m.ttftMs/1000).slice(-500);
  return result;
}
