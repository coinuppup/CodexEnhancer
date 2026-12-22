// Focused composer popover. No browser or standalone dashboard navigation.
globalThis.__ceInlineBoot=(root,transport)=>{
 let session=null,tab='context',locale=localStorage.getItem('ce-locale')||'zh',bars=false,delta=false,error='',disposed=false,busy=false,drawer=false,settings=false;
 if(!['en','zh','tw'].includes(locale))locale='zh';
 const words={en:['Context window','used','turns','steps','Compact','Context composition','Visible log estimate','List','Bars','Average cache hit rate','Context trend','requests','Rules & skills inventory','Output speed','Token · Cache','Quota','Settings','Position','Waiting for current conversation data','Unknown','Cache read','Uncached input','Cache write','Output','Reasoning output (included)','Session average','Turn average includes tools and waiting','Resets','Refresh','Context & tools'],zh:['上下文窗口','已用','轮','步','压缩','上下文构成','可见日志估算','清单','条形','平均缓存命中率','上下文趋势','次请求','规则与技能配置清单','输出速度','Token · 缓存','配额','设置','位置','等待当前对话数据','未知','缓存读取','未命中输入','缓存写入','输出','推理输出（已包含）','会话均速','回合均速包含工具与等待','重置','刷新','上下文与工具构成'],tw:['上下文視窗','已用','輪','步','壓縮','上下文構成','可見日誌估算','清單','長條','平均快取命中率','上下文趨勢','次請求','規則與技能設定清單','輸出速度','Token · 快取','配額','設定','位置','等待目前對話資料','未知','快取讀取','未命中輸入','快取寫入','輸出','推理輸出（已包含）','工作階段均速','回合均速包含工具與等待','重設','更新','上下文與工具構成']};
 const t=i=>words[locale][i],esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),n=v=>Number(v||0).toLocaleString(),short=v=>v==null?'—':v>=1e6?(v/1e6).toFixed(1)+'M':v>=1e3?(v/1e3).toFixed(1)+'K':String(v),fmt=v=>v==null?'—':Number(v).toFixed(1),btn=(label,a,on=false)=>`<button type="button" data-action="${a}" aria-pressed="${on}">${label}</button>`,row=(a,b)=>`<div class="metric"><span>${a}</span><strong>${b}</strong></div>`;
 const tr=(zh,en,tw=zh)=>locale==='en'?en:locale==='tw'?tw:zh;
 const icon=(name)=>({cache:'<ellipse cx="8" cy="4" rx="5" ry="2"/><path d="M3 4v8c0 2 10 2 10 0V4M3 8c0 2 10 2 10 0"/>',five:'<circle cx="8" cy="8" r="5.6"/><path d="M8 4.7v3.6l2.3 1.4"/>',week:'<rect x="2.5" y="3.5" width="11" height="10" rx="2"/><path d="M5 2v3m6-3v3M3 7h10"/>'}[name]);
