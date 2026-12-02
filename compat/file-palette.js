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
    *{box-sizing:border-box}section{display:flex;flex-direction:column;max-height:inherit;border:1px solid var(--line);border-radius:12px;background:var(--bg);color:var(--fg);box-shadow:0 8px 30px #0003;font:13px/1.4 system-ui;overflow:hidden}
    header,nav,.location{display:flex;align-items:center;gap:7px}header{padding:10px 12px 6px;font-weight:600}header strong{flex:1}
    button,select,input{font:inherit;color:inherit}button{border:0;background:transparent;border-radius:5px;cursor:pointer}button:hover:not(:disabled){background:var(--hover)}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
    button:disabled{color:var(--muted);cursor:default}svg{width:16px;height:16px;flex:none}
    header button,nav button,.location button{display:grid;place-items:center;width:28px;height:26px;flex:none}
    .location{padding:0 12px}.location select,input{min-width:0;border:1px solid var(--line);border-radius:6px;background:var(--bg);padding:5px 7px}.location select{flex:1}
    nav{padding:5px 12px;color:var(--muted)}nav span{direction:rtl;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    input{margin:0 12px 7px}.items{overflow:auto;overscroll-behavior:contain;min-height:0;padding:2px 6px 8px;scrollbar-width:thin}
    .entry{display:flex;align-items:center;gap:9px;text-align:start;width:100%;min-height:29px;padding:4px 7px;user-select:none}.entry:not(:disabled),nav [data-reference]{cursor:grab;user-select:none}.entry:not(:disabled):active,nav [data-reference]:active{cursor:grabbing}.entry svg{color:var(--muted)}.entry[data-dir] svg{color:var(--accent)}
    .entry span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.entry[data-dir]::after{content:'›';margin-inline-start:auto;color:var(--muted)}
    .status{color:var(--muted);padding:8px 7px;margin:0}.more{display:block;margin:4px auto;color:var(--accent)}
  </style><section role="dialog"><header><strong></strong><button type="button" class="close">×</button></header>
  <div class="location"><select></select><button type="button" class="choose">＋</button></div>
  <nav><button type="button" class="up">↑</button><span dir="auto"></span></nav>
  <input type="search"><div class="items"></div></section>`;
  document.body.append(host);
  const $=sel=>shadow.querySelector(sel);
  const select=$('select'),input=$('input'),items=$('.items'),up=$('.up'),choose=$('.choose');
  let active,thread,root='',parts=[],count=0,generation=0,filterTimer,layoutFrame;
  const label=(node,s)=>{node.setAttribute('aria-label',s);node.title=s;};
  function labels(){
    const title=tr('项目文件','Project files','專案檔案');
    launch.lastElementChild.textContent=tr('文件','Files','檔案');label(launch,title);label($('section'),title);
    $('strong').textContent=title;label($('.close'),tr('关闭','Close','關閉'));
    label(select,tr('选择项目','Select project','選擇專案'));label(choose,tr('选择其他文件夹','Choose another folder','選擇其他資料夾'));
    label(up,tr('单击返回上一级，拖动引用上一级目录','Click to go up, drag to reference the parent folder','點選返回上一層，拖曳引用上一層資料夾'));
    input.placeholder=tr('筛选当前目录','Filter this folder','篩選目前資料夾');input.setAttribute('aria-label',input.placeholder);
  }
  function place(){
    if(host.hidden||!launch.isConnected)return;
    const r=launch.getBoundingClientRect();
    host.style.left=Math.max(8,Math.min(innerWidth-host.offsetWidth-8,r.left))+'px';
    const above=r.top-13;
    const end=launch.parentElement.getBoundingClientRect().bottom;
    const below=innerHeight-end-13;
    const useBelow=above<180&&below>above;
    host.style.top=useBelow?Math.max(8,end+5)+'px':'auto';
    host.style.bottom=useBelow?'auto':Math.max(8,innerHeight-r.top+5)+'px';
    host.style.maxHeight=Math.max(110,Math.min(410,useBelow?below:above))+'px';
    $('section').style.maxHeight=host.style.maxHeight;
    host.dataset.theme=document.querySelector('#codex-enhancer')?.dataset.theme||'light';
  }
  function reposition(){if(!layoutFrame)layoutFrame=requestAnimationFrame(()=>{layoutFrame=0;place();});}
  function close(focus=false){host.hidden=true;launch.setAttribute('aria-expanded','false');generation++;clearTimeout(filterTimer);if(focus)launch.focus();}
  function message(text){const p=document.createElement('p');p.className='status';p.setAttribute('role','status');p.textContent=text;items.replaceChildren(p);}
  function directorySource(node,path){
    node.toggleAttribute('data-reference',!!path);
    if(path)fileRows.set(node,{path,matchType:'directory'});else fileRows.delete(node);
  }
  async function listing(append=false){
    const seq=++generation;
    up.disabled=!parts.length;
    directorySource(up,null);directorySource($('nav span'),null);
    $('nav span').textContent=parts.length?parts.join(' / '):tr('项目根目录','Project root','專案根目錄');
    $('nav span').title=parts.length?parts.join(' / '):root;
    if(!root){message(tr('选择一个项目文件夹','Choose a project folder','選擇專案資料夾'));return;}
    if(!append){count=0;items.scrollTop=0;message(tr('正在读取…','Loading…','正在讀取…'));}
    else items.querySelector('.more')?.remove();
    try{
      const data=await transport.call('projectFolder',{root,parts:[...parts],query:input.value,offset:count});
      if(seq!==generation||host.hidden)return;
      directorySource(up,data.parent);directorySource($('nav span'),data.folder);
      $('nav span').title=data.folder;
      if(!append)items.replaceChildren();
      for(const entry of data.rows){
        const button=document.createElement('button');button.type='button';button.className='entry';button.title=entry.path;
        button.innerHTML=entry.type==='folder'?folder:file;
        const name=document.createElement('span');name.textContent=entry.name;button.append(name);
        if(entry.type==='folder'){directorySource(button,entry.path);button.dataset.dir='';button.onclick=()=>{parts.push(entry.name);input.value='';void listing();};}
        else if(entry.type==='file'){button.dataset.file='';fileRows.set(button,{path:entry.path,matchType:'file'});button.onclick=()=>{if(active===composer.editor()&&thread===composer.thread(active))insertFile(entry.path);};}
        else button.disabled=true;
        items.append(button);
      }
      count+=data.rows.length;
      if(!count)message(input.value?tr('没有匹配的文件','No matches','沒有符合的檔案'):tr('空目录','Empty folder','空目錄'));
      if(data.more){const more=document.createElement('button');more.className='more';more.textContent=tr('显示更多','Show more','顯示更多');more.onclick=()=>listing(true);items.append(more);}
    }catch{if(seq===generation)message(tr('无法读取此目录。可返回上一级或切换项目。','Cannot read this folder. Go up or choose another project.','無法讀取此目錄。可返回上一層或切換專案。'));}
  }
  async function projects(preferred){
    const seq=++generation;
    message(tr('正在读取…','Loading…','正在讀取…'));
    try{
      const data=await transport.call('fileProjects',{thread});
      if(seq!==generation||host.hidden)return;
      select.replaceChildren();
      const names=new Set(),duplicates=new Set();
      for(const p of data.projects){if(names.has(p.name))duplicates.add(p.name);names.add(p.name);}
      for(const p of data.projects){const o=document.createElement('option');o.value=p.root;o.textContent=duplicates.has(p.name)?p.name+' · '+p.root:p.name;o.title=p.root;select.append(o);}
      const next=data.projects.some(p=>p.root===preferred)?preferred:data.current||select.value;
      if(next!==root){root=next;parts=[];input.value='';}
      select.value=root;await listing();
    }catch{if(seq===generation)message(tr('无法载入本地项目','Cannot load local projects','無法載入本機專案'));}
  }
  launch.onclick=()=>{if(!host.hidden){close(true);return;}labels();host.hidden=false;launch.setAttribute('aria-expanded','true');place();input.focus();void projects(root);};
  $('.close').onclick=()=>close(true);
  select.onchange=()=>{root=select.value;parts=[];input.value='';void listing();};
  up.onclick=()=>{parts.pop();input.value='';void listing();};
  input.oninput=()=>{generation++;clearTimeout(filterTimer);filterTimer=setTimeout(listing,90);};
  choose.onclick=async()=>{
    choose.disabled=true;const seq=generation;
    try{const selected=await transport.call('chooseProjectFolder');if(selected&&seq===generation&&!host.hidden)await projects(selected);}
    catch{if(seq===generation)message(tr('无法打开文件夹选择器','Cannot open folder picker','無法開啟資料夾選擇器'));}
    finally{choose.disabled=false;}
  };
  document.addEventListener('keydown',e=>{if(!host.hidden&&e.key==='Escape'){close(true);}},{signal});
  document.addEventListener('pointerdown',e=>{if(!host.hidden&&!e.composedPath().includes(host)&&!e.composedPath().includes(launch))close();},{signal});
  window.addEventListener('ce-language',labels,{signal});
  window.addEventListener('scroll',reposition,{capture:true,signal});window.addEventListener('resize',reposition,{signal});
  const resize=new ResizeObserver(reposition);resize.observe(launch);
  function mount(editor){
    const id=editor&&composer.thread(editor);
    if(active!==editor||thread!==id){close();root='';parts=[];input.value='';active=editor;thread=id;}
    const box=editor?.closest('[data-codex-composer-root],form');
    if(!box){launch.remove();close();return;}
    if(launch.parentElement!==box)box.prepend(launch);
    if(!launch.title||!host.hidden)labels();
    if(!host.hidden)place();
  }
  globalThis.__ceFilePaletteMount=mount;mount(composer.editor());labels();
  signal.addEventListener('abort',()=>{close();resize.disconnect();cancelAnimationFrame(layoutFrame);delete globalThis.__ceFilePaletteMount;host.remove();launch.remove();},{once:true});
}
