// Shared by the composer popover and the dashboard's quota tab.
globalThis.ceQuotaView=(()=>{
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const text={
    zh:['登录账户','会话采样','5h 额度','周额度','重置前耗尽','预计重置时剩','窗口刚开始，等待采样','已耗尽','等候新的配额窗口','重置','重置卡','张可用','到期','长期有效','未提供','无可用卡','正在读取账户配额…','暂时无法读取账户配额','等待配额数据','余额','刷新配额','按本窗口已用比例和经过时间估算','预计','后耗尽，比重置早','上次预测的耗尽时间已过','未提供到期明细','剩余','采样'],
    tw:['登入帳戶','對話取樣','5h 額度','週額度','重設前耗盡','預計重設時剩','窗口剛開始，等候取樣','已耗盡','等候新的額度窗口','重設','重設卡','張可用','到期','長期有效','未提供','無可用卡','正在讀取帳戶額度…','暫時無法讀取帳戶額度','等候額度資料','餘額','重新整理額度','按本窗口已用比例和經過時間估算','預計','後耗盡，比重設早','上次預測的耗盡時間已過','未提供到期明細','剩餘','取樣'],
    en:['Signed-in account','Chat sample','5h quota','Weekly quota','Depletes before reset','Expected at reset','Window just started, gathering data','Depleted','Waiting for a new quota window','Reset','Reset cards','available','Expires','No expiration','Unavailable','No available cards','Reading account quota…','Account quota unavailable','Waiting for quota data','Balance','Refresh quota','Estimate based on elapsed time and usage in this window','Estimated depletion in','before reset by','Previous depletion estimate has passed','Expiry details unavailable','remaining','Sample']
  };
  function countdown(reset,now=Date.now()){
    const seconds=Math.max(0,Math.ceil(reset-now/1000)),days=Math.floor(seconds/86400);
    return (days?days+'d ':'')+[Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  }
  function render(session,account,locale,state='idle',allowRefresh=true,now=Date.now()){
    const t=text[locale]||text.zh, region=({en:'en-US',tw:'zh-TW',zh:'zh-CN'})[locale];
    const date=ms=>new Intl.DateTimeFormat(region,{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ms);
    const number=n=>Number(n).toLocaleString(region,{maximumFractionDigits:1});
    const {forecast,shortEta}=globalThis.ceQuotaForecast;
    function section(key,w,time){
      const state=forecast({...w,minutes:w.minutes??(key==='weekly'?10080:300)},time,now);
      const expired=w.reset&&w.reset*1000<=now;
      const remaining=expired?null:100-w.used;
      let prediction='';
      switch(state.status){
        case 'early': prediction=state.exhaustAt<=now?t[24]:t[22]+' '+shortEta(state.exhaustAt-now)+' '+t[23]+' '+shortEta(state.earlyBy);break;
        case 'ok': prediction=t[5]+' ~'+number(state.left)+'%';break;
        case 'warming': prediction=t[6];break;
        case 'empty': prediction=t[7];break;
        case 'expired': prediction=t[8];break;
      }
      return {early:state.status==='early'&&state.exhaustAt>now,html:`<section class="quota-window"><div class="quota-top"><span>${key==='weekly'?'<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3.5" width="12" height="10.5" rx="2"/><path d="M5 2v3m6-3v3M2 7h12"/></svg>':'<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 4v4l2.5 1.5"/></svg>'} ${key==='weekly'?t[3]:t[2]}</span>${w.reset&&!expired?`<time data-reset="${Number(w.reset)}">${countdown(w.reset,now)}</time>`:''}<strong>${remaining==null?'—':number(remaining)+'%'}</strong></div><progress aria-label="${t[26]}" max="100" value="${remaining??0}"></progress>${prediction?`<p class="quota-estimate" title="${t[21]}">${prediction}</p>`:''}${w.reset?`<small>${t[9]} · ${date(w.reset*1000)}</small>`:''}</section>`};
    }
    const groups=account?.groups??Object.values(session?.quotaGroups||{});
    const observed=Date.parse(session?.quotaAt);
    const fallback={name:'Codex',windows:account?{}:session?.quota||{},credits:account?null:session?.credits};
    const source=account?t[0]:t[1];
    let html='<div class="quota-details">';
    for(const group of (groups.length?groups:[fallback])){
      const time=account?.at??(group.time?Date.parse(group.time):observed);
      const sections=['fiveHour','weekly'].filter(key=>group.windows[key]).map(key=>section(key,group.windows[key],time));
      html+=`<div class="quota-head"><strong><i></i>${escape(group.name)}</strong><span class="${sections.some(s=>s.early)?'quota-risk':''}">${sections.some(s=>s.early)?t[4]:source}</span></div>`;
      html+=sections.map(s=>s.html).join('')||`<p>${t[18]}</p>`;
      if(group.credits?.unlimited||group.credits?.balance!=null)html+=`<div class="quota-line"><span>${t[19]}</span><b>${group.credits.unlimited?'∞':escape(group.credits.balance)}</b></div>`;
    }
    const cards=account?.resetCards;
    html+=`<div class="quota-line"><strong>${t[10]}</strong><b>${cards?number(cards.count)+' '+t[11]:t[14]}</b></div>`;
    if(cards?.count){
      for(const card of cards.details||[])html+=`<div class="quota-expiry"><span>${escape(card.title||t[10])}</span><span>${card.expires===null?t[13]:card.expires?`${t[12]} · ${date(card.expires*1000)}`:t[14]}</span></div>`;
      if((cards.details?.length||0)<cards.count)html+=`<small>${number(cards.count-(cards.details?.length||0))} · ${t[25]}</small>`;
    }
    const sampleTime=account?.at??observed;
    const status=state==='loading'?t[16]:state==='error'?t[17]:Number.isFinite(sampleTime)?source+' · '+date(sampleTime):source;
    html+=`<div class="quota-foot"><small role="status">${status}</small>${allowRefresh?`<button type="button" data-action="quota" title="${t[20]}" aria-label="${t[20]}" ${state==='loading'?'disabled':''}>↻</button>`:''}</div></div>`;
    return html;
  }
  function windows(session,account,now=Date.now()){
    const data=account?account.groups?.[0]?.windows:session?.quota;
    return Object.fromEntries(Object.entries(data||{}).filter(([,w])=>w&&(!w.reset||w.reset*1000>now)));
  }
  return {render,countdown,windows};
})();
