// Delay just the three filesystem RPCs. Keep the actual mounted palette, DOM,
// composer resolution and event handlers, including the second visible editor.
import assert from 'node:assert/strict';

async function exercisePalette(){
  const check=(condition,detail)=>{if(!condition)throw Error(detail);};
  const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
  const primary=document.querySelector('form textarea'),main=primary.closest('form');
  let originalFocus=document.activeElement;
  while(originalFocus?.shadowRoot?.activeElement)originalFocus=originalFocus.shadowRoot.activeElement;
  const side=document.createElement('form');
  const id='aaaabbbb-1111-4111-8111-111111111111';
  side.dataset.threadId=id;side.dataset.appShellFocusArea='side';
  side.style.cssText='position:fixed;left:8px;right:8px;top:88px;bottom:8px;background:Canvas';
  let editor=document.createElement('textarea');editor.dataset.codexComposer='';
  if(innerHeight>500)side.style.top=innerHeight-210+'px';
  side.append(editor);side.insertAdjacentHTML('beforeend','<div role="toolbar">side toolbar</div>');document.body.append(side);
  const mainAttributes=['data-composer-placement','data-app-shell-focus-area'];
  const previous=mainAttributes.map(name=>main.getAttribute(name));
  const primaryMarker=primary.getAttribute('data-codex-composer');
  main.dataset.composerPlacement='thread';main.dataset.appShellFocusArea='main';primary.dataset.codexComposer='';
  const inserted=[];
  editor.__reactFiber$fixture={memoizedProps:{composerController:{
    view:{state:{doc:{},selection:{head:2,to:2}},focus:()=>editor.focus(),hasFocus:()=>document.activeElement===editor},
    insertAtMention:data=>inserted.push(data)
  }}};
  const mount=()=>globalThis.__ceReconcile();
  mount();
  const host=document.querySelector('[data-ce-file-palette]:not([id]),[data-ce-file-palette][id=""]'),q=s=>host.shadowRoot.querySelector(s);
  const launch=side.querySelector('[data-ce-project-files]');
  const input=value=>{q('input').value=value;q('input').dispatchEvent(new Event('input'));};
  const pending={fileProjects:[],projectFolder:[],chooseProjectFolder:[],parentProjectFolder:[],removeProjectFolder:[],restoreProjectFolders:[]};
  const transport=globalThis.__ceTransport,original=transport.call;
  transport.call=(key,args)=>Object.hasOwn(pending,key)?
    new Promise((resolve,reject)=>pending[key].push({args,resolve,reject})):original(key,args);
  async function take(key){
    for(let i=0;i<100&&!pending[key].length;i++)await new Promise(r=>setTimeout(r,5));
    check(pending[key].length,'missing RPC '+key);return pending[key].shift();
  }
  const catalog=(current,stateError=null)=>({projects:[{root:'/a',name:'A'},{root:'/b',name:'B'}],current,stateError});
  const file=(name,root='/b')=>({name,type:'file',path:root+'/'+name});
  const page=(rows=[],extra={})=>({folder:'/b',parent:null,rows,more:false,nextOffset:null,snapshotId:null,...extra});
  const folder=()=>take('projectFolder');
  const project=path=>{q('.project-picker').click();[...host.shadowRoot.querySelectorAll('.project-option>button:first-child')].find(b=>b.dataset.root===path).click();};
  const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  try{
    editor.focus();mount();launch.click();
    const initial=await take('fileProjects');
    check(initial.args.thread===id,'side panel requested the wrong workspace');
    check(document.querySelectorAll('[data-ce-strip]').length===2&&main.querySelector('[data-ce-project-files]'),'one visible pane displaced the other');
    q('.close').click();launch.click();await tick();
    check(!pending.fileProjects.length,'reopening during catalog load issued a duplicate request');
    input('needle');q('.choose').click();
    const picker=await take('chooseProjectFolder');
    initial.resolve(catalog('/a','Cannot load local projects'));
    const loading=await folder();
    check(loading.args.query==='needle'&&loading.args.root==='/a','initial filter was lost');
    check(loading.args.offset===0&&loading.args.snapshotId===null,'first page did not request a snapshot');
    check(!q('.warning').hidden&&q('.warning').textContent,'source warning missing');

    picker.resolve('/b');
    (await take('fileProjects')).resolve(catalog(null,'Cannot load local projects'));
    const selected=await folder();
    check(selected.args.root==='/b'&&selected.args.query==='','folder picker lost to initial listing');
    selected.resolve(page([file('first')],{more:true,nextOffset:100,snapshotId:'one'}));
    loading.resolve(page([file('stale','/a')]));await tick();mount();
    check(!host.hidden&&launch.parentNode===side&&q('[data-file]').title==='/b/first','stale reply or mount changed owner');
    q('.more').click();
    const second=await folder();
    check(second.args.offset===100&&second.args.snapshotId==='one','continuation ignored server cursor');
    second.resolve(page([file('second')],{more:true,nextOffset:200,snapshotId:'one'}));await tick();
    check(q('.items').querySelectorAll('[data-file]').length===2,'second page replaced first');
    q('.more').click();
    const expired=await folder();
    check(expired.args.offset===200&&expired.args.snapshotId==='one','second continuation mismatch');
    expired.reject(Error('Listing snapshot expired'));
    const fresh=await folder();check(fresh.args.offset===0&&fresh.args.snapshotId===null,'expired snapshot reused');
    const special='contains\\backslash\\';
    fresh.resolve(page([file(special),file('bad\tname'),file('delete\x7fname'),{name:'docs',path:'/b/docs',type:'folder'},{name:'other',path:'/b/other',type:'folder'}]));
    await tick();
    check(!q('.more')&&q('.items').querySelectorAll('[data-file]').length===1,'stale or unsafe file rows');
    const blocked=[...q('.items').querySelectorAll('.entry:disabled')];
    check(blocked.length===2&&blocked.every(row=>!row.hasAttribute('data-reference')&&row.querySelector('small')?.textContent),'control character rows missing explanation');
    q('[data-file]').click();
    check(inserted.length===1&&inserted[0].label==='/b/'+special&&inserted[0].path==='/b/'+special,'secondary composer or POSIX name lost');

    const controlBounds=q('.close').getBoundingClientRect(),panelBounds=host.getBoundingClientRect();
    check(panelBounds.top>=0&&panelBounds.bottom<=innerHeight&&controlBounds.top>=0,'short viewport clips palette controls');
    const docs=q('[data-dir]'),other=host.shadowRoot.querySelectorAll('[data-dir]')[1];
    docs.click();
    const nested=await folder();check(nested.args.parts.join('/')==='docs','expansion requested wrong child');
    nested.resolve(page([file('inside','/b/docs')],{folder:'/b/docs',parent:'/b',more:true,nextOffset:100,snapshotId:'child'}));await tick();
    check(q('nav span').title==='/b'&&q('[data-file]').title==='/b/'+special&&!other.closest('.children'),'expansion replaced root or siblings');
    docs.nextElementSibling.querySelector('.more').click();const nestedPage=await folder();check(nestedPage.args.snapshotId==='child'&&nestedPage.args.parts.join('/')==='docs','nested pagination lost directory');nestedPage.resolve(page([file('second','/b/docs'),{name:'deep',type:'folder',path:'/b/docs/deep'}],{folder:'/b/docs',parent:'/b'}));await tick();
    other.click();(await folder()).resolve(page([file('sibling','/b/other')],{folder:'/b/other',parent:'/b'}));await tick();
    check(docs.nextElementSibling.querySelectorAll('[data-file]').length===2&&!other.nextElementSibling.hidden,'simultaneous expansions lost content');
    const deep=docs.nextElementSibling.querySelector('[data-dir]');deep.click();
    (await folder()).resolve(page(Array.from({length:100},(_,i)=>file('entry-'+i,'/b/docs/deep')),{folder:'/b/docs/deep',parent:'/b/docs'}));await tick();
    deep.nextElementSibling.querySelector('[data-file]').click();
    check(inserted.at(-1).path==='/b/docs/deep/entry-0','expanded file inserted into the wrong draft');
    q('.items').scrollTop=340;q('section').scrollTop=340;await frame();
    const saved={items:q('.items').scrollTop,section:q('section').scrollTop};
    check(saved.items+saved.section>100,'fixture did not create a scrolled file tree');
    const first=q('.items').firstElementChild;
    for(let i=0;i<6;i++){
      if(i%3===0)q('.close').click();
      else if(i%3===1)document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
      else document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
      launch.focus({preventScroll:true});launch.click();await frame();
      check(q('.items').firstElementChild===first&&deep.getAttribute('aria-expanded')==='true'&&!deep.nextElementSibling.hidden,'reopen rebuilt the expanded tree');
      check(Math.abs(q('.items').scrollTop-saved.items)<=1&&Math.abs(q('section').scrollTop-saved.section)<=1,'reopen lost scroll position '+JSON.stringify({i,viewport:[innerWidth,innerHeight],saved,actual:{items:q('.items').scrollTop,section:q('section').scrollTop}}));
      check(docs.nextElementSibling.querySelectorAll('[data-file]').length===102,'reopen lost loaded child pages');
      check(!pending.fileProjects.length&&!pending.projectFolder.length,'cached reopen performed filesystem reads');
    }
    q('.close').click();editor.hidden=true;mount();
    const replacement=editor.cloneNode();replacement.__reactFiber$fixture=editor.__reactFiber$fixture;
    editor.replaceWith(replacement);editor=replacement;editor.hidden=false;editor.focus();mount();launch.click();await frame();
    check(q('.items').firstElementChild===first&&!deep.nextElementSibling.hidden,'same-thread editor remount cleared cached tree');
    deep.nextElementSibling.querySelector('[data-file]').click();check(inserted.at(-1).path==='/b/docs/deep/entry-0','cached file reference failed after editor remount');
    docs.click();check(docs.nextElementSibling.hidden&&!other.nextElementSibling.hidden,'collapse hid a sibling');
    docs.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
    (await folder()).resolve(page([],{folder:'/b/docs',parent:'/b'}));await tick();
    q('.close').click();launch.click();
    await frame();
    check(q('nav span').title==='/b/docs'&&!pending.fileProjects.length&&!pending.projectFolder.length,'explicit folder lost on cached reopen');
    project('/a');(await folder()).resolve(page([file('a','/a')],{folder:'/a',parent:'/'}));await tick();
    q('.back').click();const past=await folder();check(past.args.root==='/b'&&past.args.parts.join('/')==='docs','back lost previous project/directory');past.resolve(page([],{folder:'/b/docs',parent:'/b'}));await tick();
    q('.forward').click();const next=await folder();check(next.args.root==='/a'&&!next.args.parts.length,'forward lost project');next.resolve(page([],{folder:'/a',parent:'/'}));await tick();
    q('.up').click();const parent=await take('parentProjectFolder');check(parent.args.root==='/a','parent request lost root');parent.resolve('/');const outside=await folder();check(outside.args.root==='/'&&!outside.args.parts.length,'parent navigation remained project-bound');outside.resolve(page([],{folder:'/',parent:null}));await tick();check(q('.up').disabled,'filesystem root offers another parent');
    side.dataset.threadId='aaaabbbb-1111-4111-8111-222222222222';editor.focus();mount();launch.click();
    check(!q('nav span').hasAttribute('data-reference')&&q('.up').disabled&&q('.project-picker').disabled&&!q('.project-option'),'old thread exposed controls during loading');
    (await take('fileProjects')).resolve(catalog(null));await tick();
    check(!pending.projectFolder.length,'unknown cwd picked an arbitrary project');
    project('/a');
    (await folder()).resolve(page([],{folder:'/a',filterRequired:true}));await tick();
    const filterHint=q('.items').innerText;
    check(/筛选|篩選|filter/i.test(filterHint)&&!/空目录|空目錄|empty folder/i.test(filterHint),'oversized directory presented as empty');
    input('small');
    const filtered=await folder();check(filtered.args.query==='small'&&filtered.args.snapshotId===null,'filter failed to restart listing');
    filtered.resolve(page([file('small','/a')],{folder:'/a'}));await tick();
    check(q('[data-file]').title==='/a/small','filter did not recover directory');
    // A read already in flight can finish into this same hidden view.
    input('late');const late=await folder();q('.close').click();launch.click();
    check(!pending.fileProjects.length&&!pending.projectFolder.length,'reopen duplicated an in-flight listing');
    q('.close').click();late.resolve(page([file('latest','/a')],{folder:'/a'}));await tick();launch.click();await frame();
    check(q('[data-file]').title==='/a/latest'&&q('input').value==='late','hidden response did not populate the cached filtered view');
    input('old-thread');const orphan=await folder();
    side.dataset.threadId='aaaabbbb-1111-4111-8111-333333333333';editor.focus();mount();launch.click();
    (await take('fileProjects')).resolve(catalog('/a'));const current=await folder();
    orphan.resolve(page([file('obsolete','/b')]));current.resolve(page([file('latest','/a')],{folder:'/a'}));await tick();
    check(q('[data-file]').title==='/a/latest'&&!q('input').value,'previous thread response leaked into the new thread');
    q('.refresh').click();(await take('fileProjects')).resolve(catalog('/a'));
    (await folder()).resolve(page([file('refreshed','/a')],{folder:'/a'}));await tick();check(q('[data-file]').title==='/a/refreshed','explicit refresh did not read updated contents');
    q('.project-picker').click();[...host.shadowRoot.querySelectorAll('.remove')].find(b=>b.dataset.root==='/b').click();
    const removed=await take('removeProjectFolder');check(removed.args.root==='/b','remove targeted wrong menu option');removed.resolve(true);
    (await take('fileProjects')).resolve({projects:[{root:'/a',name:'A'}],current:'/a',hiddenCount:1});(await folder()).resolve(page([file('latest','/a')],{folder:'/a'}));await tick();
    check(!q('.project-menu').hidden&&q('.restore')&&host.shadowRoot.querySelectorAll('.remove').length===1,'removed project remained in menu');
    q('.restore').click();(await take('restoreProjectFolders')).resolve(true);(await take('fileProjects')).resolve(catalog('/a'));(await folder()).resolve(page([file('latest','/a')],{folder:'/a'}));await tick();
    check(host.shadowRoot.querySelectorAll('.remove').length===2&&!q('.restore'),'restore did not recover menu');
    q('.close').click();
    const chip=document.createElement('button');
    chip.dataset.chatgptProjectPicker='';
    chip.__reactFiber$fixture={return:{memoizedProps:{worktreeEnvironmentWorkspaceRoot:'/b'}}};
    side.append(chip);mount();launch.click();
    const switched=await take('fileProjects');
    check(switched.args.workspace==='/b','closed palette missed project picker change');
    switched.resolve(catalog('/b'));
    const switchedFolder=await folder();
    check(switchedFolder.args.root==='/b','previous folder survived project switch');
    switchedFolder.resolve(page());await tick();
    side.dataset.hostId='remote';mount();
    check(host.hidden&&launch.disabled&&launch.title,'remote composer offers local insertion');
  }finally{
    transport.call=original;
    if(!host.hidden)q('.close').click();side.remove();
    mainAttributes.forEach((name,i)=>previous[i]===null?main.removeAttribute(name):main.setAttribute(name,previous[i]));
    if(primaryMarker===null)primary.removeAttribute('data-codex-composer');else primary.setAttribute('data-codex-composer',primaryMarker);
    mount();
    originalFocus?.focus({preventScroll:true});
  }
}

