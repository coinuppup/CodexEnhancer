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
  function editor() {
    let items=[...document.querySelectorAll('[data-codex-composer]')];
    if(!items.length)items=[...document.querySelectorAll('#prompt-textarea,.ProseMirror,form textarea,form [contenteditable="true"]')];
    items=items.filter(el=>visible(el)&&!el.matches(':disabled,[aria-disabled="true"]'));
    if(items.length===1)return items[0];
    const focused=items.find(el=>el.contains(document.activeElement));
    if(focused)return focused;
    const main=items.filter(el=>el.closest('[data-composer-placement="thread"]')&&el.closest('[data-app-shell-focus-area="main"]'));
    return main.length===1?main[0]:null;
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
      return line?{line,before:[...line.children].find(child=>child.id!=='codex-enhancer')||null,footer}:null;
    }
    const line=el?.closest('form')?.querySelector('[data-testid="composer-footer"],[data-testid="composer-toolbar"],[role="toolbar"]');
    return line?{line,before:null,footer:line}:null;
  }
  function unique(root,selector,attribute){
    const ids=new Set(Array.from(root?.querySelectorAll(selector)||[],el=>id(el.getAttribute(attribute))).filter(Boolean));
    return ids.size===1?[...ids][0]:null;
  }
  function thread(el=editor()) {
    if(!el)return null;
    const owner=el.closest('[data-conversation-id],[data-thread-id]');
    const direct=id(owner?.dataset.conversationId)||id(owner?.dataset.threadId);
    if(direct)return direct;
    const pane=el.closest('[data-includes-composer]')||el.closest('[data-app-shell-focus-area="main"]');
    // The host can keep this marker in a zero-height container above the editor.
    for(const attr of ['data-above-composer-conversation-id','data-response-update-thread','data-response-annotation-conversation']){
      const value=unique(pane,'['+attr+']',attr);if(value)return value;
    }
    const route=location.pathname.match(/^(?:\/(?:c|thread|threads|conversation|local))*\/([\da-f-]{36})\/?$/i);
    if(route&&id(route[1]))return id(route[1]);
    if(!el.closest('[data-rail-home-surface="local-thread"]'))return null;
    return unique(document,'[data-app-action-sidebar-thread-selected="true"][data-app-action-sidebar-thread-host-id="local"]','data-app-action-sidebar-thread-id');
  }
  return {editor,slot,thread};
})();
