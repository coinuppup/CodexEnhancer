// Mount in the chat window. The sidecar supplies data, not a second window.
globalThis.installCodexDashboardDrawer = transport => {
  let host, dispose, previousFocus;
  const close = () => {
    if (!host) return;
    dispose?.(); host.remove(); host=null; dispose=null;
    document.removeEventListener('keydown', onKey);
    previousFocus?.focus({preventScroll:true});
  };
  function onKey(event) {
    if (event.key==='Escape' && !document.querySelector('#ce-document-reader')) close();
  }
  transport.openDashboard = (initialView="Session",currentId=transport.currentId) => {
    if(host)close();
    transport.close();
    previousFocus=document.activeElement?.shadowRoot?.activeElement||document.activeElement;
    host=document.createElement('aside');host.id='codex-enhancer-dashboard';
    host.setAttribute('aria-label','Codex Dashboard');
    const shadow=host.attachShadow({mode:'open'}),style=document.createElement('style');
    style.textContent=globalThis.__ceAssets.dashboardCss+
      ':host{position:fixed;inset:8px 8px 8px auto;width:min(560px,calc(100vw - 16px));z-index:2147483002;background:var(--panel);border:1px solid var(--line);border-radius:12px;box-shadow:0 10px 42px #0005;overflow:hidden;container-type:inline-size}'+
      '#app{height:100%;overflow:auto;padding:16px;overscroll-behavior:contain}.embedded-dashboard .grid{grid-template-columns:minmax(0,1fr)}';
    const main=document.createElement('section');main.id='app';main.tabIndex=-1;
    shadow.append(style,main);document.body.append(host);
    dispose=globalThis.__cePanelBoot(main,{...transport,close,initialView,currentId});main.focus({preventScroll:true});
    document.addEventListener('keydown',onKey);
  };
  return ()=>{close();delete transport.openDashboard;};
};
