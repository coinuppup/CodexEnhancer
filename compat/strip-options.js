globalThis.installCodexStripOptions = (strip, overlay, signal) => {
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
  function save(){localStorage.setItem('ce-strip-options',JSON.stringify({order,hidden:[...hidden],colors,collapsed,theme,cacheMode}));}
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
  function fit(){
    if(!footer)return;
    const host=strip.getRootNode().host;
    let room=footer.clientWidth;
    // Measure native siblings along the path to the footer, excluding the
    // editor above this row and the flexible column occupied by the strip.
    for(let item=host;item&&item!==footer;item=item.parentElement){
      const line=item.parentElement;
      if(!line)return;
      const style=getComputedStyle(line);
      room-=parseFloat(style.paddingLeft)||0;
      room-=parseFloat(style.paddingRight)||0;
      const siblings=[...line.children].filter(el=>el!==item&&el.getClientRects().length);
      for(const el of siblings){
        if(line===footer&&footer.hasAttribute('data-composer-footer-responsive')&&
           !el.matches('[data-composer-leading-controls],[data-composer-trailing-controls]'))continue;
        const rect=el.getBoundingClientRect(),css=getComputedStyle(el);
        room-=rect.width+(parseFloat(css.marginLeft)||0)+(parseFloat(css.marginRight)||0)+(parseFloat(style.columnGap)||0);
      }
    }
    density=collapsed?'icons':'full';apply();
    for(const next of ['compact','icons']){
      if(density==='icons'||strip.scrollWidth<=room)break;
      strip.dataset.density=density=next;
    }
    compact.textContent=density==='icons'?'‹':'›';
    compact.setAttribute('aria-expanded',String(density!=='icons'));
    host.style.maxWidth=Math.max(26,Math.floor(room))+'px';
  }
  const size=new ResizeObserver(fit);
  function observe(frame){
    if(frame!==footer){size.disconnect();footer=frame;size.observe(frame);}
    fit();
  }
  signal.addEventListener('abort',()=>size.disconnect(),{once:true});
  function controls(container){
    const make=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
    const row=make('div','');row.className='preference-row';
    const label=make('label',tr('主题','Theme','主題')+' '),select=make('select','');
    for(const [value,name] of [['auto',tr('跟随客户端','System','跟隨用戶端')],['light',tr('浅色','Light','淺色')],['dark',tr('深色','Dark','深色')]]){const option=make('option',name);option.value=value;option.selected=theme===value;select.append(option);}
    select.onchange=()=>{theme=select.value;save();fit();};label.append(select);row.append(label);container.append(row);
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
  return {fit,observe,controls};
};