export async function verifyFilePalette(c,evaluate){
  const viewport=await evaluate('({width:innerWidth,height:innerHeight,deviceScaleFactor:devicePixelRatio,mobile:false})');
  const originalThread=await evaluate('__ceTransport.currentId()');
  try{
    for(const [width,height] of [[320,330],[1280,900]]){
      await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      const result=await evaluate('('+exercisePalette.toString()+')().then(()=>true,e=>String(e.stack))');
      assert.equal(result,true);
    }
  }finally{
    await c.call('Emulation.setDeviceMetricsOverride',viewport);
    // The temporary editor has no toolbar. The runtime reattaches the strip
    // to the original composer's slot on a scheduled animation frame.
    const restored=await evaluate('('+waitForOriginalComposer.toString()+')('+JSON.stringify(originalThread)+')');
    assert.equal(restored,true,'original composer did not remount: '+JSON.stringify(restored));
  }
}

async function waitForOriginalComposer(thread){
  const limit=performance.now()+3000;
  let state;
  do{
    const primary=document.querySelector('form textarea');
    const line=codexComposer.slot(primary)?.line;
    const strip=document.getElementById('codex-enhancer');
    state={
      primary:codexComposer.editor()===primary,
      thread:globalThis.__ceTransport.currentId(),
      paletteClosed:document.getElementById('ce-project-files')?.hidden,
      stripMounted:!!line&&strip?.parentElement===line
    };
    if(state.primary&&state.thread===thread&&state.paletteClosed&&state.stripMounted)return true;
    await new Promise(resolve=>requestAnimationFrame(resolve));
  }while(performance.now()<limit);
  return state;
}
