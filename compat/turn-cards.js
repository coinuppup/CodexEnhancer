globalThis.installCodexTurnCards=(opts={})=>{
  const STYLE_ID='ce-turn-summary-style';
  let activeId=null,lastEditor=null,lastSession=null;
  const hosts=new Map();

  function ensureStyle(){
    if(typeof document==='undefined'||!document.head||document.getElementById(STYLE_ID))return;
    const style=document.createElement('style');
    style.id=STYLE_ID;
    style.textContent=
      '.ce-turn-summary{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:6px 0 4px;color:var(--color-text-tertiary,GrayText);font:11.5px/1.5 system-ui,-apple-system,sans-serif;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}'+
      '.ce-turn-summary .ce-turn-text{min-width:0}'+
      '.ce-turn-summary .ce-turn-gear{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:4px;font-size:11px;line-height:1;opacity:0;cursor:pointer;color:inherit;transition:opacity 140ms ease,background-color 140ms ease;user-select:none}'+
      '.ce-turn-summary:hover .ce-turn-gear,.ce-turn-summary:focus-within .ce-turn-gear,.ce-turn-summary .ce-turn-gear:focus-visible{opacity:.78}'+
      '.ce-turn-summary .ce-turn-gear:hover{opacity:1;background:color-mix(in srgb,currentColor 12%,transparent)}';
    document.head.append(style);
  }

  function formatDuration(sec){
    if(typeof sec!=='number'||!Number.isFinite(sec)||sec<0)return '';
    if(sec===0)return '0s';
    if(sec<1)return `${Math.max(0.1,Math.round(sec*10)/10).toFixed(1)}s`;
    const whole=Math.round(sec);
    if(whole<60)return `${whole}s`;
    const h=Math.floor(whole/3600),m=Math.floor((whole%3600)/60),s=whole%60;
    if(h>0)return m>0?`${h}h ${m}m`:`${h}h`;
    return s>0?`${m}m ${s}s`:`${m}m`;
  }

  function isEnabled(){
    if(typeof opts.isEnabled==='function')return Boolean(opts.isEnabled());
    try{
      const raw=localStorage.getItem('ce-dashboard-prefs');
      if(raw){
        const parsed=JSON.parse(raw);
        if(parsed&&typeof parsed.turnFooter==='boolean')return parsed.turnFooter;
      }
    }catch{}
    return true;
  }

  function clear(){
    for(const node of hosts.values())node.remove();
    hosts.clear();
  }

  function render(editor,session){
    lastSession=session;
    if(activeId!==session?.id||lastEditor!==editor){clear();activeId=session?.id;lastEditor=editor;}
    if(!isEnabled()){clear();return;}
    if(!session||!editor)return;
    ensureStyle();
    const composer=globalThis.codexComposer;
    const pane=composer.pane(editor);
    const anchors=selector=>[...pane.querySelectorAll(selector)].filter(node=>composer.owns(editor,node));
    const rawLang=localStorage.getItem('ce-locale')||'zh';
    const lang=globalThis.__ceI18n?.shortLocale?globalThis.__ceI18n.shortLocale(rawLang):rawLang;
    const labels=lang==='en'
      ?['Input','Output','Cache','Avg','Duration','Turn footer settings']
      :lang==='tw'
        ?['輸入','輸出','快取','均速','耗時','回合摘要設定']
        :['输入','输出','缓存','均速','耗时','回合摘要设置'];
    const num=value=>Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(value);
    for(const turn of session.completedTurns||[]){
      let host=hosts.get(turn.id);
      if(!host?.isConnected){
        const answers=(turn.answerIds||[]).flatMap(id=>anchors(`[data-message-id="${CSS.escape(id)}"],[data-item-id="${CSS.escape(id)}"],[data-response-update-item="${CSS.escape(id)}"]`));
        const key=CSS.escape(turn.id);
        const anchor=answers.at(-1)||anchors(`[data-turn-id="${key}"],[data-response-update-turn="${key}"],[data-response-annotation-turn="${key}"]`).at(-1);
        if(!anchor)continue;
        host=document.createElement('div');
        host.className='ce-turn-summary';
        host.dataset.ceTurn=turn.id;
        const textSpan=document.createElement('span');
        textSpan.className='ce-turn-text';
        // Use <span role="button"> rather than <button> to preserve host/E2E clean-text contract.
        const gear=document.createElement('span');
        gear.className='ce-turn-gear';
        gear.setAttribute('role','button');
        gear.setAttribute('tabindex','0');
        gear.dataset.ceTurnSettings='turnFooter';
        gear.textContent='⚙';
        const open=event=>{
          event.stopPropagation();
          event.preventDefault();
          if(typeof opts.onOpenSettings==='function')opts.onOpenSettings('turnFooter',gear);
          else window.dispatchEvent(new CustomEvent('ce-open-settings',{detail:{focusSetting:'turnFooter',anchor:gear}}));
        };
        gear.addEventListener('click',open);
        gear.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){open(event);}});
        host.append(textSpan,gear);
        anchor.append(host);
        hosts.set(turn.id,host);
      }
      const parts=[
        turn.model,
        labels[0]+' '+num(turn.usage.input_tokens),
        labels[1]+' '+num(turn.usage.output_tokens),
        labels[2]+' '+(Number.isFinite(turn.hitRate)?turn.hitRate.toFixed(1)+'%':'—')
      ];
      if(Number.isFinite(turn.speed))parts.push(labels[3]+' '+turn.speed.toFixed(1)+' tok/s');
      const dur=formatDuration(turn.seconds);
      if(dur)parts.push(labels[4]+' '+dur);
      const value=parts.filter(Boolean).join(' · ');
      const textSpan=host.querySelector('.ce-turn-text');
      const gear=host.querySelector('.ce-turn-gear');
      if(textSpan&&textSpan.textContent!==value)textSpan.textContent=value;
      if(gear){
        gear.title=labels[5];
        gear.setAttribute('aria-label',labels[5]);
      }
    }
    for(const [id,node] of hosts)if(!node.isConnected)hosts.delete(id);
  }

  function refresh(){if(lastEditor&&lastSession)render(lastEditor,lastSession);}
  return {render,clear,refresh};
};
