// Adapted from AG Pulse / Antigravity Dashboard v1.0.38 compat/i18n.cjs (MIT, see LICENSE).
// Codex windows use elapsed wall time. Fix the observation time so reopening an
// old chat cannot turn a historical sample into a current measurement.
globalThis.ceQuotaForecast=(()=>{
  function normalizeDailyWorkHours(value){
    if(typeof value!=='number'||!Number.isFinite(value))return 24;
    return Math.min(24,Math.max(1,Math.round(value*10)/10));
  }
  function shortEta(ms){
    if(typeof ms!=='number'||!Number.isFinite(ms)||ms<=0)return '—';
    const totalMin=Math.max(1,Math.round(ms/60000));
    if(totalMin<60)return `${totalMin}m`;
    if(totalMin<1440){const h=Math.floor(totalMin/60),m=totalMin%60;return `${h}h${m?` ${m}m`:''}`;}
    const totalH=Math.round(ms/3600000),d=Math.floor(totalH/24),h=totalH%24;
    return `${d}d${h?` ${h}h`:''}`;
  }
  function cycleRemaining(window,now=Date.now()){
    const end=(window?.reset||0)*1000,span=(window?.minutes||0)*60000;
    if(!end||!span||end<=now)return null;
    return Math.max(0,Math.min(span,end-now))/span;
  }
  function forecast(window,observedAt,now,options={}){
    const end=(window?.reset||0)*1000,span=(window?.minutes||0)*60000;
    if(!end||!span||!Number.isFinite(observedAt))return {};
    if(end<=now)return {status:'expired',outlook:'idle',paceBadge:null,cycleRemaining:0};
    const isWeekly=window.minutes>=1440;
    const workHours=isWeekly?normalizeDailyWorkHours(options?.dailyWorkHours):24;
    const elapsed=Math.min(span,observedAt-(end-span)),used=(window.used||0)/100;
    const remaining=Math.max(0,Math.min(1,1-used));
    const timeRem=Math.max(0,Math.min(span,end-now))/span;
    if(elapsed<0||observedAt>now)return {};
    if(used>=1)return {status:'empty',outlook:'exhaust',paceBadge:'runs-out-early',critical:true,cycleRemaining:timeRem,dailyWorkHours:workHours};
    if(!used)return {status:'ok',left:100,outlook:'idle',paceBadge:'comfortable',critical:false,cycleRemaining:timeRem,dailyWorkHours:workHours};
    const minSampleMs=isWeekly?3600000:300000;
    if(!elapsed||(elapsed<minSampleMs&&used<0.1)){
      return {status:'warming',outlook:'idle',paceBadge:null,critical:false,cycleRemaining:timeRem,dailyWorkHours:workHours};
    }
    const leftFromObserved=Math.max(0,end-observedAt);
    let effElapsed=elapsed,effLeft=leftFromObserved;
    if(isWeekly&&workHours<24){
      const dayMs=86400000,workDayMs=workHours*3600000;
      effElapsed=Math.floor(elapsed/dayMs)*workDayMs+Math.min(elapsed%dayMs,workDayMs);
      effLeft=leftFromObserved*(workHours/24);
    }
    const effSpan=effElapsed+effLeft;
    const projected=effElapsed>0?used*effSpan/effElapsed:Infinity;
    if(projected<=1.005){
      const left=Math.max(0,100*(1-projected));
      const tight=left<20;
      return {
        status:'ok',left,projected,
        outlook:tight?'tight':'ok',
        paceBadge:tight?'tight':'comfortable',
        critical:remaining<0.1,
        cycleRemaining:timeRem,
        dailyWorkHours:workHours
      };
    }
    const workExhaustMs=effElapsed*(1-used)/used;
    const wallExhaustMs=(isWeekly&&workHours<24)?workExhaustMs*(24/workHours):workExhaustMs;
    const exhaustAt=observedAt+wallExhaustMs;
    const earlyBy=Math.max(0,end-exhaustAt);
    const critThreshold=isWeekly?86400000:3600000;
    const critical=remaining<0.1||(exhaustAt>now&&(exhaustAt-now)<critThreshold);
    return {
      status:'early',exhaustAt,earlyBy,projected,
      outlook:'exhaust',paceBadge:'runs-out-early',critical,
      cycleRemaining:timeRem,dailyWorkHours:workHours
    };
  }
  function groupPace(windows,observedAt,now=Date.now(),options={}){
    if(!windows||typeof windows!=='object')return null;
    const rank={exhaust:0,tight:1,ok:2};
    const items=[];
    for(const key of ['fiveHour','weekly']){
      const w=windows[key];
      if(!w)continue;
      const f=forecast({...w,minutes:w.minutes??(key==='weekly'?10080:300)},observedAt,now,options);
      if(f.status&&f.status!=='expired')items.push({key,f});
    }
    if(!items.length)return null;
    if(items.every(x=>x.f.outlook==='idle'))return {outlook:'idle',paceBadge:null,critical:false,windowKey:items[0].key,forecast:items[0].f};
    const ready=items.filter(x=>x.f.outlook in rank).sort((a,b)=>rank[a.f.outlook]-rank[b.f.outlook]||((a.f.left??0)-(b.f.left??0)));
    if(!ready.length)return null;
    const chosen=ready[0];
    return {outlook:chosen.f.outlook,paceBadge:chosen.f.paceBadge,critical:Boolean(chosen.f.critical),windowKey:chosen.key,forecast:chosen.f};
  }
  function ringView(windows,mode='both'){
    const read=key=>{
      const w=windows?.[key];
      if(!w||typeof w.used!=='number'||!Number.isFinite(w.used))return null;
      return {present:true,remaining:Math.max(0,Math.min(1,1-w.used/100)),used:Math.max(0,Math.min(1,w.used/100))};
    };
    const five=read('fiveHour'),week=read('weekly');
    const fv=five?.remaining??null,wv=week?.remaining??null;
    const nums=[fv,wv].filter(v=>v!==null);
    const min=nums.length?Math.min(...nums):null;
    let show=null;
    if(mode==='compact')show=five?'5h':(week?'weekly':null);
    else if(mode==='weekly')show=week?'weekly':(five?'5h':null);
    else if(mode==='auto')show=min!==null&&min<=0.25?(fv===min?'5h':'weekly'):(five?'5h':(week?'weekly':null));
    else show=five&&fv!==null&&(!week||wv===null||fv<=wv)?'5h':(wv!==null?'weekly':(five?'5h':(week?'weekly':null)));
    const arcValue=show==='5h'?fv:show==='weekly'?wv:null;
    const levelOf=v=>v===null?'unknown':v<=0.10?'danger':v<=0.25?'warn':'ok';
    const level=levelOf(arcValue);
    const dual=Boolean(five&&week);
    const fiveLevel=five?levelOf(fv):null;
    const weekLevel=week?levelOf(wv):null;
    let dot=null;
    if(mode==='compact'&&show){const other=show==='5h'?wv:fv;if(other!==null&&other<=0.25)dot=other<=0.10?'danger':'warn';}
    return {five,week,min,show,arcValue,level,dot,dual,fiveLevel,weekLevel};
  }
  return {forecast,shortEta,cycleRemaining,groupPace,ringView,normalizeDailyWorkHours};
})();
