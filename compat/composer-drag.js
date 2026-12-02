// Sources are native Codex controls; external DataTransfer payloads are never
// interpreted as local paths. The composer owns reference serialization.
function installComposerDrag(composer, signal) {
  const tabSelector = '[data-tab-id^="file:"],[data-tab-id^="text-editor:"],[data-tab-id^="artifact:"]';
  const rowSelector = '[data-app-action-sidebar-thread-id]';
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const marked = 'ce-composer-drag-target';
  const options = {capture:true, signal};
  let drag, highlighted, suppressClick, pendingTimer, noticeTimer, notice;

  function propsAt(element, find) {
    const key=Object.keys(element).find(name=>name.startsWith('__reactFiber$'));
    for(let node=element[key],depth=0;node&&depth<65;node=node.return,depth++){
      const result=find(node.memoizedProps||{});
      if(result)return result;
    }
  }
  function rootOf(editor) {
    return editor?.closest('[data-codex-composer-root],form')||editor;
  }
  function controllerOf(editor) {
    const root=rootOf(editor);
    for(const el of [editor,root,...root.querySelectorAll('[data-composer-navigation-target],button')]){
      if(!el.getClientRects().length)continue;
      const result=propsAt(el,p=>p.viewProps?.editor?.composerController||p.composerController||
        p.composerInput?.props?.children?.props?.composerController);
      if(result&&result.view&&!result.view.isDestroyed)return result;
    }
  }
  function fileDescriptor(id) {
    let path=id.slice(id.indexOf(':')+1).replace(/^local:/,'');
    // Current clients store a raw path. Decode once only when the whole
    // path is URI-encoded, so a file literally named "%20.txt" stays intact.
    if(/^(?:%2f|[a-z]%3a%(?:2f|5c)|%5c%5c)/i.test(path)){
      try{path=decodeURIComponent(path);}catch{return;}
    }
    return absoluteFile(path);
  }
  function absoluteFile(path) {
    if(typeof path!=='string')return;
    if(/^\/[a-z]:[\\/]/i.test(path))path=path.slice(1);
    if(!/^(?:\/|[a-z]:[\\/]|\\\\)/i.test(path)||/[\u0000-\u001f]/.test(path))return;
    const label=path.split(/[\\/]/).pop();
    if(label)return {kind:'file',path,fsPath:path,label,matchType:'file'};
  }
  function treeFile(event) {
    // A document-level listener sees FILE-TREE-CONTAINER, even when the user
    // grabs a filename. The composed path identifies the actual shadow row.
    const path=event.composedPath();
    const tree=path.find(el=>el.localName==='file-tree-container');
    if(!tree?.closest('[data-app-shell-tab-panel-controller=right]'))return;
    const row=path.find(el=>el.matches?.('[data-type=item][data-item-type=file][data-item-path]'));
    if(!row||row.getRootNode().host!==tree)return;
    if(path.slice(0,path.indexOf(row)).some(el=>el.matches?.('button,[role=button],input,[aria-haspopup],[data-item-action]')))return;

    const hostId=propsAt(tree,p=>p.hostId);
    if(hostId!=='local')return;
    const paths=propsAt(tree,p=>p.targetPathByDisplayPath);
    // Section and folder labels are localized. Only the host's mapping can
    // identify the file consistently in both Changed Files and All Files.
    const data=absoluteFile(paths?.get?.(row.dataset.itemPath));
    if(data)return {node:row,data};
  }
  function source(event) {
    const item=treeFile(event);
    if(item)return item;
    const target=event.target;
    if(!target?.closest||target.closest('input,textarea,[contenteditable=true],button[aria-haspopup],[role=menu], [data-tab-close]'))return;
    const button=target.closest('button');
    const tab=target.closest(tabSelector);
    if(tab?.closest('[data-app-shell-tab-controller=right]')&&
       (tab.matches('[role=tab]')||tab.querySelector('[role=tab]'))){
      if(button&&tab.contains(button)&&button!==tab&&!button.matches('[role=tab]'))return;
      const data=fileDescriptor(tab.dataset.tabId);
      if(data)return {node:tab,data};
    }
    const row=target.closest(rowSelector);
    if(!row?.closest('[data-app-action-sidebar-scroll]')||
       (button&&row.contains(button)&&button!==row&&!button.matches('[data-interactive-row-button]')))return;
    const host=row.dataset.appActionSidebarThreadHostId;
    if(host&&host!=='local')return;
    let id=row.dataset.appActionSidebarThreadId.replace(/^local:/,'');
    if(!uuid.test(id))id=propsAt(row,p=>[p.entry?.conversationId,p.conversationId].find(v=>typeof v==='string'&&uuid.test(v)));
    if(!id||!uuid.test(id))return;
    const title=(row.dataset.appActionSidebarThreadTitle||row.getAttribute('aria-label')||row.title||row.innerText||id).trim().slice(0,160);
    return {node:row,data:{kind:'thread',id,title}};
  }
  function targetAt(event) {
    const editor=composer.editor(),root=rootOf(editor);
    const hit=document.elementFromPoint(event.clientX,event.clientY);
    if(!editor||!hit||editor.closest('[inert],[aria-disabled=true]')||
       editor.matches(':disabled,[readonly],[contenteditable=false]'))return;
    if(!root.contains(hit)){
      // The native tab sorter covers the window and captures the pointer on
      // <html>. During that gesture the composer can disappear from hit tests.
      if(drag?.data.kind!=='file'||!drag.moved||document.querySelector('dialog[open],[aria-modal=true]'))return;
      if(getComputedStyle(hit).cursor==='grabbing')drag.shellCover=true;
      const captured=drag.shellCover&&(getComputedStyle(hit).cursor==='grabbing'||
        hit===document.documentElement||hit===document.body||
        (event.type==='pointerup'&&event.target===document.documentElement&&highlighted===root));
      const r=root.getBoundingClientRect();
      if(!captured||event.clientX<r.left||event.clientX>=r.right||event.clientY<r.top||event.clientY>=r.bottom)return;
    }
    const id=composer.thread(editor);
    const selected=document.querySelector('[data-app-action-sidebar-thread-selected="true"][data-app-action-sidebar-thread-host-id]');
    const host=editor.closest('[data-host-id]')?.dataset.hostId ||
      (selected?.dataset.appActionSidebarThreadId?.replace(/^local:/,'')===id && selected.dataset.appActionSidebarThreadHostId);
    if(host&&host!=='local')return;
    return {editor,root,id};
  }
  function highlight(root) {
    if(highlighted===root)return;
    highlighted?.classList.remove(marked);highlighted=root;root?.classList.add(marked);
  }
  function clear(){drag=null;highlight(null);}
  function report(editor) {
    notice?.remove();clearTimeout(noticeTimer);
    const lang=localStorage.getItem('ce-locale');
    notice=document.createElement('div');notice.className='ce-composer-drop-notice';notice.setAttribute('role','status');
    notice.textContent=lang==='en'?'This composer cannot add that reference.':lang==='tw'?'目前的輸入框無法加入此引用。':'当前输入框无法添加此引用。';
    const rect=rootOf(editor).getBoundingClientRect();
    notice.style.left=Math.max(8,rect.left)+'px';notice.style.bottom=Math.max(8,innerHeight-rect.top+6)+'px';
    document.body.append(notice);noticeTimer=setTimeout(()=>notice?.remove(),2200);
  }
  function addReference(destination,data){
    const {editor,id}=destination;
    if(signal.aborted||editor!==composer.editor()||id!==composer.thread(editor))return;
    if(data.kind==='thread'&&data.id===id)return;
    const ctl=controllerOf(editor),selection=ctl?.view?.state?.selection;
    if(!selection||ctl.view.editable===false)return report(editor);
    const pos=selection.to,range={range:{from:pos,to:pos}};
    try{
      if(data.kind==='file'&&typeof ctl.insertAtMention==='function'){
        let present=false;
        ctl.view.state.doc.descendants(node=>{
          if(node.type.name==='atMention'&&(node.attrs.fsPath||node.attrs.path)===data.fsPath)present=true;
        });
        if(!present)ctl.insertAtMention({path:data.path,fsPath:data.fsPath,label:data.label,matchType:'file'},range);
      }else if(data.kind==='thread'&&typeof ctl.insertAgentMention==='function'&&typeof ctl.getMentionedThreadReferences==='function'){
        if(ctl.getMentionedThreadReferences().some(r=>r.threadId===data.id&&(r.hostId??'local')==='local'))return;
        ctl.insertAgentMention({name:data.title,displayName:data.title,path:'thread://'+data.id+'?hostId=local'},range);
      }else return report(editor);
      ctl.view.focus();
    }catch{report(editor);}
  }
  function finish(event){
    const current=drag,dest=targetAt(event);
    clear();
    if(!current||!dest||dest.editor!==current.editor||dest.id!==current.id)return;
    suppressClick={node:current.node,until:performance.now()+450};
    // Let native pointer handlers finish before checking the current draft for duplicates.
    pendingTimer=setTimeout(()=>addReference(dest,current.data),0);
  }
  function moved(e){return Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>=8;}
  document.addEventListener('pointerdown',e=>{
    clear();suppressClick=null;
    if(!e.isTrusted||e.button!==0||e.isPrimary===false||e.pointerType==='touch')return;
    const item=source(e),editor=composer.editor();
    if(item&&editor)drag={...item,editor,id:composer.thread(editor),pointer:e.pointerId,x:e.clientX,y:e.clientY};
  },options);
  document.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.pointer||drag.html)return;
    if(!(e.buttons&1)){clear();return;}
    if(moved(e))drag.moved=true;
    if(drag.moved)highlight(targetAt(e)?.root);
  },options);
  document.addEventListener('pointerup',e=>{
    if(!drag||e.pointerId!==drag.pointer||drag.html)return;
    if(drag.moved||moved(e))finish(e);else clear();
  },options);
  document.addEventListener('dragstart',e=>{
    if(drag&&e.isTrusted&&source(e)?.node===drag.node)drag.html=true;
    else clear();
  },options);
  const nativeFile=e=>{
    const types=Array.from(e.dataTransfer?.types||[]);
    return types.includes('Files')||(types.includes('application/x-codex-workspace-file')&&
      drag?.node?.getRootNode().host?.localName!=='file-tree-container');
  };
  document.addEventListener('dragover',e=>{
    if(!drag?.html||nativeFile(e))return;
    const dest=targetAt(e);highlight(dest?.root);
    if(dest)e.preventDefault();
  },options);
  document.addEventListener('drop',e=>{
    if(!drag?.html)return;
    if(nativeFile(e)||!targetAt(e)){clear();return;}
    // We own this internal drop. In particular, keep a text/plain fallback
    // on its DataTransfer out of the native contenteditable.
    e.preventDefault();e.stopImmediatePropagation();finish(e);
  },options);
  document.addEventListener('click',e=>{
    if(suppressClick&&performance.now()<suppressClick.until&&e.composedPath().includes(suppressClick.node)){
      e.preventDefault();e.stopImmediatePropagation();
    }
  },options);
  document.addEventListener('pointercancel',()=>{if(!drag?.html)clear();},options);
  document.addEventListener('dragend',clear,options);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')clear();},options);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();},options);
  window.addEventListener('blur',clear,{signal});
  const style=document.createElement('style');
  style.textContent='.'+marked+'{outline:2px solid var(--color-text-link,#399ce6);outline-offset:2px}.ce-composer-drop-notice{position:fixed;z-index:9999;pointer-events:none;padding:5px 9px;border-radius:6px;background:Canvas;color:CanvasText;font:12px system-ui}';
  document.head.append(style);
  signal.addEventListener('abort',()=>{clear();clearTimeout(pendingTimer);clearTimeout(noticeTimer);notice?.remove();style.remove();},{once:true});
}
