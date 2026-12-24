import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const OWNED_SCRIPTS=[
  '../compat/injected.js',
  '../compat/inline-panel.js',
  '../compat/strip-options.js',
  '../compat/turn-cards.js',
  '../compat/composer.js',
  '../compat/auto-expand.js',
  '../assets/agy/quota-forecast.js',
  '../sidecars/panel/quota-view.js'
];

test('all owned browser scripts compile cleanly via new vm.Script',async()=>{
  for(const rel of OWNED_SCRIPTS){
    const code=await readFile(new URL(rel,import.meta.url),'utf8');
    assert.doesNotThrow(()=>new vm.Script(code,{filename:rel}),`Failed to compile ${rel}`);
  }
});

// Minimal DOM mock for testing auto-expand, turn-cards, strip-options, and inline-panel in pure Node
function createMiniDom(){
  class MiniEventTarget{
    constructor(){this._listeners=new Map();}
    addEventListener(type,fn,opts){
      if(!this._listeners.has(type))this._listeners.set(type,new Set());
      const entry={fn,capture:Boolean(typeof opts==='boolean'?opts:opts?.capture)};
      this._listeners.get(type).add(entry);
      if(opts?.signal)opts.signal.addEventListener('abort',()=>this._listeners.get(type)?.delete(entry),{once:true});
    }
    removeEventListener(type,fn){
      const set=this._listeners.get(type);if(!set)return;
      for(const e of set)if(e.fn===fn)set.delete(e);
    }
    dispatchEvent(event){
      event.target=event.target||this;
      const set=this._listeners.get(event.type);
      if(set)for(const e of [...set])e.fn(event);
      return true;
    }
  }
  class MiniClassList{
    constructor(el){this.el=el;this.set=new Set();}
    add(...c){for(const x of c)if(x)this.set.add(x);this.el._attrs.set('class',[...this.set].join(' '));}
    remove(...c){for(const x of c)this.set.delete(x);this.el._attrs.set('class',[...this.set].join(' '));}
    toggle(c,force){const has=force!==undefined?force:!this.set.has(c);if(has)this.add(c);else this.remove(c);return has;}
    contains(c){return this.set.has(c);}
  }
  class MiniElement extends MiniEventTarget{
    constructor(tag){
      super();
      this.nodeType=1;
      this.tagName=String(tag).toUpperCase();
      this._attrs=new Map();
      this.children=[];
      this.parentElement=null;
      this.parentNode=null;
      this.hidden=false;
      this.disabled=false;
      this.open=false;
      this._text='';
      this._innerHTML='';
      this.classList=new MiniClassList(this);
      this.style={
        _map:new Map(),
        setProperty(k,v){this._map.set(k,String(v));},
        removeProperty(k){this._map.delete(k);},
        getPropertyValue(k){return this._map.get(k)||'';}
      };
      this.dataset=new Proxy({},{
        get:(_,k)=>this._attrs.get('data-'+String(k).replace(/[A-Z]/g,m=>'-'+m.toLowerCase())),
        set:(_,k,v)=>{this._attrs.set('data-'+String(k).replace(/[A-Z]/g,m=>'-'+m.toLowerCase()),String(v));return true;},
        deleteProperty:(_,k)=>{this._attrs.delete('data-'+String(k).replace(/[A-Z]/g,m=>'-'+m.toLowerCase()));return true;}
      });
    }
    get isConnected(){let p=this;while(p){if(p===doc.documentElement||p===doc.body||p._isRoot)return true;p=p.parentElement;}return false;}
    get className(){return this._attrs.get('class')||'';}
    set className(v){this._attrs.set('class',String(v));this.classList.set=new Set(String(v).split(/\s+/).filter(Boolean));}
    get id(){return this._attrs.get('id')||'';}
    set id(v){this._attrs.set('id',String(v));}
    get type(){return this._attrs.get('type')||'';}
    set type(v){this._attrs.set('type',String(v));}
    get textContent(){return this._text||this.children.map(c=>c.textContent||'').join('');}
    set textContent(v){this._text=String(v??'');this.children=[];}
    get innerText(){return this.textContent;}
    get innerHTML(){return this._innerHTML;}
    set innerHTML(v){this._innerHTML=String(v??'');}
    getAttribute(k){return this._attrs.has(k)?this._attrs.get(k):null;}
    setAttribute(k,v){this._attrs.set(k,String(v));if(k==='class')this.className=String(v);}
    removeAttribute(k){this._attrs.delete(k);}
    hasAttribute(k){return this._attrs.has(k);}
    append(...nodes){
      for(const n of nodes){
        if(typeof n==='string'){this._text+=n;continue;}
        if(!n)continue;
        if(n.parentElement)n.remove();
        n.parentElement=this;n.parentNode=this;
        this.children.push(n);
      }
    }
    replaceChildren(...nodes){this.children=[];this._text='';this.append(...nodes);}
    remove(){if(this.parentElement){const idx=this.parentElement.children.indexOf(this);if(idx>=0)this.parentElement.children.splice(idx,1);this.parentElement=null;this.parentNode=null;}}
    getBoundingClientRect(){return {left:0,top:0,right:100,bottom:20,width:100,height:20};}
    getRootNode(){let p=this;while(p.parentElement)p=p.parentElement;return p._shadowRoot||p;}
    click(){this.dispatchEvent({type:'click',bubbles:true,stopPropagation(){},preventDefault(){}});if(typeof this.onclick==='function')this.onclick({stopPropagation(){},preventDefault(){}});}
    matches(selector){
      return selector.split(',').map(s=>s.trim()).some(part=>{
        if(!part)return false;
        if(part.includes('>')){
          const [pSel,cSel]=part.split('>').map(s=>s.trim());
          return this.matches(cSel)&&Boolean(this.parentElement?.matches(pSel));
        }
        let s=part;
        const notMatch=s.match(/:not\(([^)]+)\)/);
        if(notMatch){
          if(this.matches(notMatch[1]))return false;
          s=s.replace(notMatch[0],'');
        }
        const tagMatch=s.match(/^([a-zA-Z0-9_-]+)/);
        if(tagMatch&&this.tagName!==tagMatch[1].toUpperCase())return false;
        for(const idM of s.matchAll(/#([a-zA-Z0-9_-]+)/g))if(this.id!==idM[1])return false;
        for(const clsM of s.matchAll(/\.([a-zA-Z0-9_-]+)/g))if(!this.classList.contains(clsM[1]))return false;
        for(const attrM of s.matchAll(/\[([^\]=]+)(?:="([^"]*)")?\]/g)){
          const [,k,v]=attrM;
          if(k==='open'){if(v===undefined?!this.open:String(this.open)!==v)return false;continue;}
          if(k==='hidden'){if(!this.hidden)return false;continue;}
          if(!this._attrs.has(k))return false;
          if(v!==undefined&&this._attrs.get(k)!==v)return false;
        }
        return true;
      });
    }
    closest(selector){let cur=this;while(cur){if(cur.matches(selector))return cur;cur=cur.parentElement;}return null;}
    querySelectorAll(selector){
      const out=[];
      const walk=node=>{for(const c of node.children){if(c.nodeType===1){if(c.matches(selector))out.push(c);walk(c);}}};
      walk(this);
      return out;
    }
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  }
  const doc=new MiniEventTarget();
  doc.documentElement=new MiniElement('html');doc.documentElement._isRoot=true;
  doc.head=new MiniElement('head');doc.body=new MiniElement('body');
  doc.documentElement.append(doc.head,doc.body);
  doc.createElement=tag=>new MiniElement(tag);
  doc.createTextNode=txt=>String(txt);
  doc.getElementById=id=>doc.documentElement.querySelector('#'+id);
  doc.querySelector=sel=>doc.documentElement.querySelector(sel);
  doc.querySelectorAll=sel=>doc.documentElement.querySelectorAll(sel);
  return {doc,MiniElement,MiniEventTarget};
}

test('auto-expand classifies all 5 block kinds, expands enabled kinds, respects manual collapse & modal guard',async()=>{
  const {doc}=createMiniDom();
  const ctx={document:doc,setTimeout,clearTimeout,WeakSet,Set,Array,Boolean,String};
  vm.runInNewContext(await readFile(new URL('../compat/auto-expand.js',import.meta.url),'utf8'),ctx);
  assert.equal(typeof ctx.installCodexAutoExpand,'function');

  const article=doc.createElement('article');article.setAttribute('data-turn-id','t1');
  doc.body.append(article);

  const makeBtn=(testid,text,extra={})=>{
    const b=doc.createElement('button');
    if(testid)b.setAttribute('data-testid',testid);
    b.setAttribute('aria-expanded','false');
    b.textContent=text;
    for(const [k,v] of Object.entries(extra))b.setAttribute(k,v);
    let clicks=0;
    b.addEventListener('click',()=>{clicks++;b.setAttribute('aria-expanded',b.getAttribute('aria-expanded')==='true'?'false':'true');});
    b._clicks=()=>clicks;
    article.append(b);
    return b;
  };

  const bWork=makeBtn('worked-for-collapsible','Worked for 3s');
  const bTools=makeBtn('tool-group-collapsible','Used 2 tools');
  const bThink=makeBtn('thinking-collapsible-trigger','Thinking');
  const bCmd=makeBtn('run-command-step','Ran npm test');
  const sysRow=doc.createElement('div');sysRow.setAttribute('data-testid','system-message-row');
  article.append(sysRow);
  const bHook=doc.createElement('button');bHook.setAttribute('aria-expanded','false');bHook.textContent='Hook JSON output';
  let hookClicks=0;bHook.addEventListener('click',()=>{hookClicks++;bHook.setAttribute('aria-expanded','true');});
  sysRow.append(bHook);
  // Excluded control inside form should never be classified
  const form=doc.createElement('form');doc.body.append(form);
  const modelBtn=doc.createElement('button');modelBtn.setAttribute('data-testid','model-selector-trigger');modelBtn.setAttribute('aria-expanded','false');
  form.append(modelBtn);

  assert.equal(ctx.installCodexAutoExpand.classifyBlock(bWork),'work');
  assert.equal(ctx.installCodexAutoExpand.classifyBlock(bTools),'tools');
  assert.equal(ctx.installCodexAutoExpand.classifyBlock(bThink),'thinking');
  assert.equal(ctx.installCodexAutoExpand.classifyBlock(bCmd),'commands');
  assert.equal(ctx.installCodexAutoExpand.classifyBlock(bHook),'hooks');
  assert.equal(ctx.installCodexAutoExpand.classifyBlock(modelBtn),null);

  const ae=ctx.installCodexAutoExpand({document:doc,enabled:true,kinds:['hooks','work','tools','commands']});
  const count=ae.scan();
  assert.equal(count,4,'expands 4 default kinds and skips thinking');
  assert.equal(bWork._clicks(),1);
  assert.equal(bTools._clicks(),1);
  assert.equal(bCmd._clicks(),1);
  assert.equal(hookClicks,1);
  assert.equal(bThink._clicks(),0);

  // Respect manual user collapse: user clicks expanded bWork -> collapses -> scan must NOT re-expand it
  doc.dispatchEvent({type:'click',target:bWork});
  bWork.setAttribute('aria-expanded','false');
  assert.equal(ae.scan(),0);

  // Modal guard blocks expansion while a modal dialog is open
  ae.sync({autoExpandBlocks:true,autoExpandKinds:['thinking']});
  const modal=doc.createElement('div');modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
  doc.body.append(modal);
  assert.equal(ae.scan(),0,'blocked by open modal');
  modal.remove();
  assert.equal(ae.scan(),1,'expands thinking after modal closes');
  assert.equal(bThink._clicks(),1);
  ae.dispose();
  assert.equal(ae.state.observing,false);
});

test('turn-cards honors turnFooter toggle, formats turn duration, and uses non-button hover gear',async()=>{
  const {doc}=createMiniDom();
  const storage=new Map([['ce-locale','en']]);
  const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))};
  const win={dispatchEvent(){}};
  const pane=doc.createElement('div');
  const article=doc.createElement('article');article.setAttribute('data-turn-id','turn-1');
  const msg=doc.createElement('div');msg.setAttribute('data-message-id','ans-1');
  article.append(msg);pane.append(article);doc.body.append(pane);
  const editor=doc.createElement('textarea');pane.append(editor);

  const ctx={
    document:doc,window:win,localStorage,Intl,CSS:{escape:s=>s},
    codexComposer:{pane:()=>pane,owns:()=>true}
  };
  vm.runInNewContext(await readFile(new URL('../compat/turn-cards.js',import.meta.url),'utf8'),ctx);

  let openedSetting=null;
  const tc=ctx.installCodexTurnCards({onOpenSettings:k=>{openedSetting=k;}});
  const session={id:'s1',completedTurns:[{id:'turn-1',answerIds:['ans-1'],model:'gpt-5.4',usage:{input_tokens:1200,output_tokens:340},hitRate:82.5,speed:45.2,seconds:95}]};
  tc.render(editor,session);

  const summary=msg.querySelector('.ce-turn-summary');
  assert.ok(summary,'renders .ce-turn-summary');
  assert.match(summary.textContent,/gpt-5\.4.*Input 1\.2K.*Output 340.*Cache 82\.5%.*Avg 45\.2 tok\/s.*Duration 1m 35s/);
  // Must NOT contain <button> or <details> inside .ce-turn-summary (browser.test.mjs contract!)
  assert.equal(summary.querySelector('button'),null);
  assert.equal(summary.querySelector('details'),null);
  const gear=summary.querySelector('.ce-turn-gear');
  assert.ok(gear);
  assert.equal(gear.getAttribute('role'),'button');
  gear.click();
  assert.equal(openedSetting,'turnFooter');

  // Toggle turnFooter off -> clears summary
  storage.set('ce-dashboard-prefs',JSON.stringify({turnFooter:false}));
  tc.render(editor,session);
  assert.equal(msg.querySelector('.ce-turn-summary'),null);
});

