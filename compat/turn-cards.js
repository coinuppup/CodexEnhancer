globalThis.installCodexTurnCards=()=>{
  let activeId=null,lastEditor;
  const hosts=new Map();
  function clear(){for(const node of hosts.values())node.remove();hosts.clear();}
  function render(editor,session){
    if(activeId!==session?.id||lastEditor!==editor){clear();activeId=session?.id;lastEditor=editor;}
    if(!session||!editor)return;
    const composer=globalThis.codexComposer;
    const pane=composer.pane(editor);
    const anchors=selector=>[...pane.querySelectorAll(selector)].filter(node=>composer.owns(editor,node));
    const lang=localStorage.getItem('ce-locale')||'zh';
    const labels=lang==='en'?['Input','Output','Cache','Avg']:lang==='tw'?['輸入','輸出','快取','均速']:['输入','输出','缓存','均速'];
    const num=value=>Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(value);
    for(const turn of session.completedTurns||[]){
      let host=hosts.get(turn.id);
      if(!host?.isConnected){
        const answers=(turn.answerIds||[]).flatMap(id=>anchors(`[data-message-id="${CSS.escape(id)}"],[data-item-id="${CSS.escape(id)}"],[data-response-update-item="${CSS.escape(id)}"]`));
        const key=CSS.escape(turn.id);
        const anchor=answers.at(-1)||anchors(`[data-turn-id="${key}"],[data-response-update-turn="${key}"],[data-response-annotation-turn="${key}"]`).at(-1);
        if(!anchor)continue;
        host=document.createElement('div');host.className='ce-turn-summary';host.dataset.ceTurn=turn.id;
        host.style.cssText='display:block;margin:6px 0 4px;color:var(--color-text-tertiary,GrayText);font:11.5px/1.5 system-ui;font-variant-numeric:tabular-nums;overflow-wrap:anywhere';
        anchor.append(host);hosts.set(turn.id,host);
      }
      const parts=[turn.model,labels[0]+' '+num(turn.usage.input_tokens),labels[1]+' '+num(turn.usage.output_tokens),labels[2]+' '+turn.hitRate.toFixed(1)+'%'];
      if(Number.isFinite(turn.speed))parts.push(labels[3]+' '+turn.speed.toFixed(1)+' tok/s');
      const value=parts.filter(Boolean).join(' · ');if(value!==host.textContent)host.textContent=value;
    }
    for(const [id,node] of hosts)if(!node.isConnected)hosts.delete(id);
  }
  return {render,clear};
};
