function installFilePalette(composer,transport,signal,fileRows,insertFile){
  const tr=(zh,en,tw=zh)=>{const l=localStorage.getItem('ce-locale');return l==='en'?en:l==='tw'?tw:zh;};
  const icon=paths=>'<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">'+paths+'</svg>';
  const folder=icon('<path d="M2 6V4.5A1.5 1.5 0 0 1 3.5 3h4l2 2H16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6z"/>');
  const file=icon('<path d="M5 2.5h6l4 4v11H5z"/><path d="M11 3v4h4"/>');
  const arrow=icon('<path d="m7 4 6 6-6 6"/>');
  const launch=document.createElement('button');
  launch.type='button';launch.dataset.ceProjectFiles='';launch.setAttribute('aria-haspopup','dialog');
  launch.style.cssText='display:flex;align-items:center;gap:5px;margin:0 0 3px 6px;padding:3px 6px;border:0;border-radius:5px;background:transparent;color:inherit;cursor:pointer;font:12px/17px system-ui;width:max-content';
  launch.innerHTML=folder+'<span></span>';launch.firstElementChild.style.cssText='width:15px;height:15px';
  const host=document.createElement('div');host.dataset.ceFilePalette='';host.hidden=true;
  host.style.cssText='position:fixed;z-index:2147483004;width:min(350px,calc(100vw - 16px))';
  const shadow=host.attachShadow({mode:'open'});
  shadow.innerHTML=`<style>
    :host{--bg:#fafafa;--fg:#222326;--muted:#60646b;--line:#d2d4d7;--hover:#e9ebee;--accent:#1476bb;color-scheme:light}
    :host([data-theme=dark]){--bg:#252629;--fg:#f0f1f2;--muted:#b3b6bd;--line:#494c51;--hover:#36383d;--accent:#76b8eb;color-scheme:dark}
    :host([data-dragging]){pointer-events:none;opacity:.3}
    *{box-sizing:border-box}[hidden]{display:none!important}section{display:flex;flex-direction:column;max-height:inherit;border:1px solid var(--line);border-radius:12px;background:var(--bg);color:var(--fg);box-shadow:0 8px 30px #0003;font:13px/1.4 system-ui;overflow:auto;overscroll-behavior:contain}
    :host([data-viewport]) .items{flex:none;overflow:visible}section>:not(.items){flex-shrink:0}
    header,nav,.location{display:flex;align-items:center;gap:7px}header{padding:10px 12px 6px;font-weight:600}header strong{flex:1}
    button,input{font:inherit;color:inherit}button{border:0;background:transparent;border-radius:5px;cursor:pointer}button:hover:not(:disabled){background:var(--hover)}button:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
    button:disabled{color:var(--muted);cursor:default}svg{width:16px;height:16px;flex:none}
    header button,nav button,.location .choose{display:grid;place-items:center;width:28px;height:26px;flex:none}
    .location{padding:0 12px}.project-picker,input{min-width:0;border:1px solid var(--line);border-radius:6px;background:var(--bg);padding:5px 7px}.project-picker{display:flex;align-items:center;gap:6px;flex:1;text-align:start}.project-picker span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.project-picker svg{width:14px;height:14px;transform:rotate(90deg)}
    .project-menu{position:fixed;z-index:1;overflow:auto;overscroll-behavior:contain;border:1px solid var(--line);border-radius:8px;padding:4px;background:var(--bg);color:var(--fg);box-shadow:0 8px 24px #0003;font:13px/1.4 system-ui;scrollbar-width:thin;scrollbar-color:var(--line) var(--bg)}
    .project-option{display:flex;align-items:center;gap:4px}.project-option>button:first-child{flex:1;min-width:0;text-align:start;padding:6px 8px}.project-option span,.project-option small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.project-option small{color:var(--muted);font-size:11px}.project-option .remove{width:28px;height:28px;flex:none;color:var(--muted)}.restore{width:100%;padding:6px 8px;text-align:start}
    nav{padding:5px 12px;color:var(--muted);gap:3px}nav .back svg{transform:rotate(180deg)}nav .up svg{transform:rotate(-90deg)}nav span{flex:1;min-width:0;direction:rtl;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    input{margin:0 12px 7px}input::placeholder{color:var(--muted);opacity:1}.items{overflow:auto;overscroll-behavior:contain;min-height:0;padding:2px 6px 8px;scrollbar-width:thin;scrollbar-color:var(--line) var(--bg)}
    .entry{display:flex;align-items:center;gap:6px;text-align:start;width:100%;min-height:29px;padding:4px 7px;user-select:none}.entry[data-reference],nav [data-reference]{cursor:grab;user-select:none}.entry[data-reference]:active,nav [data-reference]:active{cursor:grabbing}.entry>svg{color:var(--muted)}.entry[data-dir]>svg{color:var(--accent)}
    .entry .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.chevron{width:12px;height:14px;flex:none}.chevron svg{width:12px;height:14px}.entry[aria-expanded=true] .chevron svg{transform:rotate(90deg)}.children{margin-left:13px;padding-left:8px;border-left:1px solid var(--line)}
    .status{color:var(--muted);padding:8px 7px;margin:0}.more{display:block;margin:4px auto;color:var(--accent)}
  </style><section role="dialog"><header><strong></strong><button type="button" class="refresh">${icon('<path d="M16.5 8a6.5 6.5 0 1 0 .2 3M16.5 3.5V8H12"/>')}</button><button type="button" class="close">×</button></header>
  <div class="location"><button type="button" class="project-picker" aria-expanded="false" aria-controls="ce-project-menu"><span></span>${arrow}</button><button type="button" class="choose">＋</button></div>
  <p class="warning status" role="status" hidden></p><nav><button type="button" class="back">${arrow}</button><button type="button" class="forward">${arrow}</button><button type="button" class="up">${arrow}</button><span dir="auto"></span></nav>
  <input type="search"><div class="items" role="tree"></div></section><div class="project-menu" id="ce-project-menu" hidden></div>`;
  const $=sel=>shadow.querySelector(sel);
  const picker=$('.project-picker'),menu=$('.project-menu'),input=$('input'),items=$('.items'),up=$('.up'),choose=$('.choose');
  const warning=$('.warning'),crumb=$('nav span'),back=$('.back'),forward=$('.forward');
  let active,thread,workspace,root='',manualRoot='',parts=[],catalog=[],hiddenCount=0,parentPath=null;
  let opening=0,catalogRequest=0,folderRequest=0,catalogReady=false,catalogLoading=false,rootNode;
  let filterTimer,layoutFrame,scrollFrame,history=[],historyIndex=-1,navigationRequest=0;
  let savedScroll={items:0,section:0};
  const selectPrompt=()=>tr('选择一个项目文件夹','Choose a project folder','選擇專案資料夾');
  const controlReason=()=>tr('路径含控制字符，无法插入引用','Path contains a control character and cannot be referenced','路徑含控制字元，無法插入引用');
  const remoteReason=()=>tr('项目文件引用仅适用于本地对话','Project file references require a local conversation','專案檔案引用僅適用於本機對話');
  const label=(node,s)=>{node.setAttribute('aria-label',s);node.title=s;};
  const upLabel=()=>tr('单击返回上一级，拖动引用上一级目录','Click to go up, drag to reference the parent folder','點選返回上一層，拖曳引用上一層資料夾');
  const currentLocation=()=>({root,parts:[...parts]});
  function labels(){
    const title=tr('项目文件','Project files','專案檔案');
    launch.lastElementChild.textContent=tr('文件','Files','檔案');label(launch,launch.disabled?remoteReason():title);label($('section'),title);
    $('strong').textContent=title;label($('.close'),tr('关闭','Close','關閉'));
    label($('.refresh'),tr('刷新项目和目录','Refresh projects and folder','重新整理專案與目錄'));
    label(picker,tr('选择项目','Select project','選擇專案'));label(choose,tr('添加文件夹','Add folder','新增資料夾'));
    label(menu,tr('项目和文件夹','Projects and folders','專案與資料夾'));label(back,tr('后退','Back','上一個位置'));label(forward,tr('前进','Forward','下一個位置'));label(up,upLabel());
    input.placeholder=tr('筛选当前目录','Filter this folder','篩選目前資料夾');input.setAttribute('aria-label',input.placeholder);syncControls();
  }
  function syncTheme(){host.dataset.theme=transport.theme();}
  syncTheme();window.addEventListener('ce-theme',syncTheme,{signal});document.body.append(host);
  function placeMenu(){
    if(menu.hidden)return;
    const r=picker.getBoundingClientRect(),width=Math.min(326,innerWidth-16);
    const below=innerHeight-r.bottom-12,above=r.top-12,useBelow=below>=Math.min(180,above);
    const height=Math.max(0,Math.min(260,useBelow?below:above));
    menu.style.width=width+'px';menu.style.maxHeight=height+'px';
    menu.style.left=Math.max(8,Math.min(innerWidth-width-8,r.left))+'px';
    menu.style.top=useBelow?r.bottom+4+'px':'auto';menu.style.bottom=useBelow?'auto':innerHeight-r.top+4+'px';
  }
  function place(){
    if(host.hidden||!launch.isConnected)return;
    const r=launch.getBoundingClientRect();host.style.left=Math.max(8,Math.min(innerWidth-host.offsetWidth-8,r.left))+'px';
    const above=r.top-13,end=launch.parentElement.getBoundingClientRect().bottom,below=innerHeight-end-13;
    const overlay=Math.max(above,below)<210,useBelow=above<210&&below>above;
    host.toggleAttribute('data-viewport',overlay);host.style.top=overlay?'8px':useBelow?Math.max(8,end+5)+'px':'auto';
    host.style.bottom=overlay||useBelow?'auto':Math.max(8,innerHeight-r.top+5)+'px';
    host.style.maxHeight=Math.max(0,Math.min(410,overlay?innerHeight-16:useBelow?below:above))+'px';placeMenu();
  }
  function reposition(){if(!layoutFrame)layoutFrame=requestAnimationFrame(()=>{layoutFrame=0;place();});}
  function setMenu(open){menu.hidden=!open;picker.setAttribute('aria-expanded',String(open));if(open)placeMenu();}
  function status(container,text){const p=document.createElement('p');p.className='status';p.setAttribute('role','status');p.textContent=text;container.replaceChildren(p);}
  function directorySource(node,path){
    const allowed=!!path&&!hasReferenceControl(path);node.toggleAttribute('data-reference',allowed);
    if(allowed)fileRows.set(node,{path,matchType:'directory',editor:active,thread});else fileRows.delete(node);
  }
  function syncControls(){
    back.disabled=!catalogReady||historyIndex<=0;forward.disabled=!catalogReady||historyIndex>=history.length-1;
    up.disabled=!parentPath;input.disabled=catalogReady&&!root;
    picker.disabled=!catalogReady;picker.firstElementChild.textContent=catalog.find(p=>p.root===root)?.name||root||selectPrompt();
    picker.title=root||selectPrompt();
  }
  function clearFolder(){
    ++folderRequest;clearTimeout(filterTimer);parentPath=null;rootNode=null;
    savedScroll={items:0,section:0};cancelAnimationFrame(scrollFrame);
    directorySource(up,null);directorySource(crumb,null);crumb.textContent='';crumb.title='';
    items.replaceChildren();items.scrollTop=0;$('section').scrollTop=0;syncControls();
  }
  function clearCatalog(){++catalogRequest;catalogReady=false;catalogLoading=false;catalog=[];setMenu(false);menu.replaceChildren();warning.hidden=true;warning.textContent='';clearFolder();}
  function close(focus=false){
    if(!host.hidden)savedScroll={items:items.scrollTop,section:$('section').scrollTop};
    ++opening;++navigationRequest;clearTimeout(filterTimer);cancelAnimationFrame(scrollFrame);
    host.hidden=true;launch.setAttribute('aria-expanded','false');setMenu(false);choose.disabled=false;
    if(focus)launch.focus({preventScroll:true});
  }
  function restoreScroll(){
    const restore=()=>{if(!host.hidden){$('section').scrollTop=savedScroll.section;items.scrollTop=savedScroll.items;}};
    restore();cancelAnimationFrame(scrollFrame);scrollFrame=requestAnimationFrame(restore);
  }
  function resumeNode(node){
    if(!node||node.epoch!==folderRequest)return;
    if(!node.loaded&&!node.loading){void loadNode(node);return;}
    for(const child of node.children)if(!child.container.hidden)resumeNode(child);
  }
  // A portal owning focus must retain the draft that opened it, even when the
  // native unfocused-editor fallback points to a different visible composer.
  function paletteOwner(){
    const focus=document.activeElement,insidePalette=!host.hidden&&(focus===host||focus===document.body);
    if(!active?.isConnected||focus!==launch&&!insidePalette)return;
    if(active.closest('[hidden],[inert],[aria-hidden=true],[data-app-shell-active-page=false]')||active.matches(':disabled,[aria-disabled=true]')||composer.thread(active)!==thread)return;
    const r=active.getBoundingClientRect();
    if(r.width&&r.height&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth&&getComputedStyle(active).visibility==='visible')return active;
  }
  function ownsDraft(){return active&&composer.editors().includes(active)&&composer.thread(active)===thread&&isLocalFileComposer(active,thread);}
  function remember(){
    if(!root)return;
    const location=currentLocation();
    if(historyIndex>=0&&JSON.stringify(history[historyIndex])===JSON.stringify(location))return;
    history=history.slice(0,historyIndex+1);history.push(location);
    if(history.length>100)history.shift();historyIndex=history.length-1;
  }
  function navigate(location,{record=true}={}){
    ++navigationRequest;root=location.root;manualRoot=root;parts=[...location.parts];input.value='';setMenu(false);
    if(record)remember();void listing();
  }
  function entryBranch(entry,node){
    const branch=document.createElement('div'),button=document.createElement('button');button.type='button';button.className='entry';button.setAttribute('role','treeitem');
    button.innerHTML='<span class="chevron">'+(entry.type==='folder'?arrow:'')+'</span>'+(entry.type==='folder'?folder:file);
    const name=document.createElement('span');name.className='name';name.textContent=entry.name;button.append(name);button.title=entry.path;
    const blocked=hasReferenceControl(entry.path);
    if(blocked){name.textContent=entry.name.replace(/[\u0000-\u001f\u007f-\u009f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));button.title=name.textContent+' · '+controlReason();const reason=document.createElement('small');reason.textContent=controlReason();button.append(reason);}
    branch.append(button);
    if(entry.type==='folder'){
      button.dataset.dir='';button.setAttribute('aria-expanded','false');directorySource(button,entry.path);
      const children=document.createElement('div');children.className='children';children.hidden=true;children.setAttribute('role','group');branch.append(children);
      const child={container:children,parts:[...node.parts,entry.name],query:'',epoch:node.epoch,request:0,loaded:false,loading:false,next:null,children:[]};
      node.children.push(child);
      button.onclick=()=>{children.hidden=!children.hidden;button.setAttribute('aria-expanded',String(!children.hidden));if(!children.hidden&&!child.loaded&&!child.loading)void loadNode(child);};
      button.ondblclick=event=>{event.preventDefault();navigate({root,parts:child.parts});};
      if(!blocked)button.title+='\n'+tr('单击展开/收起，双击在此目录浏览；拖动引用','Click to expand/collapse, double-click to browse here; drag to reference','點選展開/收合，連按兩下在此瀏覽；拖曳引用');
    }else if(entry.type==='file'&&!blocked){button.dataset.file='';button.dataset.reference='';fileRows.set(button,{path:entry.path,matchType:'file',editor:active,thread});button.onclick=()=>{if(ownsDraft())insertFile(active,entry.path);};}
    else button.disabled=true;
    return branch;
  }
  async function loadNode(node,append=false,recovering=false){
    if(host.hidden||!catalogReady||node.epoch!==folderRequest)return;
    const page=append?node.next:{offset:0,snapshotId:null};if(!page)return;
    const seq=++node.request;node.loading=true;node.next=null;
    node.container.querySelector(':scope>.more')?.remove();
    if(!append){node.children=[];status(node.container,tr('正在读取…','Loading…','正在讀取…'));}
    // Closing hides this same view. An already-started read may finish into
    // its cache; changing directory/thread still invalidates the epoch.
    const valid=()=>seq===node.request&&node.epoch===folderRequest&&node.container.isConnected;
    try{
      const data=await transport.call('projectFolder',{root,parts:[...node.parts],query:node.query,...page});
      if(!valid())return;
      if(node===rootNode){parentPath=data.parent;directorySource(up,data.parent);directorySource(crumb,data.folder);crumb.textContent=data.folder;crumb.title=hasReferenceControl(data.folder)?controlReason():data.folder;label(up,data.parent&&hasReferenceControl(data.parent)?controlReason():upLabel());syncControls();}
      if(data.filterRequired){status(node.container,tr('目录条目过多，请输入更具体的名称筛选。','Too many entries. Enter a more specific name to filter this folder.','目錄項目過多，請輸入更具體的名稱篩選。'));node.loaded=true;return;}
      if(!append)node.container.replaceChildren();
      for(const entry of data.rows)node.container.append(entryBranch(entry,node));
      if(!node.container.children.length)status(node.container,node.query?tr('没有匹配的文件','No matches','沒有符合的檔案'):tr('空目录','Empty folder','空目錄'));
      if(recovering){const p=document.createElement('p');p.className='status';p.setAttribute('role','status');p.textContent=tr('目录快照已过期，已重新载入。','The listing expired and has been reloaded.','目錄快照已過期，已重新載入。');node.container.prepend(p);}
      node.loaded=true;
      if(data.more){node.next={offset:data.nextOffset,snapshotId:data.snapshotId};const more=document.createElement('button');more.type='button';more.className='more';more.textContent=tr('显示更多','Show more','顯示更多');more.onclick=()=>loadNode(node,true);node.container.append(more);}
    }catch(error){if(!valid())return;if(append&&error.message==='Listing snapshot expired'){node.loaded=false;await loadNode(node,false,true);}else{node.loaded=false;status(node.container,tr('无法读取此目录。可返回上一级或切换项目。','Cannot read this folder. Go up or choose another project.','無法讀取此目錄。可返回上一層或切換專案。'));}}
    finally{if(seq===node.request)node.loading=false;}
  }
  async function listing(){
    if(!catalogReady||host.hidden)return;clearFolder();
    if(!root){status(items,selectPrompt());if(shadow.activeElement===input)picker.focus({preventScroll:true});return;}
    rootNode={container:items,parts:[...parts],query:input.value,epoch:folderRequest,request:0,loaded:false,loading:false,next:null,children:[]};
    await loadNode(rootNode);
  }
  function buildMenu(){
    menu.replaceChildren();
    for(const project of catalog){
      const row=document.createElement('div');row.className='project-option';
      const button=document.createElement('button');button.type='button';button.dataset.root=project.root;button.title=project.root;
      const name=document.createElement('span');name.textContent=project.name;const path=document.createElement('small');path.textContent=project.root;button.append(name,path);
      button.onclick=()=>navigate({root:project.root,parts:[]});
      const remove=document.createElement('button');remove.type='button';remove.className='remove';remove.dataset.root=project.root;remove.textContent='×';label(remove,tr('从列表移除，保留磁盘文件','Remove from list; keep files','從清單移除，保留磁碟檔案')+' · '+project.name);
      remove.onclick=()=>void changeCatalog('removeProjectFolder',{root:project.root});row.append(button,remove);menu.append(row);
    }
    if(hiddenCount){const restore=document.createElement('button');restore.type='button';restore.className='restore';restore.textContent=tr('恢复已移除的项目目录','Restore removed project folders','還原已移除的專案資料夾');restore.onclick=()=>void changeCatalog('restoreProjectFolders');menu.append(restore);}
    if(!catalog.length&&!hiddenCount)status(menu,selectPrompt());
  }
  async function changeCatalog(method,args={}){
    const session=opening,owner=thread;setMenu(false);
    try{await transport.call(method,args);if(session!==opening||owner!==thread||!ownsDraft())return;await projects({removed:args.root});if(!host.hidden){setMenu(true);picker.focus({preventScroll:true});}}
    catch{if(session===opening){warning.hidden=false;warning.textContent=tr('无法保存目录列表，请重试。','Cannot save folder list. Try again.','無法儲存目錄清單，請重試。');}}
  }
  async function projects({preferred='',removed=''}={}){
    clearCatalog();const seq=catalogRequest;catalogLoading=true;
    status(items,tr('正在读取…','Loading…','正在讀取…'));
    try{
      const data=await transport.call('fileProjects',{thread,workspace});if(seq!==catalogRequest)return;
      catalog=data.projects;hiddenCount=data.hiddenCount||0;
      if(data.stateError){warning.textContent=tr('部分项目来源无法读取。可选用已列出的项目或选择其他文件夹。','Some project sources could not be read. Use a listed project or choose another folder.','部分專案來源無法讀取。可選用已列出的專案或選擇其他資料夾。');warning.hidden=false;}
      if(removed&&root===removed){root='';manualRoot='';parts=[];input.value='';}
      const next=preferred||manualRoot||data.current||'';
      if(next!==root){root=next;parts=[];}
      if(preferred){manualRoot=preferred;input.value='';}
      catalogReady=true;buildMenu();remember();syncControls();await listing();
    }catch{if(seq===catalogRequest)status(items,tr('无法载入本地项目','Cannot load local projects','無法載入本機專案'));}
    finally{if(seq===catalogRequest)catalogLoading=false;}
  }
  launch.onclick=()=>{
    if(!host.hidden){close(true);return;}if(!ownsDraft())return;
    window.dispatchEvent(new CustomEvent('ce-file-palette-open',{detail:host}));
    host.hidden=false;launch.setAttribute('aria-expanded','true');place();input.focus({preventScroll:true});
    if(catalogReady){if(rootNode)resumeNode(rootNode);else void listing();restoreScroll();}
    else if(!catalogLoading)void projects();
  };
  window.addEventListener('ce-file-palette-open',e=>{if(e.detail!==host&&!host.hidden)close();},{signal});
  $('.close').onclick=()=>close(true);
  $('.refresh').onclick=()=>{void projects();};
  picker.onclick=()=>{buildMenu();setMenu(menu.hidden);};
  back.onclick=()=>{if(historyIndex>0){--historyIndex;navigate(history[historyIndex],{record:false});}};
  forward.onclick=()=>{if(historyIndex<history.length-1){++historyIndex;navigate(history[historyIndex],{record:false});}};
  up.onclick=async()=>{
    if(!root)return;
    if(parts.length){navigate({root,parts:parts.slice(0,-1)});return;}
    const seq=++navigationRequest,session=opening;
    try{const parent=await transport.call('parentProjectFolder',{root});if(parent&&seq===navigationRequest&&session===opening&&ownsDraft())navigate({root:parent,parts:[]});}
    catch{if(seq===navigationRequest&&session===opening){warning.hidden=false;warning.textContent=tr('无法读取上一级目录。','Cannot read parent folder.','無法讀取上一層目錄。');}}
  };
  input.oninput=()=>{if(!catalogReady)return;clearFolder();filterTimer=setTimeout(listing,90);};
  choose.onclick=async()=>{
    choose.disabled=true;const session=opening,owner=thread,nav=navigationRequest;
    try{const selected=await transport.call('chooseProjectFolder');if(selected&&session===opening&&owner===thread&&nav===navigationRequest&&ownsDraft())await projects({preferred:selected});}
    catch{if(session===opening){warning.hidden=false;warning.textContent=tr('无法打开文件夹选择器','Cannot open folder picker','無法開啟資料夾選擇器');}}
    finally{if(session===opening)choose.disabled=false;}
  };
  document.addEventListener('keydown',e=>{if(!host.hidden&&e.key==='Escape'){e.preventDefault();if(!menu.hidden){setMenu(false);picker.focus({preventScroll:true});}else close(true);}},{signal});
  document.addEventListener('pointerdown',e=>{if(!host.hidden&&!e.composedPath().includes(host)&&!e.composedPath().includes(launch))close();},{signal});
  window.addEventListener('ce-language',labels,{signal});window.addEventListener('scroll',reposition,{capture:true,signal});window.addEventListener('resize',reposition,{signal});
  const resize=new ResizeObserver(reposition);resize.observe(launch);
  function mount(editor,primary){
    host.id=primary?'ce-project-files':'';
    const id=editor&&composer.thread(editor);
    // Native draft updates can briefly remove the editor. Keep the hidden
    // view until a real editor identifies whether the conversation changed.
    if(!editor){close();launch.remove();return;}
    const nextWorkspace=composer.workspace(editor);
    const workspaceChanged=workspace!==nextWorkspace;
    workspace=nextWorkspace;
    if(active!==editor||thread!==id||workspaceChanged){
      if(active!==editor||thread!==id)close();
      else {++opening;++navigationRequest;choose.disabled=false;}
      const changed=!id||thread!==id||workspaceChanged;
      if(changed){clearCatalog();manualRoot='';root='';parts=[];input.value='';history=[];historyIndex=-1;}
      active=editor;thread=id;
      if(!changed)for(const node of shadow.querySelectorAll('[data-reference]')){const row=fileRows.get(node);if(row)fileRows.set(node,{...row,editor,thread});}
    }
    const box=composer.root(editor);if(box===editor){launch.remove();return;}if(launch.parentElement!==box)box.prepend(launch);
    const remote=!isLocalFileComposer(editor,id);if(remote&&!launch.disabled){close();clearCatalog();}if(!launch.title||launch.disabled!==remote){launch.disabled=remote;labels();}if(workspaceChanged&&!host.hidden)void projects();if(!host.hidden)place();
  }
  signal.addEventListener('abort',()=>{close();clearCatalog();resize.disconnect();cancelAnimationFrame(layoutFrame);host.remove();launch.remove();},{once:true});
  return {mount,owner:paletteOwner,mounted:()=>launch.isConnected};
}
