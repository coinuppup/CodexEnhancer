import {projectFiles} from '../compat/project-files.mjs';
import {mkdir} from 'node:fs/promises';
import {verifyFilePalette} from './file-palette.fixture.mjs';
import {verifyComposerDrag} from './composer-drag.fixture.mjs';
import {pdfFixture} from './pdf-fixture.mjs';
import {execFileSync} from 'node:child_process';
import test from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtemp,rm,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import http from 'node:http';import {Connection,startRuntime} from '../compat/runtime-ui.mjs';import {createServer} from '../sidecars/panel/server.mjs';import {initial,publicSession} from '../sidecars/panel/parser.mjs';
const chrome=process.env.CE_BROWSER;
test('real browser: panel views, mobile, CDP binding, reinjection and cleanup',{skip:!chrome,timeout:90000},async()=>{
 const profile=await mkdtemp(join(tmpdir(),'ce-browser-'));const id='01234567-1234-1234-1234-123456789012';const s={...publicSession(initial(id)),title:'Fixture session',composition:[]};s.window=258400;s.last.input_tokens=59400;s.turns=12;s.steps=2241;s.compactions=5;s.hitRate=97.8;s.model='gpt-6.1-sol';s.requests=880;s.composition=[{name:'User',percent:59.9,tokens:35580},{name:'Tool results',percent:15.8,tokens:9385},{name:'Tool schemas',percent:10.4,tokens:6178},{name:'Rules',percent:5.7,tokens:3386},{name:'Thinking',percent:4.2,tokens:2495},{name:'Answer',percent:4,tokens:2376}];s.trend=[{input:40000,delta:40000},{input:50000,delta:10000},{input:60000,delta:10000},{input:20000,delta:-40000},{input:25000,delta:5000}];s.completedTurns=[{id:'turn-1',answerIds:['answer-1'],usage:{input_tokens:100,output_tokens:20,total_tokens:120},requests:1,steps:3,compactions:0,seconds:10,speed:2,hitRate:50,model:'fixture',contextInput:100,contextWindow:1000}];s.quota={fiveHour:{used:25,reset:Math.floor(Date.now()/1000)+3600}};const store={snapshot:()=>({sessions:[{...s,id:'guardian',title:'Guardian review',model:'codex-auto-review'},s],days:{},models:{},usage:{scope:'local',today:'2026-12-02',firstDate:'2026-12-02',timeZone:'Asia/Shanghai',days:[{date:'2026-12-02',models:{fixture:{total:100,uncached:40,cacheRead:40,cacheWrite:0,output:20,requests:1}}}],models:['fixture'],requests:1,totalTokens:100,monthTokens:100,weekTokens:100,todayTokens:100},updated:'fixture'}),detail:x=>x===id?s:null};const server=createServer(store);await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
 s.total={input_tokens:1000,cached_input_tokens:600,cache_write_input_tokens:100,output_tokens:200,reasoning_output_tokens:20,total_tokens:1200};
 s.hitRate=60;s.lastHitRate=25;s.groupHitRate=99;
 s.agents=[{id:'child',title:'Child',tokens:500,input:500,cached:500,write:0,output:0}];
 const fixture=http.createServer((req,res)=>res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"}).end(`<html><body style="margin:0;background:#f8f8f8;color:#202124;font:14px system-ui"><div id="app">Native host content</div><div data-includes-composer="true"><article data-turn-id="turn-1"><div data-message-id="answer-1">Answer</div></article><form style="position:fixed;bottom:20px;left:80px;right:80px;border:1px solid #ddd;border-radius:20px;padding:16px;background:#fafafa"><textarea aria-label="Composer" style="display:block;width:100%;height:65px;border:0;background:transparent"></textarea><div role="toolbar" style="display:flex;align-items:center"><span>＋　Codex　⌄</span></div></form></div></body></html>`));await new Promise(r=>fixture.listen(0,'127.0.0.1',r));
 const child=spawn(chrome,['--headless=new','--no-first-run','--no-default-browser-check','--remote-debugging-port=19331','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});let c,ws,stop;const quotaOptions=[],openedThreads=[];let liveReads=0,liveItems=[];
 try{
 let pages;for(let i=0;i<60;i++){try{pages=await(await fetch('http://127.0.0.1:19331/json/list')).json();break;}catch{await new Promise(r=>setTimeout(r,200));}}assert.ok(pages?.length);
 ws=new WebSocket(pages[0].webSocketDebuggerUrl);await new Promise(r=>ws.addEventListener('open',r,{once:true}));const errors=[];c=new Connection(ws,e=>{if(e.method==='Runtime.exceptionThrown')errors.push(e.params.exceptionDetails.exception?.description||e.params.exceptionDetails.text);});await c.call('Runtime.enable');await c.call('Page.enable');
 const evaluate=async expression=>{
   const {result,exceptionDetails}=await c.call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
   if(exceptionDetails)throw Error(exceptionDetails.exception?.description||exceptionDetails.text);
   return result?.value;
 };
 await c.call('Page.navigate',{url:`http://127.0.0.1:${port}`});await new Promise(r=>setTimeout(r,700));assert.equal(await evaluate("document.querySelectorAll('.card').length"),4);
 assert.equal(await evaluate('document.querySelector("select[aria-label=Session]").value'),id);
 assert.ok(await evaluate('document.querySelector(".connection-state").textContent.includes("尚未连接")'));
 assert.equal(await evaluate('!!document.querySelector("[data-action=reader]")'),false);
 const encoded=pdfFixture().toString('base64');await evaluate(`(()=>{const transfer=new DataTransfer();transfer.items.add(new File([Uint8Array.from(atob(${JSON.stringify(encoded)}),x=>x.charCodeAt(0))],'dropped.pdf',{type:'application/pdf'}));window.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));})()`);
 await until('document.querySelector(".reader-dialog iframe")?.contentWindow.__ceReaderState?.().textReady');
 assert.equal(await evaluate('document.querySelector(".reader-dialog iframe").contentWindow.__ceReaderState().pages'),2);
 if(process.env.CE_INLINE_READER_SCREENSHOT){const screenshot=await c.call('Page.captureScreenshot',{format:'png'});await writeFile(process.env.CE_INLINE_READER_SCREENSHOT,Buffer.from(screenshot.data,'base64'));}
 await evaluate('document.querySelector(".reader-dialog-bar button").click()');

 for(const view of ['Insights','Daily/Weekly','By model','Session']){await evaluate(`document.querySelector('[data-action="view:${view}"]').click()`);if(['Daily/Weekly','By model'].includes(view)){
   const shell='document.querySelector("#usage-embed > div").shadowRoot';
   assert.ok(await evaluate(shell+'.getElementById("title").textContent'));
   if(view==='By model')assert.match(await evaluate(shell+'.getElementById("table-body").textContent'),/fixture.*50\.0%/i);
 }else assert.ok(await evaluate('document.querySelectorAll(".card").length'));}
 await c.call('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true});assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
 await c.call('Emulation.setDeviceMetricsOverride',{width:1280,height:1000,deviceScaleFactor:1,mobile:false});
 const shot=await c.call('Page.captureScreenshot',{format:'png'});await writeFile(join(profile,'dashboard.png'),Buffer.from(shot.data,'base64'));if(process.env.CE_SCREENSHOT)await writeFile(process.env.CE_SCREENSHOT,Buffer.from(shot.data,'base64'));
 const projectA=join(profile,'First project'),projectB=join(profile,'Other project');
 await Promise.all([mkdir(projectA),mkdir(projectB)]);await mkdir(join(projectB,'docs'));await writeFile(join(projectB,'docs','跨项目.md'),'example');
 await mkdir(join(projectB,'experiments'));await writeFile(join(projectB,'experiments','results.csv'),'sample,value\nA,42');await writeFile(join(projectB,'README.md'),'example');
 await c.call('Page.navigate',{url:`http://127.0.0.1:${fixture.address().port}/${id}`});await new Promise(r=>setTimeout(r,200));stop=await startRuntime(store,{files:projectFiles({home:profile,roots:[projectA,projectB]}),loadQuota:async options=>(quotaOptions.push(options),{groups:[{name:'Codex',windows:{...s.quota,weekly:{used:25,minutes:10080,reset:Math.floor(Date.now()/1000)+345600}}}],at:Date.now(),resetCards:{count:2,details:null},dailyWorkHours:6}),liveSessions:async()=>{liveReads++;return {runningCount:liveItems.length,sessions:liveItems};},openThread:async id=>openedThreads.push(id),preferenceFile:join(profile,'prefs.json'),port:19331,hostOrigin:'http://127.0.0.1:'+fixture.address().port,panelPort:port,grantDocument:server.grantDocument});await new Promise(r=>setTimeout(r,700));assert.equal(await evaluate('document.querySelectorAll("#codex-enhancer").length'),1);assert.equal(await evaluate('document.querySelector("#codex-enhancer").shadowRoot.querySelectorAll("[data-card]").length'),4);
 const quotaChip='document.querySelector("#codex-enhancer")?.shadowRoot.querySelector("[data-card=quota]")';
 await until(quotaChip+'?.textContent.includes("75%")');
 await evaluate(`(()=>{const heading=document.createElement('header');heading.style.cssText='display:flex;width:180px;height:40px';document.body.prepend(heading);
   __ceTransport.options.update({barPlacement:'topbar'});
 })()`);
 await until('document.querySelector("header>#codex-enhancer")');
 assert.equal(await evaluate(`(()=>{const host=document.querySelector('header>#codex-enhancer'),strip=host.shadowRoot.querySelector('.strip');
   return strip.dataset.density!=='full'&&host.getBoundingClientRect().right<=host.parentElement.getBoundingClientRect().right+1;})()`),true);
 await evaluate("document.querySelector('header').style.width='600px'");
 await until('document.querySelector("#codex-enhancer").shadowRoot.querySelector(".strip").dataset.density==="full"');
 await evaluate("__ceTransport.options.update({barPlacement:'inline'});document.querySelector('header').remove()");
 await evaluate('globalThis.__ceBrokenTransport=globalThis.__ceTransport;globalThis.__ceResolve=()=>{}');
 await until('globalThis.__ceTransport && globalThis.__ceTransport!==globalThis.__ceBrokenTransport');
 await until(quotaChip+'?.textContent.includes("75%")');
 await verifyComposerDrag(c,evaluate,id,projectB);
 await verifyFilePalette(c,evaluate);
 // Both panes may render the same turn IDs, but each owns its metrics and response.
 const sideId='aaaabbbb-2222-4333-8444-555555555555';
 const savedDetail=store.detail;
 const sideSession={...s,id:sideId,window:120000,last:{...s.last,input_tokens:72000},
   completedTurns:s.completedTurns.map(turn=>({...turn,model:'side-model'})),cwd:projectB};
 store.detail=sessionId=>sessionId===sideId?sideSession:savedDetail(sessionId);
 try{
   await evaluate(`(()=>{
     const main=document.querySelector('form');main.dataset.appShellFocusArea='main';
     main.querySelector('textarea').dataset.codexComposer='';
     const side=document.createElement('div');side.id='parallel-conversation';side.dataset.includesComposer='true';
     side.dataset.appShellFocusArea='side';side.dataset.conversationId=${JSON.stringify(sideId)};
     side.style.cssText='position:fixed;right:20px;top:90px;width:360px;background:white';
     side.innerHTML='<article data-turn-id="turn-1"><div data-message-id="answer-1">Side reply</div></article><form><textarea data-codex-composer></textarea><div role="toolbar">Side toolbar</div></form>';
     document.body.append(side);globalThis.__ceReconcile();
   })()`);
   const sideStrip='document.querySelector("#parallel-conversation [data-ce-strip]")';
   await until(sideStrip+'?.shadowRoot.querySelector("[data-card=context]")?.textContent.includes("60%")');
   await until('document.querySelector("#parallel-conversation .ce-turn-summary")?.textContent.includes("side-model")');
   assert.equal(await evaluate('document.querySelector("#codex-enhancer").shadowRoot.querySelector("[data-card=context]").textContent.includes("23%")'),true);
   assert.equal(await evaluate('document.querySelector(".ce-turn-summary").textContent.includes("side-model")'),false);
   await evaluate('document.querySelector("#parallel-conversation [data-ce-project-files]").click()');
   await until('Array.from(document.querySelectorAll("[data-ce-file-palette]")).some(host=>!host.hidden&&host.shadowRoot.querySelector("nav span").title==='+JSON.stringify(projectB)+')');
   await evaluate('document.querySelector("#parallel-conversation textarea").focus()');
   assert.deepEqual(await evaluate('__ceMountState()'),{visible:2,mounted:2});
   await evaluate(sideStrip+'.shadowRoot.querySelector("[data-card=quota]").click()');
   assert.equal(await evaluate(`(()=>{const pane=document.querySelector('#parallel-conversation').getBoundingClientRect();
     const card=document.querySelector('[data-ce-overlay]:not(#codex-enhancer-overlay)').shadowRoot.querySelector('.inline-popover').getBoundingClientRect();
     return card.width===336&&card.left>=pane.left+11&&card.right<=pane.right-11;
   })()`),true);
   await evaluate("document.querySelector('#parallel-conversation').hidden=true;document.querySelector('form').hidden=true;__ceReconcile()");
   await until('__ceMountState().visible===0');
   const beforePark=liveReads;
   await new Promise(r=>setTimeout(r,8500));
   assert.equal(liveReads,beforePark);
   await evaluate("document.querySelector('form').hidden=false;document.querySelector('#parallel-conversation').hidden=false;__ceReconcile()");
   await until('__ceMountState().mounted===2');
   assert.equal(liveReads,beforePark+1);
 }finally{
   store.detail=savedDetail;
   await evaluate(`(()=>{document.querySelector('#parallel-conversation')?.remove();
     const form=document.querySelector('form');delete form.dataset.appShellFocusArea;delete form.querySelector('textarea').dataset.codexComposer;
     globalThis.__ceReconcile();})()`);
 }

 // Keep the actual file popover open while the client and OS settings disagree.
 const palette="document.querySelector('#ce-project-files')";
 const expectPalette=async mode=>{
   await until(palette+'.dataset.theme==='+JSON.stringify(mode));
   const colors=await evaluate(`(()=>{const host=${palette},style=getComputedStyle(host.shadowRoot.querySelector('section'));return [host.hidden,style.colorScheme,style.backgroundColor,document.querySelector('#codex-enhancer-overlay').dataset.theme];})()`);
   assert.deepEqual(colors,[false,mode,mode==='light'?'rgb(250, 250, 250)':'rgb(37, 38, 41)',mode]);
 };
 const system=mode=>c.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:mode}]});
 await system('dark');
 await evaluate("document.documentElement.dataset.theme='light';document.querySelector('form').style.background='#222';document.querySelector('[data-ce-project-files]').click()");
 await expectPalette('light');
 await evaluate("document.documentElement.dataset.theme='dark'");
 await expectPalette('dark');
 await evaluate("document.documentElement.dataset.theme='system'");
 await system('light');await expectPalette('light');
 await system('dark');await expectPalette('dark');
 // Exercise the same manual override control as the context card settings.
 await evaluate("window.themeControls=document.createElement('div');__ceTransport.options.controls(themeControls);");
 const preference=mode=>evaluate(`(()=>{const select=themeControls.querySelector('select');select.value=${JSON.stringify(mode)};select.dispatchEvent(new Event('change'));})()`);
 await preference('light');await expectPalette('light');
 await evaluate("document.documentElement.dataset.theme='light'");
 await preference('dark');await expectPalette('dark');
 await preference('auto');await expectPalette('light');
 await until(palette+".shadowRoot.querySelector('.project-picker').disabled===false");
 await evaluate(`(()=>{const s=${palette}.shadowRoot;s.querySelector('.project-picker').click();[...s.querySelectorAll('.project-option>button:first-child')].find(b=>b.dataset.root===${JSON.stringify(projectB)}).click();})()`);
 await until(palette+".shadowRoot.querySelectorAll('[data-dir]').length===2");
 await evaluate(`[...${palette}.shadowRoot.querySelectorAll('[data-dir]')].forEach(b=>b.click())`);
 await until(palette+".shadowRoot.querySelectorAll('.children [data-file]').length===2");
 assert.equal(await evaluate(palette+".shadowRoot.querySelectorAll('.items>[hidden]').length"),0);
 if(process.env.CE_FILE_PALETTE_SCREENSHOT_DIR){
   const dir=process.env.CE_FILE_PALETTE_SCREENSHOT_DIR;await mkdir(dir,{recursive:true});
   for(const mode of ['light','dark']){
     await preference(mode);await expectPalette(mode);
     const clip=await evaluate(`(()=>{const r=${palette}.getBoundingClientRect();return {x:Math.max(0,r.left-12),y:Math.max(0,r.top-12),width:r.width+24,height:r.height+24,scale:1};})()`);
     const shot=await c.call('Page.captureScreenshot',{format:'png',clip});await writeFile(join(dir,'file-tree-'+mode+'.png'),Buffer.from(shot.data,'base64'));
   }
   await evaluate(palette+".shadowRoot.querySelector('.project-picker').click()");
   const shot=await c.call('Page.captureScreenshot',{format:'png'});await writeFile(join(dir,'project-menu.png'),Buffer.from(shot.data,'base64'));
   await preference('auto');
 }
 await evaluate(palette+".shadowRoot.querySelector('.close').click();delete window.themeControls;delete document.documentElement.dataset.theme;document.querySelector('form').style.background='#fafafa'");
 await c.call('Emulation.setEmulatedMedia',{features:[]});
 await evaluate('document.querySelector("#codex-enhancer").shadowRoot.querySelector("[data-card=context]").click();document.querySelector("#codex-enhancer-overlay").shadowRoot.querySelector("[data-action=dashboard]").click()');
 const drawer='document.querySelector("#codex-enhancer-dashboard")?.shadowRoot';
 await until(drawer+'?.querySelector(".session-picker select")?.value==='+JSON.stringify(id));
 assert.equal(await evaluate(drawer+'.querySelectorAll("iframe").length'),0);
 await evaluate(drawer+'.querySelector(\'[data-action="view:By model"]\').click()');
 await until(drawer+'?.querySelector("#usage-embed > div")?.shadowRoot?.getElementById("table-body")?.textContent.includes("50.0%")');
 await evaluate(drawer+'.querySelector("[data-action=close]").click()');
 const pop='document.getElementById("codex-enhancer-overlay").shadowRoot';
 const toolbar='document.getElementById("codex-enhancer").shadowRoot';
 const density=toolbar+'.querySelector(".strip").dataset.density';
 const toggle=toolbar+'.querySelector("[data-toggle]")';
 const seen=toolbar+'.querySelectorAll("[data-card]")';
 assert.equal(await evaluate(density),'full');
 await evaluate(toggle+'.click()');assert.equal(await evaluate(density),'icons');
 assert.equal(await evaluate('Array.from('+seen+').filter(b=>b.offsetWidth>0).length'),4);
 assert.equal(await evaluate('Array.from('+seen+').filter(b=>b.querySelector(".chip-value").offsetWidth).length'),0);
 await evaluate(toggle+'.click()');assert.equal(await evaluate(density),'full');
 // Resizing a conversation pane does not resize the desktop window.
 await evaluate("document.querySelector('form').style.width='270px'");
 await until(density+"==='icons'");
 assert.equal(await evaluate("document.querySelector('form').scrollWidth<=document.querySelector('form').clientWidth+1"),true);
 await evaluate("document.querySelector('form').style.width='125px'");
 await until(density+"==='single'");
 assert.equal(await evaluate('Array.from('+seen+').filter(b=>b.offsetWidth>0).length'),1);
 await evaluate("document.querySelector('form').style.width='50px'");
 await until("!!document.querySelector('[data-ce-dashboard-shortcut]')");
 assert.equal(await evaluate("document.querySelector('[data-ce-dashboard-shortcut]').nextElementSibling.getAttribute('role')"),'toolbar');
 await evaluate("document.querySelector('[data-ce-dashboard-shortcut]').click()");
 await until(drawer+'?.querySelector(".session-picker select")');
 await evaluate(drawer+'.querySelector("[data-action=close]").click()');
 await evaluate("document.querySelector('form').style.width=''");
 await until(density+"==='full'");
 for(const card of ['context','speed','tokens','quota']){
   await evaluate(toolbar+'.querySelector("[data-card='+card+']").click()');
   assert.equal(await evaluate(pop+'.querySelectorAll("[data-action=settings]").length'),card==='context'?1:0);
   assert.equal(await evaluate(pop+'.querySelectorAll("[data-action^=locale]").length'),card==='context'?3:0);
   if(card==='context')await evaluate(pop+'.querySelector(\'[data-action="locale:en"]\').click()');
   if(card==='tokens'){
     assert.equal(await evaluate(pop+'.querySelector("#cache-coverage").textContent'),'1,200');
     assert.match(await evaluate(pop+'.querySelector(".rate-pill").textContent'),/60\.0%/);
     assert.match(await evaluate(pop+'.textContent'),/Latest request cache hit25\.0%/);
     assert.equal(await evaluate(pop+'.querySelectorAll(".cache-meter i").length'),4);
     assert.ok(Math.abs(await evaluate('[...'+pop+'.querySelectorAll(".cache-meter i")].reduce((n,e)=>n+parseFloat(e.style.width),0)')-100)<1e-3);
     assert.ok(await evaluate(pop+'.querySelector("#cache-seg-write").getBoundingClientRect().width>0'));
     assert.match(await evaluate(toolbar+'.querySelector("[data-card=tokens]").textContent'),/1\.2K60\.0%/);
   }
   if(card==='quota'){
     const before=quotaOptions.length;
     await evaluate(pop+'.querySelector("[data-action=quota]").click()');
     await until(pop+'.querySelector("[data-action=quota]").disabled===false');
     assert.equal(quotaOptions.length,before+1);
     assert.deepEqual(quotaOptions.at(-1),{force:true});
   }
 }
 assert.match(await evaluate('document.querySelector(".ce-turn-summary").textContent'),/Input .*Output .*Cache /);
 assert.equal(await evaluate('document.querySelector(".ce-turn-summary button,.ce-turn-summary details")'),null);
 await evaluate(toolbar+'.querySelector("[data-card=context]").click();'+pop+'.querySelector(\'[data-action="locale:zh"]\').click();'+pop+'.querySelector("[data-action=dashboard]").click()');
 await until(drawer+'?.querySelector(".panel-view-tab")?.textContent.includes("每日")');
 await evaluate(drawer+'.querySelector("[data-action=close]").click()');
 assert.equal(await evaluate('document.querySelectorAll(".ce-turn-summary").length'),1);assert.equal(await evaluate('!!document.querySelector("#codex-enhancer").shadowRoot.querySelector(".strip [data-reader]")'),false); assert.equal(await evaluate('document.getElementById("app").textContent'),'Native host content');
 await evaluate('document.querySelector("#codex-enhancer").shadowRoot.querySelector("[data-card=quota]").click()');
 await until(pop+'.textContent.includes("2 张可用")');
 assert.match(await evaluate(pop+'.textContent'),/按日均.*6/);
 const countdown=await evaluate('document.querySelector("#codex-enhancer-overlay").shadowRoot.querySelector("[data-reset]").textContent');await until(`document.querySelector("#codex-enhancer-overlay").shadowRoot.querySelector("[data-reset]").textContent!==${JSON.stringify(countdown)}`);
 await evaluate(pop+'.querySelector("[data-quota-bar-mode=used]").click();'+pop+'.querySelector("[data-quota-reset-mode=exact]").click()');
 const quotaLayout=`(()=>{const panel=${pop}.querySelector('section'),row=panel.querySelector('.quota-controls-row');return {width:panel.offsetWidth,overflow:row.scrollWidth>row.clientWidth,rows:new Set([...row.querySelectorAll('.segmented-options')].map(el=>el.getBoundingClientRect().top)).size};})()`;
 assert.deepEqual(await evaluate(quotaLayout),{width:420,overflow:false,rows:1});
 await c.call('Emulation.setDeviceMetricsOverride',{width:320,height:800,deviceScaleFactor:1,mobile:false});
 assert.deepEqual(await evaluate(quotaLayout),{width:296,overflow:false,rows:2});
 await c.call('Emulation.setDeviceMetricsOverride',{width:1280,height:1000,deviceScaleFactor:1,mobile:false});
 await evaluate('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}));'+quotaChip+'.dispatchEvent(new PointerEvent("pointerover",{bubbles:true}))');
 await until(pop+'.querySelector(".inline-popover[data-card=quota]:not([hidden])")');
 await evaluate(pop+'.querySelector("[data-open-settings=quotaDisplay]").click();'+pop+'.querySelector(".inline-popover").dispatchEvent(new PointerEvent("pointerleave"))');
 await new Promise(resolve=>setTimeout(resolve,400));
 assert.equal(await evaluate(pop+'.querySelector(".inline-popover:not([hidden]) .inline-settings")!==null'),true);
 await evaluate('document.querySelector("#codex-enhancer").shadowRoot.querySelector("[data-card=context]").click();document.querySelector("#codex-enhancer-overlay").shadowRoot.querySelector("[data-action=drawer]").click()');
 await new Promise(r=>setTimeout(r,5100));assert.equal(await evaluate('!!document.querySelector("#codex-enhancer-overlay").shadowRoot.querySelector("#drawer")'),true);
 await evaluate('document.querySelector("#codex-enhancer-overlay").shadowRoot.querySelector("[data-action=drawer]").click()');
 assert.equal(await evaluate('document.querySelector("#codex-enhancer").parentElement.getAttribute("role")'),'toolbar');
 assert.equal(await evaluate('document.querySelector("#codex-enhancer-overlay").dataset.theme'),'light');
 const bounds=await evaluate('(()=>{const r=document.querySelector("#codex-enhancer-overlay").shadowRoot.querySelector("section").getBoundingClientRect();const a=document.querySelector("#codex-enhancer").getBoundingClientRect();return {left:r.left,right:r.right,bottom:r.bottom,anchor:a.top,width:r.width}})()');
 assert.ok(bounds.width<=412&&bounds.left>=0&&bounds.right<=1280&&bounds.bottom<=bounds.anchor);
 if(process.env.CE_INLINE_SCREENSHOT){const screenshot=await c.call('Page.captureScreenshot',{format:'png'});await writeFile(process.env.CE_INLINE_SCREENSHOT,Buffer.from(screenshot.data,'base64'));}
 await evaluate('document.body.style.background="#17191d";document.querySelector("form").style.background="#232529"');await until('document.querySelector("#codex-enhancer-overlay").dataset.theme==="dark"');
 const surfaces=`(()=>{const panel=getComputedStyle(${pop}.querySelector('section'));return [panel.backgroundColor,panel.opacity,getComputedStyle(${toolbar}.querySelector('.strip')).backgroundColor];})()`;
 assert.deepEqual(await evaluate(surfaces),['rgb(21, 21, 21)','1','rgba(0, 0, 0, 0)']);
 await c.call('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:false});await new Promise(resolve=>setTimeout(resolve,150));assert.equal(await evaluate('(()=>{const r=document.querySelector("#codex-enhancer-overlay").shadowRoot.querySelector("section").getBoundingClientRect();return r.left>=0&&r.right<=375&&r.top>=0&&r.bottom<=812})()'),true);
 await c.call('Emulation.setDeviceMetricsOverride',{width:1280,height:1000,deviceScaleFactor:1,mobile:false});
 await evaluate('document.body.style.background="#f8f8f8";document.querySelector("form").style.background="#fafafa"');await until('document.querySelector("#codex-enhancer-overlay").dataset.theme==="light"');
 assert.deepEqual(await evaluate(surfaces),['rgb(255, 255, 255)','1','rgba(0, 0, 0, 0)']);
 await evaluate(`document.documentElement.style.setProperty('--color-token-bg-primary','rgba(12, 34, 56, 0.5)');
   document.documentElement.style.setProperty('--color-text-accent','#987654');`);
 assert.match(await evaluate(`getComputedStyle(${pop}.querySelector('section')).backgroundImage`),/rgba\(12, 34, 56, 0\.5\)/);
 assert.equal(await evaluate(`getComputedStyle(${pop}.querySelector('section')).backgroundColor`),'rgb(255, 255, 255)');
 assert.equal(await evaluate(`getComputedStyle(${pop}.querySelector('section')).getPropertyValue('--pulse-accent').trim()`),'#987654');
 const cacheColor=`getComputedStyle(${toolbar}.querySelector('[data-card=tokens] .chip-extra')).color`;
 assert.equal(await evaluate(cacheColor),'rgb(152, 118, 84)');
 await evaluate(`__ceTransport.options.update({barColors:{cacheHit:'#416387'}})`);
 assert.equal(await evaluate(cacheColor),'rgb(65, 99, 135)');
 await evaluate(`__ceTransport.options.update({barColors:{}})`);
 assert.equal(await evaluate(cacheColor),'rgb(152, 118, 84)');
 await evaluate('document.querySelector("#codex-enhancer-overlay").shadowRoot.querySelector("[data-action=bars]").click()');assert.ok(await evaluate('document.querySelector("#codex-enhancer-overlay").shadowRoot.querySelector(".composition-list")'));
 await evaluate('document.querySelector("#codex-enhancer-overlay").shadowRoot.querySelector("[data-action=Delta]").click()');
 await evaluate('document.querySelector("#codex-enhancer").shadowRoot.querySelector("[data-card=speed]").click()');assert.ok((await evaluate('document.querySelector("#codex-enhancer-overlay").shadowRoot.textContent')).includes('tok/s'));
 await evaluate(pop+'.querySelector("[data-open-settings=speedStyle]").click()');
 await until(pop+'.querySelector(".inline-settings select")');
 await evaluate(`(()=>{window.ceFocusedSelect=${pop}.querySelector('.inline-settings select');ceFocusedSelect.focus();})()`);
 await new Promise(resolve=>setTimeout(resolve,4300));
 assert.equal(await evaluate(pop+'.activeElement===window.ceFocusedSelect && window.ceFocusedSelect.isConnected'),true);
 await evaluate("delete window.ceFocusedSelect;document.documentElement.style.removeProperty('--color-token-bg-primary');document.documentElement.style.removeProperty('--color-text-accent')");
 await evaluate('document.body.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}))');assert.equal(await evaluate('document.querySelector("#codex-enhancer-overlay").shadowRoot.querySelector("section").hidden'),true);
 // A retained desktop chat has a static URL and several mounted editors.
 await evaluate(`history.replaceState({},'', '/index.html');
   const form=document.querySelector('form');
   form.setAttribute('data-includes-composer','true');
   form.querySelector('textarea').setAttribute('data-codex-composer','true');
   const hidden=document.createElement('div');hidden.hidden=true;
   hidden.innerHTML='<textarea data-codex-composer></textarea>';document.body.prepend(hidden);
   const marker=document.createElement('div');marker.hidden=true;marker.dataset.aboveComposerConversationId=${JSON.stringify(id)};form.prepend(marker);
   const footer=form.querySelector('[role="toolbar"]');footer.setAttribute('data-composer-footer-responsive','');
   form.setAttribute('data-codex-composer-root','');footer.innerHTML='<div data-composer-trailing-controls style="width:100%"><div style="display:flex"><span style="display:block"><button data-composer-navigation-target="reasoning">Model</button></span></div></div>';`);
 await until('document.querySelector("#codex-enhancer")?.nextElementSibling?.querySelector("[data-composer-navigation-target=reasoning]")');
 const aligned=await evaluate(`(()=>{const r=document.querySelector('#codex-enhancer').getBoundingClientRect(),m=document.querySelector('[data-composer-navigation-target="reasoning"]').getBoundingClientRect();return {gap:m.left-r.right,onSameRow:r.top<m.bottom&&m.top<r.bottom};})()`);
 assert.ok(aligned.onSameRow&&aligned.gap>=-1&&aligned.gap<=12);
 await evaluate(`(()=>{const line=document.querySelector('#codex-enhancer').parentElement;
   Object.assign(line.style,{justifyContent:'flex-end',alignItems:'center',gap:'4px'});
   const ring=document.createElement('span');ring.id='native-context';
   ring.innerHTML='<span role="img" aria-label="上下文用量：13%" data-state="closed"><svg width="12" height="12"><circle cx="6" cy="6" r="5" stroke="currentColor" stroke-dashoffset="87"/></svg></span>';
   const hidden=ring.cloneNode(true);hidden.id='hidden-native-context';hidden.hidden=true;
   line.prepend(ring,hidden);globalThis.__ceReconcile();
 })()`);
 assert.equal(await evaluate(`(()=>{const host=document.querySelector('#codex-enhancer'),ring=document.querySelector('#native-context');
   return host.nextElementSibling===ring&&ring.getBoundingClientRect().left>=host.getBoundingClientRect().right;
 })()`),true);
 await evaluate(`(()=>{const host=document.querySelector('#codex-enhancer'),ring=document.querySelector('#native-context');
   host.parentElement.style.width=(host.offsetWidth+host.nextElementSibling.nextElementSibling.nextElementSibling.offsetWidth+18)+'px';
   ring.style.cssText='flex:1;min-width:0;container-type:inline-size';
   const css=document.createElement('style');css.id='ring-size-fixture';
   css.textContent='@container (max-width:32px){#native-context [role=img]{display:none}}';
   document.head.append(css);__ceReconcile();
 })()`);
 assert.equal(await evaluate(`document.querySelector('#native-context [role=img]').getBoundingClientRect().width>0&&${density}!=='full'`),true);
 await evaluate(`document.getElementById('ring-size-fixture').remove();
   document.querySelector('#codex-enhancer').parentElement.style.width='';__ceReconcile()`);
 assert.equal(await evaluate('__ceTransport.currentId()'),id);
 await evaluate('document.querySelector("#codex-enhancer").shadowRoot.querySelector("[data-card=context]").click();document.querySelector("#codex-enhancer-overlay").shadowRoot.querySelector("[data-action=dashboard]").click()');
 await until(drawer+'?.querySelector(".session-picker select")?.value==='+JSON.stringify(id));
 await evaluate('document.querySelector("[data-above-composer-conversation-id]").dataset.aboveComposerConversationId="01234567-1234-1234-1234-123456789013"');
 await until('document.querySelector("#codex-enhancer").shadowRoot.querySelector("[data-card=context]").textContent.includes("—%")');
 await until(drawer+'?.querySelector("#context")===null');
 await evaluate('document.querySelector("[data-above-composer-conversation-id]").dataset.aboveComposerConversationId='+JSON.stringify(id));
 await until(drawer+'?.querySelector("#context")');
 await evaluate(drawer+'.querySelector("[data-action=close]").click()');
 const unseen='aaaabbbb-2222-4333-8444-555555555556';
 liveItems=[{id:sideId,title:'Running in sidebar'},{id:unseen,title:'Running outside sidebar'}];
 await evaluate(`(()=>{const row=document.createElement('div');row.id='live-thread-fixture';row.setAttribute('role','button');row.textContent='Running in sidebar';
   row.dataset.appActionSidebarThreadId='local:'+ ${JSON.stringify(sideId)};row.dataset.appActionSidebarThreadHostId='local';
   row.onclick=()=>{document.querySelector('[data-above-composer-conversation-id]').dataset.aboveComposerConversationId=${JSON.stringify(sideId)};};
   document.body.prepend(row);
 })()`);
 await until(toolbar+'.querySelector("[data-live-chip]:not([hidden])")');
 await evaluate(toolbar+'.querySelector("[data-live-chip]").click()');
 await until(pop+'.querySelectorAll("[data-action=jump-live]").length===2');
 await evaluate(pop+'.querySelector("[data-action=jump-live]").click()');
 await until('__ceTransport.currentId()==='+JSON.stringify(sideId));
 assert.deepEqual(openedThreads,[]);
 await evaluate(toolbar+'.querySelector("[data-live-chip]").click()');
 await evaluate(pop+'.querySelectorAll("[data-action=jump-live]")[1].click()');
 await until(pop+'.querySelector(".inline-popover").hidden');
 assert.deepEqual(openedThreads,[unseen]);
 await evaluate(`document.querySelector('#live-thread-fixture').remove();document.querySelector('[data-above-composer-conversation-id]').dataset.aboveComposerConversationId=${JSON.stringify(id)}`);
 const pdfPath=join(profile,'fixture.pdf');await writeFile(pdfPath,pdfFixture());
 const input=await c.call('Runtime.evaluate',{expression:'document.querySelector("input[type=file]")'});await c.call('DOM.setFileInputFiles',{files:[pdfPath],objectId:input.result.objectId});
 await new Promise(r=>setTimeout(r,300));assert.equal(await evaluate('!!document.querySelector("#ce-document-reader iframe")'),true);
 const readerUrl=await evaluate('document.querySelector("#ce-document-reader iframe").src');assert.ok(readerUrl.includes('/reader/#document='));
 await c.call('Page.reload');await new Promise(r=>setTimeout(r,700));assert.equal(await evaluate('document.querySelectorAll("#codex-enhancer").length'),1);await stop();stop=null;assert.equal(await evaluate('document.querySelectorAll("#codex-enhancer").length'),0);assert.equal(await evaluate('document.querySelectorAll(".ce-turn-summary").length'),0);
 await c.call('Page.navigate',{url:readerUrl});
 async function until(expression){for(let i=0;i<60;i++){if(await evaluate(expression))return;await new Promise(r=>setTimeout(r,150));}throw new Error('Browser condition timeout: '+expression+' errors='+JSON.stringify(errors)+' status='+await evaluate('document.querySelector("#status")?.textContent||document.querySelector(".reader-dialog iframe")?.contentDocument?.getElementById("status")?.textContent'));}
 await until('globalThis.__ceReaderState?.().textReady');assert.equal(await evaluate('__ceReaderState().pages'),2);
 assert.ok((await evaluate('document.querySelector(".textLayer").textContent')).includes('needle'));
 await evaluate('document.getElementById("query").value="needle";document.getElementById("find").click()');await until('document.getElementById("matches").textContent.includes("2")');
 await evaluate('document.getElementById("outlineToggle").click();document.querySelector("#outline button").click()');await until('__ceReaderState().page===2');
 const scale=await evaluate('__ceReaderState().scale');await evaluate('document.getElementById("zoomIn").click()');assert.ok(await evaluate('__ceReaderState().scale')>scale);
 // PDF.js preserves the scroll position during a scale change on animation
 // frames. Let that update finish before exercising an independent page jump.
 await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
 await evaluate('document.getElementById("page").value=1;document.getElementById("page").dispatchEvent(new Event("change"))');await until('__ceReaderState().page===1');
 await until('!!document.querySelector(".annotationLayer a")');await evaluate('document.querySelector(".annotationLayer a").click()');await until('__ceReaderState().page===2');
 if(process.env.CE_READER_SCREENSHOT){const screenshot=await c.call('Page.captureScreenshot',{format:'png'});await writeFile(process.env.CE_READER_SCREENSHOT,Buffer.from(screenshot.data,'base64'));}
 const csvPath=join(profile,'table.csv');await writeFile(csvPath,'name,value\nCodex,42\n');
 const fileInput=await c.call('Runtime.evaluate',{expression:'document.getElementById("file")'});await c.call('DOM.setFileInputFiles',{files:[csvPath],objectId:fileInput.result.objectId});await until('document.querySelector("#office table")?.textContent.includes("42")');
 const python=process.platform==='win32'?'py':'python3',pythonArgs=process.platform==='win32'?['-3']:[];
 const docxPath=join(profile,'sample.docx');execFileSync(python,[...pythonArgs,'-c',`import zipfile,sys
with zipfile.ZipFile(sys.argv[1],'w') as z:
 z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
 z.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
 z.writestr('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Codex DOCX verification</w:t></w:r></w:p></w:body></w:document>')`,docxPath]);
 await c.call('DOM.setFileInputFiles',{files:[docxPath],objectId:fileInput.result.objectId});await until('document.getElementById("office").textContent.includes("DOCX verification")');
 const pptxPath=join(profile,'sample.pptx');execFileSync(python,[...pythonArgs,'-c',`import zipfile,sys
with zipfile.ZipFile(sys.argv[1],'w') as z:
 z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>')
 z.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>')
 z.writestr('ppt/presentation.xml','<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="9144000" cy="6858000"/></p:presentation>')
 z.writestr('ppt/_rels/presentation.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>')
 z.writestr('ppt/slides/slide1.xml','<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="1000000" y="1000000"/><a:ext cx="5000000" cy="1000000"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr sz="2400"/><a:t>Codex PPTX verification</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>')`,pptxPath]);
 await c.call('DOM.setFileInputFiles',{files:[pptxPath],objectId:fileInput.result.objectId});await until('document.getElementById("status").textContent.includes("PowerPoint")');assert.ok(await evaluate('document.querySelector("#office canvas").width>0'));
 assert.deepEqual(errors,[]);
 }finally{if(stop)await stop();ws?.close();c?.dispose();child.kill();await new Promise(r=>child.once('exit',r));server.closeAllConnections();await new Promise(r=>server.close(r));await new Promise(r=>fixture.close(r));await rm(profile,{recursive:true,force:true});}
});
