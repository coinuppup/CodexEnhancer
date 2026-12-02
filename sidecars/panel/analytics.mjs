const amounts = ['total', 'uncached', 'cacheRead', 'cacheWrite', 'output', 'requests'];
const empty = () => Object.fromEntries(amounts.map(key => [key, 0]));
const rows = () => Object.create(null);
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit' });
export const localDate = time => dayFormat.format(new Date(time));

export function sampleUsage(session, day, usage, raw) {
  const byModel = session.dailyModels[day] ??= rows();
  const bucket = byModel[session.model] ??= empty();
  bucket.total += usage.total_tokens;
  bucket.cacheRead += usage.cached_input_tokens;
  bucket.cacheWrite += usage.cache_write_input_tokens;
  bucket.uncached += Math.max(0, usage.input_tokens - usage.cached_input_tokens - usage.cache_write_input_tokens);
  bucket.output += usage.output_tokens;
  bucket.requests++;
  if (raw.cached_input_tokens === 0 && usage.input_tokens >= 100000) {
    session.cacheMissSurges++;
    session.cacheMissSurgeTokens += usage.input_tokens;
  }
}

export function usageSummary(sessions, now=Date.now()) {
  const today=localDate(now), monday=new Date(today+'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
  const weekStart=monday.toISOString().slice(0,10);
  const dates=new Map(), names=new Set();
  for (const session of sessions) for (const [date,models] of Object.entries(session.dailyModels||{})) {
    if (!dates.has(date)) dates.set(date,{date,models:rows(),total:0,requests:0});
    const day=dates.get(date);
    for (const [name,counts] of Object.entries(models)) {
      const bucket=day.models[name]??=empty();
      for(const key of amounts) bucket[key]+=counts[key];
      names.add(name); day.total+=counts.total;day.requests+=counts.requests;
    }
  }
  const days=[...dates.values()].sort((a,b)=>a.date.localeCompare(b.date));
  const sum=predicate=>days.reduce((n,d)=>n+(predicate(d.date)?d.total:0),0);
  return {days,models:[...names],scope:'local',today,firstDate:days[0]?.date,timeZone:'Asia/Shanghai',
    todayTokens:sum(d=>d===today),weekTokens:sum(d=>d>=weekStart&&d<=today),
    monthTokens:sum(d=>d.startsWith(today.slice(0,7))),totalTokens:sum(()=>true),
    requests:days.reduce((n,d)=>n+d.requests,0)};
}

export function descendants(sessions,id) {
  const children=new Map();
  for(const item of sessions) if(item.parentId){
    if(!children.has(item.parentId)) children.set(item.parentId,[]);
    children.get(item.parentId).push(item);
  }
  const seen=new Set([id]),pending=[...(children.get(id)||[])],result=[];
  while(pending.length){
    const item=pending.pop();if(seen.has(item.id))continue;
    seen.add(item.id);result.push({id:item.id,title:item.title,model:item.model,tokens:item.total.total_tokens,input:item.total.input_tokens||0,cached:item.total.cached_input_tokens||0,output:item.total.output_tokens||0,write:item.total.cache_write_input_tokens||0,requests:item.requests});
    pending.push(...(children.get(item.id)||[]));
  }
  return result;
}
