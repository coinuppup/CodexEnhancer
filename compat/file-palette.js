function installFilePalette(composer,transport,signal,fileRows,insertFile){
  const tr=(zh,en,tw=zh)=>{const l=localStorage.getItem('ce-locale');return l==='en'?en:l==='tw'?tw:zh;};
  const icon=(paths)=>'<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">'+paths+'</svg>';
  const folder=icon('<path d="M2 6V4.5A1.5 1.5 0 0 1 3.5 3h4l2 2H16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6z"/>');
  const file=icon('<path d="M5 2.5h6l4 4v11H5z"/><path d="M11 3v4h4"/>');
  const launch=document.createElement('button');
  launch.type='button';launch.dataset.ceProjectFiles='';launch.setAttribute('aria-haspopup','dialog');
  launch.style.cssText='display:flex;align-items:center;gap:5px;margin:0 0 3px 6px;padding:3px 6px;border:0;border-radius:5px;background:transparent;color:inherit;cursor:pointer;font:12px/17px system-ui;width:max-content';
  launch.innerHTML=folder+'<span></span>';launch.firstElementChild.style.cssText='width:15px;height:15px';
  const host=document.createElement('div');host.id='ce-project-files';host.hidden=true;
  host.style.cssText='position:fixed;z-index:2147483004;width:min(350px,calc(100vw - 16px))';
  const shadow=host.attachShadow({mode:'open'});
  shadow.innerHTML=`<style>
    :host{--bg:#fafafa;--fg:#222326;--muted:#60646b;--line:#d2d4d7;--hover:#e9ebee;--accent:#1476bb;color-scheme:light}
    :host([data-theme=dark]){--bg:#252629;--fg:#f0f1f2;--muted:#b3b6bd;--line:#494c51;--hover:#36383d;--accent:#76b8eb;color-scheme:dark}
    :host([data-dragging]){pointer-events:none;opacity:.3}
    *{box-sizing:border-box}section{display:flex;flex-direction:column;max-height:inherit;border:1px solid var(--line);border-radius:12px;background:var(--bg);color:var(--fg);box-shadow:0 8px 30px #0003;font:13px/1.4 system-ui;overflow:auto;overscroll-behavior:contain}
    :host([data-viewport]) .items{flex:none;overflow:visible}
    section> :not(.items){flex-shrink:0}
    header,nav,.location{display:flex;align-items:center;gap:7px}header{padding:10px 12px 6px;font-weight:600}header strong{flex:1}
    button,select,input{font:inherit;color:inherit}button{border:0;background:transparent;border-radius:5px;cursor:pointer}button:hover:not(:disabled){background:var(--hover)}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
    button:disabled{color:var(--muted);cursor:default}svg{width:16px;height:16px;flex:none}
    header button,nav button,.location button{display:grid;place-items:center;width:28px;height:26px;flex:none}
    .location{padding:0 12px}.location select,input{min-width:0;border:1px solid var(--line);border-radius:6px;background:var(--bg);padding:5px 7px}.location select{flex:1}
    nav{padding:5px 12px;color:var(--muted)}nav span{direction:rtl;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    input{margin:0 12px 7px}.items{overflow:auto;overscroll-behavior:contain;min-height:0;padding:2px 6px 8px;scrollbar-width:thin}
    .entry{display:flex;align-items:center;gap:9px;text-align:start;width:100%;min-height:29px;padding:4px 7px;user-select:none}.entry[data-reference],nav [data-reference]{cursor:grab;user-select:none}.entry[data-reference]:active,nav [data-reference]:active{cursor:grabbing}.entry svg{color:var(--muted)}.entry[data-dir] svg{color:var(--accent)}
    .entry span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.entry[data-dir]::after{content:'›';margin-inline-start:auto;color:var(--muted)}
    .status{color:var(--muted);padding:8px 7px;margin:0}.more{display:block;margin:4px auto;color:var(--accent)}
  </style><section role="dialog"><header><strong></strong><button type="button" class="close">×</button></header>
  <div class="location"><select></select><button type="button" class="choose">＋</button></div>
  <p class="warning status" role="status" hidden></p><nav><button type="button" class="up">↑</button><span dir="auto"></span></nav>
  <input type="search"><div class="items"></div></section>`;
  function syncTheme(){host.dataset.theme=transport.theme();}
  syncTheme();
  window.addEventListener('ce-theme',syncTheme,{signal});
  document.body.append(host);
  const $=sel=>shadow.querySelector(sel);
  const select=$('select'),input=$('input'),items=$('.items'),up=$('.up'),choose=$('.choose');
  const warning=$('.warning'),crumb=$('nav span');
  let active,thread,root='',manualRoot='',parts=[];
  let opening=0,catalogRequest=0,folderRequest=0,catalogReady=false;
  let nextPage=null,filterTimer,layoutFrame;
  const selectPrompt=()=>tr('选择一个项目文件夹','Choose a project folder','選擇專案資料夾');
  const controlReason=()=>tr('路径含控制字符，无法插入引用','Path contains a control character and cannot be referenced','路徑含控制字元，無法插入引用');
  const remoteReason=()=>tr('项目文件引用仅适用于本地对话','Project file references require a local conversation','專案檔案引用僅適用於本機對話');
  const label=(node,s)=>{node.setAttribute('aria-label',s);node.title=s;};
  const upLabel=()=>tr('单击返回上一级，拖动引用上一级目录','Click to go up, drag to reference the parent folder','點選返回上一層，拖曳引用上一層資料夾');
  function labels(){
    const title=tr('项目文件','Project files','專案檔案');
    launch.lastElementChild.textContent=tr('文件','Files','檔案');label(launch,launch.disabled?remoteReason():title);label($('section'),title);
    $('strong').textContent=title;label($('.close'),tr('关闭','Close','關閉'));
    label(select,tr('选择项目','Select project','選擇專案'));label(choose,tr('选择其他文件夹','Choose another folder','選擇其他資料夾'));
    label(up,upLabel());
    input.placeholder=tr('筛选当前目录','Filter this folder','篩選目前資料夾');input.setAttribute('aria-label',input.placeholder);
  }
  function place(){
    if(host.hidden||!launch.isConnected)return;
    const r=launch.getBoundingClientRect();
    host.style.left=Math.max(8,Math.min(innerWidth-host.offsetWidth-8,r.left))+'px';
    const above=r.top-13;
    const end=launch.parentElement.getBoundingClientRect().bottom;
    const below=innerHeight-end-13;
    const overlay=Math.max(above,below)<210;
    host.toggleAttribute('data-viewport',overlay);
    const useBelow=above<210&&below>above;
    host.style.top=overlay?'8px':useBelow?Math.max(8,end+5)+'px':'auto';
    host.style.bottom=overlay||useBelow?'auto':Math.max(8,innerHeight-r.top+5)+'px';
    const available=overlay?innerHeight-16:useBelow?below:above;
    host.style.maxHeight=Math.max(0,Math.min(410,available))+'px';
  }
  function reposition(){if(!layoutFrame)layoutFrame=requestAnimationFrame(()=>{layoutFrame=0;place();});}
  function message(text){
    const p=document.createElement('p');
    p.className='status';p.setAttribute('role','status');p.textContent=text;items.replaceChildren(p);
  }
  function directorySource(node,path){
    const allowed=!!path&&!hasReferenceControl(path);
    node.toggleAttribute('data-reference',allowed);
    if(allowed)fileRows.set(node,{path,matchType:'directory',editor:active,thread});
    else fileRows.delete(node);
  }
  function clearFolder(){
    ++folderRequest;clearTimeout(filterTimer);nextPage=null;
    directorySource(up,null);directorySource(crumb,null);
    up.disabled=true;crumb.textContent='';crumb.title='';
    items.replaceChildren();items.scrollTop=0;$('section').scrollTop=0;
  }
  function clearCatalog(){
    ++catalogRequest;catalogReady=false;select.replaceChildren();select.disabled=true;input.disabled=false;
    warning.hidden=true;warning.textContent='';clearFolder();
  }
  function close(focus=false){
    ++opening;host.hidden=true;launch.setAttribute('aria-expanded','false');
    clearCatalog();choose.disabled=false;
    if(focus)launch.focus();
  }
  // The panel lives in a body portal. While it owns focus, the host's
  // unfocused-editor fallback can legitimately point at a different draft.
  function paletteOwner(){
    const focus=document.activeElement;
    const insidePalette=!host.hidden&&(focus===host||focus===document.body);
    if(!active?.isConnected||focus!==launch&&!insidePalette)return;
    if(active.closest('[hidden],[inert],[aria-hidden=true],[data-app-shell-active-page=false]')||
       active.matches(':disabled,[aria-disabled=true]')||composer.thread(active)!==thread)return;
    const r=active.getBoundingClientRect();
    if(r.width&&r.height&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth&&
       getComputedStyle(active).visibility==='visible')return active;
  }
  composer.paletteOwner=paletteOwner;
  function ownsDraft(){
    return active&&(paletteOwner()||composer.editor())===active&&composer.thread(active)===thread&&isLocalFileComposer(active,thread);
  }
  function entryButton(entry){
    const button=document.createElement('button');
    button.type='button';button.className='entry';
    button.innerHTML=entry.type==='folder'?folder:file;
    const blocked=hasReferenceControl(entry.path);
    const name=document.createElement('span');
    name.textContent=entry.name;button.title=entry.path;button.append(name);
    if(blocked){
      name.textContent=entry.name.replace(/[\u0000-\u001f\u007f-\u009f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
      button.title=name.textContent+' · '+controlReason();
      const reason=document.createElement('small');reason.textContent=controlReason();button.append(reason);
    }
    if(entry.type==='folder'){
      directorySource(button,entry.path);button.dataset.dir='';
      button.onclick=()=>{parts.push(entry.name);input.value='';void listing();};
    }else if(entry.type==='file'&&!blocked){
      button.dataset.file='';button.dataset.reference='';
      fileRows.set(button,{path:entry.path,matchType:'file',editor:active,thread});
      button.onclick=()=>{if(ownsDraft())insertFile(entry.path);};
    }else button.disabled=true;
    return button;
  }
  async function listing(append=false,recovering=false){
    if(!catalogReady||host.hidden)return;
    const page=append?nextPage:{offset:0,snapshotId:null};
    if(!page)return;
    if(!append)clearFolder();
    const seq=++folderRequest;
    nextPage=null;items.querySelector('.more')?.remove();
    up.disabled=!parts.length;
    crumb.textContent=parts.length?parts.join(' / '):root?tr('项目根目录','Project root','專案根目錄'):'';
    if(!root&&shadow.activeElement===input)(select.disabled?choose:select).focus({preventScroll:true});
    input.disabled=!root;
    if(!root){message(selectPrompt());return;}
    if(!append)message(tr('正在读取…','Loading…','正在讀取…'));
    try{
      const data=await transport.call('projectFolder',{root,parts:[...parts],query:input.value,...page});
      if(seq!==folderRequest)return;
      directorySource(up,data.parent);directorySource(crumb,data.folder);
      crumb.title=hasReferenceControl(data.folder)?controlReason():data.folder;
      label(up,data.parent&&hasReferenceControl(data.parent)?controlReason():upLabel());
      if(data.filterRequired){
        message(tr('目录条目过多，请输入更具体的名称筛选。','Too many entries. Enter a more specific name to filter this folder.','目錄項目過多，請輸入更具體的名稱篩選。'));
        return;
      }
      if(!append)items.replaceChildren();
      for(const entry of data.rows)items.append(entryButton(entry));
      if(!items.children.length)message(input.value?tr('没有匹配的文件','No matches','沒有符合的檔案'):tr('空目录','Empty folder','空目錄'));
      if(recovering){
        const update=document.createElement('p');update.className='status';update.setAttribute('role','status');
        update.textContent=tr('目录快照已过期，已重新载入第一页。','The directory listing expired. Showing a fresh first page.','目錄快照已過期，已重新載入第一頁。');items.prepend(update);
      }
      if(data.more){
        nextPage={offset:data.nextOffset,snapshotId:data.snapshotId};
        const more=document.createElement('button');more.type='button';more.className='more';
        more.textContent=tr('显示更多','Show more','顯示更多');more.onclick=()=>listing(true);items.append(more);
      }
    }catch(error){
      if(seq!==folderRequest)return;
      if(append&&error.message==='Listing snapshot expired'){
        await listing(false,true);
      }else message(tr('无法读取此目录。可返回上一级或切换项目。','Cannot read this folder. Go up or choose another project.','無法讀取此目錄。可返回上一層或切換專案。'));
    }
  }
  async function projects(){
    clearCatalog();
    const seq=catalogRequest;
    message(tr('正在读取…','Loading…','正在讀取…'));
    try{
      const data=await transport.call('fileProjects',{thread});
      if(seq!==catalogRequest)return;
      if(data.stateError){
        warning.textContent=tr('部分项目来源无法读取。可选用已列出的项目或选择其他文件夹。','Some project sources could not be read. Use a listed project or choose another folder.','部分專案來源無法讀取。可選用已列出的專案或選擇其他資料夾。');
        warning.hidden=false;
      }
      const names=new Set(),duplicates=new Set();
      for(const p of data.projects){if(names.has(p.name))duplicates.add(p.name);names.add(p.name);}
      if(!data.projects.some(p=>p.root===manualRoot))manualRoot='';
      const next=manualRoot||data.current||'';
      if(!next){const prompt=new Option(selectPrompt(),'');prompt.disabled=true;select.append(prompt);}
      for(const p of data.projects){
        const o=new Option(duplicates.has(p.name)?p.name+' · '+p.root:p.name,p.root);
        o.title=p.root;select.append(o);
      }
      if(next!==root){root=next;parts=[];}
      select.value=root;select.disabled=!data.projects.length;catalogReady=true;
      await listing();
    }catch{if(seq===catalogRequest)message(tr('无法载入本地项目','Cannot load local projects','無法載入本機專案'));}
  }
  launch.onclick=()=>{
    if(!host.hidden){close(true);return;}
    if(!ownsDraft())return;
    host.hidden=false;launch.setAttribute('aria-expanded','true');place();input.focus();void projects();
  };
  $('.close').onclick=()=>close(true);
  select.onchange=()=>{root=manualRoot=select.value;parts=[];input.value='';void listing();};
  up.onclick=()=>{parts.pop();input.value='';void listing();};
  input.oninput=()=>{
    if(!catalogReady)return;
    clearFolder();filterTimer=setTimeout(listing,90);
  };
  choose.onclick=async()=>{
    choose.disabled=true;const session=opening;
    try{
      const selected=await transport.call('chooseProjectFolder');
      if(selected&&session===opening&&ownsDraft()){
        manualRoot=selected;parts=[];input.value='';await projects();
      }
    }catch{if(session===opening)message(tr('无法打开文件夹选择器','Cannot open folder picker','無法開啟資料夾選擇器'));}
    finally{if(session===opening)choose.disabled=false;}
  };
  document.addEventListener('keydown',e=>{if(!host.hidden&&e.key==='Escape')close(true);},{signal});
  document.addEventListener('pointerdown',e=>{if(!host.hidden&&!e.composedPath().includes(host)&&!e.composedPath().includes(launch))close();},{signal});
  window.addEventListener('ce-language',labels,{signal});
  window.addEventListener('scroll',reposition,{capture:true,signal});window.addEventListener('resize',reposition,{signal});
  const resize=new ResizeObserver(reposition);resize.observe(launch);
  function mount(editor){
    editor=paletteOwner()||editor;
    const id=editor&&composer.thread(editor);
    if(active!==editor||thread!==id){
      close();
      if(!id||thread!==id){manualRoot='';root='';parts=[];input.value='';}
      active=editor;thread=id;
    }
    const box=editor?.closest('[data-codex-composer-root],form');
    if(!box){launch.remove();return;}
    if(launch.parentElement!==box)box.prepend(launch);
    const remote=!isLocalFileComposer(editor,id);
    if(remote&&!host.hidden)close();
    if(!launch.title||launch.disabled!==remote){launch.disabled=remote;labels();}
    if(!host.hidden)place();
  }
  globalThis.__ceFilePaletteMount=mount;mount(composer.editor());
  signal.addEventListener('abort',()=>{
    close();resize.disconnect();cancelAnimationFrame(layoutFrame);
    delete composer.paletteOwner;delete globalThis.__ceFilePaletteMount;
    host.remove();launch.remove();
  },{once:true});
}
