globalThis.installCodexStripOptions = (strip, overlay, signal, onThemeChange, openDashboard) => {
  const keys=['speed','tokens','quota','context'];
  const tr=(zh,en,tw=zh)=>{const l=localStorage.getItem('ce-locale');return l==='en'?en:l==='tw'?tw:zh;};
  const name=key=>({speed:tr('速度','Speed'),tokens:tr('Token / 缓存','Token / cache','Token / 快取'),quota:tr('剩余额度','Remaining quota','剩餘額度'),context:tr('上下文','Context','上下文')})[key];
  let data={};
  try{data=JSON.parse(localStorage.getItem('ce-strip-options'))||{};}catch{}
  const saved=Array.isArray(data.order)?data.order:[];
  const order=[...new Set([...saved.filter(k=>keys.includes(k)&&k!=='context'),...keys.filter(k=>k!=='context'),'context'])];
  const hidden=new Set(Array.isArray(data.hidden)?data.hidden.filter(k=>keys.includes(k)&&k!=='context'):[]);
  const colors=data.colors&&typeof data.colors==='object'?data.colors:{};
  // Older single-ring mode represented a different layout. Start expanded on upgrade.
  let collapsed=data.collapsed===true;
  let cacheMode=['total','hit'].includes(data.cacheMode)?data.cacheMode:'both';
  let theme=['light','dark'].includes(data.theme)?data.theme:'auto';
  let density='full';
  const compact=document.createElement('button');
  compact.type='button';compact.title='展开或收起指标';compact.setAttribute('aria-label',compact.title);
  compact.dataset.toggle='';compact.onclick=()=>{collapsed=!collapsed;save();fit();};
  function save(){
    const options={order:[...order],hidden:[...hidden],colors:{...colors},collapsed,theme,cacheMode};
    localStorage.setItem('ce-strip-options',JSON.stringify(options));
    window.dispatchEvent(new CustomEvent('ce-strip-options',{detail:options}));
  }
  window.addEventListener('ce-strip-options',({detail})=>{
    order.splice(0,order.length,...detail.order);
    hidden.clear();for(const key of detail.hidden)hidden.add(key);
    Object.assign(colors,detail.colors);
    ({collapsed,theme,cacheMode}=detail);onThemeChange();fit();
  },{signal});
  function apply(){
    for(const el of [strip.getRootNode().host,overlay]) el.dataset.preferredTheme=theme;
    strip.dataset.cacheMode=cacheMode;strip.dataset.density=density;
    for(const button of strip.querySelectorAll('[data-card]')){
      const key=button.dataset.card;
      button.hidden=hidden.has(key);button.style.order=String(order.indexOf(key));
      button.title=name(key);
      button.setAttribute('aria-label',name(key)+' '+button.textContent);
      if(/^#[a-f0-9]{6}$/i.test(colors[key]))button.style.setProperty('--chip-color',colors[key]);
      else button.style.removeProperty('--chip-color');
    }
    compact.title=tr('展开或收起指标','Expand or collapse metrics','展開或收起指標');compact.setAttribute('aria-label',compact.title);compact.textContent=density==='icons'?'‹':'›';compact.setAttribute('aria-expanded',String(density!=='icons'));
    compact.style.order='-1';if(compact.parentNode!==strip)strip.append(compact);

  }
  let footer=null;
  const observed=new Set();
  const host=strip.getRootNode().host;
  // When the native toolbar needs the entire row, keep one dashboard button
  // in normal document flow above it, away from both the editor and Send.
  const fallback=document.createElement('button');
  fallback.type='button';fallback.dataset.ceDashboardShortcut='';
  fallback.style.cssText='display:flex;align-items:center;justify-content:center;align-self:flex-end;margin-inline-start:auto;width:24px;height:22px;padding:0;border:0;border-radius:4px;background:transparent;color:inherit;cursor:pointer';
  const ring=document.createElement('span');
  ring.setAttribute('aria-hidden','true');
  ring.style.cssText='width:12px;height:12px;border:2px solid currentColor;border-inline-end-color:transparent;border-radius:50%;box-sizing:border-box';
  fallback.append(ring);
  fallback.onclick=openDashboard;
  function fits(){
    const boundary=footer.getBoundingClientRect();
    const composer=footer.closest('[data-codex-composer-root],form');
    const outer=composer?.getBoundingClientRect()||boundary;
    const left=Math.max(boundary.left,outer.left),right=Math.min(boundary.right,outer.right);
    const box=strip.getBoundingClientRect();
    if(box.left<left-1||box.right>right+1||strip.scrollWidth>strip.clientWidth+1)return false;
    for(let line=host.parentElement;line;line=line.parentElement){
      if(line.clientWidth&&line.scrollWidth>line.clientWidth+1)return false;
      if(line===footer)break;
    }
    // Some desktop layouts position native actions in a separate grid cell.
    // A width sum misses overlapping cells and clipped model/voice controls.
    for(const control of footer.querySelectorAll('button,[data-composer-navigation-target]')){
      const r=control.getBoundingClientRect();
      if(!r.width||!r.height||r.bottom<=box.top||r.top>=box.bottom)continue;
      if(r.right>right+1||r.left<left-1||(r.left<box.right-1&&r.right>box.left+1))return false;
      if(control.clientWidth&&control.scrollWidth>control.clientWidth+1)return false;
    }
    return true;
  }
  function fit(){
    if(!host.isConnected)return;
    host.removeAttribute('data-no-room');
    apply();
    if(!footer)return;
    for(const mode of collapsed?['icons','single']:['full','icons','single']){
      strip.dataset.density=density=mode;
      if(fits())break;
      if(mode==='single')host.setAttribute('data-no-room','');
    }
    if(host.hasAttribute('data-no-room')){
      fallback.title=tr('打开用量仪表盘','Open usage dashboard','開啟用量儀表板');
      fallback.setAttribute('aria-label',fallback.title);
      if(footer.previousElementSibling!==fallback)footer.before(fallback);
    }else fallback.remove();
    compact.textContent=density==='full'?'›':'‹';
    compact.setAttribute('aria-expanded',String(density==='full'));
  }
  const size=new ResizeObserver(fit);
  function observe(frame){
    footer=frame;
    const targets=new Set([frame,frame.closest('[data-codex-composer-root],form'),
      ...frame.querySelectorAll('button,[data-composer-navigation-target],[data-composer-leading-controls],[data-composer-trailing-controls]')].filter(Boolean));
    for(const el of observed)if(!targets.has(el)){size.unobserve(el);observed.delete(el);}
    for(const el of targets)if(!observed.has(el)){observed.add(el);size.observe(el);}
    fit();
  }
  function detach(){size.disconnect();observed.clear();fallback.remove();footer=null;}
  signal.addEventListener('abort',detach,{once:true});
  function controls(container){
    const make=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
    const row=make('div','');row.className='preference-row';
    const label=make('label',tr('主题','Theme','主題')+' '),select=make('select','');
    for(const [value,name] of [['auto',tr('跟随客户端','Follow Codex','跟隨用戶端')],['light',tr('浅色','Light','淺色')],['dark',tr('深色','Dark','深色')]]){const option=make('option',name);option.value=value;option.selected=theme===value;select.append(option);}
    select.onchange=()=>{theme=select.value;save();onThemeChange();fit();};label.append(select);row.append(label);container.append(row);
    const cacheLabel=make('label',tr('缓存显示 ','Cache display ','快取顯示 ')),cache=make('select','');
    for(const [value,label] of [['total',tr('仅总量','Total only','僅總量')],['both',tr('总量和命中率','Total and hit rate','總量與命中率')],['hit',tr('仅命中率','Hit rate only','僅命中率')]]){
      const option=make('option',label);option.value=value;option.selected=value===cacheMode;cache.append(option);
    }
    cache.onchange=()=>{cacheMode=cache.value;save();fit();};cacheLabel.append(cache);container.append(cacheLabel);
    for(const key of order){
      const line=make('div','');line.className='preference-row';
      const label=make('label',''),check=make('input','');check.type='checkbox';check.disabled=key==='context';check.checked=!hidden.has(key);
      check.onchange=()=>{if(check.checked)hidden.delete(key);else if(hidden.size<3)hidden.add(key);else check.checked=true;save();fit();};
      label.append(check,document.createTextNode(name(key)));line.append(label);
      const color=make('input','');color.type='color';color.value=colors[key]||'#448ac5';color.setAttribute('aria-label',name(key)+tr('颜色',' color','顏色'));color.onchange=()=>{colors[key]=color.value;save();fit();};line.append(color);
      const up=make('button','↑');up.type='button';up.setAttribute('aria-label',tr('上移','Move up ','上移')+name(key));up.disabled=order[0]===key||key==='context';
      up.onclick=()=>{const i=order.indexOf(key);if(i>0)[order[i-1],order[i]]=[order[i],order[i-1]];save();fit();container.replaceChildren();controls(container);};line.append(up);container.append(line);
    }
  }
  return {fit,observe,controls,detach,get theme(){return theme;}};
};
