// Sources are native Codex controls; external DataTransfer payloads are never
// interpreted as local paths. The composer owns reference serialization.
function isLocalFileComposer(editor,id){
  const selected=document.querySelector('[data-app-action-sidebar-thread-selected="true"][data-app-action-sidebar-thread-host-id]');
  const host=editor.closest('[data-host-id]')?.dataset.hostId ||
    (selected&&selected.dataset.appActionSidebarThreadId?.split(':').at(-1)===id&&selected.dataset.appActionSidebarThreadHostId);
  return !host||host==='local';
}

function hasReferenceControl(path) {
  return /[\u0000-\u001f\u007f-\u009f]/.test(path);
}

function installComposerDrag(composer, signal, paletteRows) {
  const tabSelector = '[data-tab-id^="file:"],[data-tab-id^="text-editor:"],[data-tab-id^="artifact:"]';
  const rowSelector = '[data-app-action-sidebar-thread-id]';
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const marked = 'ce-composer-drag-target';
  const options = {capture:true, signal};
  const currentEditor=()=>composer.paletteOwner?.()||composer.editor();
  let preview, drag, highlighted, suppressClick, noticeTimer, notice;

  window.addEventListener('ce-theme',event=>{
    if(preview)preview.dataset.theme=event.detail;
  },{signal});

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
    return pathReference(path);
  }
  function pathReference(path,matchType='file') {
    if(typeof path!=='string')return;
    if(/^Win/i.test(navigator.platform)&&/^\/[a-z]:[\\/]/i.test(path))path=path.slice(1);
    if(!/^(?:\/|[a-z]:[\\/]|\\\\)/i.test(path)||hasReferenceControl(path))return;
    const components=path.startsWith('/')?path.split('/'):path.split(/[\\/]/);
    const label=components.filter(Boolean).at(-1)||path;
    return {kind:'path',path,fsPath:path,label,matchType};
  }
  function treeItem(event) {
    // A document-level listener sees FILE-TREE-CONTAINER, even when the user
    // grabs a filename. The composed path identifies the actual shadow row.
    const path=event.composedPath();
    const tree=path.find(el=>el.localName==='file-tree-container');
    if(!tree?.closest('[data-app-shell-tab-panel-controller=right]'))return;
    const row=path.find(el=>el.matches?.('[data-type=item][data-item-type][data-item-path]'));
    if(!row||row.getRootNode().host!==tree)return;
    if(path.slice(0,path.indexOf(row)).some(el=>el.matches?.('button,[role=button],input,[aria-haspopup],[data-item-action]')))return;

    const hostId=propsAt(tree,p=>p.hostId);
    if(hostId!=='local')return;
    const paths=propsAt(tree,p=>p.targetPathByDisplayPath);
    // Section and folder labels are localized. Only the host's mapping can
    // identify the file consistently in both Changed Files and All Files.
    const type=row.dataset.itemType;
    if(!['file','folder','directory'].includes(type))return;
    const key=row.dataset.itemPath;
    const mapped=paths?.get?.(key)??(type!=='file'?paths?.get?.(key.replace(/\/$/,'')):null);
    const data=pathReference(mapped,type==='file'?'file':'directory');
    if(data)return {node:row,data};
  }
  function source(event) {
    const item=treeItem(event);
    if(item)return item;
    const target=event.target;
    if(!target?.closest||target.closest('input,textarea,[contenteditable=true],button[aria-haspopup],[role=menu], [data-tab-close]'))return;
    const paletteRow=event.composedPath().find(el=>paletteRows.has(el));
    if(paletteRow){
      const entry=paletteRows.get(paletteRow);
      if(entry.editor!==currentEditor()||entry.thread!==composer.thread(entry.editor))return;
      const data=pathReference(entry.path,entry.matchType);
      if(data)return {node:paletteRow,data,palette:paletteRow.getRootNode().host};
    }
    const link=target.closest('[data-file-reference][data-prompt-link-href],a[href^="file:"]');
    if(link){
      let path=link.dataset.promptLinkHref||link.getAttribute('href');
      if(/^file:/i.test(path)){
        try{
          const url=new URL(path);
          if(url.hostname&&url.hostname!=='localhost')return;
          path=decodeURIComponent(url.pathname);
          if(/^\/[a-z]:\//i.test(path))path=path.slice(1);
        }catch{return;}
      }
      if(path&&!path.startsWith('//')){
        const directory=path.startsWith('/')?path.endsWith('/'):/[\\/]$/.test(path);
        const data=pathReference(path,directory?'directory':'file');
        if(data)return {node:link,data};
      }
    }
    const button=target.closest('button');
    const tab=target.closest(tabSelector);
    if(tab?.closest('[data-app-shell-tab-controller=right]')&&
       (tab.matches('[role=tab]')||tab.querySelector('[role=tab]'))){
      if(button&&tab.contains(button)&&button!==tab&&!button.matches('[role=tab]'))return;
      const data=fileDescriptor(tab.dataset.tabId);
      if(data)return {node:tab,data,tab:true};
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
    const editor=currentEditor(),root=rootOf(editor);
    const hit=document.elementFromPoint(event.clientX,event.clientY);
    if(!editor||!hit||editor.closest('[inert],[aria-disabled=true]')||
       editor.matches(':disabled,[readonly],[contenteditable=false]'))return;
    if(!root.contains(hit)){
      // The native tab sorter covers the window and captures the pointer on
      // <html>. During that gesture the composer can disappear from hit tests.
      if(!drag?.tab||!drag.moved||event.target!==document.documentElement||
         hit.closest('dialog,[role=dialog],[aria-modal=true]')||document.querySelector('dialog[open],[aria-modal=true]'))return;
      const grabbing=getComputedStyle(hit).cursor==='grabbing';
      if(grabbing)drag.shellCover=hit;
      const captured=grabbing||event.type==='pointerup'&&highlighted===root&&drag.shellCover&&
        (hit===drag.shellCover||hit===document.body||hit===document.documentElement);
      const r=root.getBoundingClientRect();
      if(!captured||event.clientX<r.left||event.clientX>=r.right||event.clientY<r.top||event.clientY>=r.bottom)return;
    }
    const id=composer.thread(editor);
    return isLocalFileComposer(editor,id)?{editor,root,id}:undefined;
  }
  function highlight(root) {
    if(highlighted===root)return;
    highlighted?.classList.remove(marked);highlighted=root;root?.classList.add(marked);
  }
  function showPreview(event){
    if(drag?.data.kind!=='path')return;
    if(drag.palette)drag.palette.setAttribute('data-dragging','');
    if(!preview){
      preview=document.createElement('div');
      preview.className='ce-drag-file-name';preview.setAttribute('aria-hidden','true');
      preview.dataset.theme=globalThis.__ceTransport.theme();
      const icon=document.createElement('span');icon.textContent=drag.data.matchType==='directory'?'▱':'▤';
      const label=document.createElement('span');label.textContent=drag.data.label;
      preview.append(icon,label);document.body.append(preview);
    }
    preview.style.left=Math.max(4,Math.min(innerWidth-preview.offsetWidth-4,event.clientX+14))+'px';
    preview.style.top=Math.max(4,Math.min(innerHeight-preview.offsetHeight-4,event.clientY+17))+'px';
  }
  function removePreview(){preview?.remove();preview=null;}
  function clear(){
    if(drag?.moved||drag?.html)suppressClick=drag.node;
    drag?.palette?.removeAttribute('data-dragging');drag=null;highlight(null);removePreview();
  }
  function report(editor) {
    notice?.remove();clearTimeout(noticeTimer);
    const lang=localStorage.getItem('ce-locale');
    notice=document.createElement('div');notice.className='ce-composer-drop-notice';notice.setAttribute('role','status');
    notice.textContent=lang==='en'?'This composer cannot add that reference.':lang==='tw'?'目前的輸入框無法加入此引用。':'当前输入框无法添加此引用。';
    const rect=rootOf(editor).getBoundingClientRect();
    notice.style.left=Math.max(8,rect.left)+'px';notice.style.bottom=Math.max(8,innerHeight-rect.top+6)+'px';
    document.body.append(notice);noticeTimer=setTimeout(()=>notice?.remove(),2200);
  }
  // The source control can take focus and move the native selection before
  // pointerup. Keep the insertion point with the exact draft it belongs to.
  const carets=new WeakMap();
  function remember(editor,ctl,readDOM=false){
    const view=ctl?.view;
    if(!view||view.isDestroyed)return;
    let pos=view.state.selection.head??view.state.selection.to;
    const sel=readDOM&&document.getSelection();
    if(sel?.focusNode&&view.dom?.contains(sel.focusNode)&&view.posAtDOM){
      try{pos=view.posAtDOM(sel.focusNode,sel.focusOffset);}catch{}
    }
    const caret={doc:view.state.doc,pos};
    carets.set(editor,caret);
    return caret;
  }
  function insertionPoint(editor,ctl){
    if(!ctl)return;
    const saved=carets.get(editor);
    if(saved?.doc===ctl.view.state.doc&&!ctl.view.hasFocus?.())return saved;
    return remember(editor,ctl,true);
  }
  document.addEventListener('focusout',event=>{
    const current=currentEditor();
    const editor=current?.contains(event.target)?current:event.target.closest?.('[data-codex-composer],#prompt-textarea,.ProseMirror,form textarea,form [contenteditable=true]');
    if(editor)remember(editor,controllerOf(editor),true);
  },options);
  function addReference(destination,data,caret){
    const {editor,id}=destination;
    if(signal.aborted||editor!==currentEditor()||id!==composer.thread(editor))return;
    if(data.kind==='thread'&&data.id===id)return;
    const ctl=controllerOf(editor),selection=ctl?.view?.state?.selection;
    if(!selection||ctl.view.editable===false)return report(editor);
    const pos=caret?.doc===ctl.view.state.doc?caret.pos:selection.head??selection.to;
    const range={range:{from:pos,to:pos}};
    try{
      if(data.kind==='path'&&typeof ctl.insertAtMention==='function'){
        ctl.insertAtMention({path:data.path,fsPath:data.fsPath,label:data.label,matchType:data.matchType},range);
      }else if(data.kind==='thread'&&typeof ctl.insertAgentMention==='function'&&typeof ctl.getMentionedThreadReferences==='function'){
        if(ctl.getMentionedThreadReferences().some(r=>r.threadId===data.id&&(r.hostId??'local')==='local'))return;
        ctl.insertAgentMention({name:data.title,displayName:data.title,path:'thread://'+data.id+'?hostId=local'},range);
      }else return report(editor);
      ctl.view.focus();remember(editor,ctl);
    }catch{report(editor);}
  }
  function finish(event){
    const current=drag,dest=targetAt(event);
    clear();
    if(!current||!dest||dest.editor!==current.editor||dest.id!==current.id)return;
    if(current.palette&&(current.palette.hidden||!current.node.isConnected||paletteRows.get(current.node)?.path!==current.data.path))return;
    if(current.data.kind==='thread'){
      queueMicrotask(()=>addReference(dest,current.data,current.caret));
    }else addReference(dest,current.data,current.caret);
  }
  function moved(e){return Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>=8;}
  document.addEventListener('pointerdown',e=>{
    clear();suppressClick=null;
    if(!e.isTrusted||e.button!==0||e.isPrimary===false||e.pointerType==='touch')return;
    const item=source(e),editor=currentEditor();
    if(item&&editor){
      const caret=insertionPoint(editor,controllerOf(editor));
      drag={...item,editor,id:composer.thread(editor),caret,pointer:e.pointerId,x:e.clientX,y:e.clientY};
    }
  },options);
  document.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.pointer||drag.html)return;
    if(!(e.buttons&1)){clear();return;}
    if(moved(e))drag.moved=true;
    if(drag.moved){showPreview(e);highlight(targetAt(e)?.root);}
  },options);
  document.addEventListener('pointerup',e=>{
    if(!drag||e.pointerId!==drag.pointer||drag.html)return;
    if(moved(e))drag.moved=true;
    if(drag.moved)finish(e);else clear();
  },options);
  document.addEventListener('dragstart',e=>{
    if(drag&&e.isTrusted&&source(e)?.node===drag.node){
      drag.html=true;showPreview(e);
      if(preview&&e.dataTransfer){e.dataTransfer.setDragImage(preview,0,0);requestAnimationFrame(removePreview);}
    }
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
    if(e.detail>0&&suppressClick&&e.composedPath().includes(suppressClick)){
      suppressClick=null;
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
  style.textContent+=`
    .ce-drag-file-name{position:fixed;z-index:2147483646;pointer-events:none;user-select:none;box-sizing:border-box;display:flex;align-items:center;gap:8px;max-width:min(340px,88vw);padding:6px 10px;border:1px solid #c7c9cc;border-radius:7px;background:#f8f9fa;color:#202124;box-shadow:0 4px 14px #0002;font:13px/18px system-ui}
    .ce-drag-file-name[data-theme=dark]{background:#303235;color:#f2f2f2;border-color:#595b60}
    .ce-drag-file-name span:first-child{color:#468cca}.ce-drag-file-name span:last-child{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  `;
  document.head.append(style);
  signal.addEventListener('abort',()=>{clear();clearTimeout(noticeTimer);notice?.remove();style.remove();},{once:true});
  return path=>{
    const editor=currentEditor(),data=pathReference(path);
    const id=editor&&composer.thread(editor);
    if(editor&&data&&isLocalFileComposer(editor,id))addReference({editor,id},data,insertionPoint(editor,controllerOf(editor)));
  };
}
