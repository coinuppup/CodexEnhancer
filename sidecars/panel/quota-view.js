// Shared by the composer popover and the dashboard's quota tab.
globalThis.ceQuotaView=(()=>{
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const text={
    zh:['登录账户','会话采样','5h 额度','周额度','重置前耗尽','预计重置时剩','窗口刚开始，等待采样','已耗尽','等候新的配额窗口','重置','重置卡','张可用','到期','长期有效','未提供','无可用卡','正在读取账户配额…','暂时无法读取账户配额','等待配额数据','余额','刷新配额','按本窗口已用比例和经过时间估算','预计','后耗尽，比重置早','上次预测的耗尽时间已过','未提供到期明细','剩余','采样','已用','倒计时','具体时间','自动时区','中国时区','余量充裕','节奏偏紧','重置前耗尽','配额服务降级（显示缓存数据）','其他账户快照','自动拉取已关闭','周期进度参考线','按日均'],
    tw:['登入帳戶','對話取樣','5h 額度','週額度','重設前耗盡','預計重設時剩','窗口剛開始，等候取樣','已耗盡','等候新的額度窗口','重設','重設卡','張可用','到期','長期有效','未提供','無可用卡','正在讀取帳戶額度…','暫時無法讀取帳戶額度','等候額度資料','餘額','重新整理額度','按本窗口已用比例和經過時間估算','預計','後耗盡，比重設早','上次預測的耗盡時間已過','未提供到期明細','剩餘','取樣','已用','倒數計時','具體時間','自動時區','中國時區','餘量充裕','節奏偏緊','重設前耗盡','配額服務降級（顯示快取資料）','其他帳戶快照','自動拉取已關閉','週期進度參考線','按日均'],
    en:['Signed-in account','Chat sample','5h quota','Weekly quota','Depletes before reset','Expected at reset','Window just started, gathering data','Depleted','Waiting for a new quota window','Reset','Reset cards','available','Expires','No expiration','Unavailable','No available cards','Reading account quota…','Account quota unavailable','Waiting for quota data','Balance','Refresh quota','Estimate based on elapsed time and usage in this window','Estimated depletion in','before reset by','Previous depletion estimate has passed','Expiry details unavailable','remaining','Sample','Used','Countdown','Exact time','Auto TZ','China TZ','Comfortable','Tight','Runs out early','Quota service degraded (showing cached data)','Other accounts','Auto-fetch paused','Cycle pace marker','scaled to']
  };
  function baseLocale(locale){
    const i18n=globalThis.__ceI18n;
    if(i18n?.shortLocale){
      const s=i18n.shortLocale(locale);
      if(s==='zh'||s==='tw'||s==='en')return s;
    }
    const raw=String(locale||'zh').toLowerCase();
    if(raw==='zh'||raw==='zh-cn'||raw==='zh-hans')return 'zh';
    if(raw==='tw'||raw==='zh-tw'||raw==='zh-hant')return 'tw';
    return 'en';
  }
  function regionFor(locale){
    const raw=String(locale||'zh');
    if(raw==='zh')return 'zh-CN';
    if(raw==='tw')return 'zh-TW';
    if(raw==='en')return 'en-US';
    return raw;
  }
  function countdown(reset,now=Date.now()){
    const seconds=Math.max(0,Math.ceil(reset-now/1000)),days=Math.floor(seconds/86400);
    return (days?days+'d ':'')+[Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  }
  function formatExactReset(resetSec,tz='auto',locale='zh',now=Date.now()){
    const ms=Number(resetSec)*1000;
    if(!Number.isFinite(ms))return '—';
    const i18n=globalThis.__ceI18n;
    if(i18n?.formatResetTime){
      try{
        const out=i18n.formatResetTime(ms,{mode:'exact',tz,locale,now});
        if(out)return out;
      }catch{}
    }
    const region=regionFor(locale);
    const timeZone=tz==='china'?'Asia/Shanghai':undefined;
    const sameDay=(()=>{
      try{
        const fmt=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
        return fmt.format(ms)===fmt.format(now);
      }catch{return false;}
    })();
    const opts=sameDay
      ?{timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}
      :{timeZone,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
    try{return new Intl.DateTimeFormat(region,opts).format(ms);}
    catch{return new Intl.DateTimeFormat('en-US',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ms);}
  }
  function formatReset(resetSec,mode='countdown',tz='auto',locale='zh',now=Date.now()){
    const ms=Number(resetSec)*1000;
    if(!Number.isFinite(ms)||ms<=now)return countdown(resetSec,now);
    return mode==='exact'?formatExactReset(resetSec,tz,locale,now):countdown(resetSec,now);
  }
  function readStoredPrefs(){
    try{
      if(typeof localStorage==='undefined')return {};
      const prefs=JSON.parse(localStorage.getItem('ce-dashboard-prefs')||'{}')||{};
      const barMode=localStorage.getItem('ce-quota-bar-mode')||prefs.quotaBarMode;
      const resetMode=localStorage.getItem('ce-quota-reset-mode')||prefs.quotaResetMode;
      const resetTz=localStorage.getItem('ce-quota-reset-tz')||prefs.quotaResetTz;
      return {
        barMode:barMode==='used'?'used':'remaining',
        resetMode:resetMode==='exact'?'exact':'countdown',
        resetTz:resetTz==='china'?'china':'auto',
        showForecast:prefs.quotaForecast!==false,
        quotaFetch:prefs.quotaFetch!==false
      };
    }catch{return {};}
  }
  function render(session,account,locale,state='idle',allowRefresh=true,now=Date.now(),opts={}){
    const stored=readStoredPrefs();
    const barMode=opts.barMode||stored.barMode||'remaining';
    const resetMode=opts.resetMode||stored.resetMode||'countdown';
    const resetTz=opts.resetTz||stored.resetTz||'auto';
    const showForecast=opts.showForecast!==undefined?opts.showForecast:(stored.showForecast??true);
    const quotaFetch=opts.quotaFetch!==undefined?opts.quotaFetch:(stored.quotaFetch??true);
    const showControls=opts.showControls!==false;
    const dailyWorkHours=opts.dailyWorkHours;
    const lang=baseLocale(locale);
    const t=text[lang]||text.zh, region=regionFor(lang);
    const date=(ms,tz)=>{
      const o={year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
      if(tz==='china')o.timeZone='Asia/Shanghai';
      try{return new Intl.DateTimeFormat(region,o).format(ms);}
      catch{return new Intl.DateTimeFormat('en-US',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ms);}
    };
    const number=n=>Number(n).toLocaleString(region,{maximumFractionDigits:1});
    const {forecast,shortEta,cycleRemaining,groupPace,normalizeDailyWorkHours}=globalThis.ceQuotaForecast;
    const normHours=normalizeDailyWorkHours?normalizeDailyWorkHours(dailyWorkHours):24;
    const forecastOpts=normHours<24?{dailyWorkHours:normHours}:{};
    const paceLabel=badge=>badge==='runs-out-early'?t[35]:badge==='tight'?t[34]:badge==='comfortable'?t[33]:'';
    function section(key,w,time){
      const minutes=w.minutes??(key==='weekly'?10080:300);
      const win={...w,minutes};
      const st=forecast(win,time,now,forecastOpts);
      const expired=w.reset&&w.reset*1000<=now;
      const remaining=expired?null:Math.max(0,Math.min(100,100-w.used));
      const used=expired?null:Math.max(0,Math.min(100,w.used));
      const displayVal=barMode==='used'?used:remaining;
      const cycRem=cycleRemaining?cycleRemaining(win,now):st.cycleRemaining;
      const pacePos=typeof cycRem==='number'&&Number.isFinite(cycRem)?Math.max(0,Math.min(100,(barMode==='used'?1-cycRem:cycRem)*100)):null;
      let prediction='';
      if(showForecast){
        switch(st.status){
          case 'early': prediction=st.exhaustAt<=now?t[24]:t[22]+' '+shortEta(st.exhaustAt-now)+' '+t[23]+' '+shortEta(st.earlyBy);break;
          case 'ok': prediction=t[5]+' ~'+number(st.left)+'%';break;
          case 'warming': prediction=t[6];break;
          case 'empty': prediction=t[7];break;
          case 'expired': prediction=t[8];break;
        }
        if(prediction&&key==='weekly'&&normHours<24&&(st.status==='early'||st.status==='ok')){
          prediction+=` (${t[40]} ${normHours}h/d)`;
        }
      }else if(expired){
        prediction=t[8];
      }
      const level=remaining==null?'unknown':remaining<=10?'danger':remaining<=25?'warn':'ok';
      const resetText=w.reset&&!expired?formatReset(w.reset,resetMode,resetTz,locale,now):'';
      const subDate=w.reset&&resetMode==='countdown'&&showForecast?`<small class="quota-reset-exact">${t[9]} · ${date(w.reset*1000,resetTz)}</small>`:'';
      const ariaLabel=barMode==='used'?t[28]:t[26];
      const trackHtml=`<div class="quota-track" role="progressbar" aria-label="${ariaLabel}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${displayVal??0}"><i class="track-actual" data-level="${level}" style="width:${displayVal??0}%"></i>${pacePos!==null?`<i class="track-pace" style="left:${pacePos.toFixed(1)}%" title="${t[39]}"></i>`:''}</div>`;
      return {
        early:st.status==='early'&&st.exhaustAt>now,
        html:`<section class="quota-window" data-window="${key}"><div class="quota-top"><span>${key==='weekly'?'<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3.5" width="12" height="10.5" rx="2"/><path d="M5 2v3m6-3v3M2 7h12"/></svg>':'<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 4v4l2.5 1.5"/></svg>'} ${key==='weekly'?t[3]:t[2]}</span>${w.reset&&!expired?`<time data-reset="${Number(w.reset)}" data-reset-mode="${resetMode}" data-reset-tz="${resetTz}">${escape(resetText)}</time>`:''}<strong>${displayVal==null?'—':number(displayVal)+'%'}</strong></div>${trackHtml}${prediction?`<p class="quota-estimate" title="${t[21]}">${escape(prediction)}</p>`:''}${subDate}</section>`
      };
    }
    const groups=account?.groups??Object.values(session?.quotaGroups||{});
    const observed=Date.parse(session?.quotaAt);
    const fallback={name:'Codex',windows:account?{}:session?.quota||{},credits:account?null:session?.credits};
    const source=account?t[0]:t[1];
    let html='<div class="quota-details">';
    if(account?.degraded){
      html+=`<div class="quota-degraded" role="status"><span class="quota-degraded-dot" aria-hidden="true"></span><span>${escape(t[36])}${account.error?` · ${escape(account.error)}`:''}</span></div>`;
    }
    if(!quotaFetch){
      html+=`<div class="quota-paused-note">${escape(t[38])}</div>`;
    }
    for(const group of (groups.length?groups:[fallback])){
      const time=account?.at??(group.time?Date.parse(group.time):observed);
      const sections=['fiveHour','weekly'].filter(key=>group.windows?.[key]).map(key=>section(key,group.windows[key],time));
      const pace=showForecast&&groupPace?groupPace(group.windows,time,now,forecastOpts):null;
      const badgeHtml=pace?.paceBadge
        ?`<span class="pace-badge" data-pace="${pace.outlook}" data-critical="${pace.critical?'true':'false'}"><i class="pace-dot"></i>${escape(paceLabel(pace.paceBadge))}</span>`
        :`<span class="${sections.some(s=>s.early)?'quota-risk':''}">${sections.some(s=>s.early)?t[4]:source}</span>`;
      html+=`<div class="quota-head"><strong><i></i>${escape(group.name)}</strong>${badgeHtml}</div>`;
      html+=sections.map(s=>s.html).join('')||`<p>${t[18]}</p>`;
      if(group.credits?.unlimited||group.credits?.balance!=null)html+=`<div class="quota-line"><span>${t[19]}</span><b>${group.credits.unlimited?'∞':escape(group.credits.balance)}</b></div>`;
    }
    if(showControls){
      html+=`<div class="quota-controls-row"><div class="segmented-options" role="group" aria-label="${t[26]}/${t[28]}"><button type="button" class="segmented-button" data-quota-bar-mode="remaining" aria-pressed="${barMode==='remaining'}">${t[26]}</button><button type="button" class="segmented-button" data-quota-bar-mode="used" aria-pressed="${barMode==='used'}">${t[28]}</button></div><div class="quota-reset-controls"><div class="segmented-options" role="group" aria-label="${t[9]}"><button type="button" class="segmented-button" data-quota-reset-mode="countdown" aria-pressed="${resetMode==='countdown'}">${t[29]}</button><button type="button" class="segmented-button" data-quota-reset-mode="exact" aria-pressed="${resetMode==='exact'}">${t[30]}</button></div>${resetMode==='exact'?`<div class="segmented-options" role="group" aria-label="TZ"><button type="button" class="segmented-button" data-quota-reset-tz="auto" aria-pressed="${resetTz==='auto'}">${t[31]}</button><button type="button" class="segmented-button" data-quota-reset-tz="china" aria-pressed="${resetTz==='china'}">${t[32]}</button></div>`:''}</div></div>`;
    }
    const cards=account?.resetCards;
    html+=`<div class="quota-line"><strong>${t[10]}</strong><b>${cards?number(cards.count)+' '+t[11]:t[14]}</b></div>`;
    if(cards?.count){
      for(const card of cards.details||[])html+=`<div class="quota-expiry"><span>${escape(card.title||t[10])}</span><span>${card.expires===null?t[13]:card.expires?`${t[12]} · ${date(card.expires*1000,resetTz)}`:t[14]}</span></div>`;
      if((cards.details?.length||0)<cards.count)html+=`<small>${number(cards.count-(cards.details?.length||0))} · ${t[25]}</small>`;
    }
    const others=Array.isArray(account?.otherAccounts)?account.otherAccounts:[];
    if(others.length){
      html+=`<details class="quota-others"><summary>${escape(t[37])} (${others.length})</summary><div class="quota-others-list">${others.map(acc=>{
        const w=acc?.groups?.[0]?.windows||acc?.windows||{};
        const p5=w.fiveHour?Math.round(100-w.fiveHour.used)+'%':'—';
        const pw=w.weekly?Math.round(100-w.weekly.used)+'%':'—';
        return `<div class="quota-other-row"><span>${escape(acc.label||acc.accountHash?.slice(0,8)||'Account')}</span><strong>5h ${p5} · Wk ${pw}</strong></div>`;
      }).join('')}</div></details>`;
    }
    const sampleTime=account?.at??observed;
    const status=state==='loading'?t[16]:state==='error'?t[17]:Number.isFinite(sampleTime)?source+' · '+date(sampleTime,resetTz):source;
    html+=`<div class="quota-foot"><small role="status">${escape(status)}</small>${allowRefresh?`<button type="button" data-action="quota" title="${t[20]}" aria-label="${t[20]}" ${state==='loading'?'disabled':''}>↻</button>`:''}</div></div>`;
    return html;
  }
  function windows(session,account,now=Date.now()){
    const data=account?account.groups?.[0]?.windows:session?.quota;
    return Object.fromEntries(Object.entries(data||{}).filter(([,w])=>w&&(!w.reset||w.reset*1000>now)));
  }
  function ringView(session,account,mode='both',now=Date.now()){
    const w=windows(session,account,now);
    return globalThis.ceQuotaForecast?.ringView?globalThis.ceQuotaForecast.ringView(w,mode):{five:null,week:null,dual:false,show:null,arcValue:null,level:'unknown',dot:null};
  }
  return {render,countdown,formatReset,formatExactReset,windows,ringView};
})();
