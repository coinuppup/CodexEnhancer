globalThis.installCodexStripOptions = (strip, overlay, signal, onThemeChange, openDashboard, hooks = {}) => {
  const STRIP_KEYS=['speed','tokens','quota','context'];
  const PREF_CARDS=['speed','cache','quota','context'];
  const COLOR_SLOTS=['speed','token','quota','context','cacheHit','cacheHitHigh','cacheHitMid','cacheHitLow','cacheHitCold'];
  const AUTO_EXPAND_KINDS=['hooks','work','tools','commands','thinking'];
  const DEFAULT_PREFS={
    barVisualStyle:'pill',
    barPlacement:'inline',
    stripMode:'full',
    barOrder:['speed','cache','quota','context'],
    barHidden:[],
    barColors:{},
    cacheChipMode:'both',
    cacheHitTone:'accent',
    cacheHitTiers:false,
    contextChipMode:'rounds',
    estimatedCost:true,
    speedStyle:'minimal',
    turnFooter:true,
    quotaMount:'bar',
    quotaDisplay:'both',
    quotaFetch:true,
    quotaForecast:true,
    quotaBarMode:'remaining',
    quotaResetMode:'countdown',
    quotaResetTz:'auto',
    liveSessions:true,
    autoExpandBlocks:false,
    autoExpandKinds:['hooks','work','tools','commands'],
    theme:'auto'
  };

  const toStripKey=k=>k==='cache'?'tokens':k;
  const toPrefKey=k=>k==='tokens'?'cache':k;
  const normalizeHex=v=>{
    if(typeof v!=='string')return null;
    const m=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim());
    if(!m)return null;
    const h=m[1].length===3?Array.from(m[1],c=>c+c).join(''):m[1];
    return '#'+h.toLowerCase();
  };

  const getLocale=()=>globalThis.__ceI18n?.getLocale?.()||localStorage.getItem('ce-locale')||'zh';
  const shortLang=()=>{
    const l=getLocale();
    if(globalThis.__ceI18n?.shortLocale){
      const s=globalThis.__ceI18n.shortLocale(l);
      if(s==='zh'||s==='tw'||s==='en')return s;
    }
    const low=String(l).toLowerCase();
    if(low==='zh'||low==='zh-cn')return 'zh';
    if(low==='tw'||low==='zh-tw')return 'tw';
    return 'en';
  };
  const tr=(zh,en,tw=zh)=>{const s=shortLang();return s==='en'?en:s==='tw'?tw:zh;};
  const cardName=key=>({
    speed:tr('速度','Speed','速度'),
    tokens:tr('Token / 缓存','Token / cache','Token / 快取'),
    quota:tr('剩余额度','Remaining quota','剩餘額度'),
    context:tr('上下文','Context','上下文')
  })[key];

  function loadPrefs(){
    let dash={},legacy={};
    try{dash=JSON.parse(localStorage.getItem('ce-dashboard-prefs')||'{}')||{};}catch{}
    try{legacy=JSON.parse(localStorage.getItem('ce-strip-options')||'{}')||{};}catch{}
    const p={...DEFAULT_PREFS,barOrder:[...DEFAULT_PREFS.barOrder],barHidden:[],barColors:{},autoExpandKinds:[...DEFAULT_PREFS.autoExpandKinds]};

    if(['pill','classic'].includes(dash.barVisualStyle))p.barVisualStyle=dash.barVisualStyle;
    if(['inline','footer','topbar'].includes(dash.barPlacement))p.barPlacement=dash.barPlacement;
    if(['full','minimal'].includes(dash.stripMode))p.stripMode=dash.stripMode;
    else if(legacy.collapsed===true)p.stripMode='minimal';

    const rawOrder=Array.isArray(dash.barOrder)?dash.barOrder:(Array.isArray(legacy.order)?legacy.order.map(toPrefKey):[]);
    if(rawOrder.length){
      const clean=[...new Set(rawOrder.filter(k=>PREF_CARDS.includes(k)))];
      for(const k of PREF_CARDS)if(!clean.includes(k))clean.push(k);
      p.barOrder=clean;
    }
    const rawHidden=Array.isArray(dash.barHidden)?dash.barHidden:(Array.isArray(legacy.hidden)?legacy.hidden.map(toPrefKey):[]);
    if(rawHidden.length){
      const clean=[...new Set(rawHidden.filter(k=>PREF_CARDS.includes(k)&&k!=='context'))];
      if(clean.length<PREF_CARDS.length)p.barHidden=clean;
    }

    const rawColors=(dash.barColors&&typeof dash.barColors==='object')?dash.barColors:{};
    const legacyColors=(legacy.colors&&typeof legacy.colors==='object')?legacy.colors:{};
    for(const slot of COLOR_SLOTS){
      const legKey=slot==='token'?'tokens':slot;
      const c=normalizeHex(rawColors[slot]??legacyColors[legKey]);
      if(c)p.barColors[slot]=c;
    }

    if(['both','tokens','hit'].includes(dash.cacheChipMode))p.cacheChipMode=dash.cacheChipMode;
    else if(legacy.cacheMode==='total')p.cacheChipMode='tokens';
    else if(['both','hit'].includes(legacy.cacheMode))p.cacheChipMode=legacy.cacheMode;

    if(['accent','semantic'].includes(dash.cacheHitTone))p.cacheHitTone=dash.cacheHitTone;
    if(typeof dash.cacheHitTiers==='boolean')p.cacheHitTiers=dash.cacheHitTiers;
    if(['rounds','label','compact'].includes(dash.contextChipMode))p.contextChipMode=dash.contextChipMode;
    if(typeof dash.estimatedCost==='boolean')p.estimatedCost=dash.estimatedCost;
    if(['minimal','bolt'].includes(dash.speedStyle))p.speedStyle=dash.speedStyle;
    if(typeof dash.turnFooter==='boolean')p.turnFooter=dash.turnFooter;
    if(['bar','left'].includes(dash.quotaMount))p.quotaMount=dash.quotaMount;
    if(['both','auto','compact','weekly'].includes(dash.quotaDisplay))p.quotaDisplay=dash.quotaDisplay;
    if(typeof dash.quotaFetch==='boolean')p.quotaFetch=dash.quotaFetch;
    if(typeof dash.quotaForecast==='boolean')p.quotaForecast=dash.quotaForecast;

    const storedBarMode=localStorage.getItem('ce-quota-bar-mode')||dash.quotaBarMode;
    if(['remaining','used'].includes(storedBarMode))p.quotaBarMode=storedBarMode;
    const storedResetMode=localStorage.getItem('ce-quota-reset-mode')||dash.quotaResetMode;
    if(['countdown','exact'].includes(storedResetMode))p.quotaResetMode=storedResetMode;
    const storedResetTz=localStorage.getItem('ce-quota-reset-tz')||dash.quotaResetTz;
    if(['auto','china'].includes(storedResetTz))p.quotaResetTz=storedResetTz;

    if(typeof dash.liveSessions==='boolean')p.liveSessions=dash.liveSessions;
    if(typeof dash.autoExpandBlocks==='boolean')p.autoExpandBlocks=dash.autoExpandBlocks;
    if(Array.isArray(dash.autoExpandKinds)){
      const set=new Set(dash.autoExpandKinds.filter(k=>AUTO_EXPAND_KINDS.includes(k)));
      p.autoExpandKinds=AUTO_EXPAND_KINDS.filter(k=>set.has(k));
    }
    const rawTheme=dash.theme??legacy.theme;
    if(['auto','light','dark'].includes(rawTheme))p.theme=rawTheme;
    return p;
  }

  let prefs=loadPrefs();
  let density='full';
  const host=strip.getRootNode()?.host||strip.parentElement||strip;

  const compact=document.createElement('button');
  compact.type='button';
  compact.dataset.toggle='';
  compact.onclick=()=>{
    prefs.stripMode=prefs.stripMode==='minimal'?'full':'minimal';
    save();
    fit();
  };

  function toLegacyStripOptions(p){
    const legacyColors={};
    for(const k of STRIP_KEYS){
      const slot=k==='tokens'?'token':k;
      if(p.barColors[slot])legacyColors[k]=p.barColors[slot];
    }
    return {
      order:p.barOrder.map(toStripKey),
      hidden:p.barHidden.map(toStripKey),
      colors:legacyColors,
      collapsed:p.stripMode==='minimal',
      theme:p.theme,
      cacheMode:p.cacheChipMode==='tokens'?'total':p.cacheChipMode
    };
  }

  function save(){
    let existing={};
    try{existing=JSON.parse(localStorage.getItem('ce-dashboard-prefs')||'{}')||{};}catch{}
    const merged={...existing,...prefs,barOrder:[...prefs.barOrder],barHidden:[...prefs.barHidden],barColors:{...prefs.barColors},autoExpandKinds:[...prefs.autoExpandKinds]};
    localStorage.setItem('ce-dashboard-prefs',JSON.stringify(merged));
    const legacy=toLegacyStripOptions(prefs);
    localStorage.setItem('ce-strip-options',JSON.stringify(legacy));
    localStorage.setItem('ce-quota-bar-mode',prefs.quotaBarMode);
    localStorage.setItem('ce-quota-reset-mode',prefs.quotaResetMode);
    localStorage.setItem('ce-quota-reset-tz',prefs.quotaResetTz);
    window.dispatchEvent(new CustomEvent('ce-dashboard-prefs',{detail:merged}));
    window.dispatchEvent(new CustomEvent('ce-prefs-changed',{detail:merged}));
    window.dispatchEvent(new CustomEvent('ce-strip-options',{detail:legacy}));
  }

  function notifyPrefsChange(previous){
    if(prefs.theme!==previous.theme)onThemeChange?.();
    if(prefs.barPlacement!==previous.barPlacement||prefs.quotaMount!==previous.quotaMount||
      prefs.barHidden.includes('quota')!==previous.barHidden.includes('quota'))hooks.onPlacementChange?.(prefs);
    hooks.onPrefsChange?.(prefs);
    fit();
  }

  function update(patch){
    if(!patch||typeof patch!=='object')return;
    const previous=prefs;
    prefs={...prefs,...patch};
    if(patch.barOrder)prefs.barOrder=[...patch.barOrder];
    if(patch.barHidden)prefs.barHidden=[...patch.barHidden];
    if(patch.barColors)prefs.barColors={...patch.barColors};
    if(patch.autoExpandKinds)prefs.autoExpandKinds=[...patch.autoExpandKinds];
    save();
    notifyPrefsChange(previous);
  }

  function resetDefaults(){
    update({
      ...DEFAULT_PREFS,
      barOrder:[...DEFAULT_PREFS.barOrder],
      barHidden:[],
      barColors:{},
      autoExpandKinds:[...DEFAULT_PREFS.autoExpandKinds]
    });
  }

  const onDashPrefs=({detail})=>{
    if(!detail||typeof detail!=='object')return;
    const previous=prefs;
    prefs=loadPrefs();
    notifyPrefsChange(previous);
  };
  window.addEventListener('ce-dashboard-prefs',onDashPrefs,{signal});
  window.addEventListener('ce-prefs-changed',onDashPrefs,{signal});

  window.addEventListener('ce-strip-options',({detail})=>{
    if(!detail||typeof detail!=='object')return;
    const previous={...prefs};
    if(Array.isArray(detail.order))prefs.barOrder=detail.order.map(toPrefKey).filter(k=>PREF_CARDS.includes(k));
    if(Array.isArray(detail.hidden))prefs.barHidden=detail.hidden.map(toPrefKey).filter(k=>PREF_CARDS.includes(k)&&k!=='context');
    if(detail.colors&&typeof detail.colors==='object'){
      for(const [k,v] of Object.entries(detail.colors)){
        const slot=k==='tokens'?'token':k;
        const hex=normalizeHex(v);
        if(COLOR_SLOTS.includes(slot)&&hex)prefs.barColors[slot]=hex;
      }
    }
    if(typeof detail.collapsed==='boolean')prefs.stripMode=detail.collapsed?'minimal':'full';
    if(['auto','light','dark'].includes(detail.theme))prefs.theme=detail.theme;
    if(['total','both','hit'].includes(detail.cacheMode))prefs.cacheChipMode=detail.cacheMode==='total'?'tokens':detail.cacheMode;
    notifyPrefsChange(previous);
  },{signal});

  function applyColors(){
    const themeApi=globalThis.__ceTheme;
    if(themeApi?.applyBarColors){
      for(const el of [host,overlay])themeApi.applyBarColors(el,prefs,el.dataset.theme);
    }
    const quotaHost=hooks.quotaHost;
    if(!quotaHost)return;
    const quotaColor=normalizeHex(prefs.barColors.quota);
    if(quotaColor)quotaHost.style.setProperty('--pulse-bar-quota',quotaColor);
    else quotaHost.style.removeProperty('--pulse-bar-quota');
    quotaHost.dataset.preferredTheme=prefs.theme;
  }

  function apply(){
    const hiddenSet=new Set(prefs.barHidden.map(toStripKey));
    const orderList=prefs.barOrder.map(toStripKey);
    const cacheModeAttr=prefs.cacheChipMode==='tokens'?'total':prefs.cacheChipMode;
    for(const el of [host,overlay]){
      el.dataset.preferredTheme=prefs.theme;
    }
    host.dataset.visualStyle=prefs.barVisualStyle;
    strip.dataset.cacheMode=cacheModeAttr;
    strip.dataset.cacheHitTone=prefs.cacheHitTone;
    strip.dataset.cacheHitTiers=String(prefs.cacheHitTiers);
    strip.dataset.density=density;
    applyColors();

    for(const button of strip.querySelectorAll('[data-card]')){
      const key=button.dataset.card;
      const isHidden=hiddenSet.has(key)||(key==='quota'&&host.dataset.quotaLeft==='true');
      button.hidden=isHidden;
      const idx=orderList.indexOf(key);
      button.style.order=String(idx>=0?idx:STRIP_KEYS.indexOf(key));
      button.title=key==='tokens'
        ?tr('当前对话累计 · 会话平均缓存命中率','Current thread total · session average cache hit','目前對話累計 · 對話平均快取命中率')
        :cardName(key);
      button.setAttribute('aria-label',cardName(key)+' '+button.textContent);
      const slot=key==='tokens'?'token':key;
      const color=normalizeHex(prefs.barColors[slot]);
      if(color)button.style.setProperty('--chip-color',color);
      else button.style.removeProperty('--chip-color');
    }
    compact.title=tr('展开或收起指标','Expand or collapse metrics','展開或收起指標');
    compact.setAttribute('aria-label',compact.title);
    const isIcon=density==='icons'||density==='single';
    compact.textContent=isIcon?'‹':'›';
    compact.setAttribute('aria-expanded',String(!isIcon));
    compact.style.order='-1';
    if(compact.parentNode!==strip)strip.append(compact);
  }

  let footer=null,topbarMode=null;
  const observed=new Set();
  const fallback=document.createElement('button');
  fallback.type='button';fallback.dataset.ceDashboardShortcut='';
  fallback.style.cssText='display:flex;align-items:center;justify-content:center;align-self:flex-end;margin-inline-start:auto;width:24px;height:22px;padding:0;border:0;border-radius:4px;background:transparent;color:inherit;cursor:pointer';
  const ring=document.createElement('span');
  ring.setAttribute('aria-hidden','true');
  ring.style.cssText='width:12px;height:12px;border:2px solid currentColor;border-inline-end-color:transparent;border-radius:50%;box-sizing:border-box';
  fallback.append(ring);
  fallback.onclick=openDashboard;

  function fits(nativeRings){
    if(!footer)return true;
    const boundary=footer.getBoundingClientRect();
    const composer=footer.closest('[data-codex-composer-root],form');
    const outer=composer?.getBoundingClientRect()||boundary;
    const left=Math.max(0,boundary.left,outer.left),right=Math.min(innerWidth,boundary.right,outer.right);
    const box=strip.getBoundingClientRect();
    if(box.left<left-1||box.right>right+1||strip.scrollWidth>strip.clientWidth+1)return false;
    if(topbarMode==='fixed')return true;
    for(const ring of nativeRings){
      if(!globalThis.codexComposer.visible(ring))return false;
      const r=ring.getBoundingClientRect();
      if(r.right>right+1||r.left<left-1||
        (r.bottom>box.top&&r.top<box.bottom&&r.left<box.right-1&&r.right>box.left+1))return false;
    }
    for(let line=host.parentElement;line;line=line.parentElement){
      if(line.clientWidth&&line.scrollWidth>line.clientWidth+1)return false;
      if(line===footer)break;
    }
    for(const control of footer.querySelectorAll('button,[role=button],[data-composer-navigation-target]')){
      if(control.hasAttribute('data-ce-dashboard-shortcut'))continue;
      const r=control.getBoundingClientRect();
      if(!r.width||!r.height||r.bottom<=box.top||r.top>=box.bottom)continue;
      if(r.right>right+1||r.left<left-1||(r.left<box.right-1&&r.right>box.left+1))return false;
      if(control.clientWidth&&control.scrollWidth>control.clientWidth+1)return false;
    }
    return true;
  }

  // Multi-tier density fallback preserving full | icons | single | no-room contract.
  const FULL_TIERS=['full','snug-rounds','compact-text','tight-text','trim-hit','icons','single'];
  const MINIMAL_TIERS=['icons','single'];

  function fit(){
    if(!host.isConnected)return;
    host.removeAttribute('data-no-room');
    apply();
    if(!footer){
      density=prefs.stripMode==='minimal'?'icons':'full';
      strip.dataset.density=density;
      compact.textContent=density==='icons'?'‹':'›';
      compact.setAttribute('aria-expanded',String(density!=='icons'));
      fallback.remove();
      return;
    }
    const tiers=prefs.stripMode==='minimal'?MINIMAL_TIERS:FULL_TIERS;
    let nativeRings=[];
    if(!topbarMode&&host.dataset.placement==='inline'){
      const rings=globalThis.codexComposer?.contextRings(footer)||[];
      if(rings.length){
        host.setAttribute('data-no-room','');
        nativeRings=rings.filter(globalThis.codexComposer.visible);
        host.removeAttribute('data-no-room');
      }
    }
    for(const mode of tiers){
      strip.dataset.density=density=mode;
      if(fits(nativeRings))break;
      if(mode==='single')host.setAttribute('data-no-room','');
    }
    if(host.hasAttribute('data-no-room')){
      fallback.title=tr('打开用量仪表盘','Open usage dashboard','開啟用量儀表板');
      fallback.setAttribute('aria-label',fallback.title);
      fallback.style.position=topbarMode==='fixed'?'fixed':'';
      fallback.style.inset=topbarMode==='fixed'?'6px 120px auto auto':'';
      if(topbarMode){
        if(host.previousElementSibling!==fallback)host.before(fallback);
      }else{
        if(footer.previousElementSibling!==fallback)footer.before(fallback);
      }
    }else fallback.remove();
    const isCollapsed=density==='icons'||density==='single';
    compact.textContent=isCollapsed?'‹':'›';
    compact.setAttribute('aria-expanded',String(!isCollapsed));
  }

  const size=new ResizeObserver(fit);
  function observe(frame,mode=null){
    footer=frame;
    topbarMode=mode;
    const targets=new Set(mode==='fixed'?[frame]:[frame,frame.closest('[data-codex-composer-root],form'),
      ...frame.querySelectorAll('button,[role=button],[data-composer-navigation-target],[data-composer-leading-controls],[data-composer-trailing-controls]')].filter(Boolean));
    for(const el of observed)if(!targets.has(el)){size.unobserve(el);observed.delete(el);}
    for(const el of targets)if(!observed.has(el)){observed.add(el);size.observe(el);}
  }
  function detach(){size.disconnect();observed.clear();fallback.remove();footer=null;topbarMode=null;}
  signal.addEventListener('abort',detach,{once:true});

  function controls(container, { focusSetting = null, onLanguageChange = null } = {}){
    container.replaceChildren();
    const mk=(tag,cls='',txt='')=>{const el=document.createElement(tag);if(cls)el.className=cls;if(txt)el.textContent=txt;return el;};
    const seg=(items,key)=>{
      const g=mk('div','segmented-options');
      g.setAttribute('role','group');
      for(const it of items){
        const b=mk('button','segmented-button',it.label);
        b.type='button';
        b.setAttribute('aria-pressed',String(Boolean(it.active)));
        if(it.attr)b.setAttribute(it.attr,String(it.val));
        b.onclick=()=>{it.onClick();controls(container,{focusSetting:key,onLanguageChange});};
        g.append(b);
      }
      return g;
    };
    const kv=(labelText,ctrl,settingKey)=>{
      const r=mk('div','settings-kv');
      if(settingKey)r.dataset.settingKey=settingKey;
      const lbl=mk('span','settings-kv-label',labelText);
      r.append(lbl,ctrl);
      return r;
    };

    // Section 1: Theme & Language (first <select> MUST be Theme for E2E compatibility!)
    const secAppearance=mk('div','settings-section');
    secAppearance.append(mk('div','settings-sec-head',tr('外观与语言','Appearance & Language','外觀與語言')));
    const themeRow=mk('div','preference-row');themeRow.dataset.settingKey='theme';
    const themeLabel=mk('label','',tr('主题','Theme','主題')+' ');
    const themeSel=mk('select');
    for(const [val,lbl] of [['auto',tr('跟随客户端','Follow Codex','跟隨用戶端')],['light',tr('浅色','Light','淺色')],['dark',tr('深色','Dark','深色')]]){
      const o=mk('option','',lbl);o.value=val;o.selected=prefs.theme===val;themeSel.append(o);
    }
    themeSel.onchange=()=>{update({theme:themeSel.value});};
    themeLabel.append(themeSel);themeRow.append(themeLabel);
    secAppearance.append(themeRow);

    // 12-language picker via __ceI18n.mountLanguagePicker if available
    const langWrap=mk('div','settings-lang-wrap');
    const i18n=globalThis.__ceI18n;
    if(i18n?.mountLanguagePicker){
      i18n.mountLanguagePicker(langWrap,{
        locale:getLocale(),
        compact:true,
        onChange:next=>{
          const saved=i18n.shortLocale?i18n.shortLocale(next):next;
          localStorage.setItem('ce-locale',saved);
          i18n.setLocale?.(next);
          window.dispatchEvent(new CustomEvent('ce-language',{detail:saved}));
          onLanguageChange?.(saved);
          controls(container,{focusSetting:'language',onLanguageChange});
        }
      });
    }else{
      const langSel=mk('select');
      for(const [val,lbl] of [['zh','简体中文'],['tw','繁體中文'],['en','English']]){
        const o=mk('option','',lbl);o.value=val;o.selected=shortLang()===val;langSel.append(o);
      }
      langSel.onchange=()=>{
        localStorage.setItem('ce-locale',langSel.value);
        window.dispatchEvent(new CustomEvent('ce-language',{detail:langSel.value}));
        onLanguageChange?.(langSel.value);
        controls(container,{focusSetting:'language',onLanguageChange});
      };
      langWrap.append(langSel);
    }
    secAppearance.append(kv(tr('语言','Language','語言'),langWrap,'language'));
    container.append(secAppearance);

    // Section 2: Bar Style, Placement & Display
    const secBar=mk('div','settings-section');
    secBar.append(mk('div','settings-sec-head',tr('指标栏样式与位置','Bar Style & Placement','指標欄樣式與位置')));
    secBar.append(
      kv(tr('视觉风格','Bar style','視覺風格'),seg([
        {label:tr('胶囊','Pill','膠囊'),active:prefs.barVisualStyle==='pill',attr:'data-bar-visual-style-choice',val:'pill',onClick:()=>update({barVisualStyle:'pill'})},
        {label:tr('经典','Classic','經典'),active:prefs.barVisualStyle==='classic',attr:'data-bar-visual-style-choice',val:'classic',onClick:()=>update({barVisualStyle:'classic'})}
      ],'barVisualStyle'),'barVisualStyle'),
      kv(tr('挂载位置','Placement','掛載位置'),seg([
        {label:tr('输入框内','Inline','輸入框內'),active:prefs.barPlacement==='inline',attr:'data-bar-placement-choice',val:'inline',onClick:()=>update({barPlacement:'inline'})},
        {label:tr('底部','Footer','底部'),active:prefs.barPlacement==='footer',attr:'data-bar-placement-choice',val:'footer',onClick:()=>update({barPlacement:'footer'})},
        {label:tr('顶栏','Topbar','頂欄'),active:prefs.barPlacement==='topbar',attr:'data-bar-placement-choice',val:'topbar',onClick:()=>update({barPlacement:'topbar'})}
      ],'barPlacement'),'barPlacement'),
      kv(tr('栏模式','Strip mode','欄模式'),seg([
        {label:tr('完整','Full','完整'),active:prefs.stripMode==='full',attr:'data-strip-mode-choice',val:'full',onClick:()=>update({stripMode:'full'})},
        {label:tr('极简','Minimal','極簡'),active:prefs.stripMode==='minimal',attr:'data-strip-mode-choice',val:'minimal',onClick:()=>update({stripMode:'minimal'})}
      ],'stripMode'),'stripMode'),
      kv(tr('速度风格','Speed style','速度風格'),seg([
        {label:tr('极简曲线','Minimal','極簡曲線'),active:prefs.speedStyle==='minimal',attr:'data-speed-style-choice',val:'minimal',onClick:()=>update({speedStyle:'minimal'})},
        {label:tr('琥珀闪电','Bolt','琥珀閃電'),active:prefs.speedStyle==='bolt',attr:'data-speed-style-choice',val:'bolt',onClick:()=>update({speedStyle:'bolt'})}
      ],'speedStyle'),'speedStyle'),
      kv(tr('缓存显示','Cache chip','快取顯示'),seg([
        {label:tr('仅总量','Tokens','僅總量'),active:prefs.cacheChipMode==='tokens',attr:'data-cache-chip-mode',val:'tokens',onClick:()=>update({cacheChipMode:'tokens'})},
        {label:tr('总量+命中率','Total + Hit','總量+命中率'),active:prefs.cacheChipMode==='both',attr:'data-cache-chip-mode',val:'both',onClick:()=>update({cacheChipMode:'both'})},
        {label:tr('仅命中率','Hit only','僅命中率'),active:prefs.cacheChipMode==='hit',attr:'data-cache-chip-mode',val:'hit',onClick:()=>update({cacheChipMode:'hit'})}
      ],'cacheChipMode'),'cacheChipMode'),
      kv(tr('命中率色阶','Hit tiers','命中率色階'),seg([
        {label:tr('单色','Fixed','單色'),active:!prefs.cacheHitTiers,attr:'data-cache-hit-tiers',val:'false',onClick:()=>update({cacheHitTiers:false})},
        {label:tr('四档色阶','4-tier','四檔色階'),active:prefs.cacheHitTiers,attr:'data-cache-hit-tiers',val:'true',onClick:()=>update({cacheHitTiers:true})}
      ],'cacheHitTiers'),'cacheHitTiers'),
      kv(tr('命中率色调','Hit tone','命中率色調'),seg([
        {label:tr('主题色','Accent','主題色'),active:prefs.cacheHitTone==='accent',attr:'data-cache-hit-tone',val:'accent',onClick:()=>update({cacheHitTone:'accent'})},
        {label:tr('语义绿','Semantic','語意綠'),active:prefs.cacheHitTone==='semantic',attr:'data-cache-hit-tone',val:'semantic',onClick:()=>update({cacheHitTone:'semantic'})}
      ],'cacheHitTone'),'cacheHitTone'),
      kv(tr('上下文显示','Context chip','上下文顯示'),seg([
        {label:tr('轮次','Rounds','輪次'),active:prefs.contextChipMode==='rounds',attr:'data-context-chip-mode',val:'rounds',onClick:()=>update({contextChipMode:'rounds'})},
        {label:tr('标签','Label','標籤'),active:prefs.contextChipMode==='label',attr:'data-context-chip-mode',val:'label',onClick:()=>update({contextChipMode:'label'})},
        {label:tr('紧凑','Compact','緊湊'),active:prefs.contextChipMode==='compact',attr:'data-context-chip-mode',val:'compact',onClick:()=>update({contextChipMode:'compact'})}
      ],'contextChipMode'),'contextChipMode'),
      kv(tr('估算费用','Estimated cost','估算費用'),seg([
        {label:tr('关闭','Off','關閉'),active:!prefs.estimatedCost,attr:'data-estimated-cost-choice',val:'false',onClick:()=>update({estimatedCost:false})},
        {label:tr('显示','On','顯示'),active:prefs.estimatedCost,attr:'data-estimated-cost-choice',val:'true',onClick:()=>update({estimatedCost:true})}
      ],'estimatedCost'),'estimatedCost')
    );
    container.append(secBar);

    // Section 3: Quota Options
    const secQuota=mk('div','settings-section');
    secQuota.append(mk('div','settings-sec-head',tr('配额指示与预测','Quota & Forecast','配額指示與預測')));
    secQuota.append(
      kv(tr('配额显示','Quota display','配額顯示'),seg([
        {label:tr('双窗','Both','雙窗'),active:prefs.quotaDisplay==='both',attr:'data-quota-display-choice',val:'both',onClick:()=>update({quotaDisplay:'both'})},
        {label:tr('智能','Auto','智慧'),active:prefs.quotaDisplay==='auto',attr:'data-quota-display-choice',val:'auto',onClick:()=>update({quotaDisplay:'auto'})},
        {label:tr('精简','Compact','精簡'),active:prefs.quotaDisplay==='compact',attr:'data-quota-display-choice',val:'compact',onClick:()=>update({quotaDisplay:'compact'})},
        {label:tr('周窗','Weekly','週窗'),active:prefs.quotaDisplay==='weekly',attr:'data-quota-display-choice',val:'weekly',onClick:()=>update({quotaDisplay:'weekly'})}
      ],'quotaDisplay'),'quotaDisplay'),
      kv(tr('配额环位置','Quota mount','配額環位置'),seg([
        {label:tr('指标栏','In bar','指標欄'),active:prefs.quotaMount==='bar',attr:'data-quota-mount-choice',val:'bar',onClick:()=>update({quotaMount:'bar'})},
        {label:tr('左侧独立','Left','左側獨立'),active:prefs.quotaMount==='left',attr:'data-quota-mount-choice',val:'left',onClick:()=>update({quotaMount:'left'})}
      ],'quotaMount'),'quotaMount'),
      kv(tr('进度条模式','Quota bar','進度條模式'),seg([
        {label:tr('剩余','Left','剩餘'),active:prefs.quotaBarMode==='remaining',attr:'data-quota-bar-mode',val:'remaining',onClick:()=>update({quotaBarMode:'remaining'})},
        {label:tr('已用','Used','已用'),active:prefs.quotaBarMode==='used',attr:'data-quota-bar-mode',val:'used',onClick:()=>update({quotaBarMode:'used'})}
      ],'quotaBarMode'),'quotaBarMode'),
      kv(tr('耗尽预测','Forecast','耗盡預測'),seg([
        {label:tr('关闭','Off','關閉'),active:!prefs.quotaForecast,attr:'data-quota-forecast-choice',val:'false',onClick:()=>update({quotaForecast:false})},
        {label:tr('开启','On','開啟'),active:prefs.quotaForecast,attr:'data-quota-forecast-choice',val:'true',onClick:()=>update({quotaForecast:true})}
      ],'quotaForecast'),'quotaForecast'),
      kv(tr('自动拉取','Auto fetch','自動拉取'),seg([
        {label:tr('关闭','Off','關閉'),active:!prefs.quotaFetch,attr:'data-quota-fetch-choice',val:'false',onClick:()=>update({quotaFetch:false})},
        {label:tr('开启','On','開啟'),active:prefs.quotaFetch,attr:'data-quota-fetch-choice',val:'true',onClick:()=>update({quotaFetch:true})}
      ],'quotaFetch'),'quotaFetch'),
      kv(tr('重置时间','Reset time','重設時間'),seg([
        {label:tr('倒计时','Countdown','倒數計時'),active:prefs.quotaResetMode==='countdown',attr:'data-quota-reset-mode',val:'countdown',onClick:()=>update({quotaResetMode:'countdown'})},
        {label:tr('具体时间','Exact time','具體時間'),active:prefs.quotaResetMode==='exact',attr:'data-quota-reset-mode',val:'exact',onClick:()=>update({quotaResetMode:'exact'})}
      ],'quotaResetMode'),'quotaResetMode')
    );
    if(prefs.quotaResetMode==='exact'){
      secQuota.append(kv(tr('重置时区','Reset TZ','重設時區'),seg([
        {label:tr('自动时区','Auto TZ','自動時區'),active:prefs.quotaResetTz==='auto',attr:'data-quota-reset-tz',val:'auto',onClick:()=>update({quotaResetTz:'auto'})},
        {label:tr('中国时区','China TZ','中國時區'),active:prefs.quotaResetTz==='china',attr:'data-quota-reset-tz',val:'china',onClick:()=>update({quotaResetTz:'china'})}
      ],'quotaResetTz'),'quotaResetTz'));
    }
    container.append(secQuota);

    // Section 4: Chat UX (Turn footer, Live sessions, Auto-expand)
    const secChat=mk('div','settings-section');
    secChat.append(mk('div','settings-sec-head',tr('对话体验','Chat & Sessions','對話體驗')));
    secChat.append(
      kv(tr('回合摘要栏','Turn footer','回合摘要欄'),seg([
        {label:tr('关闭','Off','關閉'),active:!prefs.turnFooter,attr:'data-turn-footer-choice',val:'false',onClick:()=>update({turnFooter:false})},
        {label:tr('开启','On','開啟'),active:prefs.turnFooter,attr:'data-turn-footer-choice',val:'true',onClick:()=>update({turnFooter:true})}
      ],'turnFooter'),'turnFooter'),
      kv(tr('运行中会话','Live sessions','運行中工作階段'),seg([
        {label:tr('关闭','Off','關閉'),active:!prefs.liveSessions,attr:'data-live-sessions-choice',val:'false',onClick:()=>update({liveSessions:false})},
        {label:tr('开启','On','開啟'),active:prefs.liveSessions,attr:'data-live-sessions-choice',val:'true',onClick:()=>update({liveSessions:true})}
      ],'liveSessions'),'liveSessions'),
      kv(tr('自动展开折叠块','Auto-expand blocks','自動展開折疊區塊'),seg([
        {label:tr('关闭','Off','關閉'),active:!prefs.autoExpandBlocks,attr:'data-auto-expand-blocks-choice',val:'false',onClick:()=>update({autoExpandBlocks:false})},
        {label:tr('开启','On','開啟'),active:prefs.autoExpandBlocks,attr:'data-auto-expand-blocks-choice',val:'true',onClick:()=>update({autoExpandBlocks:true})}
      ],'autoExpandBlocks'),'autoExpandBlocks')
    );
    if(prefs.autoExpandBlocks){
      const sub=mk('div','settings-subblock');sub.dataset.settingKey='autoExpandKinds';
      const kindLabels={
        hooks:tr('Hook / 系统','Hooks','Hook / 系統'),
        work:tr('工作进度','Work summary','工作進度'),
        tools:tr('工具调用','Tool calls','工具呼叫'),
        commands:tr('终端命令','Commands','終端命令'),
        thinking:tr('思考推理','Thinking','思考推理')
      };
      for(const kind of AUTO_EXPAND_KINDS){
        const active=prefs.autoExpandKinds.includes(kind);
        const btn=mk('button','kind-toggle',kindLabels[kind]);
        btn.onclick=()=>{
          const set=new Set(prefs.autoExpandKinds);
          if(set.has(kind))set.delete(kind);else set.add(kind);
          update({autoExpandKinds:AUTO_EXPAND_KINDS.filter(k=>set.has(k))});
          controls(container,{focusSetting:'autoExpandKinds',onLanguageChange});
        };
        sub.append(btn);
      }
      secChat.append(sub);
    }
    container.append(secChat);

    // Section 5: Module Order, Visibility & 9 Color Pickers
    const secModules=mk('div','settings-section');
    secModules.append(mk('div','settings-sec-head',tr('模块顺序与配色','Modules & Colors','模組順序與配色')));
    const hiddenSet=new Set(prefs.barHidden);
    for(let i=0;i<prefs.barOrder.length;i++){
      const prefKey=prefs.barOrder[i],stripKey=toStripKey(prefKey);
      const line=mk('div','preference-row');
      const label=mk('label');
      const check=mk('input');check.type='checkbox';check.disabled=prefKey==='context';check.checked=!hiddenSet.has(prefKey);
      check.onchange=()=>{
        const next=new Set(prefs.barHidden);
        if(check.checked)next.delete(prefKey);else if(next.size<3)next.add(prefKey);else{check.checked=true;return;}
        update({barHidden:[...next]});
      };
      label.append(check,document.createTextNode(' '+cardName(stripKey)));
      const up=mk('button','','↑');up.type='button';up.setAttribute('aria-label',tr('上移','Move up ','上移')+cardName(stripKey));up.disabled=i===0;
      up.onclick=()=>{const next=[...prefs.barOrder];[next[i-1],next[i]]=[next[i],next[i-1]];update({barOrder:next});controls(container,{focusSetting:'modules',onLanguageChange});};
      const down=mk('button','','↓');down.type='button';down.setAttribute('aria-label',tr('下移','Move down ','下移')+cardName(stripKey));down.disabled=i===prefs.barOrder.length-1;
      down.onclick=()=>{const next=[...prefs.barOrder];[next[i+1],next[i]]=[next[i],next[i+1]];update({barOrder:next});controls(container,{focusSetting:'modules',onLanguageChange});};
      line.append(label,up,down);
      secModules.append(line);
    }

    const colorLabels={
      speed:tr('速度','Speed','速度'),
      token:tr('Token','Token','Token'),
      quota:tr('配额','Quota','配額'),
      context:tr('上下文','Context','上下文'),
      cacheHit:tr('缓存命中','Cache hit','快取命中'),
      cacheHitHigh:tr('高命中 (≥80%)','High hit (≥80%)','高命中 (≥80%)'),
      cacheHitMid:tr('中命中 (50-79%)','Mid hit (50-79%)','中命中 (50-79%)'),
      cacheHitLow:tr('低命中 (20-49%)','Low hit (20-49%)','低命中 (20-49%)'),
      cacheHitCold:tr('极低 (<20%)','Cold hit (<20%)','極低 (<20%)')
    };
    const colorDefaults={speed:'#007fce',token:'#007fce',quota:'#008bdd',context:'#64748b',cacheHit:'#007fce',cacheHitHigh:'#16a34a',cacheHitMid:'#315fc4',cacheHitLow:'#d97706',cacheHitCold:'#64748b'};
    const themeColors={speed:'--fg',token:'--fg',quota:'--blue',context:'--muted',
      cacheHit:prefs.cacheHitTone==='semantic'?'--pulse-success':'--blue',cacheHitHigh:'--pulse-success',
      cacheHitMid:'--blue',cacheHitLow:'--pulse-warning',cacheHitCold:'--muted'};
    const themeStyle=typeof getComputedStyle==='function'?getComputedStyle(host):null;
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=1;
    const swatch=canvas.getContext?.('2d',{willReadFrequently:true});
    const colorGrid=mk('div','settings-color-grid');colorGrid.dataset.settingKey='barColors';
    for(const slot of COLOR_SLOTS){
      const row=mk('div','color-slot-row');
      const lbl=mk('span','',colorLabels[slot]);
      const picker=mk('input');
      picker.type='color';
      let inherited=colorDefaults[slot];
      const themeColor=themeStyle?.getPropertyValue(themeColors[slot]).trim();
      if(themeColor&&swatch&&CSS.supports('color',themeColor)){
        swatch.clearRect(0,0,1,1);
        swatch.fillStyle=themeColor;
        swatch.fillRect(0,0,1,1);
        const bytes=swatch.getImageData(0,0,1,1).data;
        if(bytes[3]>0)inherited='#'+Array.from(bytes.slice(0,3),byte=>byte.toString(16).padStart(2,'0')).join('');
      }
      picker.value=prefs.barColors[slot]||inherited;
      picker.setAttribute('aria-label',colorLabels[slot]);
      picker.onchange=()=>{const next={...prefs.barColors,[slot]:picker.value};update({barColors:next});};
      const clr=mk('button','color-clear-btn','×');clr.type='button';clr.title=tr('跟随主题颜色','Use theme color','跟隨主題顏色');
      clr.hidden=!prefs.barColors[slot];
      clr.onclick=()=>{const next={...prefs.barColors};delete next[slot];update({barColors:next});controls(container,{focusSetting:'barColors',onLanguageChange});};
      row.append(lbl,picker,clr);
      colorGrid.append(row);
    }
    secModules.append(colorGrid);
    container.append(secModules);

    const footerRow=mk('div','settings-footer-row');
    const resetBtn=mk('button','settings-reset-btn',tr('恢复默认设置','Reset to defaults','恢復預設設定'));
    resetBtn.type='button';resetBtn.dataset.action='reset-prefs';
    resetBtn.onclick=()=>{resetDefaults();controls(container,{onLanguageChange});};
    footerRow.append(resetBtn);
    container.append(footerRow);

    if(focusSetting){
      const target=container.querySelector(`[data-setting-key="${CSS.escape(focusSetting)}"]`);
      if(target){
        target.classList.add('is-focused');
        target.scrollIntoView?.({block:'nearest'});
      }
    }
  }

  return {
    fit,observe,controls,detach,update,resetDefaults,
    get theme(){return prefs.theme;},
    get prefs(){return {...prefs,barOrder:[...prefs.barOrder],barHidden:[...prefs.barHidden],barColors:{...prefs.barColors},autoExpandKinds:[...prefs.autoExpandKinds]};}
  };
};
