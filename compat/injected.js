(()=>{
 globalThis.__ceCleanup?.();
 const pending=new Map(),abort=new AbortController();let seq=0,activeCard=null;
 const callPrefix=crypto.getRandomValues(new Uint32Array(2)).join('-')+'-';
 const call=(method,args={},timeout=method==='chooseProjectFolder'?600000:10000)=>new Promise((resolve,reject)=>{
   const id=callPrefix+(++seq),timer=setTimeout(()=>{pending.delete(id);reject(new Error('Sidecar unavailable'));},timeout);
   pending.set(id,{resolve,reject,timer});
   try{globalThis.__codexEnhancerCallV1(JSON.stringify({id,method,args}));}
   catch(error){clearTimeout(timer);pending.delete(id);reject(error);}
 });
 globalThis.__ceResolve=(id,data,error)=>{const p=pending.get(id);if(!p)return;clearTimeout(p.timer);pending.delete(id);error?p.reject(new Error(error)):p.resolve(data);};
 const host=document.createElement('div');host.id='codex-enhancer';const shadow=host.attachShadow({mode:'open'}),style=document.createElement('style');style.textContent=globalThis.__ceAssets.css;shadow.append(style);
 const strip=document.createElement('div');strip.className='strip';strip.textContent='Codex · …';shadow.append(strip);
 // Portal avoids clipping by the native composer overflow/transform.
 const overlay=document.createElement('div');overlay.id='codex-enhancer-overlay';overlay.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:2147483001';const portal=overlay.attachShadow({mode:'open'});portal.append(style.cloneNode(true));
 const panel=document.createElement('section');panel.className='inline-popover';panel.hidden=true;panel.style.pointerEvents='auto';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Codex context dashboard');portal.append(panel);document.body.append(overlay);
 const options=globalThis.installCodexStripOptions(strip,overlay,abort.signal,syncTheme);
 const composer=globalThis.codexComposer,{slot,thread}=composer;
 const editor=()=>composer.paletteOwner?.()||composer.editor();
 let lastEditor=null,lastThread;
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
 function mount(){
   syncTheme();
   const input=editor(),id=thread(input);
   const anchor=slot(input);
   if(anchor){
     const {line,before,footer}=anchor;
     if(host.parentNode!==line || (before&&host.nextSibling!==before))line.insertBefore(host,before);
     options.observe(footer);
   }else {host.remove();options.detach();}
   if(input!==lastEditor||id!==lastThread){
     cancelHover();close();lastEditor=input;lastThread=id;
     globalThis.__ceTransport.refreshThread?.();
     window.dispatchEvent(new Event('ce-active-thread'));
   }
   globalThis.__ceFilePaletteMount?.(input);
   layout();
 }
 const close=()=>{pinned=false;panel.hidden=true;activeCard=null;for(const b of strip.querySelectorAll('[data-card]'))b.setAttribute('aria-expanded','false');};
 const compact=()=>{const el=editor();if(!el)throw new Error('输入框尚未找到');if((el.value??el.textContent).trim())throw new Error('请先保留或清空现有草稿，再插入 /compact');el.focus();if(el.tagName==='TEXTAREA'){Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'/compact');el.dispatchEvent(new Event('input',{bubbles:true}));}else document.execCommand('insertText',false,'/compact');return '已填入 /compact，请发送以执行压缩';};
 globalThis.__ceTransport={call,compact,close,layout,options,theme:()=>host.dataset.theme,currentId:(input=editor())=>thread(input)};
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
 globalThis.__ceUpdateStrip=(s,account)=>{
   globalThis.__ceRenderTurns?.(s);if(s?.dataSource==='metadata-only')s=null;
   const lang=localStorage.getItem('ce-locale')||'zh',en=lang==='en',tw=lang==='tw';
   const turns=en?'turns':tw?'輪':'轮',week=en?'Wk':tw?'週':'周';
   const used=s?.window?Math.round(100*s.last.input_tokens/s.window):null;
   const {fiveHour:five,weekly}=globalThis.ceQuotaView.windows(s,account),remaining=w=>Math.round(100-w.used)+'%';
   const amount=s?s.total.total_tokens+(s.agents||[]).reduce((sum,a)=>sum+a.tokens,0):null;
   const rate=s?.groupHitRate??s?.hitRate;
   const values={speed:[s?.speed?.toFixed(1)??'—',''],tokens:[short(amount),rate==null?'':rate.toFixed(1)+'%'],
     quota:[five?'5h '+remaining(five):weekly?week+' '+remaining(weekly):'—',five&&weekly?' · '+week+' '+remaining(weekly):''],
     context:[(used??'—')+'%',s?' · '+s.turns+' '+turns:'']};
   for(const [card,button] of indicators){
     const [main,extra]=values[card];const value=button.querySelector('.chip-value'),tail=button.querySelector('.chip-extra');
     if(value.textContent!==main)value.textContent=main;if(tail.textContent!==extra)tail.textContent=extra;
     const ring=button.querySelector('.usage-ring');
     if(ring)ring.style.setProperty('--fill',(card==='context'?used??0:100-(five?.used??weekly?.used??100))+'%');
     button.setAttribute('aria-expanded',String(!panel.hidden&&activeCard===card));
   }
   options.fit();layout();
 };
 let hoverTimer,leaveTimer,pinned=false;
 const cancelHover=()=>{clearTimeout(hoverTimer);clearTimeout(leaveTimer);};
 function preview(card){if(pinned||!card)return;activeCard=card;panel.hidden=false;globalThis.__ceTransport.showCard(card);layout();}
 strip.addEventListener('pointerover',event=>{const card=event.target.closest('[data-card]')?.dataset.card;cancelHover();if(card&&!pinned){if(panel.hidden)hoverTimer=setTimeout(()=>preview(card),250);else preview(card);}},{signal:abort.signal});
 const leave=()=>{cancelHover();if(!pinned)leaveTimer=setTimeout(close,350);};
 strip.addEventListener('pointerleave',leave,{signal:abort.signal});panel.addEventListener('pointerenter',cancelHover,{signal:abort.signal});panel.addEventListener('pointerleave',leave,{signal:abort.signal});
 strip.addEventListener('focusin',event=>{if(event.target.matches(':focus-visible'))preview(event.target.dataset.card);},{signal:abort.signal});
 abort.signal.addEventListener('abort',cancelHover,{once:true});
 const cleanup=globalThis.__ceInlineBoot(panel,globalThis.__ceTransport);
 strip.addEventListener('click',event=>{const b=event.target.closest('button');if(!b)return;if(!b.dataset.card)return;const card=b.dataset.card;if(pinned&&!panel.hidden&&activeCard===card){close();return;}pinned=true;cancelHover();activeCard=card;panel.hidden=false;globalThis.__ceTransport.showCard(card);for(const el of strip.querySelectorAll('[data-card]'))el.setAttribute('aria-expanded',String(el===b));syncTheme();layout();},{signal:abort.signal});
 document.addEventListener('pointerdown',event=>{if(!event.composedPath().includes(host)&&!event.composedPath().includes(overlay))close();},{signal:abort.signal});document.addEventListener('keydown',event=>{if(event.key==='Escape')close();},{signal:abort.signal});window.addEventListener('resize',layout,{signal:abort.signal});window.addEventListener('scroll',layout,{capture:true,signal:abort.signal});
 let frame=0;
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;mount();});};
 const observer=new MutationObserver(records=>{
   const anchors='[data-codex-composer],[data-composer-navigation-target],[data-composer-trailing-controls],[data-above-composer-conversation-id]';
   if(records.some(r=>r.type==='attributes'||[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches(anchors)||n.querySelector(anchors)))))schedule();
 });
 observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-composer-rows','data-composer-layout','data-app-shell-active-page','data-above-composer-conversation-id','data-app-action-sidebar-thread-selected']});
 mount();const timer=setInterval(mount,1500);
 globalThis.__ceCleanup=()=>{clearInterval(timer);themeObserver.disconnect();observer.disconnect();cancelAnimationFrame(frame);abort.abort();globalThis.__ceDocumentCleanup?.();globalThis.__ceTurnCleanup?.();cleanup?.();host.remove();overlay.remove();for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error('Unloaded'));}pending.clear();delete globalThis.__ceResolve;delete globalThis.__ceUpdateStrip;delete globalThis.__ceCleanup;};
})();
