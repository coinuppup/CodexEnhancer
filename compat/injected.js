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

 function createPane(){
   const abort=new AbortController();
   let activeCard=null,input=null,lastThread;
   const turnCards=globalThis.installCodexTurnCards();
   const host=document.createElement('div');host.dataset.ceStrip='';const shadow=host.attachShadow({mode:'open'}),style=document.createElement('style');style.textContent=globalThis.__ceAssets.css;shadow.append(style);
   const strip=document.createElement('div');strip.className='strip';strip.textContent='Codex · …';shadow.append(strip);
   // Portal avoids clipping by the native composer overflow/transform.
   const overlay=document.createElement('div');overlay.dataset.ceOverlay='';overlay.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:2147483001';const portal=overlay.attachShadow({mode:'open'});portal.append(style.cloneNode(true));
   const panel=document.createElement('section');panel.className='inline-popover';panel.hidden=true;panel.style.pointerEvents='auto';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Codex context dashboard');portal.append(panel);document.body.append(overlay);
   const options=globalThis.installCodexStripOptions(strip,overlay,abort.signal,syncTheme,()=>local.openDashboard('Session'));
   const systemTheme=matchMedia('(prefers-color-scheme: dark)');
   function clientTheme(){
     const root=document.documentElement,setting=root.dataset.theme;
     if(setting==='light'||setting==='dark')return setting;
     const scheme=getComputedStyle(root).colorScheme.replace(/\bonly\b/g,'').trim();
     if(scheme==='light'||scheme==='dark')return scheme;
     if(setting!=='system'&&setting!=='auto'){
       // Older clients may only paint a page background. Translucent layers
       // such as composer shadows cannot identify the underlying canvas.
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
     host.dataset.theme=overlay.dataset.theme=next;
     window.dispatchEvent(new CustomEvent('ce-theme',{detail:next}));
   }
   const themeObserver=new MutationObserver(syncTheme);
   themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','style','class']});
   systemTheme.addEventListener('change',syncTheme,{signal:abort.signal});
   function layout(){if(panel.hidden)return;const anchor=strip.querySelector(`[data-card="${activeCard||'context'}"]`)||strip,rect=anchor.getBoundingClientRect();panel.style.maxHeight=Math.max(160,Math.min(innerHeight-24,rect.top-16))+'px';const width=panel.offsetWidth;panel.style.left=Math.max(12,Math.min(innerWidth-width-12,rect.right-width))+'px';panel.style.bottom=Math.max(12,innerHeight-rect.top+8)+'px';if(rect.top<180){panel.style.bottom='auto';panel.style.top=Math.min(innerHeight-180,rect.bottom+8)+'px';panel.style.maxHeight=Math.max(160,innerHeight-rect.bottom-20)+'px';}else panel.style.top='auto';}
   function mount(next,primary){
     const changed=input!==next;input=next;
     const id=thread(input);
     syncTheme();
     host.id=primary?'codex-enhancer':'';
     overlay.id=primary?'codex-enhancer-overlay':'';
     const anchor=slot(input);
     if(anchor){
       const {line,before,footer}=anchor;
       if(host.parentNode!==line || (before&&host.nextSibling!==before))line.insertBefore(host,before);
       if(footer)options.observe(footer);else options.detach();
     }else {host.remove();options.detach();}
     const sessionChanged=id!==lastThread;
     if(changed||sessionChanged){
       cancelHover();close();lastThread=id;
       turnCards.clear();
       local.refreshThread?.();
     }
     palette.mount(input,primary);
     layout();
     return sessionChanged;
   }
   const close=()=>{pinned=false;panel.hidden=true;activeCard=null;for(const b of strip.querySelectorAll('[data-card]'))b.setAttribute('aria-expanded','false');};
   const compact=()=>{const el=input;if(!el)throw new Error('输入框尚未找到');if((el.value??el.textContent).trim())throw new Error('请先保留或清空现有草稿，再插入 /compact');el.focus();if(el.tagName==='TEXTAREA'){Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'/compact');el.dispatchEvent(new Event('input',{bubbles:true}));}else document.execCommand('insertText',false,'/compact');return '已填入 /compact，请发送以执行压缩';};
   const local={
     call:(...args)=>transport.call(...args),compact,close,layout,options,
     theme:()=>host.dataset.theme,currentId:()=>thread(input),
     openDashboard:view=>transport.openDashboard?.(view,local.currentId)
   };
   const palette=globalThis.__ceCreateFilePalette(local,abort.signal);

   const short=v=>v==null?'—':v>=1e6?(v/1e6).toFixed(1)+'M':v>=1e3?(v/1e3).toFixed(1)+'K':String(v);
   const indicators=new Map();strip.replaceChildren();
   const glyphs={
     speed:'<svg viewBox="0 0 16 10" aria-hidden="true"><path d="M1 5h3l2-4 3 8 2-4h4"/></svg>',
     tokens:'<svg viewBox="0 0 16 16" aria-hidden="true"><ellipse cx="8" cy="4" rx="5" ry="2"/><path d="M3 4v8c0 2 10 2 10 0V4M3 8c0 2 10 2 10 0"/></svg>',
     quota:'<i class="usage-ring" aria-hidden="true"></i>',context:'<i class="usage-ring" aria-hidden="true"></i>'
   };
   for(const [card,glyph] of Object.entries(glyphs)){
     const button=document.createElement('button');button.type='button';button.dataset.card=card;
     button.innerHTML=glyph+'<span class="chip-value"></span><span class="chip-extra"></span>';
     strip.append(button);indicators.set(card,button);
   }
   local.updateStrip=(s,account)=>{
     turnCards.render(input,s);if(s?.dataSource==='metadata-only')s=null;
     const lang=localStorage.getItem('ce-locale')||'zh',en=lang==='en',tw=lang==='tw';
     const turns=en?'turns':tw?'輪':'轮',week=en?'Wk':tw?'週':'周';
     const used=s?.window?Math.round(100*s.last.input_tokens/s.window):null;
     const {fiveHour:five,weekly}=globalThis.ceQuotaView.windows(s,account),remaining=w=>Math.round(100-w.used)+'%';
     const amount=s?.total.total_tokens??null;
     const rate=s?.hitRate;
     const values={speed:[s?.speed?.toFixed(1)??'—',''],tokens:[short(amount),rate==null?'':rate.toFixed(1)+'%'],
       quota:[five?'5h '+remaining(five):weekly?week+' '+remaining(weekly):'—',five&&weekly?' · '+week+' '+remaining(weekly):''],
       context:[(used??'—')+'%',s?' · '+s.turns+' '+turns:'']};
     for(const [card,button] of indicators){
       const [main,extra]=values[card];const value=button.querySelector('.chip-value'),tail=button.querySelector('.chip-extra');
       if(card==='tokens')button.title=en?'Current thread total · session average cache hit':tw?'目前對話累計 · 對話平均快取命中率':'当前对话累计 · 会话平均缓存命中率';
       if(value.textContent!==main)value.textContent=main;if(tail.textContent!==extra)tail.textContent=extra;
       const ring=button.querySelector('.usage-ring');
       if(ring)ring.style.setProperty('--fill',(card==='context'?used??0:100-(five?.used??weekly?.used??100))+'%');
       button.setAttribute('aria-expanded',String(!panel.hidden&&activeCard===card));
     }
     options.fit();layout();
   };
   let hoverTimer,leaveTimer,pinned=false;
   const cancelHover=()=>{clearTimeout(hoverTimer);clearTimeout(leaveTimer);};
   function preview(card){if(pinned||!card)return;activeCard=card;panel.hidden=false;local.showCard(card);layout();}
   strip.addEventListener('pointerover',event=>{const card=event.target.closest('[data-card]')?.dataset.card;cancelHover();if(card&&!pinned){if(panel.hidden)hoverTimer=setTimeout(()=>preview(card),250);else preview(card);}},{signal:abort.signal});
   const leave=()=>{cancelHover();if(!pinned)leaveTimer=setTimeout(close,350);};
   strip.addEventListener('pointerleave',leave,{signal:abort.signal});panel.addEventListener('pointerenter',cancelHover,{signal:abort.signal});panel.addEventListener('pointerleave',leave,{signal:abort.signal});
   strip.addEventListener('focusin',event=>{if(event.target.matches(':focus-visible'))preview(event.target.dataset.card);},{signal:abort.signal});
   abort.signal.addEventListener('abort',cancelHover,{once:true});
   const cleanup=globalThis.__ceInlineBoot(panel,local);
   strip.addEventListener('click',event=>{const b=event.target.closest('button');if(!b)return;if(!b.dataset.card)return;const card=b.dataset.card;if(pinned&&!panel.hidden&&activeCard===card){close();return;}pinned=true;cancelHover();activeCard=card;panel.hidden=false;local.showCard(card);for(const el of strip.querySelectorAll('[data-card]'))el.setAttribute('aria-expanded',String(el===b));syncTheme();layout();},{signal:abort.signal});
   document.addEventListener('pointerdown',event=>{if(!event.composedPath().includes(host)&&!event.composedPath().includes(overlay))close();},{signal:abort.signal});document.addEventListener('keydown',event=>{if(event.key==='Escape')close();},{signal:abort.signal});window.addEventListener('resize',layout,{signal:abort.signal});window.addEventListener('scroll',layout,{capture:true,signal:abort.signal});
   return {
     mount,close,compact,options,theme:local.theme,owner:palette.owner,
     mounted:()=>host.isConnected&&palette.mounted(),
     dispose:()=>{abort.abort();themeObserver.disconnect();turnCards.clear();cleanup?.();host.remove();overlay.remove();}
   };
 }
 let frame=0,lastActive;
 composer.paletteOwner=()=>[...instances.values()].map(view=>view.owner()).find(Boolean);
 function reconcile(){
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
 const timer=setInterval(reconcile,1500);
 globalThis.__ceCleanup=()=>{
   clearInterval(timer);observer.disconnect();cancelAnimationFrame(frame);abort.abort();
   globalThis.__ceDocumentCleanup?.();
   for(const instance of instances.values())instance.dispose();
   for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error('Unloaded'));}
   pending.clear();
   delete globalThis.__ceResolve;delete globalThis.__ceMountState;delete globalThis.__ceReconcile;
   delete globalThis.__ceTransport;delete globalThis.__ceCleanup;
 };
})();
