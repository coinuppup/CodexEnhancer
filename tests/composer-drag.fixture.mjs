// Exercise trusted pointer input and HTML drag events through the installed runtime.
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';

export async function verifyComposerDrag(c, evaluate, currentId, otherProject) {
  const otherId = '22222222-2222-4222-a222-222222222222';
  const filePath = '/work/带 空格/100%20.txt';
  async function inPage(fn, arg) {
    return evaluate('(' + fn.toString() + ')(' + JSON.stringify(arg ?? null) + ')');
  }
  await inPage(() => {
    const controls = document.createElement('div');
    controls.id = 'drag-controls';
    controls.style.cssText = 'position:fixed;top:100px;left:60px;user-select:none';
    controls.innerHTML = '<div data-app-shell-tab-controller="right"><div data-tab-id><button role="tab">File</button><button id="close-file">x</button></div></div>' +
      '<div data-app-action-sidebar-scroll><div data-app-action-sidebar-thread-id data-app-action-sidebar-thread-host-id="local"><button data-interactive-row-button>Conversation</button></div></div>';
    document.body.append(controls);
    const pane=document.createElement('section');
    pane.dataset.appShellTabPanelController='right';
    const tree=document.createElement('file-tree-container');
    pane.append(tree);controls.append(pane);
    const root=tree.attachShadow({mode:'open'});
    const targetPathByDisplayPath=new Map();
    for(const [group,filename,absolute,type] of [
      ['已更改的文件','same.md','/work/a/same.md','file'],
      ['All Files','b/same.md','/work/b/same.md','file'],
      ['All Files','folder','/work/folder','directory'],
      ['All Files','unmapped.md',null,'file']
    ]){
      const row=document.createElement('button');
      row.dataset.type='item';row.dataset.itemType=type;
      row.dataset.itemPath=group+'/'+filename;row.textContent=filename;
      root.append(row);
      if(absolute)targetPathByDisplayPath.set(row.dataset.itemPath,absolute);
    }
    tree.__reactFiber$fixture={memoizedProps:{targetPathByDisplayPath},return:{memoizedProps:{hostId:'local'}}};
    const editor = document.querySelector('textarea');
    editor.value = 'keep this draft';
    const nodes = [];
    const view = {state:{selection:{from:2,to:5,head:2},doc:{descendants:visit => nodes.forEach(visit)}},hasFocus:()=>editor===document.activeElement,focus:()=>editor.focus()};
    const ctl = {view,
      insertAtMention(attrs, {range}) { nodes.push({type:{name:'atMention'},attrs,range});view.state.selection.head=range.to+1; },
      insertAgentMention(attrs, {range}) { nodes.push({type:{name:'agentMention'},attrs,range}); },
      getMentionedThreadReferences() {
        return nodes.filter(n => n.type.name === 'agentMention').map(n => ({threadId:new URL(n.attrs.path).hostname,hostId:'local'}));
      }
    };
    editor.__reactFiber$fixture = {memoizedProps:{viewProps:{editor:{composerController:ctl}}}};
    window.fixtureDragNodes = nodes;
  });
  const file = '[role=tab]', row = '[data-interactive-row-button]';
  async function setSource(tabId, threadId, host='local') {
    await inPage(([tab,thread,host]) => {
      document.querySelector('#drag-controls [data-tab-id]').dataset.tabId = tab;
      const el = document.querySelector('#drag-controls [data-app-action-sidebar-thread-id]');
      el.dataset.appActionSidebarThreadId = thread;
      el.dataset.appActionSidebarThreadHostId = host;
    }, [tabId,threadId,host]);
  }
  async function center(selector) {
    return inPage(sel => {const el=sel.startsWith('shadow:')?document.querySelector('file-tree-container').shadowRoot.querySelector(sel.slice(7)):sel.startsWith('panel:')?null:document.querySelector(sel);
      const r = (sel.startsWith('panel:')?document.querySelector('#ce-project-files').shadowRoot.querySelector(sel.slice(6)):el).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};},selector);
  }
  async function mouse(type, position, buttons) {
    await c.call('Input.dispatchMouseEvent',{type,...position,button:'left',buttons});
  }
  async function drag(selector, {cancel=false, outside=false, destination='textarea', beforeRelease}={}) {
    const from = await center(selector), to = outside ? {x:600,y:400} : await center(destination);
    await mouse('mouseMoved',from,0);
    await mouse('mousePressed',from,1);
    await mouse('mouseMoved',to,1);
    if(cancel) await c.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape'});
    if(beforeRelease) await beforeRelease();
    await mouse('mouseReleased',to,0);
    await delay(25);
  }
  const count = () => evaluate('fixtureDragNodes.length');
  try {
    await setSource('file:local:'+filePath,otherId);
    await drag(file,{beforeRelease:()=>inPage(()=>{
      document.querySelector('textarea').__reactFiber$fixture.memoizedProps.viewProps.editor.composerController.view.state.selection.head=14;
      window.addEventListener('pointerup',()=>{window.fixtureImmediateCount=window.fixtureDragNodes.length;},{once:true});
    })});
    assert.equal(await evaluate('window.fixtureImmediateCount'),1);
    const [first] = await evaluate('fixtureDragNodes');
    assert.deepEqual(first,{type:{name:'atMention'},attrs:{fsPath:filePath,path:filePath,label:filePath,matchType:'file'},range:{from:2,to:2}});
    await drag(file);
    assert.deepEqual(await evaluate('fixtureDragNodes[1].range'),{from:3,to:3});
    await drag(row);
    await drag(row);
    assert.equal(await count(),3);
    assert.equal(await evaluate('fixtureDragNodes.at(-1).attrs.path'),'thread://'+otherId+'?hostId=local');
    await setSource('text-editor:local:'+encodeURIComponent('C:\\Docs\\示例.txt'),currentId);
    await drag(row);
    await drag(file,{cancel:true});
    await drag(file,{outside:true});
    await drag('#close-file');
    assert.equal(await count(),3);
    await drag(file);
    assert.equal(await evaluate('fixtureDragNodes.at(-1).attrs.fsPath'),'C:\\Docs\\示例.txt');
    await setSource('artifact:local:/work/diagram.pdf',otherId);
    await drag(file);
    assert.equal(await evaluate('fixtureDragNodes.at(-1).attrs.fsPath'),'/work/diagram.pdf');
    // Native tab sorting captures on <html> and drops its grabbing cursor
    // in window capture, before the document's pointerup is delivered.
    await inPage(() => {
      const header = document.querySelector('#drag-controls [role=tab]');
      header.addEventListener('pointerdown',event => {
        document.documentElement.setPointerCapture(event.pointerId);
        const cover = document.createElement('div');
        cover.style.cssText='position:fixed;inset:0;z-index:99999;cursor:grabbing';
        document.body.append(cover);
        window.addEventListener('pointerup',() => {
          cover.style.cursor='auto';
          setTimeout(() => cover.remove(),0);
        },{capture:true,once:true});
      },{once:true});
    });
    await setSource('text-editor:local:/work/covered.md',otherId);
    await drag(file);
    assert.equal(await evaluate('fixtureDragNodes.at(-1).attrs.fsPath'),'/work/covered.md');

    // HTML pointer capture alone cannot turn a non-modal overlay into a drop target.
    await inPage(()=>{
      document.querySelector('#drag-controls [role=tab]').addEventListener('pointerdown',e=>{
        document.documentElement.setPointerCapture(e.pointerId);
        const cover=document.createElement('div');
        cover.style.cssText='position:fixed;inset:0;z-index:99999';document.body.append(cover);
        window.addEventListener('pointerup',()=>setTimeout(()=>cover.remove(),0),{once:true});
      },{once:true});
    });
    await drag(file);
    assert.equal(await count(),6,'release on overlay must leave the draft unchanged');
    await setSource('file:local:/work/wrong-chat.md',otherId);
    await drag(file,{beforeRelease:() => inPage(id => {
      document.querySelector('form').dataset.threadId=id;
    },otherId)});
    await inPage(() => {delete document.querySelector('form').dataset.threadId;});
    await setSource('browser:any',otherId,'remote');
    await drag(file);
    await drag(row);
    assert.equal(await count(),6);
    const treeRow=n=>'shadow:button:nth-child('+n+')';
    await drag(treeRow(1));
    await drag(treeRow(2));
    await drag(treeRow(1));
    await drag(treeRow(3));
    await drag(treeRow(4));
    await inPage(() => {
      const fiber=document.querySelector('file-tree-container').__reactFiber$fixture;
      fiber.return.memoizedProps.hostId='remote';
      fiber.memoizedProps.targetPathByDisplayPath.set('All Files/b/same.md','/remote/new.md');
    });
    await drag(treeRow(2));
    assert.deepEqual(await evaluate('fixtureDragNodes.slice(6).map(n=>n.attrs.fsPath)'),['/work/a/same.md','/work/b/same.md','/work/a/same.md','/work/folder']);
    assert.equal(await evaluate('fixtureDragNodes.at(-1).attrs.matchType'),'directory');
    await inPage(() => {
      const tree=document.querySelector('file-tree-container');
      const fiber=tree.__reactFiber$fixture;
      fiber.return.memoizedProps.hostId='local';
      const paths=fiber.memoizedProps.targetPathByDisplayPath;
      paths.set('All Files/b/same.md','/work/b/same.md');
      fiber.memoizedProps={getTargetPath:path=>paths.get(path)};
      const folder=tree.shadowRoot.querySelector('[data-item-type=directory]');
      folder.dataset.itemType='folder';
      folder.dataset.itemPath+='/';
    });
    await drag(treeRow(1));
    await drag(treeRow(2));
    await drag(treeRow(3));
    await drag(treeRow(4));
    await inPage(() => {
      document.querySelector('file-tree-container').__reactFiber$fixture.return.memoizedProps.hostId='remote';
    });
    await drag(treeRow(2));
    assert.deepEqual(await evaluate('fixtureDragNodes.slice(10).map(n=>[n.attrs.fsPath,n.attrs.matchType])'),[
      ['/work/a/same.md','file'],['/work/b/same.md','file'],['/work/folder','directory']
    ]);
    await inPage(()=>{
      const chip=document.createElement('span');chip.dataset.fileReference='';
      chip.dataset.promptLinkHref='/tmp/本地.command';chip.id='message-file';chip.textContent='本地.command';
      document.querySelector('#drag-controls').append(chip);
    });
    await inPage(()=>{
      const chip=document.querySelector('#message-file');
      document.body.append(chip);chip.style.cssText='position:fixed;top:65px;left:60px';chip.textContent='reference';
    });
    const chipCenter=await center('#message-file');
    for(const [type,buttons] of [['mousePressed',1],['mouseReleased',0]]){
      await c.call('Input.dispatchMouseEvent',{type,...chipCenter,button:'left',buttons,clickCount:2});
    }
    assert.equal(await evaluate('getSelection().toString()'),'reference');
    await evaluate('getSelection().removeAllRanges()');
    await drag('#message-file',{beforeRelease:async()=>assert.match(await evaluate("document.querySelector('.ce-drag-file-name').textContent"),/本地.command$/)});
    assert.equal(await evaluate('fixtureDragNodes.at(-1).attrs.fsPath'),'/tmp/本地.command');
    assert.equal(await evaluate("document.querySelector('.ce-drag-file-name')===null"),true);
    const panel="document.querySelector('#ce-project-files').shadowRoot";
    async function waitFor(expression){for(let i=0;i<60;i++){if(await evaluate(expression))return;await delay(50);}assert.fail(expression);}
    await evaluate("document.querySelector('[data-ce-project-files]').click()");
    await waitFor(panel+".querySelector('.project-picker')?.disabled===false");
    await inPage(path=>{const s=document.querySelector('#ce-project-files').shadowRoot;s.querySelector('.project-picker').click();[...s.querySelectorAll('.project-option>button:first-child')].find(b=>b.dataset.root===path).click();},otherProject);
    await waitFor(panel+".querySelector('[data-dir]')");
    await drag('panel:[data-dir]');
    const directory=await evaluate('fixtureDragNodes.at(-1).attrs');
    assert.equal(directory.matchType,'directory');
    assert.ok(directory.fsPath.endsWith('docs'));
    await evaluate(panel+".querySelector('[data-dir]').click()");
    await waitFor(panel+".querySelector('[data-file]')?.textContent.includes('跨项目.md')");
    await evaluate(panel+".querySelector('[data-dir]').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))");
    await waitFor(panel+".querySelector('nav span').title.split(String.fromCharCode(92)).join('/').endsWith('/docs')");
    await drag('panel:.up');
    assert.deepEqual(await evaluate('fixtureDragNodes.at(-1).attrs'),{path:otherProject,fsPath:otherProject,label:otherProject,matchType:'directory'});
    await drag('panel:nav span');
    assert.deepEqual(await evaluate('fixtureDragNodes.at(-1).attrs'),directory);
    await drag('panel:[data-file]');
    await drag('panel:[data-file]',{beforeRelease:async()=>assert.match(await evaluate("document.querySelector('.ce-drag-file-name').textContent"),/跨项目.md$/)});
    assert.ok((await evaluate('fixtureDragNodes.at(-1).attrs.fsPath')).endsWith('跨项目.md'));
    assert.equal(await evaluate('fixtureDragNodes.length'),19);
    await evaluate(panel+".querySelector('.close').click()");
    const posixName='a\\b\\';
    await inPage(name=>{document.querySelector('#message-file').dataset.promptLinkHref='/work/'+name;},posixName);
    await drag('#message-file');
    assert.deepEqual(await evaluate('fixtureDragNodes.at(-1).attrs'),{path:'/work/'+posixName,fsPath:'/work/'+posixName,label:'/work/'+posixName,matchType:'file'});
    assert.equal(await evaluate("document.querySelector('textarea').value"),'keep this draft');
    await inPage(id=>{
      const main=document.querySelector('form');
      main.dataset.appShellFocusArea='main';
      main.querySelector('textarea').dataset.codexComposer='';
      const side=document.createElement('form');side.id='fixture-side-drag';
      side.dataset.threadId=id;side.dataset.appShellFocusArea='side';
      side.style.cssText='position:fixed;top:110px;right:30px;width:300px;background:white';
      side.innerHTML='<textarea data-codex-composer></textarea><div role="toolbar">Side</div>';
      document.body.append(side);
      main.querySelector('textarea').focus();
    },otherId);
    await inPage(()=>{
      document.querySelector('#message-file').dataset.promptLinkHref='/工作区/项目 B/same.md';
    });
    await drag('#message-file',{destination:'#fixture-side-drag textarea'});
    assert.equal(await evaluate("document.querySelector('#fixture-side-drag textarea').value"),'/工作区/项目 B/same.md ');
    const nativeFile=otherProject+'/README.md';
    await inPage(path=>{
      window.electronBridge={getPathForFile:file=>file.name==='README.md'?path:null};
      const side=document.querySelector('#fixture-side-drag');
      window.fixtureHostDrop={active:false,drops:[]};
      side.addEventListener('dragenter',()=>{fixtureHostDrop.active=true;});
      side.addEventListener('drop',e=>{
        fixtureHostDrop.active=false;
        fixtureHostDrop.drops.push({
          files:e.dataTransfer.files.length,text:e.dataTransfer.getData('text/plain'),
          types:[...e.dataTransfer.types]
        });
      });
    },nativeFile);
    const destination=await center('#fixture-side-drag textarea');
    const transfer={items:[],files:[nativeFile],dragOperationsMask:1};
    for(const type of ['dragEnter','dragOver']){
      await c.call('Input.dispatchDragEvent',{type,...destination,data:transfer});
    }
    assert.equal(await evaluate('fixtureHostDrop.active'),true,'host never entered drag state');
    await c.call('Input.dispatchDragEvent',{type:'drop',...destination,data:transfer});
    assert.deepEqual(await evaluate('fixtureHostDrop'),{
      active:false,drops:[{files:0,text:'',types:[]}]
    },'consumed file drop must finish host drag state without forwarding its payload');
    assert.equal(await evaluate("document.querySelector('#fixture-side-drag textarea').value"),
      '/工作区/项目 B/same.md '+nativeFile+' ');
    await drag('#message-file',{destination:'#fixture-side-drag textarea'});
    assert.equal(await evaluate("document.querySelector('#fixture-side-drag textarea').value"),
      '/工作区/项目 B/same.md '+nativeFile+' /工作区/项目 B/same.md ');
    await evaluate('delete window.electronBridge;');

    assert.equal(await evaluate("document.querySelector('form textarea').value"),'keep this draft');

    assert.equal(await inPage(() => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(['ok'],'native.txt'));
      const e = new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer});
      return document.querySelector('textarea').dispatchEvent(e);
    }),true,'external files must reach the native drop handler');
  } finally {
    await inPage(() => {
      const editor = document.querySelector('textarea');
      editor.value='';delete editor.__reactFiber$fixture;
      delete editor.dataset.codexComposer;delete editor.closest('form').dataset.appShellFocusArea;
      document.querySelector('#fixture-side-drag')?.remove();delete window.electronBridge;delete window.fixtureHostDrop;
      globalThis.__ceReconcile();
      document.querySelector('#message-file')?.remove();
      document.querySelector('#drag-controls').remove();delete window.fixtureDragNodes;
    });
  }
}
