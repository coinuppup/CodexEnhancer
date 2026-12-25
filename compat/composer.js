// Codex keeps inactive chats mounted. Resolve the editor and its thread together.
globalThis.codexComposer = (() => {
  const uuid=/^(?:local:)?([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i;
  const id=value=>uuid.exec(value||'')?.[1]?.toLowerCase()||null;
  function visible(el) {
    if(!el||el.closest('[hidden],[inert],[aria-hidden="true"],[data-app-shell-active-page="false"]'))return false;
    const r=el.getBoundingClientRect();
    return r.width>0 && r.height>0 && r.bottom>0 && r.top<innerHeight &&
      r.right>0 && r.left<innerWidth && getComputedStyle(el).visibility==='visible';
  }
  function editors() {
    let items=[...document.querySelectorAll('[data-codex-composer]')];
    if(!items.some(visible))items=[...document.querySelectorAll('#prompt-textarea,.ProseMirror,form textarea,form [contenteditable="true"]')];
    const roots=new Map();
    for(const el of items)if(visible(el)&&!el.matches(':disabled,[aria-disabled="true"]')){
      const root=composerRoot(el),previous=roots.get(root);
      if(!previous||previous.contains(el))roots.set(root,el);
    }
    return [...roots.values()];
  }
  function composerRoot(el){
    return el?.closest('[data-codex-composer-root],form')||el;
  }
  function main(el){
    return el.closest('[data-app-shell-focus-area]')?.dataset.appShellFocusArea==='main'&&
      !el.closest('[data-app-shell-tab-panel-controller="right"]');
  }
  function pane(el){
    return el.closest('[data-includes-composer]')||
      el.closest('[data-conversation-id],[data-thread-id],[data-app-shell-focus-area]')||composerRoot(el);
  }
  function editor() {
    const items=editors();
    if(items.length===1)return items[0];
    const focused=items.find(el=>el.contains(document.activeElement));
    if(focused)return focused;
    const primary=items.filter(main);
    return primary.length===1?primary[0]:null;
  }
  function openThread(value){
    const target=id(value);
    if(!target)return false;
    const rows=document.querySelectorAll('[data-app-action-sidebar-thread-id][data-app-action-sidebar-thread-host-id="local"]');
    const row=[...rows].find(node=>id(node.dataset.appActionSidebarThreadId)===target&&visible(node)&&!node.matches(':disabled,[aria-disabled="true"]'));
    if(!row)return false;
    row.click();
    return true;
  }
  function contextRings(scope){
    const trailing=scope.matches('[data-composer-trailing-controls]')?scope:
      scope.querySelector('[data-composer-trailing-controls]')||scope;
    const rings=trailing.querySelectorAll('[data-testid*="context-usage"],[aria-label]:is([role="img"],[role="progressbar"],[data-state])');
    return [...rings].filter(node=>!node.closest('[hidden],[inert],[aria-hidden="true"]')&&
      (node.matches('[data-testid*="context-usage"]')||node.querySelector('svg circle[stroke-dashoffset]')||
       /context\s*(?:window|usage)|上下文|コンテキスト|컨텍스트/i.test(node.getAttribute('aria-label')||'')&&node.querySelector('svg')));
  }
  function inlineSlot(el) {
    const footer=el?.closest('[data-composer-footer-responsive]')||
      el?.closest('[data-codex-composer-root]')?.querySelector('[data-composer-footer-responsive]');
    if(footer){
      const trailing=footer.querySelector('[data-composer-trailing-controls]');
      const model=[...(trailing?.querySelectorAll('[data-composer-navigation-target="model"],[data-composer-navigation-target="reasoning"]')||[])].find(visible);
      const rings=contextRings(footer);
      // The native ring shares the model row. Insert the strip ahead of both
      // so the ring stays at the right edge of the metrics without moving it.
      for(let before=model;before&&before!==trailing;before=before.parentElement){
        const line=before.parentElement,css=getComputedStyle(line);
        if(css.display.includes('flex')&&css.flexDirection==='row'){
          for(let sibling=before.previousElementSibling;sibling;sibling=sibling.previousElementSibling){
            if(rings.some(ring=>sibling.contains(ring)))return {line,before:sibling,footer,placement:'inline'};
          }
          if(css.justifyContent.includes('end'))return {line,before,footer,placement:'inline'};
        }
      }
      const line=trailing?.firstElementChild;
      if(line)return {line,before:[...line.children].find(child=>!child.hasAttribute('data-ce-strip'))||null,footer,placement:'inline'};
      return {line:footer,before:null,footer:null,placement:'inline'};
    }
    const root=composerRoot(el);
    const line=root?.querySelector('[data-testid="composer-footer"],[data-testid="composer-toolbar"],[role="toolbar"]');
    if(line)return {line,before:null,footer:line,placement:'inline'};
    return root&&root!==el?{line:root,before:null,footer:null,placement:'inline'}:null;
  }
  function canMountFooter(container){
    if(!container||container===document.body||container===document.documentElement)return false;
    const css=getComputedStyle(container);
    if(['flex','inline-flex'].includes(css.display)&&!css.flexDirection.startsWith('column'))return false;
    if(css.display==='grid'&&css.gridAutoFlow.startsWith('column'))return false;
    return true;
  }
  function topbarAnchor(el){
    const boundary=pane(el);
    const useWindowHeader=main(el)||editors().length<=1;
    const selectors='[data-app-shell-header],[data-testid="conversation-header"],header,[role="banner"]';
    for(const scope of useWindowHeader?[boundary,document]:[boundary]){
      const candidate=[...(scope?.querySelectorAll?.(selectors)||[])].find(node=>{
        if(!visible(node))return false;
        const r=node.getBoundingClientRect();
        return r.top<120&&r.height>=24&&r.height<=80&&r.width>=160;
      });
      if(candidate)return {line:candidate,before:null,footer:null,placement:'topbar',topbarMode:'titlebar'};
    }
    if(useWindowHeader){
      return {line:document.body,before:null,footer:null,placement:'topbar',topbarMode:'fixed'};
    }
    return null;
  }
  function slot(el,placement='inline') {
    if(!el)return null;
    if(placement==='topbar'){
      const top=topbarAnchor(el);
      if(top)return top;
    }
    if(placement==='footer'){
      const base=inlineSlot(el);
      const container=base?.footer?.parentElement||composerRoot(el);
      if(base&&canMountFooter(container)){
        return {line:container,before:base.footer?.nextSibling||null,footer:container,placement:'footer'};
      }
    }
    return inlineSlot(el);
  }
  function quotaLeftSlot(el) {
    if(!el)return null;
    const footer=el.closest('[data-composer-footer-responsive]')||
      el.closest('[data-codex-composer-root]')?.querySelector('[data-composer-footer-responsive]')||
      composerRoot(el)?.querySelector('[data-testid="composer-footer"],[data-testid="composer-toolbar"],[role="toolbar"]');
    if(!footer)return null;
    const leading=footer.querySelector('[data-composer-leading-controls]');
    if(leading&&(visible(leading)||[...leading.children].some(visible))){
      const first=[...leading.children].find(child=>!child.hasAttribute('data-ce-quota-left'));
      return {line:leading,before:first||null,footer};
    }
    const first=[...footer.children].find(child=>!child.hasAttribute('data-ce-quota-left')&&!child.hasAttribute('data-ce-strip'));
    return {line:footer,before:first||null,footer};
  }
  function unique(root,selector,attribute,filter=()=>true){
    const ids=new Set(Array.from(root?.querySelectorAll(selector)||[]).filter(filter).map(el=>id(el.getAttribute(attribute))).filter(Boolean));
    return ids.size===1?[...ids][0]:null;
  }
  function owns(el,node){
    const boundary=pane(el);
    const owner=node.closest('[data-includes-composer],[data-app-shell-focus-area]');
    return boundary.contains(node)&&(!owner||owner===boundary||owner.contains(boundary));
  }
  function workspace(el){
    const boundary=pane(el);
    for(let node=el;node;node=node.parentElement){
      for(const key of ['workspaceRoot','projectRoot','workingDirectory','cwd']){
        if(node.dataset[key])return node.dataset[key];
      }
      if(node===boundary)break;
    }
    // New drafts expose the local path on the project picker, a sibling of the editor.
    const root=composerRoot(el);
    const picker=root.querySelector('[data-chatgpt-project-picker]');
    for(const trigger of picker?[picker]:root.querySelectorAll('button[aria-label][data-state]')){
      const key=Object.keys(trigger).find(name=>name.startsWith('__reactFiber$'));
      for(let fiber=trigger[key];fiber&&fiber.stateNode!==root;fiber=fiber.return){
        const path=fiber.memoizedProps?.worktreeEnvironmentWorkspaceRoot;
        if(typeof path==='string'&&path)return path;
      }
    }
    // React attaches the draft's workspace to components within this pane.
    for(const node of [el,composerRoot(el),boundary]){
      const key=Object.keys(node).find(name=>name.startsWith('__reactFiber$'));
      for(let fiber=node[key];fiber;fiber=fiber.return){
        if(fiber.stateNode===boundary&&node!==boundary)break;
        const p=fiber.memoizedProps;
        for(const path of [p?.workspaceRoot,p?.projectRoot,p?.cwd,p?.workingDirectory,p?.composerInput?.props?.cwd]){
          if(typeof path==='string'&&path)return path;
        }
        if(fiber.stateNode===boundary)break;
      }
    }
    return null;
  }
  function thread(el=editor()) {
    if(!el)return null;
    const boundary=pane(el);
    const owner=el.closest('[data-conversation-id],[data-thread-id]');
    const direct=id(owner?.dataset.conversationId)||id(owner?.dataset.threadId);
    if(direct&&(boundary.contains(owner)||owner.contains(boundary)&&!el.closest('[data-app-shell-tab-panel-controller="right"]')))return direct;
    // The host can keep this marker in a zero-height container above the editor.
    for(const attr of ['data-above-composer-conversation-id','data-response-update-thread','data-response-annotation-conversation']){
      const value=unique(boundary,'['+attr+']',attr,node=>owns(el,node));if(value)return value;
    }
    // Only the primary page owns the window URL and selected sidebar row.
    const area=el.closest('[data-app-shell-focus-area]');
    const routeOwner=main(el)||!area&&!el.closest('[data-composer-placement="side"],[data-app-shell-tab-panel-controller="right"]')&&editors().length===1;
    if(!routeOwner)return null;
    const route=location.pathname.match(/^(?:\/(?:c|thread|threads|conversation|local))*\/([\da-f-]{36})\/?$/i);
    if(route&&id(route[1]))return id(route[1]);
    if(!el.closest('[data-rail-home-surface="local-thread"]'))return null;
    return unique(document,'[data-app-action-sidebar-thread-selected="true"][data-app-action-sidebar-thread-host-id="local"]','data-app-action-sidebar-thread-id');
  }
  return {editor,editors,root:composerRoot,pane,main,owns,slot,quotaLeftSlot,thread,workspace,openThread,contextRings,visible};
})();