test('strip-options syncs ce-dashboard-prefs <-> ce-strip-options, supports 9 colors, unambiguous zh cache labels & Reset',async()=>{
  const {doc,MiniEventTarget}=createMiniDom();
  const storage=new Map([['ce-locale','zh'],['ce-strip-options',JSON.stringify({cacheMode:'total',theme:'dark',collapsed:true,colors:{speed:'#112233'}})]]);
  const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))};
  const win=new MiniEventTarget();
  const host=doc.createElement('div');host._isRoot=true;
  const strip=doc.createElement('div');strip._shadowRoot={host};host.append(strip);
  const overlay=doc.createElement('div');overlay._isRoot=true;
  for(const k of ['speed','tokens','quota','context']){
    const b=doc.createElement('button');b.dataset.card=k;strip.append(b);
  }
  const ctx={
    document:doc,window:win,localStorage,CustomEvent:class{constructor(t,o){this.type=t;this.detail=o?.detail;}},
    ResizeObserver:class{observe(){}unobserve(){}disconnect(){}},
    CSS:{escape:s=>s}
  };
  vm.runInNewContext(await readFile(new URL('../compat/strip-options.js',import.meta.url),'utf8'),ctx);

  const ac=new AbortController();
  let themeChanged=0;
  const opts=ctx.installCodexStripOptions(strip,overlay,ac.signal,()=>{themeChanged++;},()=>{});
  // Migrated from legacy ce-strip-options
  assert.equal(opts.prefs.cacheChipMode,'tokens');
  assert.equal(opts.prefs.theme,'dark');
  assert.equal(opts.prefs.stripMode,'minimal');
  assert.equal(opts.prefs.barColors.speed,'#112233');
  assert.equal(opts.prefs.barVisualStyle,'pill');

  // Update new dashboard prefs -> writes both ce-dashboard-prefs and ce-strip-options
  opts.update({barVisualStyle:'classic',barPlacement:'footer',quotaMount:'left',cacheHitTiers:true,speedStyle:'bolt',barColors:{...opts.prefs.barColors,cacheHitHigh:'#00aa55'}});
  const savedDash=JSON.parse(storage.get('ce-dashboard-prefs'));
  const savedLegacy=JSON.parse(storage.get('ce-strip-options'));
  assert.equal(savedDash.barVisualStyle,'classic');
  assert.equal(savedDash.barPlacement,'footer');
  assert.equal(savedDash.quotaMount,'left');
  assert.equal(savedDash.cacheHitTiers,true);
  assert.equal(savedDash.barColors.cacheHitHigh,'#00aa55');
  assert.equal(savedLegacy.colors.speed,'#112233');

  // Render controls: first <select> must be Theme, Chinese cache labels must be unambiguous, 9 color pickers present
  const container=doc.createElement('div');
  opts.controls(container);
  const firstSelect=container.querySelector('select');
  assert.ok(firstSelect,'first select exists for theme E2E contract');
  assert.equal(container.querySelectorAll('input[type="color"]').length,9,'renders 9 color pickers');
  assert.ok(container.textContent.includes('总量+命中率'),'unambiguous zh label 总量+命中率');
  assert.ok(container.textContent.includes('仅命中率'),'unambiguous zh label 仅命中率');

  // Reset restores defaults
  opts.resetDefaults();
  assert.equal(opts.prefs.barVisualStyle,'pill');
  assert.equal(opts.prefs.barPlacement,'inline');
  assert.equal(opts.prefs.speedStyle,'minimal');
  assert.equal(themeChanged>0,true);
  ac.abort();
});

