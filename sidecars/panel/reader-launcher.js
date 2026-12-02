// Shared standalone reader overlay. Files are transferred locally, never uploaded.
(()=>{
 let modal=null,frame=null,previousFocus=null,pendingFile=null;
 window.addEventListener('message',event=>{if(event.origin===location.origin&&event.source===frame?.contentWindow&&event.data?.type==='ce-reader-ready'&&pendingFile){frame.contentWindow.postMessage({type:'ce-open-document',file:pendingFile},location.origin);pendingFile=null;}});
 function close(){modal?.close();modal?.remove();modal=null;frame=null;pendingFile=null;previousFocus?.focus();}
 globalThis.__ceOpenLocalReader=file=>{
  if(modal){close();}
  previousFocus=document.activeElement;modal=document.createElement('dialog');modal.className='reader-dialog';modal.setAttribute('aria-label','PDF / Office 阅读器');
  const header=document.createElement('div');header.className='reader-dialog-bar';
  const title=document.createElement('strong');title.textContent='PDF / Office 阅读器';
  const link=document.createElement('a');link.href='/reader/';link.target='_blank';link.rel='noopener';link.textContent='独立窗口';
  const button=document.createElement('button');button.textContent='关闭 · Esc';button.onclick=close;
  header.append(title,link,button);frame=document.createElement('iframe');frame.title='PDF / Office 阅读器';frame.src='/reader/';
  pendingFile=file||null;
  modal.append(header,frame);document.body.append(modal);modal.addEventListener('cancel',event=>{event.preventDefault();close();});modal.showModal();
 };
 window.addEventListener('dragover',event=>{if(event.dataTransfer?.types.includes('Files'))event.preventDefault();});
 window.addEventListener('drop',event=>{const file=event.dataTransfer?.files[0];if(!file)return;event.preventDefault();if(/\.(pdf|docx|xlsx?|csv|tsv|pptx)$/i.test(file.name))globalThis.__ceOpenLocalReader(file);});
})();
