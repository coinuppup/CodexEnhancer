// Ported from Antigravity Dashboard v1.0.34+ auto-expand blocks, adapted for Codex Desktop DOM.
// Browser-safe IIFE: zero top-level ESM import/export; compiles cleanly via new vm.Script(...).
(()=>{
  const KINDS=['hooks','work','tools','commands','thinking'];
  const DEFAULT_KINDS=['hooks','work','tools','commands'];
  const EXCLUDED_TESTIDS=new Set([
    'step-plan-chip','markdown-table-menu','model-selector-trigger','permissions-selector-trigger',
    'composer-footer','composer-toolbar','project-picker'
  ]);
  const RESPONSE_CONTAINER='[data-testid="agent-response"],article[data-turn-id],[data-turn-id],[data-message-id],[data-response-update-turn],[data-item-id]';
  const SCAN_SELECTOR='button[aria-expanded="false"],[role="button"][aria-expanded="false"],details:not([open])>summary';
  const OWN_SELECTOR='#codex-enhancer,#codex-enhancer-overlay,#codex-enhancer-dashboard,#ce-project-files,#ce-document-reader,[data-ce-strip],[data-ce-overlay],[data-ce-file-palette],[data-ce-dashboard-shortcut],[data-ce-turn]';

  function isOwnNode(node){
    if(!node||node.nodeType!==1)return false;
    try{return Boolean(node.matches?.(OWN_SELECTOR)||node.closest?.(OWN_SELECTOR));}
    catch{return false;}
  }

  function normalizeKinds(kinds){
    if(!Array.isArray(kinds))return [...DEFAULT_KINDS];
    const set=new Set(kinds.filter(k=>KINDS.includes(k)));
    return KINDS.filter(k=>set.has(k));
  }

  function labelText(el){
    return String(el?.innerText||el?.textContent||el?.getAttribute?.('aria-label')||'').replace(/\s+/g,' ').trim();
  }

  function isHookLabel(text){
    const compact=text.replace(/\s+/g,'').toLowerCase();
    return /^hook\s+json(?:\s|$)/i.test(text)||compact.startsWith('hookjson')||/\bhook\b/i.test(text);
  }

  function classifyBlock(el){
    if(!el||el.nodeType!==1||isOwnNode(el))return null;
    if(el.closest?.('form,[data-codex-composer-root],header,[role="banner"],nav,[role="navigation"],[role="menu"],[role="menubar"]'))return null;
    const isDetailsSummary=el.tagName==='SUMMARY'&&el.parentElement?.tagName==='DETAILS';
    if(!isDetailsSummary&&!el.matches?.('[aria-expanded]'))return null;
    const container=el.closest?.(RESPONSE_CONTAINER);
    if(!container)return null;

    const testId=el.getAttribute('data-testid')||el.parentElement?.getAttribute?.('data-testid')||'';
    if(EXCLUDED_TESTIDS.has(testId))return null;

    // Explicit testids (Dashboard + Codex Desktop variants)
    if(testId==='worked-for-collapsible'||/worked[-_]for|work[-_]summary/i.test(testId))return 'work';
    if(testId==='thinking-collapsible-trigger'||/thinking|reasoning/i.test(testId))return 'thinking';
    if(testId==='tool-group-collapsible'||testId==='progress-updates-collapsible'||testId==='subagent-group-collapsible'||/tool[-_]|subagent[-_]|progress[-_]updates|mcp[-_]/i.test(testId))return 'tools';
    if(testId==='run-command-step'||/command[-_]|shell[-_]|exec[-_]|terminal[-_]/i.test(testId))return 'commands';
    if(/hook/i.test(testId))return 'hooks';

    // Data-kind / item-type attributes used by Codex turn rows
    const kindAttr=(el.dataset?.blockKind||el.dataset?.itemType||el.closest?.('[data-item-type]')?.dataset?.itemType||'').toLowerCase();
    if(kindAttr){
      if(kindAttr.includes('hook'))return 'hooks';
      if(kindAttr.includes('reason')||kindAttr.includes('think'))return 'thinking';
      if(kindAttr.includes('command')||kindAttr.includes('shell')||kindAttr.includes('exec'))return 'commands';
      if(kindAttr.includes('tool')||kindAttr.includes('call')||kindAttr.includes('mcp')||kindAttr.includes('search')||kindAttr.includes('patch'))return 'tools';
      if(kindAttr.includes('work')||kindAttr.includes('step')||kindAttr.includes('progress'))return 'work';
    }

    // Structural parents
    if(el.closest?.('[data-testid="system-message-row"]')){
      return isHookLabel(labelText(el))?'hooks':'commands';
    }
    if(el.getAttribute('role')==='button'&&(el.closest?.('[data-step-index]')||el.parentElement?.matches?.('[data-testid="run-command-step"]'))){
      return 'commands';
    }

    // Textual fallback scoped strictly inside response containers
    const txt=labelText(el);
    if(!txt||txt.length>140)return null;
    if(isHookLabel(txt))return 'hooks';
    if(/^(?:thought|thinking|reasoned|reasoning|思考|推理)/i.test(txt))return 'thinking';
    if(/^(?:worked for|已工作|耗时|执行了|completed \d+ step)/i.test(txt))return 'work';
    if(/^(?:ran|run|running|executed|shell|command|terminal|运行|执行命令|终端)/i.test(txt))return 'commands';
    if(/^(?:used|called|explored|searched|edited|read|patch|tool|subagent|调用|工具|子任务|读取|搜索)/i.test(txt))return 'tools';
    return null;
  }

  function isVisible(el){
    if(!el?.isConnected||el.disabled||el.getAttribute?.('aria-disabled')==='true')return false;
    if(el.closest?.('[hidden],[inert],[aria-hidden="true"]'))return false;
    if(typeof el.checkVisibility==='function'){
      try{if(!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return false;}catch{}
    }
    if(typeof el.getBoundingClientRect==='function'){
      const rect=el.getBoundingClientRect();
      if(rect&&(rect.width===0&&rect.height===0))return false;
    }
    return true;
  }

  function modalOpen(doc){
    for(const el of doc.querySelectorAll('[role="dialog"][aria-modal="true"],[role="alertdialog"],[aria-modal="true"]')){
      if(!isOwnNode(el)&&isVisible(el))return true;
    }
    return false;
  }

  function installCodexAutoExpand(options={}){
    const doc=options.document||globalThis.document;
    const MutationObs=options.MutationObserver||globalThis.MutationObserver;
    const attempted=new WeakSet();
    const userCollapsed=new WeakSet();
    let enabled=Boolean(options.enabled);
    let kinds=normalizeKinds(options.kinds);
    let observer=null,scanTimer=0,clickListener=null,disposed=false;

    function rememberManualCollapse(event){
      const target=event.target;
      if(!target||target.nodeType!==1||isOwnNode(target))return;
      const trigger=target.closest?.('button[aria-expanded],[role="button"][aria-expanded],details>summary');
      if(!trigger||!classifyBlock(trigger))return;
      const isExpanded=trigger.tagName==='SUMMARY'
        ?Boolean(trigger.parentElement?.open)
        :trigger.getAttribute('aria-expanded')==='true';
      if(isExpanded)userCollapsed.add(trigger);
    }

    function mutationRelevant(record){
      if(isOwnNode(record.target))return false;
      const watch='[aria-expanded],details,summary,[data-testid="system-message-row"],[data-testid="run-command-step"],[role="dialog"],[role="alertdialog"],[aria-modal]';
      if(record.type==='attributes'){
        if(record.attributeName==='role'||record.attributeName==='aria-modal')return true;
        const el=record.target;
        if(!el||el.nodeType!==1)return false;
        if(el.closest?.('[role="dialog"],[role="alertdialog"],[aria-modal]'))return true;
        return Boolean(el.closest?.(RESPONSE_CONTAINER)&&(el.matches?.(watch)||el.querySelector?.(watch)));
      }
      for(const node of [...(record.addedNodes||[]),...(record.removedNodes||[])]){
        if(!node||node.nodeType!==1||isOwnNode(node))continue;
        if(node.matches?.(`${RESPONSE_CONTAINER},${watch}`)||node.querySelector?.(`${RESPONSE_CONTAINER},${watch}`))return true;
      }
      return false;
    }

    function scan(){
      if(disposed||!enabled||!doc||modalOpen(doc))return 0;
      const activeKinds=new Set(kinds);
      if(!activeKinds.size)return 0;
      let expandedCount=0;
      for(const trigger of doc.querySelectorAll(SCAN_SELECTOR)){
        const kind=classifyBlock(trigger);
        if(!kind||!activeKinds.has(kind))continue;
        if(attempted.has(trigger)||userCollapsed.has(trigger))continue;
        if(!isVisible(trigger))continue;
        attempted.add(trigger);
        if(trigger.tagName==='SUMMARY'&&trigger.parentElement?.tagName==='DETAILS'){
          trigger.parentElement.open=true;
        }else if(typeof trigger.click==='function'){
          trigger.click();
        }
        expandedCount++;
      }
      return expandedCount;
    }

    function scheduleScan(){
      if(scanTimer||disposed||!enabled)return;
      scanTimer=setTimeout(()=>{scanTimer=0;scan();},80);
    }

    function stop(){
      if(observer){observer.disconnect();observer=null;}
      if(clickListener&&doc){doc.removeEventListener('click',clickListener,true);clickListener=null;}
      clearTimeout(scanTimer);scanTimer=0;
    }

    function sync(prefs={}){
      if(disposed)return;
      if(typeof prefs.autoExpandBlocks==='boolean')enabled=prefs.autoExpandBlocks;
      else if(typeof prefs.enabled==='boolean')enabled=prefs.enabled;
      if(Array.isArray(prefs.autoExpandKinds))kinds=normalizeKinds(prefs.autoExpandKinds);
      else if(Array.isArray(prefs.kinds))kinds=normalizeKinds(prefs.kinds);
      if(!enabled){stop();return;}
      if(!observer&&typeof MutationObs==='function'&&doc?.documentElement){
        observer=new MutationObs(records=>{
          if(records.some(mutationRelevant))scheduleScan();
        });
        observer.observe(doc.documentElement,{
          childList:true,subtree:true,attributes:true,
          attributeFilter:['aria-expanded','open','aria-modal','role','class','hidden','style']
        });
      }
      if(!clickListener&&doc?.addEventListener){
        clickListener=rememberManualCollapse;
        doc.addEventListener('click',clickListener,true);
      }
      scheduleScan();
    }

    function dispose(){
      disposed=true;
      stop();
    }

    if(enabled)sync({enabled,kinds});
    return {
      sync,scan,dispose,
      get state(){return {enabled,kinds:[...kinds],observing:Boolean(observer)};}
    };
  }

  installCodexAutoExpand.classifyBlock=classifyBlock;
  globalThis.installCodexAutoExpand=installCodexAutoExpand;
})();
