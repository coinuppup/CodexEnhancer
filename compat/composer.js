// Codex keeps inactive chats mounted. Resolve the editor and its thread together.
globalThis.codexComposer = (() => {
  const uuid=/^(?:local:)?([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i;
  const id=value=>uuid.exec(value||'')?.[1]?.toLowerCase()||null;
  function visible(el) {
    if(el.closest('[hidden],[inert],[aria-hidden="true"],[data-app-shell-active-page="false"]'))return false;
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
  function slot(el) {
    const footer=el?.closest('[data-composer-footer-responsive]')||
      el?.closest('[data-codex-composer-root]')?.querySelector('[data-composer-footer-responsive]');
    if(footer){
      const trailing=footer.querySelector('[data-composer-trailing-controls]');
      const model=[...(trailing?.querySelectorAll('[data-composer-navigation-target="model"],[data-composer-navigation-target="reasoning"]')||[])].find(visible);
      // Keep the native context ring and model picker together as one control.
      for(let before=model;before&&before!==trailing;before=before.parentElement){
        const line=before.parentElement,css=getComputedStyle(line);
        if(css.display.includes('flex')&&css.flexDirection==='row'&&css.justifyContent.includes('end'))
          return {line,before,footer};
      }
      const line=trailing?.firstElementChild;
      if(line)return {line,before:[...line.children].find(child=>!child.hasAttribute('data-ce-strip'))||null,footer};
      return {line:footer,before:null,footer:null};
    }
    const root=composerRoot(el);
    const line=root?.querySelector('[data-testid="composer-footer"],[data-testid="composer-toolbar"],[role="toolbar"]');
    if(line)return {line,before:null,footer:line};
    return root&&root!==el?{line:root,before:null,footer:null}:null;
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
  return {editor,editors,root:composerRoot,pane,main,owns,slot,thread,workspace};
})();
