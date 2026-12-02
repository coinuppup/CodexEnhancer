// Adapted from AG Pulse compat/i18n.cjs (MIT, see LICENSE).
// Codex windows use elapsed wall time. Fix the observation time so reopening an
// old chat cannot turn a historical sample into a current measurement.
globalThis.ceQuotaForecast=(()=>{
  function shortEta(ms){
    if(typeof ms!=='number'||!Number.isFinite(ms)||ms<=0)return '—';
    const totalMin=Math.max(1,Math.round(ms/60000));
    if(totalMin<60)return `${totalMin}m`;
    if(totalMin<1440){const h=Math.floor(totalMin/60),m=totalMin%60;return `${h}h${m?` ${m}m`:''}`;}
    const totalH=Math.round(ms/3600000),d=Math.floor(totalH/24),h=totalH%24;
    return `${d}d${h?` ${h}h`:''}`;
  }
  function forecast(window,observedAt,now){
    const end=window.reset*1000,span=window.minutes*60000;
    if(!end||!span||!Number.isFinite(observedAt))return {};
    if(end<=now)return {status:'expired'};
    const elapsed=Math.min(span,observedAt-(end-span)),used=window.used/100;
    if(elapsed<0||observedAt>now)return {};
    if(used>=1)return {status:'empty'};
    if(!used)return {status:'ok',left:100};
    if(!elapsed||(elapsed<(window.minutes===300?300000:3600000)&&used<0.1))return {status:'warming'};
    const projected=used*span/elapsed;
    if(projected<=1.005)return {status:'ok',left:Math.max(0,100*(1-projected))};
    const exhaustAt=observedAt+elapsed*(1-used)/used;
    return {status:'early',exhaustAt,earlyBy:end-exhaustAt};
  }
  return {forecast,shortEta};
})();
