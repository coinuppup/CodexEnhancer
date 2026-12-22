// Runs both in a ShadowRoot panel (via CDP) and as a standalone HTTP asset.
globalThis.__cePanelBoot = function boot(root,transport){
 const embedded=!!transport;root=root||document.getElementById('app');
 const params=new URLSearchParams(location.search);
 const inside=params.get('embedded')==='1'&&parent!==window;
 const api=transport||{call:async(method,args={})=>{const r=await fetch(method==='snapshot'?'/api/snapshot?session='+encodeURIComponent(selected||''):'/api/session?id='+encodeURIComponent(args.id));if(!r.ok)throw new Error('HTTP '+r.status);return r.json();}};
 let locale=['en','zh','tw'].includes(localStorage.getItem('ce-locale'))?localStorage.getItem('ce-locale'):'zh',view=transport?.initialView||'Session',selected=null,snapshot=null,session=null,mode='Total',bars=false,filter='All',auditTab='Steps',heat='Tokens',query='',period='Daily',disposed=false,busy=false,quotaAccount=null,lastRoute=null,stickyNotice='',quotaState='idle',quotaGeneration=0;root.classList.add(embedded?'embedded-dashboard':'standalone-dashboard');
 if(inside&&['zh','en','tw'].includes(params.get('locale')))locale=params.get('locale');
 selected=transport?.currentId()||params.get('session')||null;
 let scope='local',usageChart=null,pageLimit=50;
 const ui=(zh,en,tw=zh)=>locale==='en'?en:locale==='tw'?tw:zh;
 const label=key=>({
   'Daily/Weekly':ui('每日 / 每周','Daily / Weekly','每日 / 每週'),'By model':ui('按模型','By model','按模型'),Session:ui('当前会话','Session','目前對話'),Insights:ui('全局洞察','Insights','全域洞察'),
   Files:ui('文件','Files','檔案'),Commands:ui('命令','Commands','指令'),Steps:ui('步骤','Steps','步驟'),All:ui('全部','All'),Thinking:ui('推理','Thinking'),Tools:ui('工具','Tools'),Answer:ui('回答','Answer'),User:ui('用户','User','使用者'),Sessions:ui('会话','Sessions','對話'),
   Total:ui('总量','Total','總量'),Delta:ui('增量','Delta'),Rules:ui('规则','Rules','規則'),Other:ui('其他','Other'),Unattributed:ui('未归因','Unattributed','未歸因'),
   'Tool results':ui('工具结果','Tool results','工具結果'),'Tool calls':ui('工具调用','Tool calls','工具呼叫'),'Tool schemas':ui('工具定义','Tool definitions','工具定義')
 })[key]||key;
 let detailTab='speed';
 const chartLanguage={get language(){return {en:'en',zh:'zh-CN',tw:'zh-TW'}[locale];},t(key){return ({language:ui('语言','Language','語言'),usageScopeLocal:ui('本机','Local','本機'),usageScopeAccount:ui('当前会话账号','Session account','目前帳號'),poolOther:'Codex'})[key]||key;}};
 const dict={en:{title:'Context Observatory',context:'Context',used:'used',rounds:'turns',steps:'steps',compact:'Compact',compression:'compactions',composition:'Context composition',estimated:'Estimated allocation, normalized to official input tokens. Installed configuration is not proof of loaded context.',cache:'Session average cache hit rate',trend:'Context trend',requests:'requests',tokens:'Token · Cache',quota:'Quota',speed:'Speed',latest:'Latest turn average',average:'Session average',read:'Cache read',miss:'Uncached input',output:'Output',reasoning:'Reasoning output (included)',reset:'Resets',empty:'No local session data yet',search:'Search sessions',settings:'Settings',position:'Position',refresh:'Refresh quota',list:'List',bar:'Bars',today:'Today',month:'This month',notice:'Turn speed includes tool and wait time.',unknown:'Unknown'},zh:{title:'上下文观测台',context:'上下文',used:'已用',rounds:'轮',steps:'步',compact:'压缩',compression:'次压缩',composition:'上下文构成',estimated:'估算分配，按官方输入 Token 归一化。已安装配置不等于实际加载上下文。',cache:'会话平均缓存命中率',trend:'上下文趋势',requests:'次请求',tokens:'Token · 缓存',quota:'配额',speed:'输出速度',latest:'最新回合均速',average:'会话均速',read:'缓存读取',miss:'未命中输入',output:'输出',reasoning:'推理输出（已包含）',reset:'重置',empty:'暂无本地会话数据',search:'搜索会话',settings:'设置',position:'位置',refresh:'刷新配额',list:'清单',bar:'条形',today:'今日',month:'本月',notice:'回合速度包含工具与等待时间。',unknown:'未知'},tw:{title:'上下文觀測台',context:'上下文',used:'已用',rounds:'輪',steps:'步',compact:'壓縮',compression:'次壓縮',composition:'上下文構成',estimated:'估算分配，按官方輸入 Token 歸一化。已安裝設定不等於實際載入上下文。',cache:'對話平均快取命中率',trend:'上下文趨勢',requests:'次請求',tokens:'Token · 快取',quota:'配額',speed:'輸出速度',latest:'最新回合均速',average:'工作階段均速',read:'快取讀取',miss:'未命中輸入',output:'輸出',reasoning:'推理輸出（已包含）',reset:'重設',empty:'暫無本機工作階段資料',search:'搜尋工作階段',settings:'設定',position:'位置',refresh:'重新整理配額',list:'清單',bar:'長條',today:'今日',month:'本月',notice:'回合速度包含工具與等待時間。',unknown:'未知'}};

 const extra={
 en:{configuration:'Installed configuration (not loaded context)',metadata:'Only database metadata is available for this thread. Request-level usage is unknown.',coverage:'Coverage',indexed:'with logs',metadataOnly:'metadata only',countdown:'Time to reset',expired:'Awaiting updated quota',reader:'Open document',connection:'Desktop connection',last7:'Last 7 days',activity:'Activity',cacheWrite:'Cache write',turnSteps:'Turns / Steps',allThreads:'Threads',model:'Model',tokensLabel:'Tokens',settingsText:'Read-only local data · Asia/Shanghai · refresh every 5s',recent:'Recent samples',budget:'Remaining budget per hour'},
 zh:{configuration:'已安装配置（不等于已加载上下文）',metadata:'此线程只有数据库元数据，缺少可关联的本地日志；请求级用量未知。',coverage:'数据覆盖',indexed:'有日志',metadataOnly:'仅元数据',countdown:'重置倒计时',expired:'等待更新配额',reader:'打开文档',connection:'桌面连接',last7:'最近 7 天',activity:'活跃日历',cacheWrite:'缓存写入',turnSteps:'轮次 / 步数',allThreads:'全部线程',model:'模型',tokensLabel:'Token',settingsText:'只读本地数据 · 上海时区 · 每 5 秒刷新',recent:'最近采样',budget:'每小时剩余额度预算'},
 tw:{configuration:'已安裝設定（不等於已載入上下文）',metadata:'此工作階段只有資料庫中繼資料，缺少可關聯的本機日誌；請求級用量未知。',coverage:'資料涵蓋',indexed:'有日誌',metadataOnly:'僅中繼資料',countdown:'重設倒數',expired:'等待更新配額',reader:'開啟文件',connection:'桌面連線',last7:'最近 7 天',activity:'活躍日曆',cacheWrite:'快取寫入',turnSteps:'輪次 / 步數',allThreads:'全部工作階段',model:'模型',tokensLabel:'Token',settingsText:'唯讀本機資料 · 上海時區 · 每 5 秒更新',recent:'最近取樣',budget:'每小時剩餘配額預算'}};
 for(const key of Object.keys(extra))Object.assign(dict[key],extra[key]);
 const words={en:{reader:'PDF / Office',reconnect:'Check connection',offline:'Desktop not connected',help:'To show the inline dashboard, quit ChatGPT normally, then open CodexEnhancer (Debug).app. Local stats and the reader are ready here.',active:'Desktop connected',close:'Close',sessions:'Choose conversation',drop:'Drop a PDF or Office file anywhere to read',compositionShort:'Estimated from visible log content',latest:'Conversation'},zh:{reader:'PDF / Office 阅读',reconnect:'检查连接',offline:'聊天内增强尚未连接',help:'要在聊天内显示看板，请正常退出 ChatGPT，再通过 CodexEnhancer (Debug).app 打开。这里的本地统计和阅读器可直接使用。',active:'聊天内增强已连接',close:'收起',sessions:'选择对话',drop:'将 PDF 或 Office 文件拖到页面即可阅读',compositionShort:'根据可见日志内容估算',latest:'当前查看'},tw:{reader:'PDF / Office 閱讀',reconnect:'檢查連線',offline:'聊天內增強尚未連線',help:'要在聊天內顯示看板，請正常退出 ChatGPT，再透過 CodexEnhancer (Debug).app 開啟。這裡的本機統計和閱讀器可直接使用。',active:'聊天內增強已連線',close:'收起',sessions:'選擇對話',drop:'將 PDF 或 Office 檔案拖到頁面即可閱讀',compositionShort:'根據可見日誌內容估算',latest:'目前檢視'}};for(const key of Object.keys(words))Object.assign(dict[key],words[key]);
 const t=k=>dict[locale]?.[k]||k,esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),num=x=>Number(x||0).toLocaleString(),fmt=x=>x==null?'—':Number(x).toFixed(1),button=(text,action,active=false)=>`<button data-action="${action}" aria-pressed="${active}">${text}</button>`;
 const chart=(values,label)=>{if(!values.length)return `<p class="muted">${t('empty')}</p>`;const min=Math.min(0,...values),max=Math.max(1,...values),points=values.map((v,i)=>`${i*600/Math.max(1,values.length-1)},${88-(v-min)/(max-min)*80}`).join(' ');return `<svg class="chart" viewBox="0 0 600 96" preserveAspectRatio="none" role="img" aria-label="${esc(label)}"><title>${esc(label)}: ${values.length} samples, ${fmt(min)}–${fmt(max)}</title><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;};
 const metric=(a,b)=>`<div class="metric"><span>${a}</span><strong>${b}</strong></div>`;
 function quotaCard(){return globalThis.ceQuotaView.render(session,quotaAccount,locale,quotaState,embedded);}
 async function loadQuota(force=false){
   if(!embedded||quotaState==='loading')return;
   const generation=quotaGeneration;quotaState='loading';render();
   try{
     const value=await api.call('quota',{force});
     if(disposed||generation!==quotaGeneration)return;
     quotaAccount=value;quotaState='ready';
   }catch{if(disposed||generation!==quotaGeneration)return;quotaState='error';}
   render();
 }
 function sessionView(){if(!session)return `<p>${t('empty')}</p>`;if(session.dataSource==='metadata-only')return `<article class="card"><h2>${esc(session.title)}</h2><p>${t('metadata')}</p><p>${t('model')}: ${esc(session.model)}</p></article>`;const s=session,u=s.total;return `<div class="grid"><article id="context" class="card"><h2>${t('context')} <span class="tag">${esc(s.sampledModel||s.model)}</span></h2><div class="big">${s.window?fmt(s.last.input_tokens/s.window*100):'—'}% <small>${t('used')}</small></div><p>${num(s.last.input_tokens)} / ${s.window?num(s.window):'—'} toks</p><progress max="${s.window||1}" value="${s.last.input_tokens}"></progress><div class="row">${button(`${s.turns} ${t('rounds')} · ${s.steps} ${t('steps')}`,'drawer')}${button(t('compact'),'compact')}<span>${s.compactions} ${t('compression')}</span></div><details id="drawer"><summary>${t('turnSteps')}</summary>${(s.turnHistory||[]).map(x=>metric(`${esc(x.id)} · ${esc(x.time)}`,esc(x.model))).join('')}${(s.stepHistory||[]).map(x=>metric(esc(x.type),esc(x.time))).join('')}</details><h3>${t('composition')}</h3><div class="row">${button(t('list'),'list',!bars)}${button(t('bar'),'bars',bars)}</div><p class="muted estimate-note" title="${t('estimated')}">≈ ${t('compositionShort')}</p>${s.composition.map(g=>`<details><summary>${esc(label(g.name))} · ${num(g.tokens)} · ${fmt(g.percent)}%</summary>${g.children?`<div class="tree">${g.children.map(x=>`<div>${esc(x.path)} · ≈${num(x.estimate)}</div>`).join('')}</div>`:t('estimated')}</details>${bars?`<div class="bar" style="width:${g.percent}%"></div>`:''}`).join('')}<details><summary>${t('configuration')}</summary>${(s.configuration||[]).map(g=>`<details><summary>${esc(label(g.name))} · ${g.children.length}</summary><div class="tree">${g.children.map(x=>`<div>${esc(x.path)} · ≈${num(x.estimate)}</div>`).join('')}</div></details>`).join('')}</details>${metric(t('cache'),fmt(s.hitRate)+'%')}<h3>${t('trend')} · ${s.requests} ${t('requests')}</h3><div class="row">${button(label('Total'),'Total',mode==='Total')}${button(label('Delta'),'Delta',mode==='Delta')}</div>${chart(s.trend.map(x=>mode==='Total'?x.input:x.delta),t('trend'))}<details><summary>${ui('使用明细','Usage audit','使用明細')}</summary><nav>${['Files','Commands','Steps'].map(x=>button(label(x),'audit:'+x,auditTab===x)).join('')}</nav><nav>${['All','Thinking','Tools','Answer','User'].map(x=>button(label(x),'filter:'+x,filter===x)).join('')}</nav><small>${t('estimated')} · ${ui('最近 500 项','Latest 500 items','最近 500 項')}</small><div class="audit">${auditItems(s).map(x=>`<details><summary>${esc(x.name)} · ≈${num(x.estimate)} toks</summary><p>${esc(x.preview)}</p><small>${esc(x.time)}</small></details>`).join('')||t('empty')}</div></details></article><div class="stack"><article class="card" id="tokens"><h2>${t('tokens')}</h2><div class="big">${num(u.total_tokens)}</div>${metric(t('read'),num(u.cached_input_tokens))}${metric(t('miss'),num(Math.max(0,u.input_tokens-u.cached_input_tokens-u.cache_write_input_tokens)))}${metric(t('cacheWrite'),num(u.cache_write_input_tokens))}${metric(t('output'),num(u.output_tokens))}${metric(t('reasoning'),num(u.reasoning_output_tokens))}${metric(t('cache'),fmt(s.hitRate)+'%')}${metric(ui('最新请求命中率','Latest request cache hit','最新請求命中率'),fmt(s.lastHitRate)+'%')}${sessionExtras(s)}<nav>${button(t('today'),'today')}${button(t('month'),'month')}</nav></article><article id="quota" class="card"><h2>${t('quota')}</h2>${quotaCard()}</article><article id="speed" class="card"><h2>${t('speed')}</h2><div class="big">${fmt(s.speed)} <small>tok/s</small></div>${metric(t('average'),fmt(s.averageSpeed)+' tok/s')}${timing(s)}<small>${t('notice')}</small>${chart(s.speeds.map(x=>x.value),t('speed'))}</article></div></div>`;}
 function auditItems(s){return s.audit.filter(x=>filter==='All'||x.category===filter).filter(x=>auditTab==='Steps'||auditTab==='Commands'&&x.isCommand||auditTab==='Files'&&x.isFile).sort((a,b)=>b.estimate-a.estimate);}
 function distributionList(){
   const d=snapshot.distributions||{};
   return '<article class="card"><h2>'+ui('使用分布','Usage distribution','使用分布')+'</h2>'+[['projects',ui('项目 · Token','Projects · tokens','專案 · Token')],['tools',ui('工具调用','Tool calls','工具呼叫')],['skills',ui('技能文件引用','Skill file references','技能檔案引用')]].map(([key,title])=>'<details><summary>'+title+'</summary>'+Object.entries(d[key]||{}).sort((a,b)=>b[1]-a[1]).slice(0,30).map(([name,v])=>metric(esc(name),num(v))).join('')+'</details>').join('')+'</article>';
 }
 function timing(s){
   const values=[...(s.ttft||[])].sort((a,b)=>a-b),n=values.length;
   const median=n?(values[(n-1)>>1]+values[n>>1])/2:null;
   return metric('TTFT · P50',fmt(median)+' s')+metric('TTFT · '+ui('最近','Latest','最近'),fmt(s.ttft?.at(-1))+' s')+
     metric(ui('回合峰值','Peak end-to-end','回合峰值'),fmt(s.speeds?.length?Math.max(...s.speeds.map(x=>x.value)):null)+' tok/s');
 }
 function sessionExtras(s){
   return '<small>'+ui('当前对话累计 · 子任务单列','Current thread total · subagents listed separately','目前對話累計 · 子任務另列')+'</small>'+
   (s.historyTokens?metric(ui('未覆盖日期的历史用量','History without dated samples','未涵蓋日期的歷史用量'),num(s.historyTokens)):'')+
   metric(ui('大额零缓存请求','Zero-cache requests ≥100K','大額零快取請求'),num(s.cacheMissSurges))+
   (s.agents?.length?'<details><summary>'+ui('本会话及子任务','Session and subagents','本對話與子任務')+' · '+num(s.total.total_tokens+s.agents.reduce((a,x)=>a+x.tokens,0))+' Token</summary>'+s.agents.map(x=>metric(esc(x.title),num(x.tokens))).join('')+'</details>':'')+
   (s.credits?metric(ui('账户余额','Credits','帳戶餘額'),s.credits.unlimited?'∞':esc(s.credits.balance??'—')):'');
 }
 function insights(){const sessions=snapshot.sessions.filter(s=>(s.title+' '+s.model).toLowerCase().includes(query.toLowerCase()));const days=Object.entries(snapshot.days).sort(([a],[b])=>a.localeCompare(b));const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date());const seven=Array.from({length:7},(_,i)=>{const d=new Date(Date.now()-(6-i)*86400000);return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(d);});
 if((view==='By model'||view==='Daily/Weekly')&&globalThis.codexUsageView)return '<div id="usage-chart"></div>';
 if(view==='By model')return `<article class="card"><h2>By model</h2>${Object.entries(snapshot.models).sort((a,b)=>b[1]-a[1]).map(([m,v])=>metric(esc(m),num(v))).join('')}</article>`;
 const aggregates={};for(const [d,v]of days){const date=new Date(d+'T12:00:00Z');if(period==='Weekly')date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));const key=period==='Weekly'?date.toISOString().slice(0,10):d;aggregates[key]=(aggregates[key]||0)+v.tokens;}
 return `<div class="grid"><article class="card"><h2>${t('last7')}</h2>${chart(seven.map(d=>snapshot.days[d]?.tokens||0),'Last 7 days tokens')}${seven.map(d=>metric(d,num(snapshot.days[d]?.tokens))).join('')}</article><article class="card"><h2>${t('activity')}</h2><nav>${button('Tokens','heat:Tokens',heat==='Tokens')}${button(label('Sessions'),'heat:Sessions',heat==='Sessions')}</nav><div class="heatmap">${Array.from({length:91},(_,i)=>{const date=new Date(Date.now()-(90-i)*86400000),d=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(date),value=snapshot.days[d]?.[heat.toLowerCase()]||0,max=Math.max(1,...days.map(([,v])=>v[heat.toLowerCase()]));return `<div class="heat" aria-label="${d}: ${num(value)} ${heat}" title="${d}: ${num(value)} ${heat}" style="background:${value?'#347a64':'#29313e'};opacity:${value?.35+.65*Math.sqrt(value/max):1}">${d.slice(-2)}</div>`;}).join('')}</div>${metric(t('today'),num(snapshot.days[today]?.tokens))}${metric(t('month'),num(days.filter(([d])=>d.startsWith(today.slice(0,7))).reduce((a,[,v])=>a+v.tokens,0)))}</article></div>${view==='Daily/Weekly'?`<article class="card"><nav>${button('Daily','period:Daily',period==='Daily')}${button('Weekly','period:Weekly',period==='Weekly')}</nav>${Object.entries(aggregates).reverse().map(([d,v])=>metric(d,num(v))).join('')}</article>`:''}<article class="card"><h2>${t('allThreads')} · ${sessions.length}</h2><input type="search" aria-label="${t('search')}" placeholder="${t('search')}" value="${esc(query)}"><table class="table"><thead><tr><th>${label('Session')}</th><th>${t('model')}</th><th>${t('tokensLabel')}</th></tr></thead><tbody>${sessions.sort((a,b)=>b.total.total_tokens-a.total.total_tokens).slice(0,pageLimit).map(s=>`<tr><td>${button(esc(s.title),'session:'+s.id)}</td><td>${esc(s.model)}</td><td>${s.dataSource==='metadata-only'?t('metadataOnly'):num(s.total.total_tokens)}</td></tr>`).join('')}</tbody></table>${sessions.length>pageLimit?button(ui('显示更多','Show more','顯示更多'),'more'):''}</article>${distributionList()}<article class="card" id="cost-rates"></article>`;
 }
 function render(){
  if(disposed)return;
  const opened=new Set([...root.querySelectorAll('details[open]')].map(el=>el.querySelector('summary')?.textContent)),scroll=root.scrollTop;
  const connected=embedded||snapshot?.cdp==='connected';
  root.innerHTML=`<header class="dashboard-header"><h1>Codex · ${ui('用量仪表盘','Dashboard','用量儀表板')}</h1><div class="header-actions">${embedded?button(t('close'),'close'):''}</div></header>
  ${!embedded?`<div class="connection-state ${connected?'connected':'disconnected'}" role="status"><div><strong><span class="status-dot"></span>${t(connected?'active':'offline')}</strong>${!connected?`<p>${t('help')}</p>`:''}</div>${button(t('reconnect'),'reconnect')}</div>`:''}
  <nav class="panel-view-switch">${['Daily/Weekly','By model','Session','Insights'].map(x=>`<button class="panel-view-tab" data-action="view:${x}" aria-pressed="${view===x}">${label(x)}</button>`).join('')}</nav>
  <div class="session-picker"><div><small>${t('latest')}</small><strong title="${esc(session?.title)}">${esc(session?.title||t('sessions'))}</strong></div><select aria-label="Session"><option value="">${t('sessions')}</option>${snapshot?.sessions.map(s=>`<option value="${esc(s.id)}" ${selected===s.id?'selected':''}>${esc(s.title.slice(0,80))}</option>`).join('')||''}</select></div>
  <div id="notice" role="status">${esc(stickyNotice)}</div>
  ${snapshot?.scanning?'<p class="muted">'+ui('正在索引本地记录…','Indexing local history…','正在索引本機紀錄…')+'</p>':''}
  ${snapshot?.error||snapshot?.databaseError?`<p class="notice">${esc(snapshot.error||snapshot.databaseError)}</p>`:''}
  ${snapshot?(view==='Session'?sessionView():insights()):t('empty')}
  <footer><details><summary>${t('coverage')}</summary><p>${t('settingsText')}</p><p>${t('connection')}: ${esc(snapshot?.cdp||'—')}</p><p>${t('coverage')}: ${snapshot?.coverage?.databaseThreads??'—'} DB · ${snapshot?.coverage?.indexedSessions??'—'} ${t('indexed')} · ${snapshot?.coverage?.metadataOnly??'—'} ${t('metadataOnly')}</p></details><small class="footer-time">${esc(snapshot?.updated?new Date(snapshot.updated).toLocaleTimeString():'')}</small></footer>${!embedded?`<p class="drop-hint">${t('drop')}</p>`:''}`;
  if(view==='Session'&&session&&session.dataSource!=='metadata-only'){
    const cards=root.querySelector('.grid');
    const nav=document.createElement('nav');nav.className='status-strip';
    const values={speed:fmt(session.speed)+' tok/s',tokens:num(session.total.total_tokens),quota:Object.entries(globalThis.ceQuotaView.windows(session,quotaAccount)).map(([key,w])=>(key==='weekly'?ui('周','Wk','週'):'5h')+' '+fmt(100-w.used)+'%').join(' · ')||'—',context:session.window?fmt(100*session.last.input_tokens/session.window)+'%':'—'};
    for(const [key,value] of Object.entries(values)){
      const tab=document.createElement('button');tab.className='metric-chip';tab.dataset.action='detail:'+key;
      tab.setAttribute('aria-pressed',String(key===detailTab));const title=document.createElement('span');title.textContent=t(key);
      const strong=document.createElement('strong');strong.textContent=value;tab.append(title,strong);nav.append(tab);
      const detail=root.querySelector('#'+key);detail.classList.add('detail-card');detail.hidden=key!==detailTab;
    }
    cards.before(nav);cards.classList.add('session-detail');
  }
  const cost=root.querySelector('#cost-rates');
  if(cost&&globalThis.codexCostView)cost.append(globalThis.codexCostView(snapshot.usage,ui));
  const slot=root.querySelector('#usage-chart');
  if(slot){
    usageChart??=globalThis.codexUsageView({language:chartLanguage,onRefresh:refresh,onScope:async next=>{scope=next;render();},onTabChange:tab=>{view=tab==='details'?'By model':'Daily/Weekly';render();}});
    const data=scope==='account'?(snapshot.accountUsage||{...snapshot.usage,scope:'account',accountAvailable:false,days:[],models:[],requests:0,firstDate:null,todayTokens:null,weekTokens:null,monthTokens:null,totalTokens:null}):snapshot.usage;
    usageChart.show(slot,data,view==='By model'?'details':'overview');
  }
  for(const el of root.querySelectorAll('details'))if(opened.has(el.querySelector('summary')?.textContent))el.open=true;root.scrollTop=scroll;
 }
 const notice=message=>{stickyNotice=message;const el=root.querySelector('#notice');if(el){el.textContent=message;el.className='notice';}};
 let revision=0;
 function followThread(){
   const id=transport?.currentId()||null;
   if(!embedded||id===lastRoute)return;
   lastRoute=id;selected=id;session=null;quotaAccount=null;quotaState='idle';quotaGeneration++;revision++;busy=false;
   render();void refresh();
 }
 async function refresh(){
   if(busy||disposed)return;
   const request=revision;busy=true;
   try{
     const next=await api.call('snapshot',{session:selected});
     if(disposed||revision!==request)return;
     snapshot=next;if(!embedded&&['en','zh','tw'].includes(next.language))locale=next.language;
     if(!selected&&!embedded&&!inside){
       const normal=next.sessions.find(s=>s.dataSource!=='metadata-only'&&s.model!=='codex-auto-review'&&!/^guardian review$/i.test(s.title));
       selected=(normal||next.sessions.find(s=>s.dataSource!=='metadata-only')||next.sessions[0])?.id;
     }
     const id=selected;
     const detail=id&&next.sessions.some(s=>s.id===id)?await api.call('session',{id}):null;
     if(disposed||revision!==request||selected!==id)return;
     const initial=!session;
     session=detail;
     const focus=root.getRootNode().activeElement;
     if(initial||!focus?.matches('select,input,textarea')||!root.contains(focus))render();
   }catch(e){if(!disposed&&revision===request)notice(e.message+' · retrying in 5s');}
   finally{if(revision===request)busy=false;}
 }
 async function chooseSession(id){
   const request=++revision;busy=false;selected=id||null;quotaAccount=null;quotaState='idle';quotaGeneration++;session=null;
   const detail=id?await api.call('session',{id}):null;
   if(disposed||request!==revision)return;
   session=detail;render();void refresh();
 }
 const listener=async e=>{const a=e.target.closest('[data-action]')?.dataset.action;if(!a)return;try{if(a.startsWith('detail:')){detailTab=a.slice(7);if(detailTab==='quota'&&embedded){void loadQuota();}}else if(a.startsWith('view:'))view=a.slice(5);else if(a.startsWith('locale:')){locale=a.slice(7);localStorage.setItem('ce-locale',locale);}else if(a.startsWith('audit:'))auditTab=a.slice(6);else if(a.startsWith('filter:'))filter=a.slice(7);else if(a.startsWith('heat:'))heat=a.slice(5);else if(a.startsWith('period:'))period=a.slice(7);else if(a.startsWith('session:')){view='Session';await chooseSession(a.slice(8));return;}else if(a==='more')pageLimit+=50;else if(a==='Total'||a==='Delta')mode=a;else if(a==='list'||a==='bars')bars=a==='bars';else if(a==='drawer'){root.querySelector('#drawer').open=!root.querySelector('#drawer').open;return;}else if(a==='compact'){notice(transport?transport.compact():'Open the desktop composer and type /compact');return;}else if(a==='close'){transport.close?.();return;}else if(a==='reconnect'){await refresh();return;}else if(a==='today'||a==='month'){view='Daily/Weekly';}else if(a==='quota'){await loadQuota(true);return;}render();}catch(e){notice(e.message);}};
 root.addEventListener('click',listener);const change=async e=>{if(e.target.matches('.session-picker select')){await chooseSession(e.target.value);}if(e.target.type==='search'){query=e.target.value;render();}};root.addEventListener('change',change);
 const languageChanged=e=>{if(['zh','tw','en'].includes(e.detail)){locale=e.detail;render();}};
 window.addEventListener('ce-language',languageChanged);
 lastRoute=transport?.currentId()||null;window.addEventListener('ce-active-thread',followThread);render();void refresh();const timer=setInterval(refresh,5000);const clock=setInterval(()=>{for(const el of root.querySelectorAll('[data-reset]'))el.textContent=globalThis.ceQuotaView.countdown(Number(el.dataset.reset));},1000);return ()=>{disposed=true;window.removeEventListener('ce-language',languageChanged);window.removeEventListener('ce-active-thread',followThread);usageChart?.dispose();clearInterval(timer);clearInterval(clock);root.removeEventListener('click',listener);root.removeEventListener('change',change);};
};
if(document.querySelector('[data-codex-enhancer-standalone]')) globalThis.__cePanelBoot(document.querySelector('[data-codex-enhancer-standalone]'),null);
