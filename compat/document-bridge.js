(()=>{
  const transport=globalThis.__ceTransport, abort=new AbortController();let dialog=null;
  globalThis.__ceDroppedFiles=[];
  async function resolveFiles(files){globalThis.__ceDroppedFiles=Array.from(files);try{return await transport.call('filePaths',{count:files.length});}finally{globalThis.__ceDroppedFiles=[];}}
  function openReader(url,label='PDF / Office · 本地阅读'){
    dialog?.remove();dialog=document.createElement('div');dialog.id='ce-document-reader';dialog.style.cssText='position:fixed;inset:24px;z-index:2147483005;background:#171b23;border:1px solid #657185;border-radius:12px;display:flex;flex-direction:column;box-shadow:0 15px 80px #0009';
    const bar=document.createElement('div');bar.style.cssText='display:flex;justify-content:space-between;padding:8px;color:#eee';
    const title=document.createElement('strong');title.textContent=label;title.style.cssText='color:#a0e7ca;font:13px system-ui';

    dialog.setAttribute('role','dialog');dialog.setAttribute('aria-label',label);
    const close=document.createElement('button');close.textContent='关闭';close.onclick=()=>{dialog?.remove();dialog=null;};
    const frame=document.createElement('iframe');frame.src=url;frame.title='Codex PDF / Office Reader';frame.style.cssText='width:100%;flex:1;border:0;border-radius:0 0 12px 12px';
    bar.append(title,close);dialog.append(bar,frame);document.body.append(dialog);
  }
  const picker=document.createElement('input');picker.type='file';picker.accept='.pdf,.docx,.xlsx,.xls,.csv,.tsv,.pptx';picker.hidden=true;document.body.append(picker);
  let pendingPage=1;
  function openPage(url,page){
    const parsed=new URL(url),hash=new URLSearchParams(parsed.hash.slice(1));hash.set('page',String(page));parsed.hash=hash.toString();openReader(parsed.href);
  }
  globalThis.__cePdfLinks?.(async({path,page})=>{
    try{openPage(await transport.call('openLinkedPdf',{path}),page);}
    catch{
      openReader('about:blank','选择链接中的 PDF');
      const frame=dialog.querySelector('iframe'),choice=document.createElement('button');
      choice.type='button';choice.textContent='选择文件 · '+path.split('/').pop();
      choice.style.cssText='margin:24px;align-self:flex-start;padding:8px 14px';
      choice.onclick=()=>{pendingPage=page;picker.click();};
      frame.replaceWith(choice);choice.focus();
    }
  },abort.signal);
  const closeDashboard=globalThis.installCodexDashboardDrawer(transport);
  picker.addEventListener('change',async()=>{try{const paths=await resolveFiles(picker.files);if(paths[0])openPage(await transport.call('openDocument',{path:paths[0]}),pendingPage);}catch(error){alert(error.message);}finally{picker.value='';pendingPage=1;}},{signal:abort.signal});
  picker.addEventListener('cancel',()=>{pendingPage=1;},{signal:abort.signal});
  const composer=target=>target?.closest?.('[contenteditable="true"],textarea')||target?.closest?.('form')?.querySelector('[contenteditable="true"],textarea');
  document.addEventListener('dragover',event=>{if(composer(event.target)&&event.dataTransfer?.types.includes('Files'))event.preventDefault();},{signal:abort.signal});
  document.addEventListener('drop',async event=>{
    const editor=composer(event.target),files=event.dataTransfer?.files;if(!editor||!files?.length)return;
    event.preventDefault();event.stopImmediatePropagation();
    try{const paths=await resolveFiles(files);if(paths.length!==files.length)throw new Error('Unable to resolve dropped file paths');const text=paths.map(path=>JSON.stringify(path)).join(' ')+' ';editor.focus();
      if(editor.tagName==='TEXTAREA'){const start=editor.selectionStart,end=editor.selectionEnd,value=editor.value;Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(editor,value.slice(0,start)+text+value.slice(end));editor.selectionStart=editor.selectionEnd=start+text.length;editor.dispatchEvent(new Event('input',{bubbles:true}));}
      else document.execCommand('insertText',false,text);
    }catch(error){alert('文件路径未插入：'+error.message+'。');}
  },{capture:true,signal:abort.signal});
  globalThis.__ceDocumentCleanup=()=>{abort.abort();closeDashboard();dialog?.remove();picker.remove();delete globalThis.__ceDroppedFiles;delete transport.openDashboard;delete globalThis.__ceDocumentCleanup;};
})();
