// Exercise trusted pointer input and HTML drag events through the installed runtime.
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';

export async function verifyComposerDrag(c, evaluate, currentId) {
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
    const editor = document.querySelector('textarea');
    editor.value = 'keep this draft';
    const nodes = [];
    const view = {state:{selection:{from:2,to:5},doc:{descendants:visit => nodes.forEach(visit)}},focus:() => editor.focus()};
    const ctl = {view,
      insertAtMention(attrs, {range}) { nodes.push({type:{name:'atMention'},attrs,range}); },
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
    return inPage(sel => {const r = document.querySelector(sel).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};},selector);
  }
  async function mouse(type, position, buttons) {
    await c.call('Input.dispatchMouseEvent',{type,...position,button:'left',buttons});
  }
  async function drag(selector, {cancel=false, outside=false, beforeRelease}={}) {
    const from = await center(selector), to = outside ? {x:600,y:400} : await center('textarea');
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
    await drag(file);
    const [first] = await evaluate('fixtureDragNodes');
    assert.deepEqual(first,{type:{name:'atMention'},attrs:{fsPath:filePath,path:filePath,label:'100%20.txt',matchType:'file'},range:{from:5,to:5}});
    await drag(file);
    await drag(row);
    await drag(row);
    assert.equal(await count(),2);
    assert.equal(await evaluate('fixtureDragNodes[1].attrs.path'),'thread://'+otherId+'?hostId=local');
    await setSource('text-editor:local:'+encodeURIComponent('C:\\Docs\\示例.txt'),currentId);
    await drag(row);
    await drag(file,{cancel:true});
    await drag(file,{outside:true});
    await drag('#close-file');
    assert.equal(await count(),2);
    await drag(file);
    assert.equal(await evaluate('fixtureDragNodes[2].attrs.fsPath'),'C:\\Docs\\示例.txt');
    await setSource('artifact:local:/work/diagram.pdf',otherId);
    await drag(file);
    assert.equal(await evaluate('fixtureDragNodes[3].attrs.fsPath'),'/work/diagram.pdf');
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
    assert.equal(await evaluate('fixtureDragNodes[4].attrs.fsPath'),'/work/covered.md');

    await setSource('file:local:/work/wrong-chat.md',otherId);
    await drag(file,{beforeRelease:() => inPage(id => {
      document.querySelector('form').dataset.threadId=id;
    },otherId)});
    await inPage(() => {delete document.querySelector('form').dataset.threadId;});
    await setSource('browser:any',otherId,'remote');
    await drag(file);
    await drag(row);
    assert.equal(await count(),5);
    assert.equal(await evaluate("document.querySelector('textarea').value"),'keep this draft');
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
      document.querySelector('#drag-controls').remove();delete window.fixtureDragNodes;
    });
  }
}