const svg=name=>`<svg viewBox="0 0 16 16" aria-hidden="true">${name==='context'?'<circle cx="8" cy="8" r="5.6"/><path d="M8 2.4V8l4.8 2.8"/>':icon(name)}</svg>`;
 const colors=['#0087da','#555b61','#1078c1','#a9adb3','#1c97cb','#515f8b','#6c90ba','#8a7bb1'],labels={User:['User messages','对话消息','對話訊息'],Answer:['Answers','回答内容','回答內容'],Thinking:['Thinking','推理内容','推理內容'],'Tool schemas':['Tool definitions','工具定义','工具定義'],'Tool calls':['Tool calls','工具调用','工具呼叫'],'Tool results':['Tool results','工具结果','工具結果'],Rules:['Rules & instructions','规则与提示词','規則與提示詞'],Other:['Other','其他','其他'],Unattributed:['Unattributed','未归因','未歸因']};
 const label=name=>labels[name]?.[['en','zh','tw'].indexOf(locale)]||name;
 function chart(values){
   if(!values.length)return '';
   const speed=tab==='speed',low=speed?Math.min(...values):Math.min(0,...values),high=Math.max(...values);
   const points=values.map((v,i)=>[2+352*i/Math.max(1,values.length-1),46-(v-low)*41/(high-low||1)]);
   const line=points.map(p=>p.join(',')).join(' ');
   return `<svg class="trend-chart" viewBox="0 0 356 52" preserveAspectRatio="none" aria-label="${speed?t(13):t(10)}" role="img">${speed?`<polygon points="2,51 ${line} 354,51" fill="var(--blue)" opacity=".11"/>`:''}<polyline points="${line}" fill="none" stroke="var(--blue)" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
 }
 function context(){const s=session,groups=s.composition||[];return `<div class="context-hero"><strong>${s.window?Math.round(s.last.input_tokens/s.window*100):'—'}% ${t(1)}</strong><span>${short(s.last.input_tokens)} / ${short(s.window)} toks</span></div><div class="context-actions">${btn(`${s.turns} ${t(2)} · ${s.steps} ${t(3)} ⌄`,'drawer',drawer)}${btn('⌁ '+t(4),'compact')}<span class="pill">${t(4)} ${s.compactions} ${locale==='en'?'times':'次'}</span></div>${drawer?`<div class="drawer" id="drawer">${(s.turnHistory||[]).slice(-30).map((x,i)=>row('#'+(Math.max(0,s.turns-30)+i+1),esc(x.model))).join('')}${(s.stepHistory||[]).slice(-30).map(x=>row(esc(x.type),esc(new Date(x.time).toLocaleTimeString()))).join('')}</div>`:''}<div class="composition-track" aria-label="${t(5)}">${groups.map((g,i)=>`<span style="width:${g.percent}%;background:${colors[i%colors.length]}"></span>`).join('')}</div><div class="section-heading"><strong>${t(5)}</strong><small title="${t(6)}">${t(6)}</small><div class="segmented">${btn(t(7),'list',!bars)}${btn(t(8),'bars',bars)}</div></div><div class="composition-list">${groups.map((g,i)=>`<div class="composition-row"><span class="dot" style="background:${colors[i%colors.length]}"></span><span>${esc(label(g.name))}</span><strong>${fmt(g.percent)}%</strong>${bars?`<div class="composition-bar"><span style="width:${g.percent}%;background:${colors[i%colors.length]}"></span></div>`:''}</div>`).join('')}</div>${row(t(9),fmt(s.hitRate)+'%')}<div class="section-heading trend-title"><strong>${t(10)}</strong><span>${n(s.requests)} ${t(11)}</span></div>${chart((s.trend||[]).map(x=>delta?x.delta:x.input))}<div class="trend-controls segmented">${btn(tr('总量','Total','總量'),'Total',!delta)}${btn(tr('增量','Delta','增量'),'Delta',delta)}</div><details><summary>${t(29)} <span>${short((s.audit||[]).reduce((a,x)=>a+x.estimate,0))} ≈toks</span></summary><div class="drawer">${(s.audit||[]).slice().sort((a,b)=>b.estimate-a.estimate).slice(0,15).map(x=>row(esc(x.name),short(x.estimate))).join('')}</div></details><details><summary>${t(12)}</summary><div class="drawer"><small>${tr('已安装配置','Installed configuration','已安裝設定')}</small>${(s.configuration||[]).map(g=>`<details><summary>${esc(g.name)} · ${g.children.length}</summary>${g.children.map(x=>`<p class="file-path">${esc(x.path)}</p>`).join('')}</details>`).join('')}</div></details>`;}
 function cell(label,value,unit=''){
   return `<div><dt>${label}</dt><dd><strong>${value}</strong> <span class="speed-unit">${unit}</span></dd></div>`;
 }
 function content(){
   const s=session,u=s.total;
   if(tab==='context')return '<div class="heading"><span>'+svg('context')+t(0)+'</span><span class="tag">'+esc(s.sampledModel||s.model)+'</span></div>'+context();
   if(tab==='speed'){
     const times=[...(s.ttft||[])].sort((a,b)=>a-b),len=times.length,speeds=(s.speeds||[]).map(x=>x.value);
     const p50=len?(times[(len-1)>>1]+times[len>>1])/2:null;
     return `<section id="speed-card"><div class="heading speed-hero"><div class="speed-hero-main"><span class="speed-hero-label">${pulse} ${tr('最新回合速度','Latest turn speed','最新回合速度')}</span><div class="speed-hero-rate-wrap"><div class="speed-hero-rate"><strong id="latest-rate">${fmt(s.speed)}</strong><span class="speed-unit">tok/s</span></div></div></div>${chart(speeds.slice(-20))}</div>
       <dl class="stats-grid speed-stats">${cell(t(25),fmt(s.averageSpeed),'tok/s')}${cell(tr('回合峰值','Peak turn speed'),fmt(speeds.length?Math.max(...speeds):null),'tok/s')}${cell(tr('首字（P50 / 最新）','TTFT (P50 / latest)','首字（P50 / 最新）'),fmt(p50)+' / '+fmt(s.ttft?.at(-1)),'s')}${cell(t(23),short(u.output_tokens),'toks')}</dl>
       <div class="speed-meta"><span>${t(26)}</span><span>${n(s.requests)} ${t(11)}</span></div></section>`;
   }
   if(tab==='tokens'){
     const input=u.input_tokens,read=u.cached_input_tokens,write=u.cache_write_input_tokens,output=u.output_tokens;
     const amounts=[read,Math.max(0,input-read-write),write,output],den=Math.max(1,input+output);
     const meter=amounts.map((v,i)=>`<i id="cache-seg-${['read','miss','write','out'][i]}" title="${[t(20),t(21),t(22),t(23)][i]}: ${n(v)}" style="width:${100*v/den}%"></i>`).join('');
     return `<section id="cache-card"><div class="heading cache-hero"><div class="cache-hero-main"><div class="hero-label">${svg('cache')}${t(14)}</div><div class="cache-hero-value"><span class="cache-hero-total"><strong id="cache-coverage">${n(u.total_tokens)}</strong><span class="speed-unit">toks</span></span><span class="rate-pill">${tr('会话平均命中率','Session cache hit','對話平均命中率')} · ${fmt(s.hitRate)}%</span></div></div><div class="cache-meter">${meter}</div></div>
       <small>${tr('当前对话累计 · 子任务单列','Current thread total · subagents listed separately','目前對話累計 · 子任務另列')}</small>
       <dl class="stats-grid cache-stats">${amounts.map((v,i)=>cell([t(20),t(21),t(22),t(23)][i],short(v),'toks')).join('')}</dl>
       ${row(tr('最新请求命中率','Latest request cache hit','最新請求命中率'),fmt(s.lastHitRate)+'%')}
       ${s.historyTokens?row(tr('未覆盖日期的历史用量','History without dated samples','未涵蓋日期的歷史用量'),n(s.historyTokens)):''}
       ${s.agents?.length?'<details class="breakdown-details"><summary>'+tr('子任务用量','Subagent usage','子任務用量')+'<strong>'+short(s.agents.reduce((a,x)=>a+x.tokens,0))+'</strong></summary>'+s.agents.map(x=>row(esc(x.title),short(x.tokens))).join('')+'</details>':''}
       <div id="usage-entry"><div class="usage-summary"><div><div class="usage-label">${tr('本机今日采样','Local today samples','本機今日取樣')}</div><strong>${short(s.todayTokens)}</strong></div><div><div class="usage-label">${tr('本机本月采样','Local month samples','本機本月取樣')}</div><strong>${short(s.monthTokens)}</strong></div></div><button id="open-usage" data-action="dashboard">${tr('查看用量统计','View usage','查看用量統計')} ›</button></div></section>`;
   }

 }
 let account=null,quotaState='idle',readAt=0,quotaRequest=0;
 async function loadQuota(force=false){
   if(quotaState==='loading'||(!force&&Date.now()-readAt<(quotaState==='error'?15000:60000)))return;
   const request=++quotaRequest;
   quotaState='loading';readAt=Date.now();if(tab==='quota'&&!root.hidden)render();
   try{
     const next=await transport.call('quota',{force});
     if(disposed||request!==quotaRequest)return;
     account=next;quotaState='ready';transport.updateStrip?.(session,account);
   }catch{
     if(disposed||request!==quotaRequest)return;
     quotaState='error';transport.updateStrip?.(session,account);
   }
   if(tab==='quota'&&!root.hidden)render();
 }
 const pulse='<svg viewBox="0 0 16 10" aria-hidden="true"><path d="M1 5h3l2-4 3 8 2-4h4"/></svg>';
 function render(){
   if(disposed)return;
   const open=new Set([...root.querySelectorAll('details[open]')].map(x=>x.querySelector('summary')?.textContent)),scroll=root.scrollTop;
   root.dataset.card=tab;
   const footer=tab==='context'?`<footer><div class="segmented" aria-label="${tr('语言','Language','語言')}">${['en','zh','tw'].map((key,i)=>btn(['EN','简','繁'][i],'locale:'+key,locale===key)).join('')}</div><div class="footer-actions">${btn(tr('仪表盘','Dashboard','儀表板'),'dashboard')}${btn('⚙ '+t(16),'settings',settings)}</div></footer>`:'';
   root.innerHTML=`<div class="inline-content">${tab==='quota'?globalThis.ceQuotaView.render(session,account,locale,quotaState):session&&session.dataSource!=='metadata-only'?content():'<p class="empty-state">'+t(18)+'</p>'}</div>${error?'<div class="inline-notice" role="status">'+esc(error)+'</div>':''}${footer}`;
   if(tab==='context'&&settings){
     const prefs=document.createElement('div');prefs.className='inline-settings';
     prefs.innerHTML=btn(t(28),'refresh');root.append(prefs);transport.options?.controls(prefs);
   }
   for(const el of root.querySelectorAll('details'))if(open.has(el.querySelector('summary')?.textContent))el.open=true;
   root.scrollTop=scroll;transport.layout?.();
 }
 let activeId,revision=0;
 async function refresh(){
   if(disposed)return;
   const id=transport.currentId();
   if(id!==activeId){activeId=id;revision++;busy=false;session=null;error='';transport.updateStrip?.(null,account);render();}
   if(id||(tab==='quota'&&!root.hidden))void loadQuota();
   if(busy||!id)return;
   const request=revision;busy=true;
   try{
     const next=await transport.call('session',{id});
     if(disposed||request!==revision||id!==transport.currentId())return;
     session=next;error='';transport.updateStrip?.(session,account);render();
   }catch(e){if(!disposed&&request===revision){error=e.message;render();}}
   finally{if(request===revision)busy=false;}
 }
 transport.refreshThread=refresh;
 const abort=new AbortController();
 window.addEventListener('ce-language',event=>{locale=event.detail;transport.updateStrip?.(session,account);render();},{signal:abort.signal});
 root.addEventListener('click',async event=>{const action=event.target.closest('[data-action]')?.dataset.action;if(!action)return;try{if(action==='close'){transport.close();return;}if(action.startsWith('locale:')){locale=action.slice(7);localStorage.setItem('ce-locale',locale);window.dispatchEvent(new CustomEvent('ce-language',{detail:locale}));transport.updateStrip?.(session,account);}else if(action==='list'||action==='bars')bars=action==='bars';else if(action==='Total'||action==='Delta')delta=action==='Delta';else if(action==='drawer')drawer=!drawer;else if(action==='settings')settings=!settings;else if(action==='dashboard'){await transport.openDashboard?.(tab==='tokens'?'Daily/Weekly':'Session');return;}else if(action==='compact')error=transport.compact();else if(action==='refresh'){await refresh();return;}else if(action==='quota'){await loadQuota(true);return;}render();}catch(e){error=e.message;render();}},{signal:abort.signal});
 transport.showCard=card=>{tab=['context','tokens','quota','speed'].includes(card)?card:'context';render();if(tab==='quota')void loadQuota();};render();void refresh();const timer=setInterval(refresh,4000),clock=setInterval(()=>{for(const el of root.querySelectorAll('[data-reset]'))el.textContent=globalThis.ceQuotaView.countdown(Number(el.dataset.reset));},1000);return ()=>{disposed=true;abort.abort();clearInterval(timer);clearInterval(clock);delete transport.refreshThread;delete transport.showCard;};
};
