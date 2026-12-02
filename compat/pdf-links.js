// Keep the original citation and its native annotation actions intact.
globalThis.__cePdfLinks = (open, signal) => {
  const buttons = new Map();
  function target(anchor) {
    const raw = anchor.dataset.filePath || anchor.getAttribute('href') || '';
    const drivePath=/^[A-Za-z]:[\\/]/.test(raw);
    if (!drivePath && !raw.startsWith('/') && !raw.startsWith('file:')) return null;
    try {
      const url = new URL(drivePath?'/'+raw.replaceAll('\\','/'):raw, 'file:///');
      if (url.protocol !== 'file:' || url.hostname && url.hostname !== 'localhost' || url.search) return null;
      let path = decodeURIComponent(url.pathname);
      if(/^\/[A-Za-z]:\//.test(path))path=path.slice(1);
      if (!path.toLowerCase().endsWith('.pdf')) return null;
      const page = Number(new URLSearchParams(url.hash.slice(1)).get('page'));
      return {path, page:Number.isSafeInteger(page) && page > 0 ? page : 1};
    } catch { return null; }
  }
  const selector='a[href],button[data-file-path]';
  function decorate(anchor) {
    const dest=target(anchor);
    if(!dest){buttons.get(anchor)?.remove();buttons.delete(anchor);return;}
    if(buttons.get(anchor)?.isConnected){buttons.get(anchor).setAttribute('aria-label','用增强阅读器打开 '+dest.path.split('/').pop());return;}
    const button=document.createElement('button');
    button.type='button';button.textContent='增强阅读';button.setAttribute('aria-label','用增强阅读器打开 '+dest.path.split('/').pop());
    button.style.cssText='font:inherit;font-size:.82em;color:inherit;border:1px solid currentColor;border-radius:5px;background:transparent;margin-inline-start:.4em;padding:1px 5px;cursor:pointer';
    button.onclick=async event=>{
      if(!event.isTrusted)return;
      const current=target(anchor);if(!current)return;
      button.disabled=true;try{await open(current);}finally{button.disabled=false;}
    };
    anchor.after(button);buttons.set(anchor,button);
  }
  document.querySelectorAll(selector).forEach(decorate);
  const watcher=new MutationObserver(records=>{
    for(const record of records){
      if(record.type==='attributes' && (record.target.matches(selector)||buttons.has(record.target)))decorate(record.target);
      for(const el of record.addedNodes)if(el.nodeType===1){
        if(el.matches(selector))decorate(el);
        el.querySelectorAll(selector).forEach(decorate);
      }
    }
    for(const [anchor,b] of buttons)if(!anchor.isConnected){b.remove();buttons.delete(anchor);}
  });
  watcher.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['href','data-file-path']});
  signal.addEventListener('abort',()=>{watcher.disconnect();for(const b of buttons.values())b.remove();buttons.clear();},{once:true});
};
