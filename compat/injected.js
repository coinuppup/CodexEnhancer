(()=>{
 globalThis.__ceCleanup?.();
 const pending=new Map(),abort=new AbortController();let seq=0;
 const callPrefix=crypto.getRandomValues(new Uint32Array(2)).join('-')+'-';
 const call=(method,args={},timeout=method==='chooseProjectFolder'?600000:10000)=>new Promise((resolve,reject)=>{
   const id=callPrefix+(++seq),timer=setTimeout(()=>{pending.delete(id);reject(new Error('Sidecar unavailable'));},timeout);
   pending.set(id,{resolve,reject,timer});
   try{globalThis.__codexEnhancerCallV1(JSON.stringify({id,method,args}));}
   catch(error){clearTimeout(timer);pending.delete(id);reject(error);}
 });
 globalThis.__ceResolve=(id,data,error)=>{const p=pending.get(id);if(!p)return;clearTimeout(p.timer);pending.delete(id);error?p.reject(new Error(error)):p.resolve(data);};
 const composer=globalThis.codexComposer,{slot,thread}=composer;
 const instances=new Map();
 let liveResult,liveFetchedAt=0,liveRequest;
 function sharedLiveSessions(force=false){
   if(liveRequest)return liveRequest;
   if(!force&&liveResult&&Date.now()-liveFetchedAt<8000)return Promise.resolve(liveResult);
   liveRequest=call('liveSessions').then(value=>{
     liveResult=value;
     liveFetchedAt=Date.now();
     return value;
   }).finally(()=>{liveRequest=null;});
   return liveRequest;
 }
 const editor=()=>composer.paletteOwner?.()||composer.editor();
 const selected=()=>instances.get(composer.root(editor()));
 const transport=globalThis.__ceTransport={
   call,
   currentId:(input=editor())=>thread(input),
   get options(){return selected()?.options;},
   theme:()=>selected()?.theme(),
   close:()=>{for(const instance of instances.values())instance.close();},
   compact:()=>selected()?.compact()
 };

 // Global auto-expand controller synced with ce-dashboard-prefs.
 function readDashboardPrefs(){
   try{return JSON.parse(localStorage.getItem('ce-dashboard-prefs')||'{}')||{};}
   catch{return {};}
 }
 let autoExpand=null;
 function syncAutoExpand(p){
   if(typeof globalThis.installCodexAutoExpand!=='function')return;
   if(!autoExpand)autoExpand=globalThis.installCodexAutoExpand({enabled:Boolean(p?.autoExpandBlocks),kinds:p?.autoExpandKinds});
   else autoExpand.sync(p||{});
 }
 const resolveAutoExpandPrefs=detail=>detail&&typeof detail==='object'&&(typeof detail.autoExpandBlocks==='boolean'||Array.isArray(detail.autoExpandKinds))?detail:readDashboardPrefs();
 syncAutoExpand(readDashboardPrefs());
 window.addEventListener('ce-dashboard-prefs',({detail})=>syncAutoExpand(resolveAutoExpandPrefs(detail)),{signal:abort.signal});
 window.addEventListener('ce-prefs-changed',({detail})=>syncAutoExpand(resolveAutoExpandPrefs(detail)),{signal:abort.signal});

 const QUOTA_RING_SVG='<svg class="quota-ring" viewBox="0 0 20 20" aria-hidden="true" data-ring-mode="dual">'+
   '<path class="ring-track ring-dual ring-track-5h" d="M 2.81 7.53 A 7.6 7.6 0 0 1 17.19 7.53" pathLength="100"/>'+
   '<path class="ring-track ring-dual ring-track-wk" d="M 2.81 12.47 A 7.6 7.6 0 0 0 17.19 12.47" pathLength="100"/>'+
   '<path class="ring-arc ring-dual ring-arc-5h" data-ring-arc="5h" d="M 2.81 7.53 A 7.6 7.6 0 0 1 17.19 7.53" pathLength="100"/>'+
   '<path class="ring-arc ring-dual ring-arc-wk" data-ring-arc="weekly" d="M 2.81 12.47 A 7.6 7.6 0 0 0 17.19 12.47" pathLength="100"/>'+
   '<circle class="ring-track ring-single" cx="10" cy="10" r="7.6" pathLength="100"/>'+
   '<circle class="ring-arc ring-single" data-ring-arc="single" cx="10" cy="10" r="7.6" transform="rotate(-90 10 10)" pathLength="100"/></svg>';
 const SPEED_MINIMAL_PATH='<path class="speed-pulse-icon" d="M1 5h3l2-4 3 8 2-4h4"/>';
 const SPEED_BOLT_PATH='<path class="speed-bolt-icon" d="M9.5 0.3 4.2 5.4h3.5L6.5 9.7 11.8 4.6H8.3Z"/>';

 function paintArc(el,val,arcLevel){
   if(!el)return;
   if(val===null||val===undefined){
     el.setAttribute('stroke-dasharray','16 18');
     el.removeAttribute('data-empty');
     el.setAttribute('data-arc-level','unknown');
   }else{
     const clamped=Math.min(1,Math.max(0,val));
     el.setAttribute('stroke-dasharray',`${(clamped*100).toFixed(2)} 100`);
     if(clamped<=0.001)el.setAttribute('data-empty','true');else el.removeAttribute('data-empty');
     el.setAttribute('data-arc-level',arcLevel||'ok');
   }
 }

 function createPane(){
   const abort=new AbortController();
   let activeCard=null,input=null,lastThread,lastSession=null,lastAccount=null,lastLive=null,pinned=false,settingsAnchor=null;
   const host=document.createElement('div');host.dataset.ceStrip='';
   const shadow=host.attachShadow({mode:'open'}),style=document.createElement('style');style.textContent=globalThis.__ceAssets.css;shadow.append(style);
   const strip=document.createElement('div');strip.className='strip';strip.textContent='Codex · …';shadow.append(strip);

   // Optional left-mounted quota chip host when quotaMount === 'left'.
   const leftHost=document.createElement('div');leftHost.dataset.ceQuotaLeft='';leftHost.style.cssText='display:inline-flex;align-items:center;margin-right:4px';
   const leftShadow=leftHost.attachShadow({mode:'open'});leftShadow.append(style.cloneNode(true));
   const leftBtn=document.createElement('button');leftBtn.type='button';leftBtn.className='quota-left-btn';leftBtn.dataset.card='quota';
   leftBtn.innerHTML=QUOTA_RING_SVG;leftShadow.append(leftBtn);

   // Portal avoids clipping by the native composer overflow/transform.
   const overlay=document.createElement('div');overlay.dataset.ceOverlay='';overlay.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:2147483001';
   const portal=overlay.attachShadow({mode:'open'});portal.append(style.cloneNode(true));
   const panel=document.createElement('section');panel.className='inline-popover';panel.hidden=true;panel.style.pointerEvents='auto';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Codex context dashboard');portal.append(panel);document.body.append(overlay);

   const options=globalThis.installCodexStripOptions(strip,overlay,abort.signal,syncTheme,()=>local.openDashboard('Session'),{
     quotaHost:leftHost,
     onPlacementChange:()=>{if(input)mount(input,host.id==='codex-enhancer');},
     onPrefsChange:p=>{
       syncAutoExpand(p);
       turnCards.refresh?.();
       local.updateStrip?.(lastSession,lastAccount,lastLive);
       local.renderPopover?.();
     }
   });
   const turnCards=globalThis.installCodexTurnCards({
     isEnabled:()=>options.prefs.turnFooter!==false,
     onOpenSettings:(focusSetting,anchor)=>local.openSettings(focusSetting,anchor)
   });

   const systemTheme=matchMedia('(prefers-color-scheme: dark)');
   function clientTheme(){
     const root=document.documentElement,setting=root.dataset.theme;
     if(setting==='light'||setting==='dark')return setting;
     const scheme=getComputedStyle(root).colorScheme.replace(/\bonly\b/g,'').trim();
     if(scheme==='light'||scheme==='dark')return scheme;
     if(setting!=='system'&&setting!=='auto'){
       for(const surface of [document.body,root]){
         const color=getComputedStyle(surface).backgroundColor.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
         if(color)return 0.2126*color[1]+0.7152*color[2]+0.0722*color[3]<128?'dark':'light';
       }
     }
     return systemTheme.matches?'dark':'light';
   }
   function syncTheme(){
     const next=options.theme==='auto'?clientTheme():options.theme;
     if(host.dataset.theme===next)return;
     host.dataset.theme=overlay.dataset.theme=leftHost.dataset.theme=next;
     window.dispatchEvent(new CustomEvent('ce-theme',{detail:next}));
   }
   const themeObserver=new MutationObserver(syncTheme);
   themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','style','class']});
   systemTheme.addEventListener('change',syncTheme,{signal:abort.signal});

   function layout(){
     if(panel.hidden)return;
     let anchor=settingsAnchor&&settingsAnchor.isConnected?settingsAnchor:null;
     if(!anchor){
       if(activeCard==='live')anchor=liveChip.hidden?strip:liveChip;
       else if(activeCard==='quota'&&options.prefs.quotaMount==='left'&&leftHost.isConnected)anchor=leftBtn;
       else anchor=strip.querySelector(`[data-card="${activeCard||'context'}"]`)||strip;
     }
     let rect=anchor.getBoundingClientRect();
     if(!rect.width||!rect.height){
       rect=strip.getBoundingClientRect();
       if(!rect.width||!rect.height){close();return;}
     }
     const bounds=input&&composer.pane(input)?.getBoundingClientRect();
     const anchorX=rect.left+rect.width/2;
     const inPane=bounds&&bounds.width>0&&anchorX>=bounds.left&&anchorX<=bounds.right;
     const left=Math.max(0,inPane?bounds.left:0)+12;
     const right=Math.min(innerWidth,inPane?bounds.right:innerWidth)-12;
     panel.style.maxWidth=Math.max(0,right-left)+'px';
     const above=Math.max(0,rect.top-20);
     const below=Math.max(0,innerHeight-rect.bottom-20);
     const contentHeight=panel.scrollHeight+panel.offsetHeight-panel.clientHeight;
     const openBelow=contentHeight>above&&below>above;
     panel.style.maxHeight=(openBelow?below:above)+'px';
     const width=panel.offsetWidth;
     panel.style.left=Math.max(left,Math.min(right-width,rect.right-width))+'px';
     panel.style.bottom=openBelow?'auto':Math.max(12,innerHeight-rect.top+8)+'px';
     panel.style.top=openBelow?Math.max(12,rect.bottom+8)+'px':'auto';
   }

   function mount(next,primary){
     const changed=input!==next;input=next;
     const id=thread(input);
     syncTheme();
     host.id=primary?'codex-enhancer':'';
     overlay.id=primary?'codex-enhancer-overlay':'';
     const prefs=options.prefs;
     const anchor=slot(input,prefs.barPlacement);
     if(anchor){
       const {line,before,footer,placement,topbarMode}=anchor;
       host.dataset.placement=placement||'inline';
       if(topbarMode)host.dataset.topbarMode=topbarMode;else delete host.dataset.topbarMode;
       if(host.parentNode!==line||(before&&host.nextSibling!==before))line.insertBefore(host,before);
       if(placement==='topbar')options.observe(topbarMode==='fixed'?document.documentElement:line,topbarMode);
       else if(footer)options.observe(footer);
       else options.detach();
     }else{host.remove();options.detach();}

     // Mount left quota ring if requested and anchor exists; otherwise fall back to bar.
     const leftAnchor=prefs.quotaMount==='left'&&input?composer.quotaLeftSlot?.(input):null;
     if(leftAnchor&&!prefs.barHidden.includes('quota')){
       host.dataset.quotaLeft='true';
       if(leftHost.parentNode!==leftAnchor.line||(leftAnchor.before&&leftHost.nextSibling!==leftAnchor.before)){
         leftAnchor.line.insertBefore(leftHost,leftAnchor.before);
       }
     }else{
       host.dataset.quotaLeft='false';
       leftHost.remove();
     }

     const sessionChanged=id!==lastThread;
     if(changed||sessionChanged){
       close();lastThread=id;
       turnCards.clear();
     }
     local.setPolling?.(Boolean(input)&&!document.hidden);
     if(input&&(changed||sessionChanged))local.refreshThread?.();
     palette.mount(input,primary);
     options.fit();
     layout();
     return sessionChanged;
   }

   const close=()=>{
     cancelHover();
     pinned=false;panel.hidden=true;activeCard=null;settingsAnchor=null;
     for(const b of strip.querySelectorAll('[data-card],[data-live-chip]'))b.setAttribute('aria-expanded','false');
     leftBtn.setAttribute('aria-expanded','false');
   };
   const compact=()=>{
     const el=input;if(!el)throw new Error('输入框尚未找到');
     if((el.value??el.textContent).trim())throw new Error('请先保留或清空现有草稿，再插入 /compact');
     el.focus();
     if(el.tagName==='TEXTAREA'){Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'/compact');el.dispatchEvent(new Event('input',{bubbles:true}));}
     else document.execCommand('insertText',false,'/compact');
     return '已填入 /compact，请发送以执行压缩';
   };
   const local={
     call:(...args)=>transport.call(...args),compact,close,layout,options,
     liveSessions:sharedLiveSessions,
     isActive:()=>Boolean(input)&&!document.hidden,
     jumpToThread:async id=>{
       if(!composer.openThread(id))await transport.call('openThread',{id});
       close();
     },
     theme:()=>host.dataset.theme,currentId:()=>thread(input),
     openDashboard:(view,sessionId)=>transport.openDashboard?.(view,sessionId?()=>sessionId:local.currentId),
     openSettings:(focusSetting=null,anchor=null)=>{
       const sourceCard=activeCard;
       pinned=true;cancelHover();activeCard='context';
       settingsAnchor=anchor||(sourceCard==='quota'&&leftHost.isConnected?leftBtn:strip.querySelector(`[data-card="${sourceCard}"]`));
       panel.hidden=false;
       local.showSettings?.(focusSetting);
       for(const el of strip.querySelectorAll('[data-card]'))el.setAttribute('aria-expanded',String(el.dataset.card==='context'));
       syncTheme();layout();
     }
   };
   const palette=globalThis.__ceCreateFilePalette(local,abort.signal);

   const short=v=>v==null?'—':v>=1e6?(v/1e6).toFixed(1)+'M':v>=1e3?(v/1e3).toFixed(1)+'K':String(v);
   const indicators=new Map();strip.replaceChildren();
   const glyphs={
     speed:'<svg class="speed-badge-svg" viewBox="0 0 16 10" aria-hidden="true">'+SPEED_MINIMAL_PATH+'</svg>',
     tokens:'<svg viewBox="0 0 16 16" aria-hidden="true"><ellipse cx="8" cy="4" rx="5" ry="2"/><path d="M3 4v8c0 2 10 2 10 0V4M3 8c0 2 10 2 10 0"/></svg>',
     quota:QUOTA_RING_SVG,
     context:'<i class="usage-ring" aria-hidden="true"></i>'
   };
   for(const [card,glyph] of Object.entries(glyphs)){
     const button=document.createElement('button');button.type='button';button.dataset.card=card;
     button.innerHTML=glyph+'<span class="chip-value"></span><span class="chip-extra"></span>';
     strip.append(button);indicators.set(card,button);
   }

   // Live running sessions pill (uses data-live-chip, NOT data-card, so [data-card] count stays 4).
   const liveChip=document.createElement('button');
   liveChip.type='button';liveChip.className='live-chip';liveChip.dataset.liveChip='true';liveChip.hidden=true;
   liveChip.setAttribute('aria-expanded','false');
   liveChip.innerHTML='<span class="live-dot" aria-hidden="true"></span><span class="live-count"></span>';
   liveChip.style.order='99';
   strip.append(liveChip);

   function paintQuotaTarget(btn,view,account,barMode){
     if(!btn)return;
     const svgEl=btn.querySelector('.quota-ring');
     const arc5h=btn.querySelector('[data-ring-arc="5h"]');
     const arcWk=btn.querySelector('[data-ring-arc="weekly"]');
     const arcSingle=btn.querySelector('[data-ring-arc="single"]');
     const asMode=v=>v==null?null:(barMode==='used'?Math.max(0,Math.min(1,1-v)):v);
     const degraded=Boolean(account?.degraded);
     if(degraded)btn.dataset.degraded='true';else delete btn.dataset.degraded;
     if(view.five||view.week){
       svgEl?.setAttribute('data-ring-mode',view.dual?'dual':'single');
       if(view.dual){
         paintArc(arc5h,asMode(view.five.remaining),view.fiveLevel);
         paintArc(arcWk,asMode(view.week.remaining),view.weekLevel);
       }
       paintArc(arcSingle,asMode(view.arcValue),view.level);
       if(view.dot)btn.dataset.quotaDot=view.dot;else delete btn.dataset.quotaDot;
     }else{
       svgEl?.setAttribute('data-ring-mode','dual');
       paintArc(arc5h,null,'unknown');
       paintArc(arcWk,null,'unknown');
       paintArc(arcSingle,null,'unknown');
       delete btn.dataset.quotaDot;
     }
   }

   local.updateStrip=(s,account,live)=>{
     lastSession=s;lastAccount=account;if(live!==undefined)lastLive=live;
     turnCards.render(input,s);
     if(s?.dataSource==='metadata-only')s=null;
     const prefs=options.prefs;
     const rawLang=localStorage.getItem('ce-locale')||'zh';
     const lang=globalThis.__ceI18n?.shortLocale?globalThis.__ceI18n.shortLocale(rawLang):rawLang;
     const en=lang==='en',tw=lang==='tw';
     const turns=en?'turns':tw?'輪':'轮',week=en?'Wk':tw?'週':'周',ctxLabel=en?'Ctx':tw?'上下文':'上下文';
     const used=s?.window?Math.round(100*s.last.input_tokens/s.window):null;
     const quotaMode=prefs.quotaDisplay||'both';
     const barMode=prefs.quotaBarMode||'remaining';
     const view=globalThis.ceQuotaView.ringView(s,account,quotaMode);
     const fmtQuotaVal=rem=>{
       if(rem==null)return '—';
       const v=barMode==='used'?1-rem:rem;
       return Math.round(v*100)+'%';
     };
     let qMain='—',qExtra='';
     if(view.five||view.week){
       if(quotaMode==='both'){
         if(view.five&&view.week){qMain='5h '+fmtQuotaVal(view.five.remaining);qExtra=' · '+week+' '+fmtQuotaVal(view.week.remaining);}
         else if(view.five)qMain='5h '+fmtQuotaVal(view.five.remaining);
         else if(view.week)qMain=week+' '+fmtQuotaVal(view.week.remaining);
       }else if(quotaMode==='weekly'){
         const target=view.week||view.five;
         qMain=(view.week?week:'5h')+' '+fmtQuotaVal(target?.remaining);
       }else if(quotaMode==='compact'){
         const rem=view.show==='weekly'?view.week?.remaining:view.five?.remaining;
         qMain=fmtQuotaVal(rem);
       }else{
         const isWk=view.show==='weekly';
         const rem=isWk?view.week?.remaining:view.five?.remaining;
         qMain=(isWk?week:'5h')+' '+fmtQuotaVal(rem);
       }
     }else if(account?.degraded){
       qMain='!';
     }

     const amount=s?.total.total_tokens??null;
     const rate=s?.hitRate;
     const speedVal=s?.decodeTps??s?.speed;
     const ctxExtra=prefs.contextChipMode==='compact'?'':prefs.contextChipMode==='label'?' · '+ctxLabel:(s?' · '+s.turns+' '+turns:'');

     const values={
       speed:[speedVal!=null?Number(speedVal).toFixed(1):'—',''],
       tokens:[short(amount),rate==null?'':rate.toFixed(1)+'%'],
       quota:[qMain,qExtra],
       context:[(used??'—')+'%',ctxExtra]
     };

     // Update speed SVG icon for minimal vs bolt
     const speedSvg=indicators.get('speed')?.querySelector('.speed-badge-svg');
     if(speedSvg){
       const wantBolt=prefs.speedStyle==='bolt';
       const key=wantBolt?'bolt':'minimal';
       if(speedSvg.dataset.style!==key){
         speedSvg.dataset.style=key;
         speedSvg.innerHTML=wantBolt?SPEED_BOLT_PATH:SPEED_MINIMAL_PATH;
       }
     }

     for(const [card,button] of indicators){
       const [main,extra]=values[card];
       const value=button.querySelector('.chip-value'),tail=button.querySelector('.chip-extra');
       if(value.textContent!==main)value.textContent=main;
       if(tail.textContent!==extra)tail.textContent=extra;
       if(card==='tokens'){
         if(rate==null){delete tail.dataset.tone;}
         else{
           const tone=rate>=80?'high':rate>=50?'mid':rate>=20?'low':'cold';
           tail.dataset.tone=tone;
         }
       }
       if(card==='quota')paintQuotaTarget(button,view,account,barMode);
       if(card==='context'){
         const ring=button.querySelector('.usage-ring');
         if(ring)ring.style.setProperty('--fill',(used??0)+'%');
         if(used!=null&&used>=85)button.dataset.alert='danger';
         else if(used!=null&&used>=70)button.dataset.alert='warning';
         else delete button.dataset.alert;
       }
       button.setAttribute('aria-expanded',String(!panel.hidden&&activeCard===card));
     }
     paintQuotaTarget(leftBtn,view,account,barMode);
     leftBtn.setAttribute('aria-expanded',String(!panel.hidden&&activeCard==='quota'));

     // Live running sessions chip
     const runCount=prefs.liveSessions?(lastLive?.runningCount??lastLive?.sessions?.length??0):0;
     liveChip.hidden=!(runCount>0);
     if(runCount>0){
       liveChip.querySelector('.live-count').textContent=String(runCount);
       liveChip.title=(en?`${runCount} running session(s)`:tw?`${runCount} 個運行中對話`:`${runCount} 个运行中对话`);
       liveChip.setAttribute('aria-label',liveChip.title);
       liveChip.setAttribute('aria-expanded',String(!panel.hidden&&activeCard==='live'));
     }else if(activeCard==='live'){
       close();
     }

     options.fit();layout();
   };

   let hoverTimer,leaveTimer;
   const cancelHover=()=>{clearTimeout(hoverTimer);clearTimeout(leaveTimer);};
   function preview(card){
     if(pinned||!card)return;
     activeCard=card;settingsAnchor=null;panel.hidden=false;local.showCard(card);layout();
   }
   function cardFromTarget(target){
     if(target?.closest?.('[data-live-chip]'))return 'live';
     return target?.closest?.('[data-card]')?.dataset.card||null;
   }
   strip.addEventListener('pointerover',event=>{
     const card=cardFromTarget(event.target);
     if(card&&card===cardFromTarget(event.relatedTarget))return;
     cancelHover();
     if(!card){if(!panel.hidden)leave();return;}
     if(!pinned){if(panel.hidden)hoverTimer=setTimeout(()=>preview(card),250);else preview(card);}
   },{signal:abort.signal});
   leftBtn.addEventListener('pointerover',()=>{cancelHover();if(!pinned){if(panel.hidden)hoverTimer=setTimeout(()=>preview('quota'),250);else preview('quota');}},{signal:abort.signal});
   const leave=()=>{cancelHover();if(!pinned)leaveTimer=setTimeout(close,350);};
   strip.addEventListener('pointerleave',leave,{signal:abort.signal});
   leftBtn.addEventListener('pointerleave',leave,{signal:abort.signal});
   panel.addEventListener('pointerenter',cancelHover,{signal:abort.signal});
   panel.addEventListener('pointerleave',leave,{signal:abort.signal});
   strip.addEventListener('focusin',event=>{if(event.target.matches(':focus-visible'))preview(cardFromTarget(event.target));},{signal:abort.signal});
   abort.signal.addEventListener('abort',cancelHover,{once:true});

   const cleanup=globalThis.__ceInlineBoot(panel,local);

   function toggleCard(card,btn){
     if(pinned&&!panel.hidden&&activeCard===card&&!settingsAnchor){close();return;}
     pinned=true;cancelHover();activeCard=card;settingsAnchor=null;panel.hidden=false;
     local.showCard(card);
     for(const el of strip.querySelectorAll('[data-card],[data-live-chip]'))el.setAttribute('aria-expanded',String(el===btn));
     leftBtn.setAttribute('aria-expanded',String(btn===leftBtn));
     syncTheme();layout();
   }
   strip.addEventListener('click',event=>{
     const b=event.target.closest('button');if(!b)return;
     const card=cardFromTarget(b);if(!card)return;
     toggleCard(card,b);
   },{signal:abort.signal});
   leftBtn.addEventListener('click',()=>toggleCard('quota',leftBtn),{signal:abort.signal});
   document.addEventListener('pointerdown',event=>{
     const path=event.composedPath();
     if(!path.includes(host)&&!path.includes(overlay)&&!path.includes(leftHost))close();
   },{signal:abort.signal});
   document.addEventListener('keydown',event=>{if(event.key==='Escape')close();},{signal:abort.signal});
   window.addEventListener('resize',layout,{signal:abort.signal});
   window.addEventListener('scroll',layout,{capture:true,signal:abort.signal});

   return {
     mount,close,compact,options,theme:local.theme,owner:palette.owner,
     mounted:()=>host.isConnected&&palette.mounted(),
     dispose:()=>{abort.abort();themeObserver.disconnect();turnCards.clear();cleanup?.();host.remove();leftHost.remove();overlay.remove();}
   };
 }
 let frame=0,lastActive;
 composer.paletteOwner=()=>[...instances.values()].map(view=>view.owner()).find(Boolean);
 function reconcile(){
   if(!autoExpand&&typeof globalThis.installCodexAutoExpand==='function')syncAutoExpand(readDashboardPrefs());
   if(!globalThis.__ceCreateFilePalette||!globalThis.installCodexTurnCards)return;
   const inputs=composer.editors(),active=editor();
   const primary=inputs.find(composer.main)||inputs[0];
   const live=new Map(inputs.map(input=>[composer.root(input),input]));
   let changed=false;
   for(const [root,instance] of instances){
     if(!root.isConnected){instance.dispose();instances.delete(root);}
     else if(!live.has(root))instance.mount(null,false);
   }
   for(const [root,input] of live){
     if(!instances.has(root))instances.set(root,createPane());
     if(instances.get(root).mount(input,input===primary))changed=true;
   }
   const id=thread(active);
   if(changed||lastActive!==id){lastActive=id;window.dispatchEvent(new Event('ce-active-thread'));}
 }
 globalThis.__ceReconcile=reconcile;
 globalThis.__ceMountState=()=>{
   const visible=composer.editors();
   return {visible:visible.length,mounted:visible.filter(el=>instances.get(composer.root(el))?.mounted()).length};
 };

 const schedule=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;reconcile();});};
 const observer=new MutationObserver(records=>{
   const anchors='[data-codex-composer],[data-composer-navigation-target],[data-composer-trailing-controls],[data-above-composer-conversation-id]';
   if(records.some(r=>r.type==='attributes'||[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches(anchors)||n.querySelector(anchors)))))schedule();
 });
 observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-composer-rows','data-composer-layout','data-app-shell-active-page','data-above-composer-conversation-id','data-app-action-sidebar-thread-selected','data-thread-id','data-conversation-id','data-workspace-root','data-project-root','hidden','inert','aria-hidden']});
 document.addEventListener('focusin',schedule,{signal:abort.signal});
 document.addEventListener('visibilitychange',reconcile,{signal:abort.signal});
 const timer=setInterval(reconcile,1500);
 globalThis.__ceCleanup=()=>{
   clearInterval(timer);observer.disconnect();cancelAnimationFrame(frame);abort.abort();
   autoExpand?.dispose?.();autoExpand=null;
   globalThis.__ceDocumentCleanup?.();
   for(const instance of instances.values())instance.dispose();
   document.getElementById('ce-turn-summary-style')?.remove();
   for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error('Unloaded'));}
   pending.clear();
   delete globalThis.__ceResolve;delete globalThis.__ceMountState;delete globalThis.__ceReconcile;
   delete globalThis.__ceTransport;delete globalThis.__ceCleanup;
 };
})();