test('inline-panel renders Pie donut default, #cache-cost-row, bolt speed card, live sessions & preserves E2E selectors',async()=>{
  const {doc,MiniEventTarget}=createMiniDom();
  const storage=new Map([['ce-locale','zh']]);
  const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))};
  const win=new MiniEventTarget();
  const panel=doc.createElement('section');panel._isRoot=true;
  const ctx={
    document:doc,window:win,localStorage,Intl,Date,
    CustomEvent:class{constructor(t,o){this.type=t;this.detail=o?.detail;}},
    AbortController,setInterval:()=>1,clearInterval(){},CSS:{escape:s=>s}
  };
  for(const rel of ['../assets/agy/quota-forecast.js','../sidecars/panel/quota-view.js','../compat/inline-panel.js']){
    vm.runInNewContext(await readFile(new URL(rel,import.meta.url),'utf8'),ctx);
  }
  const fakeSession={
    id:'sess-1',model:'gpt-5.4',window:200000,turns:8,steps:40,compactions:1,requests:12,
    hitRate:84.2,speed:38.5,averageSpeed:34.1,decodeTps:62.4,peakTps:88.0,
    recentTps:[25,30,42,60,88,52],rateQuality:'buffered',
    ttft:[0.8,1.1,0.9],
    last:{input_tokens:80000},
    total:{input_tokens:120000,cached_input_tokens:96000,cache_write_input_tokens:0,output_tokens:15000,total_tokens:135000},
    estimatedCost:{totalUsd:1.42,pricedRequests:12,totalRequests:12,hasUnpriced:false},
    todayTokens:250000,monthTokens:1200000,
    composition:[
      {name:'User',percent:52,tokens:41600},
      {name:'Tool results',percent:34,tokens:27200},
      {name:'Rules',percent:11,tokens:8800},
      {name:'Thinking',percent:1.5,tokens:1200},
      {name:'Answer',percent:1.5,tokens:1200}
    ],
    trend:[{input:20000,delta:20000},{input:80000,delta:60000}]
  };
  const fakeLive={runningCount:2,sessions:[
    {id:'sess-1',title:'Porting Dashboard',model:'gpt-5.4',contextPct:40,liveActivity:{tool:'edit_file',label:'Editing inline-panel.js'}},
    {id:'sess-2',title:'Backend Worker',model:'gpt-5.4-mini',contextPct:18,activity:{state:'running',tool:'run_command',label:'Running tests'}}
  ]};
  const prefsObj={speedStyle:'bolt',estimatedCost:true,quotaBarMode:'remaining',quotaResetMode:'countdown',quotaResetTz:'auto',quotaForecast:true,quotaFetch:true,liveSessions:true};
  const transport={
    currentId:()=>'sess-1',
    call:async m=>m==='session'?fakeSession:m==='liveSessions'?fakeLive:m==='quota'?{groups:[{name:'Codex',windows:{fiveHour:{used:20,minutes:300,reset:Date.now()/1000+3600}}}],at:Date.now()}:null,
    options:{prefs:prefsObj,update:p=>Object.assign(prefsObj,p),controls(){}},
    updateStrip(){},layout(){}
  };
  const dispose=ctx.__ceInlineBoot(panel,transport);
  await new Promise(r=>setTimeout(r,20));

  // Context card default: Pie donut SVG with <2% tail grouped ("其他 (2)"), 1 settings button & 3 locale buttons
  transport.showCard('context');
  assert.match(panel.innerHTML,/comp-pie-svg/);
  assert.match(panel.innerHTML,/其他 \(2\)/);
  assert.match(panel.innerHTML,/data-action="settings"/);
  assert.match(panel.innerHTML,/data-action="locale:en"/);
  assert.match(panel.innerHTML,/data-comp-mode="both"/);

  // Token·Cache card: #cache-cost-row visible with $1.42 (估算), NO data-action="settings"
  transport.showCard('tokens');
  assert.match(panel.innerHTML,/id="cache-cost-row"/);
  assert.match(panel.innerHTML,/\$1\.42/);
  assert.match(panel.innerHTML,/估算/);
  assert.doesNotMatch(panel.innerHTML,/data-action="settings"/);

  // Speed card: amber bolt SVG, Decode TPS vs E2E TPS, Peak badge, rateQuality indicator
  transport.showCard('speed');
  assert.match(panel.innerHTML,/speed-trail-bolt/);
  assert.match(panel.innerHTML,/62\.4/);
  assert.match(panel.innerHTML,/88\.0/);
  assert.match(panel.innerHTML,/data-rate-state="buffered"/);
  assert.doesNotMatch(panel.innerHTML,/data-action="settings"/);

  // Live sessions card: shows running session & Inspect in Dashboard button (and handles object item.activity cleanly)
  transport.showCard('live');
  await new Promise(r=>setTimeout(r,20));
  assert.match(panel.innerHTML,/Porting Dashboard/);
  assert.match(panel.innerHTML,/Editing inline-panel\.js/);
  assert.match(panel.innerHTML,/Running tests/);
  assert.doesNotMatch(panel.innerHTML,/\[object Object\]/);
  assert.match(panel.innerHTML,/data-action="inspect-live"/);

  dispose();
});
