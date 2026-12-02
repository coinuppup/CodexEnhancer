// Keep the chart instance (date ranges, selected models, keyboard focus) across polls.
globalThis.codexUsageView = function({language,onScope,onTabChange,onRefresh}) {
  const el=document.createElement('section');
  el.className='codex-usage';
  const chart=globalThis.createCodexUsageDashboard({root:el,language,hostLabel:'Codex',embedded:true,
    guideDismissed:true,showHeaderTabs:false,themeHost:document.documentElement,onScope,onTabChange,onRefresh});
  let lastTab=null;
  return {
    show(parent,data,tab) {
      if(el.parentNode!==parent)parent.append(el);
      chart.update(data);
      if(lastTab!==tab){lastTab=tab;chart.setTab(tab);}
    },
    dispose:()=>chart.dispose()
  };
};
