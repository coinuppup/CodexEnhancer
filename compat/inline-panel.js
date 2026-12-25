// Focused composer popover: Context (Pie/Bar/List), Token·Cache (+Estimated Cost), Speed (minimal/bolt), Quota, Live Sessions & Settings.
globalThis.__ceInlineBoot=(root,transport)=>{
  let session=null,tab='context',locale=localStorage.getItem('ce-locale')||'zh';
  let compView='pie',compValueMode='percent',hoveredSeg=null;
  let delta=false,error='',disposed=false,busy=false,drawer=false,settings=false,focusSetting=null;
  let liveSessionsData=null,liveFetchedAt=0,liveRequest=null;
  let polling=false,pollEpoch=0,timer,clock;

  const shortLocale=val=>{
    if(globalThis.__ceI18n?.shortLocale){
      const s=globalThis.__ceI18n.shortLocale(val);
      if(s==='zh'||s==='tw'||s==='en')return s;
    }
    const low=String(val||'zh').toLowerCase();
    if(low==='zh'||low==='zh-cn')return 'zh';
    if(low==='tw'||low==='zh-tw')return 'tw';
    return 'en';
  };
  let lang=shortLocale(locale);

  const words={
    en:['Context window','used','turns','steps','Compact','Context composition','Visible log estimate','List','Bars','Average cache hit rate','Context trend','requests','Rules & skills inventory','Output speed','Token · Cache','Quota','Settings','Position','Waiting for current conversation data','Unknown','Cache read','Uncached input','Cache write','Output','Reasoning output (included)','Session average','Turn average includes tools and waiting','Resets','Refresh','Context & tools','Pie','Percent','Tokens','Both','Estimated cost','Estimated from API list pricing, not official billing','Running sessions','Inspect in Dashboard','No active sessions right now','Decode TPS','E2E TPS','Peak','Buffered / burst'],
    zh:['上下文窗口','已用','轮','步','压缩','上下文构成','可见日志估算','清单','条形','平均缓存命中率','上下文趋势','次请求','规则与技能配置清单','输出速度','Token · 缓存','配额','设置','位置','等待当前对话数据','未知','缓存读取','未命中输入','缓存写入','输出','推理输出（已包含）','会话均速','回合均速包含工具与等待','重置','刷新','上下文与工具构成','饼图','比例','数值','双显','估算费用','按公开 API 单价估算，非官方账单','运行中会话','在仪表盘查看','当前暂无运行中的会话','解码速率','端到端均速','峰值','短突发/缓冲'],
    tw:['上下文視窗','已用','輪','步','壓縮','上下文構成','可見日誌估算','清單','長條','平均快取命中率','上下文趨勢','次請求','規則與技能設定清單','輸出速度','Token · 快取','配額','設定','位置','等待目前對話資料','未知','快取讀取','未命中輸入','快取寫入','輸出','推理輸出（已包含）','工作階段均速','回合均速包含工具與等待','重設','更新','上下文與工具構成','圓餅','比例','數值','雙顯','估算費用','按公開 API 單價估算，非官方帳單','運行中工作階段','在儀表板檢視','目前沒有運行中的工作階段','解碼速率','端對端均速','峰值','短突發/緩衝']
  };
  const t=i=>(words[lang]||words.zh)[i];
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const n=v=>Number(v||0).toLocaleString();
  const short=v=>v==null?'—':v>=1e6?(v/1e6).toFixed(1)+'M':v>=1e3?(v/1e3).toFixed(1)+'K':String(v);
  const fmt=v=>v==null||!Number.isFinite(Number(v))?'—':Number(v).toFixed(1);
  const fmtUsd=v=>{
    if(globalThis.__ceI18n?.formatUsd)return globalThis.__ceI18n.formatUsd(v);
    if(typeof v!=='number'||!Number.isFinite(v))return '—';
    return v>0&&v<0.01?'<$0.01':'$'+v.toFixed(2);
  };
  const btn=(label,a,on=false)=>`<button type="button" data-action="${a}" aria-pressed="${on}">${label}</button>`;
  const row=(a,b)=>`<div class="metric"><span>${a}</span><strong>${b}</strong></div>`;
  const tr=(zh,en,tw=zh)=>lang==='en'?en:lang==='tw'?tw:zh;
  const prefs=()=>transport.options?.prefs||{};

  const icon=name=>({
    cache:'<ellipse cx="8" cy="4" rx="5" ry="2"/><path d="M3 4v8c0 2 10 2 10 0V4M3 8c0 2 10 2 10 0"/>',
    five:'<circle cx="8" cy="8" r="5.6"/><path d="M8 4.7v3.6l2.3 1.4"/>',
    week:'<rect x="2.5" y="3.5" width="11" height="10" rx="2"/><path d="M5 2v3m6-3v3M3 7h10"/>',
    live:'<circle cx="8" cy="8" r="3" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="6" opacity=".45"/>'
  }[name]);
  const svg=name=>`<svg viewBox="0 0 16 16" aria-hidden="true">${name==='context'?'<circle cx="8" cy="8" r="5.6"/><path d="M8 2.4V8l4.8 2.8"/>':icon(name)}</svg>`;

  // 12 OKLab-distinct fallback colors (prefers globalThis.__ceTheme.SEG_COLORS when mounted)
  const FALLBACK_SEG_COLORS=['#2ee6a6','#f28c38','#94a3b8','#f05a67','#38d97c','#cf79f2','#f5b82e','#ec5a96','#a78bfa','#60a5fa','#7494b8','#64748b'];
  const segColor=idx=>{
    const themeSegs=globalThis.__ceTheme?.SEG_COLORS;
    const list=Array.isArray(themeSegs)&&themeSegs.length?themeSegs:FALLBACK_SEG_COLORS;
    return `var(--pulse-seg-${idx%12}, ${list[idx%list.length]})`;
  };
  const labels={
    User:['User messages','对话消息','對話訊息'],
    Answer:['Answers','回答内容','回答內容'],
    Thinking:['Thinking','推理内容','推理內容'],
    'Tool schemas':['Tool definitions','工具定义','工具定義'],
    'Tool calls':['Tool calls','工具调用','工具呼叫'],
    'Tool results':['Tool results','工具结果','工具結果'],
    Rules:['Rules & instructions','规则与提示词','規則與提示詞'],
    Other:['Other','其他','其他'],
    Unattributed:['Unattributed','未归因','未歸因']
  };
  const label=name=>labels[name]?.[['en','zh','tw'].indexOf(lang)]||name;

  function minimalTrailShape(samples,{width=124,height=44,top=6,bottom=3,right=6}={}){
    const list=(Array.isArray(samples)?samples:[]).filter(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0).slice(-16);
    if(!list.length)return null;
    const slots=Math.max(list.length,12),last=list.length-1,end=width-right,span=height-top-bottom;
    const hi=Math.max(...list),lo=Math.min(...list),flat=hi===lo,max=hi*1.08,min=lo*0.7;
    const r=v=>Math.round(v*10)/10;
    const x=i=>r(end-((last-i)*end)/(slots-1));
    const y=v=>r(flat?top+span*0.45:top+span*(1-(v-min)/((max-min)||1)));
    const points=list.map((v,i)=>[x(i),y(v)]);
    if(points.length===1)points.unshift([r(Math.max(0,end-end/(slots-1))),points[0][1]]);
    const line='M'+points.map(p=>p.join(' ')).join('L');
    return {line,area:`${line}V${height}H${points[0][0]}Z`,end:points[points.length-1]};
  }

  function speedChart(values,styleMode,isLive){
    const shape=minimalTrailShape(values,{width:124,height:44,top:styleMode==='bolt'?8:6,bottom:3,right:styleMode==='bolt'?9:5});
    if(styleMode==='bolt'){
      return `<svg class="dashboard-speed-trail speed-trail-bolt" viewBox="0 0 124 44" aria-label="${t(13)}" role="img"><defs><linearGradient id="ce-bolt-line" x1="0" x2="1" y1="0" y2="0"><stop offset="0" class="bolt-stop-start"/><stop offset="0.62" class="bolt-stop-mid"/><stop offset="1" class="bolt-stop-end"/></linearGradient><linearGradient id="ce-bolt-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" class="bolt-area-top"/><stop offset="1" class="bolt-area-bottom"/></linearGradient></defs><line class="speed-min-base" x1="0" x2="124" y1="43.5" y2="43.5"/>${shape?`<path class="speed-bolt-area" d="${shape.area}"/><path class="speed-bolt-line" d="${shape.line}"/><g transform="translate(${shape.end[0]} ${shape.end[1]})"><path class="speed-bolt-tip${isLive?' is-live':''}" d="M1.4 -5.2 -3.1 0.3h2.8L-1.4 5.2 3.1 -0.3H0.3Z"/></g>`:''}</svg>`;
    }
    return `<svg class="dashboard-speed-trail speed-trail-minimal" viewBox="0 0 124 44" aria-label="${t(13)}" role="img"><line class="speed-min-base" x1="0" x2="124" y1="43.5" y2="43.5"/>${shape?`<path class="speed-min-area" d="${shape.area}"/><path class="speed-min-line" d="${shape.line}"/><circle class="speed-min-dot${isLive?' is-live':''}" cx="${shape.end[0]}" cy="${shape.end[1]}" r="2.6"/>`:''}</svg>`;
  }

  function trendChart(values){
    if(!values.length)return '';
    const low=Math.min(0,...values),high=Math.max(...values);
    const points=values.map((v,i)=>[2+352*i/Math.max(1,values.length-1),46-(v-low)*41/(high-low||1)]);
    const line=points.map(p=>p.join(',')).join(' ');
    return `<svg class="trend-chart" viewBox="0 0 356 52" preserveAspectRatio="none" aria-label="${t(10)}" role="img"><polyline points="${line}" fill="none" stroke="var(--blue)" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
  }

  function buildPieSlices(groups){
    const cx=70,cy=70,outerR=58,innerR=40,gapDeg=2.2,minAngle=5;
    const valid=groups
      .map((g,idx)=>({id:String(g.name),label:label(g.name),tokens:g.tokens||0,percent:g.percent||0,fraction:(g.percent||0)/100,color:segColor(idx),idx}))
      .filter(s=>s.percent>0)
      .sort((a,b)=>b.percent-a.percent);
    if(!valid.length)return [];
    const major=[],minor=[];
    for(const seg of valid){
      if(seg.percent>=2||major.length<2)major.push(seg);
      else minor.push(seg);
    }
    const buckets=major.map(item=>({...item,grouped:false,count:1,memberIds:[item.id]}));
    if(minor.length===1){
      buckets.push({...minor[0],grouped:false,count:1,memberIds:[minor[0].id]});
    }else if(minor.length>1){
      const tokens=minor.reduce((a,m)=>a+m.tokens,0);
      const percent=minor.reduce((a,m)=>a+m.percent,0);
      buckets.push({
        id:'__other_tail__',
        label:tr(`其他 (${minor.length})`,`Other (${minor.length})`,`其他 (${minor.length})`),
        tokens,percent,fraction:percent/100,color:segColor(11),grouped:true,count:minor.length,memberIds:minor.map(m=>m.id)
      });
    }
    const sumPct=buckets.reduce((a,b)=>a+b.percent,0);
    if(!(sumPct>0))return [];
    const budgetDeg=Math.min(100,sumPct)*3.6;
    const angles=buckets.map(b=>(b.percent/sumPct)*budgetDeg);
    const floor=Math.min(minAngle,360/buckets.length);
    for(let i=0;i<angles.length;i++)if(angles[i]>0&&angles[i]<floor)angles[i]=floor;
    const totalDeg=angles.reduce((a,v)=>a+v,0);
    if(totalDeg>360){
      const scale=360/totalDeg;
      for(let i=0;i<angles.length;i++)angles[i]*=scale;
    }
    const polar=(r,deg)=>{const rad=deg*Math.PI/180;return [cx+r*Math.cos(rad),cy+r*Math.sin(rad)];};
    let cursor=-90;
    const useGap=buckets.length>1||totalDeg>=358;
    return buckets.map((b,i)=>{
      const span=angles[i],start=cursor,end=cursor+span;
      cursor=end;
      const full=buckets.length===1&&span>=359.5;
      let d='';
      if(full){
        d=`M ${cx} ${(cy-outerR).toFixed(2)} A ${outerR} ${outerR} 0 1 1 ${cx} ${(cy+outerR).toFixed(2)} A ${outerR} ${outerR} 0 1 1 ${cx} ${(cy-outerR).toFixed(2)} Z M ${cx} ${(cy-innerR).toFixed(2)} A ${innerR} ${innerR} 0 1 0 ${cx} ${(cy+innerR).toFixed(2)} A ${innerR} ${innerR} 0 1 0 ${cx} ${(cy-innerR).toFixed(2)} Z`;
      }else if(span>0.4){
        const hg=useGap?Math.min(gapDeg/2,span*0.25):0;
        const a0=start+hg,a1=end-hg,large=a1-a0>180?1:0;
        const [ox0,oy0]=polar(outerR,a0),[ox1,oy1]=polar(outerR,a1);
        const [ix1,iy1]=polar(innerR,a1),[ix0,iy0]=polar(innerR,a0);
        d=`M ${ox0.toFixed(2)} ${oy0.toFixed(2)} A ${outerR} ${outerR} 0 ${large} 1 ${ox1.toFixed(2)} ${oy1.toFixed(2)} L ${ix1.toFixed(2)} ${iy1.toFixed(2)} A ${innerR} ${innerR} 0 ${large} 0 ${ix0.toFixed(2)} ${iy0.toFixed(2)} Z`;
      }
      return {...b,d,full};
    });
  }

  function formatCompValue(g){
    const pctText=fmt(g.percent)+'%';
    const tokText=short(g.tokens);
    if(compValueMode==='tokens')return tokText;
    if(compValueMode==='both')return `${pctText} · ${tokText}`;
    return pctText;
  }

  function contextCard(){
    const s=session,groups=s.composition||[];
    const usedPct=s.window?Math.round(s.last.input_tokens/s.window*100):null;
    const slices=buildPieSlices(groups);
    const activeSlice=hoveredSeg?slices.find(sl=>sl.id===hoveredSeg||sl.memberIds.includes(hoveredSeg)):null;
    const centerLine1=activeSlice?formatCompValue(activeSlice):((usedPct??'—')+'%');
    const centerLine2=activeSlice?activeSlice.label:`${short(s.last.input_tokens)} / ${short(s.window)}`;

    const pieHtml=`<div class="comp-pie-stage" data-has-hover="${Boolean(activeSlice)}">
      <svg class="comp-pie-svg" viewBox="0 0 140 140" role="img" aria-label="${t(5)}">
        <circle class="comp-pie-track" cx="70" cy="70" r="49" stroke-width="18"/>
        ${slices.map(sl=>{
          const isHot=activeSlice&&activeSlice.id===sl.id;
          const tip=`${sl.label}: ${fmt(sl.percent)}% · ${short(sl.tokens)} toks`;
          return `<path class="comp-pie-slice${isHot?' is-active':''}" data-seg-id="${esc(sl.id)}" d="${sl.d}" fill="${sl.color}"${sl.full?' fill-rule="evenodd"':''} tabindex="0" aria-label="${esc(tip)}"><title>${esc(tip)}</title></path>`;
        }).join('')}
      </svg>
      <div class="comp-pie-center" aria-live="polite">
        <strong class="comp-pie-main">${esc(centerLine1)}</strong>
        <span class="comp-pie-sub">${esc(centerLine2)}</span>
      </div>
    </div>`;

    const trackHtml=`<div class="composition-track" aria-label="${t(5)}">${groups.map((g,i)=>`<span style="width:${g.percent}%;background:${segColor(i)}" data-seg-id="${esc(g.name)}" title="${esc(label(g.name))}: ${fmt(g.percent)}%"></span>`).join('')}</div>`;
    const listHtml=`<div class="composition-list${compView==='pie'?' is-compact-legend':''}">${groups.map((g,i)=>{
      const isHot=activeSlice&&(activeSlice.id===g.name||activeSlice.memberIds.includes(g.name));
      return `<div class="composition-row${isHot?' is-active':''}" data-seg-id="${esc(g.name)}"><span class="dot" style="background:${segColor(i)}"></span><span>${esc(label(g.name))}</span><strong>${esc(formatCompValue(g))}</strong>${compView==='bars'?`<div class="composition-bar"><span style="width:${g.percent}%;background:${segColor(i)}"></span></div>`:''}</div>`;
    }).join('')}</div>`;

    return `<div class="context-hero"><strong>${usedPct??'—'}% ${t(1)}</strong><span>${short(s.last.input_tokens)} / ${short(s.window)} toks</span></div>
      <div class="context-actions">${btn(`${s.turns} ${t(2)} · ${s.steps} ${t(3)} ⌄`,'drawer',drawer)}${btn('⌁ '+t(4),'compact')}<span class="pill">${t(4)} ${s.compactions} ${lang==='en'?'times':'次'}</span></div>
      ${drawer?`<div class="drawer" id="drawer">${(s.turnHistory||[]).slice(-30).map((x,i)=>row('#'+(Math.max(0,s.turns-30)+i+1),esc(x.model))).join('')}${(s.stepHistory||[]).slice(-30).map(x=>row(esc(x.type),esc(new Date(x.time).toLocaleTimeString()))).join('')}</div>`:''}
      <div class="section-heading"><strong>${t(5)}</strong><div class="segmented">${btn(t(30),'pie',compView==='pie')}${btn(t(8),'bars',compView==='bars')}${btn(t(7),'list',compView==='list')}</div></div>
      <div class="comp-value-row"><small title="${t(6)}">${t(6)}</small><div class="segmented comp-value-seg"><button type="button" data-comp-mode="percent" aria-pressed="${compValueMode==='percent'}">${t(31)}</button><button type="button" data-comp-mode="tokens" aria-pressed="${compValueMode==='tokens'}">${t(32)}</button><button type="button" data-comp-mode="both" aria-pressed="${compValueMode==='both'}">${t(33)}</button></div></div>
      ${compView==='pie'?pieHtml:trackHtml}
      ${listHtml}
      ${row(t(9),fmt(s.hitRate)+'%')}
      <div class="section-heading trend-title"><strong>${t(10)}</strong><span>${n(s.requests)} ${t(11)}</span></div>
      ${trendChart((s.trend||[]).map(x=>delta?x.delta:x.input))}
      <div class="trend-controls segmented">${btn(tr('总量','Total','總量'),'Total',!delta)}${btn(tr('增量','Delta','增量'),'Delta',delta)}</div>
      <details><summary>${t(29)} <span>${short((s.audit||[]).reduce((a,x)=>a+x.estimate,0))} ≈toks</span></summary><div class="drawer">${(s.audit||[]).slice().sort((a,b)=>b.estimate-a.estimate).slice(0,15).map(x=>row(esc(x.name),short(x.estimate))).join('')}</div></details>
      <details><summary>${t(12)}</summary><div class="drawer"><small>${tr('已安装配置','Installed configuration','已安裝設定')}</small>${(s.configuration||[]).map(g=>`<details><summary>${esc(g.name)} · ${g.children.length}</summary>${g.children.map(x=>`<p class="file-path">${esc(x.path)}</p>`).join('')}</details>`).join('')}</div></details>`;
  }

  function cell(labelText,value,unit=''){
    return `<div><dt>${labelText}</dt><dd><strong>${value}</strong> <span class="speed-unit">${unit}</span></dd></div>`;
  }

  function speedCard(){
    const s=session,u=s.total;
    const p=prefs();
    const styleMode=p.speedStyle==='bolt'?'bolt':'minimal';
    const times=[...(s.ttft||[])].sort((a,b)=>a-b),len=times.length;
    const p50=len?(times[(len-1)>>1]+times[len>>1])/2:null;
    const recent=Array.isArray(s.recentTps)&&s.recentTps.length?s.recentTps:(s.speeds||[]).map(x=>x.value);
    const trail=recent.slice(-16);
    const peak=Number.isFinite(s.peakTps)?s.peakTps:(trail.length?Math.max(...trail):null);
    const decodeRate=Number.isFinite(s.decodeTps)?s.decodeTps:null;
    const primaryRate=decodeRate??s.speed;
    const quality=s.rateQuality||null;
    const isBuffered=quality==='buffered'||quality==='short-burst'||quality==='burst';
    const badgeSvg=styleMode==='bolt'
      ?'<svg class="speed-badge-svg" viewBox="0 0 16 10" aria-hidden="true"><path class="speed-bolt-icon" d="M9.5 0.3 4.2 5.4h3.5L6.5 9.7 11.8 4.6H8.3Z"/></svg>'
      :'<svg class="speed-badge-svg" viewBox="0 0 16 10" aria-hidden="true"><path class="speed-pulse-icon" d="M1 5h3l2-4 3 8 2-4h4"/></svg>';
    return `<section id="speed-card" data-speed-style="${styleMode}">
      <div class="heading speed-hero">
        <div class="speed-hero-main">
          <span class="speed-hero-label">${badgeSvg} ${tr('最新回合速度','Latest turn speed','最新回合速度')}</span>
          <div class="speed-hero-rate-wrap">
            <div class="speed-hero-rate">
              <strong id="latest-rate"${isBuffered?' data-rate-state="buffered"':''}>${fmt(primaryRate)}</strong>
              <span class="speed-unit">tok/s</span>
              ${peak!=null?`<span class="speed-peak-badge" title="${tr('回合峰值','Peak TPS','回合峰值')}">${t(41)} ${fmt(peak)}</span>`:''}
            </div>
            ${decodeRate!=null&&Number.isFinite(s.speed)?`<div class="speed-hero-sub">${t(39)} ${fmt(decodeRate)} · ${t(40)} ${fmt(s.speed)} tok/s</div>`:''}
            ${isBuffered?`<div class="speed-quality-pill" data-quality="${esc(quality)}">${t(42)}</div>`:''}
          </div>
        </div>
        <div class="speed-hero-controls">
          <div class="style-toggle" role="group" aria-label="${tr('速度风格','Speed style','速度風格')}">
            <button type="button" class="style-toggle-button" data-speed-style="minimal" aria-pressed="${styleMode==='minimal'}" title="${tr('极简曲线','Minimal','極簡曲線')}"><svg viewBox="0 0 16 10"><path class="speed-pulse-icon" d="M1 5h3l2-4 3 8 2-4h4"/></svg></button>
            <button type="button" class="style-toggle-button" data-speed-style="bolt" aria-pressed="${styleMode==='bolt'}" title="${tr('琥珀闪电','Bolt','琥珀閃電')}"><svg viewBox="0 0 16 10"><path class="speed-bolt-icon" d="M9.5 0.3 4.2 5.4h3.5L6.5 9.7 11.8 4.6H8.3Z"/></svg></button>
          </div>
          <button type="button" class="card-gear-btn" data-open-settings="speedStyle" title="${t(16)}" aria-label="${t(16)}">⚙</button>
        </div>
        ${speedChart(trail,styleMode,Boolean(s.isRunning))}
      </div>
      <dl class="stats-grid speed-stats">
        ${cell(t(25),fmt(s.averageSpeed),'tok/s')}
        ${cell(tr('回合峰值','Peak turn speed','回合峰值'),fmt(peak),'tok/s')}
        ${cell(tr('首字（P50 / 最新）','TTFT (P50 / latest)','首字（P50 / 最新）'),fmt(p50)+' / '+fmt(s.ttft?.at(-1)),'s')}
        ${cell(t(23),short(u.output_tokens),'toks')}
      </dl>
      <div class="speed-meta"><span>${t(26)}</span><span>${n(s.requests)} ${t(11)}</span></div>
    </section>`;
  }

  function tokensCard(){
    const s=session,u=s.total,p=prefs();
    const {input_tokens:input,cached_input_tokens:read,cache_write_input_tokens:write,output_tokens:output}=u;
    const miss=Math.max(0,input-read-write),den=Math.max(1,input+output);
    const meter=[['read',read,20],['miss',miss,21],['write',write,22],['out',output,23]]
      .map(([key,value,label])=>`<i id="cache-seg-${key}" title="${t(label)}: ${n(value)}" style="width:${100*value/den}%"></i>`).join('');
    const est=s.estimatedCost;
    const showCost=p.estimatedCost!==false&&est&&Number(est.pricedRequests)>0&&typeof est.totalUsd==='number'&&Number.isFinite(est.totalUsd);
    const costLabel=lang==='en'?'Estimated':lang==='tw'?'估算':'估算';
    const costRowHtml=showCost
      ?`<div id="cache-cost-row" class="cache-cost-row" title="${esc(t(35))}"><div class="cache-cost-top"><span>${esc(t(34))}</span><strong>${esc(fmtUsd(est.totalUsd))} <small>(${costLabel})</small></strong></div><small class="cache-cost-hint">${esc(t(35))}${est.hasUnpriced?` · ${tr('部分模型未定价','some models unpriced','部分模型未定價')}`:''}</small></div>`
      :'';
    return `<section id="cache-card">
      <div class="heading cache-hero">
        <div class="cache-hero-main">
          <div class="cache-hero-head-row"><div class="hero-label">${svg('cache')}${t(14)}</div><button type="button" class="card-gear-btn" data-open-settings="cacheChipMode" title="${t(16)}" aria-label="${t(16)}">⚙</button></div>
          <div class="cache-hero-value">
            <span class="cache-hero-total"><strong id="cache-coverage">${n(u.total_tokens)}</strong><span class="speed-unit">toks</span></span>
            <span class="rate-pill">${tr('会话平均命中率','Session cache hit','對話平均命中率')} · ${s.hitRate==null?'—':fmt(s.hitRate)+'%'}</span>
          </div>
        </div>
        <div class="cache-meter">${meter}</div>
      </div>
      <small>${tr('当前对话累计 · 子任务单列','Current thread total · subagents listed separately','目前對話累計 · 子任務另列')}</small>
      <dl class="stats-grid cache-stats">${[read,miss,output].map((v,i)=>cell([t(20),t(21),t(23)][i],short(v),'toks')).join('')}</dl>
      ${write?row(t(22),short(write)):''}
      ${row(tr('最新请求命中率','Latest request cache hit','最新請求命中率'),s.lastHitRate==null?'—':fmt(s.lastHitRate)+'%')}
      ${s.historyTokens?row(tr('未覆盖日期的历史用量','History without dated samples','未涵蓋日期的歷史用量'),n(s.historyTokens)):''}
      ${costRowHtml}
      ${s.agents?.length?'<details class="breakdown-details"><summary>'+tr('子任务用量','Subagent usage','子任務用量')+'<strong>'+short(s.agents.reduce((a,x)=>a+x.tokens,0))+'</strong></summary>'+s.agents.map(x=>row(esc(x.title),short(x.tokens))).join('')+'</details>':''}
      <div id="usage-entry">
        <div class="usage-summary">
          <div><div class="usage-label">${tr('本机今日采样','Local today samples','本機今日取樣')}</div><strong>${short(s.todayTokens)}</strong></div>
          <div><div class="usage-label">${tr('本机本月采样','Local month samples','本機本月取樣')}</div><strong>${short(s.monthTokens)}</strong></div>
        </div>
        <button id="open-usage" data-action="dashboard">${tr('查看用量统计','View usage','查看用量統計')} ›</button>
      </div>
    </section>`;
  }

  function liveCard(){
    const list=Array.isArray(liveSessionsData?.sessions)?liveSessionsData.sessions:[];
    return `<section id="live-card">
      <div class="heading"><span>${svg('live')}${t(36)} (${list.length})</span><button type="button" class="card-gear-btn" data-open-settings="liveSessions" title="${t(16)}" aria-label="${t(16)}">⚙</button></div>
      ${list.length?`<div class="live-list">${list.map(item=>{
        const actObj=item.liveActivity||(item.activity&&typeof item.activity==='object'?item.activity:null);
        const activity=actObj?.label||actObj?.tool||(typeof item.activity==='string'&&item.activity?item.activity:tr('运行中','Running','運行中'));
        const ctxPct=typeof item.contextPct==='number'&&Number.isFinite(item.contextPct)?Math.round(item.contextPct)+'%':null;
        return `<div class="live-item">
          <div class="live-item-top"><span class="live-dot" aria-hidden="true"></span><button type="button" class="live-item-title" data-action="jump-live" data-session-id="${esc(item.id||'')}" title="${tr('打开对话','Open conversation','開啟對話')}">${esc(item.title||item.id||'Session')}</button>${ctxPct?`<span class="live-item-pct">${ctxPct}</span>`:''}</div>
          <div class="live-item-meta"><span>${esc(item.model||'')}</span><span>${esc(activity)}</span></div>
          <div class="live-item-actions"><button type="button" class="mini-pill-btn" data-action="inspect-live" data-session-id="${esc(item.id||'')}">${t(37)} ›</button></div>
        </div>`;
      }).join('')}</div>`:`<p class="empty-state">${t(38)}</p>`}
    </section>`;
  }

  function content(){
    if(tab==='live')return liveCard();
    const s=session;
    if(tab==='context')return '<div class="heading"><span>'+svg('context')+t(0)+'</span><span class="tag">'+esc(s.sampledModel||s.model)+'</span></div>'+contextCard();
    if(tab==='speed')return speedCard();
    if(tab==='tokens')return tokensCard();
    return '';
  }

  let account=null,quotaState='idle',readAt=0,quotaRequest=0;
  async function loadQuota(force=false){
    const p=prefs();
    if(!polling||(!force&&p.quotaFetch===false))return;
    if(quotaState==='loading'||(!force&&Date.now()-readAt<(quotaState==='error'?15000:60000)))return;
    const request=++quotaRequest;
    quotaState='loading';readAt=Date.now();if(tab==='quota'&&!root.hidden)render();
    try{
      const next=await transport.call('quota',force?{force:true}:undefined);
      if(disposed||request!==quotaRequest)return;
      account=next;quotaState='ready';transport.updateStrip?.(session,account,liveSessionsData);
    }catch(e){
      if(disposed||request!==quotaRequest)return;
      if(account)account={...account,degraded:true,error:e?.message||'Unavailable'};
      else account={degraded:true,error:e?.message||'Unavailable',groups:[]};
      quotaState='error';transport.updateStrip?.(session,account,liveSessionsData);
    }
    if(tab==='quota'&&!root.hidden)render();
  }

  async function loadLiveSessions(force=false){
    if(disposed||!polling||liveRequest)return;
    const p=prefs();
    if(p.liveSessions===false){liveSessionsData=null;return;}
    if(!force&&Date.now()-liveFetchedAt<8000)return;
    liveFetchedAt=Date.now();
    const epoch=pollEpoch;
    const request=transport.liveSessions?.(force)??transport.call('liveSessions');
    liveRequest=request;
    try{
      const data=await request;
      if(disposed||epoch!==pollEpoch||prefs().liveSessions===false)return;
      if(data&&typeof data==='object'){
        liveSessionsData=data;
        transport.updateStrip?.(session,account,liveSessionsData);
        if(tab==='live')renderData();
      }
    }catch{}finally{if(liveRequest===request)liveRequest=null;}
  }

  function render(){
    if(disposed)return;
    const open=new Set([...root.querySelectorAll('details[open]')].map(x=>x.querySelector('summary')?.textContent)),scroll=root.scrollTop;
    root.dataset.card=tab;
    const p=prefs();
    const quotaOpts={
      barMode:p.quotaBarMode||'remaining',
      resetMode:p.quotaResetMode||'countdown',
      resetTz:p.quotaResetTz||'auto',
      showForecast:p.quotaForecast!==false,
      quotaFetch:p.quotaFetch!==false,
      dailyWorkHours:account?.dailyWorkHours
    };
    const footer=tab==='context'
      ?`<footer><div class="segmented" aria-label="${tr('语言','Language','語言')}">${['en','zh','tw'].map((key,i)=>btn(['EN','简','繁'][i],'locale:'+key,lang===key)).join('')}</div><div class="footer-actions">${btn(tr('仪表盘','Dashboard','儀表板'),'dashboard')}${btn('⚙ '+t(16),'settings',settings)}</div></footer>`
      :'';
    const bodyHtml=tab==='quota'
      ?`<div class="quota-card-head-tools"><button type="button" class="card-gear-btn" data-open-settings="quotaDisplay" title="${t(16)}" aria-label="${t(16)}">⚙</button></div>${globalThis.ceQuotaView.render(session,account,locale,quotaState,true,Date.now(),quotaOpts)}`
      :tab==='live'
        ?liveCard()
        :(session&&session.dataSource!=='metadata-only'?content():'<p class="empty-state">'+t(18)+'</p>');
    root.innerHTML=`<div class="inline-content">${bodyHtml}</div>${error?'<div class="inline-notice" role="status">'+esc(error)+'</div>':''}${footer}`;
    if(tab==='context'&&settings){
      const prefsEl=document.createElement('div');prefsEl.className='inline-settings';
      const topBar=document.createElement('div');topBar.className='settings-top-bar';
      topBar.innerHTML=`<strong>${t(16)}</strong>${btn(t(28),'refresh')}`;
      const body=document.createElement('div');body.className='settings-body';
      prefsEl.append(topBar,body);
      root.append(prefsEl);
      transport.options?.controls(body,{focusSetting,onLanguageChange:next=>{locale=next;lang=shortLocale(next);transport.updateStrip?.(session,account,liveSessionsData);render();}});
      focusSetting=null;
    }
    for(const el of root.querySelectorAll('details'))if(open.has(el.querySelector('summary')?.textContent))el.open=true;
    root.scrollTop=scroll;
    transport.layout?.();
  }

  let activeId,revision=0;
  function renderData(){
    if(root.hidden)return;
    if(tab==='context'&&settings&&root.querySelector('.inline-settings'))return;
    const focused=root.getRootNode?.()?.activeElement;
    if(focused&&root.contains?.(focused))return;
    render();
  }

  async function refresh(){
    if(disposed||!polling)return;
    const id=transport.currentId();
    if(id!==activeId){activeId=id;revision++;busy=false;session=null;error='';transport.updateStrip?.(null,account,liveSessionsData);render();}
    if(id||(tab==='quota'&&!root.hidden))void loadQuota();
    void loadLiveSessions();
    if(busy||!id)return;
    const request=revision;busy=true;
    try{
      const next=await transport.call('session',{id});
      if(disposed||request!==revision||id!==transport.currentId())return;
      session=next;error='';transport.updateStrip?.(session,account,liveSessionsData);renderData();
    }catch(e){if(!disposed&&request===revision){error=e.message;renderData();}}
    finally{if(request===revision)busy=false;}
  }

  transport.refreshThread=refresh;
  transport.renderPopover=render;
  transport.showSettings=key=>{
    tab='context';settings=true;focusSetting=key||null;render();
  };

  const abort=new AbortController();
  window.addEventListener('ce-language',event=>{
    locale=event.detail;lang=shortLocale(locale);
    transport.updateStrip?.(session,account,liveSessionsData);render();
  },{signal:abort.signal});

  // Hover/focus highlight for Pie donut & composition legend
  root.addEventListener('pointerover',event=>{
    if(tab!=='context'||compView!=='pie')return;
    const seg=event.target.closest?.('[data-seg-id]')?.dataset.segId||null;
    if(seg!==hoveredSeg){hoveredSeg=seg;updatePieHover();}
  },{signal:abort.signal});
  root.addEventListener('pointerout',event=>{
    if(tab!=='context'||compView!=='pie'||!hoveredSeg)return;
    if(!event.relatedTarget?.closest?.('[data-seg-id]')){hoveredSeg=null;updatePieHover();}
  },{signal:abort.signal});

  function updatePieHover(){
    const stage=root.querySelector('.comp-pie-stage');
    if(!stage||!session)return;
    const slices=buildPieSlices(session.composition||[]);
    const active=hoveredSeg?slices.find(sl=>sl.id===hoveredSeg||sl.memberIds.includes(hoveredSeg)):null;
    stage.dataset.hasHover=String(Boolean(active));
    for(const el of root.querySelectorAll('.comp-pie-slice')){
      el.classList.toggle('is-active',Boolean(active&&el.dataset.segId===active.id));
    }
    for(const el of root.querySelectorAll('.composition-row')){
      const id=el.dataset.segId;
      el.classList.toggle('is-active',Boolean(active&&(active.id===id||active.memberIds.includes(id))));
    }
    const main=stage.querySelector('.comp-pie-main'),sub=stage.querySelector('.comp-pie-sub');
    if(main&&sub){
      const usedPct=session.window?Math.round(session.last.input_tokens/session.window*100):null;
      main.textContent=active?formatCompValue(active):((usedPct??'—')+'%');
      sub.textContent=active?active.label:`${short(session.last.input_tokens)} / ${short(session.window)}`;
    }
  }

  root.addEventListener('click',async event=>{
    const speedBtn=event.target.closest('button[data-speed-style]');
    if(speedBtn){transport.options?.update({speedStyle:speedBtn.dataset.speedStyle});render();return;}
    const compModeBtn=event.target.closest('[data-comp-mode]');
    if(compModeBtn){compValueMode=compModeBtn.dataset.compMode;render();return;}
    const qBarBtn=event.target.closest('[data-quota-bar-mode]');
    if(qBarBtn){transport.options?.update({quotaBarMode:qBarBtn.dataset.quotaBarMode});render();return;}
    const qResetBtn=event.target.closest('[data-quota-reset-mode]');
    if(qResetBtn){transport.options?.update({quotaResetMode:qResetBtn.dataset.quotaResetMode});render();return;}
    const qTzBtn=event.target.closest('[data-quota-reset-tz]');
    if(qTzBtn){transport.options?.update({quotaResetTz:qTzBtn.dataset.quotaResetTz});render();return;}
    const gearBtn=event.target.closest('[data-open-settings]');
    if(gearBtn){transport.openSettings(gearBtn.dataset.openSettings||null);return;}

    const actionEl=event.target.closest('[data-action]');
    const action=actionEl?.dataset.action;
    if(!action)return;
    try{
      if(action.startsWith('locale:')){
        locale=action.slice(7);lang=shortLocale(locale);
        localStorage.setItem('ce-locale',locale);
        globalThis.__ceI18n?.setLocale?.(locale);
        window.dispatchEvent(new CustomEvent('ce-language',{detail:locale}));
        transport.updateStrip?.(session,account,liveSessionsData);
      }else if(action==='pie'||action==='list'||action==='bars'){
        compView=action;hoveredSeg=null;
      }else if(action==='Total'||action==='Delta'){
        delta=action==='Delta';
      }else if(action==='drawer'){
        drawer=!drawer;
      }else if(action==='settings'){
        settings=!settings;focusSetting=null;
      }else if(action==='dashboard'){
        await transport.openDashboard?.(tab==='tokens'?'Daily/Weekly':'Session');return;
      }else if(action==='inspect-live'){
        const sid=actionEl.dataset.sessionId;
        await transport.openDashboard?.('Session',sid||undefined);return;
      }else if(action==='jump-live'){
        await transport.jumpToThread(actionEl.dataset.sessionId);return;
      }else if(action==='compact'){
        error=transport.compact();
      }else if(action==='refresh'){
        await refresh();return;
      }else if(action==='quota'){
        await loadQuota(true);return;
      }
      render();
    }catch(e){error=e.message;render();}
  },{signal:abort.signal});

  transport.showCard=card=>{
    tab=['context','tokens','quota','speed','live'].includes(card)?card:'context';
    render();
    if(tab==='quota')void loadQuota();
    if(tab==='live')void loadLiveSessions(true);
  };
  function updateCountdowns(){
    if(root.hidden)return;
    for(const el of root.querySelectorAll('[data-reset]')){
      const mode=el.dataset.resetMode||'countdown';
      const tz=el.dataset.resetTz||'auto';
      const sec=Number(el.dataset.reset);
      el.textContent=globalThis.ceQuotaView.formatReset(sec,mode,tz,locale);
    }
  }
  function setPolling(active){
    if(active===polling)return;
    polling=active;pollEpoch++;
    if(active){
      void refresh();
      timer=setInterval(refresh,4000);
      clock=setInterval(updateCountdowns,1000);
    }else{
      clearInterval(timer);clearInterval(clock);
      revision++;busy=false;liveRequest=null;liveFetchedAt=0;
      if(quotaState==='loading'){quotaRequest++;quotaState='idle';readAt=0;}
    }
  }
  transport.setPolling=setPolling;
  render();setPolling(transport.isActive?.()??true);
  return ()=>{
    disposed=true;abort.abort();setPolling(false);
    delete transport.refreshThread;delete transport.showCard;delete transport.renderPopover;delete transport.showSettings;delete transport.setPolling;
  };
};
