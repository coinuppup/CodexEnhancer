// Rates entered by the user are expressed in USD per million tokens.
globalThis.codexCostView = function(usage, ui) {
  const keys=['uncached','cacheRead','cacheWrite','output'];
  const labels=[ui('未缓存输入','Uncached input','未快取輸入'),ui('缓存读取','Cache read','快取讀取'),ui('缓存写入','Cache write','快取寫入'),ui('输出','Output','輸出')];
  const element=document.createElement('details');
  const summary=document.createElement('summary');element.append(summary);
  const preference='ce-model-rates-v1';
  let rates={};
  try { rates=JSON.parse(localStorage.getItem(preference))||{}; } catch {}
  const totals=new Map();
  for(const day of usage?.days||[])for(const [name,counts] of Object.entries(day.models)){
    const row=totals.get(name)||[0,0,0,0];
    keys.forEach((k,i)=>row[i]+=counts[k]||0);totals.set(name,row);
  }
  function update() {
    let usd=0,missing=0;
    for(const [name,counts] of totals) counts.forEach((count,i)=>{
      if(!count)return;
      const rate=rates[name]?.[i];
      if(Number.isFinite(rate)&&rate>=0)usd+=count*rate/1e6;else missing++;
    });
    const money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:4}).format(usd);
    summary.textContent=ui('本机历史费用估算','Estimated local history cost','本機歷史費用估算')+' · '+(!totals.size?'—':missing?ui('费率待填写','Missing rates','費率待填寫'):money);
  }
  const units=document.createElement('p');units.textContent=ui('每百万 Token 的美元单价，由你填写。','Enter your USD rates per million tokens.','請填寫每百萬 Token 的美元單價。');element.append(units);
  const select=document.createElement('select');select.setAttribute('aria-label',ui('费率模型','Pricing model','費率模型'));
  for(const name of Array.from(totals.keys()).sort())select.add(new Option(name,name));element.append(select);
  const inputs=keys.map((_,i)=>{
    const label=document.createElement('label'),input=document.createElement('input');
    label.textContent=labels[i];input.type='number';input.min='0';input.step='any';label.append(input);element.append(label);
    input.onchange=()=>{
      const model=select.value;if(!model)return;
      if(!input.reportValidity())return;
      const row=rates[model]?.slice?.()||[null,null,null,null];
      row[i]=input.value===''?null:input.valueAsNumber;
      rates={...rates,[model]:row};localStorage.setItem(preference,JSON.stringify(rates));update();
    };
    return input;
  });
  select.onchange=()=>inputs.forEach((el,i)=>el.value=rates[select.value]?.[i]??'');
  select.onchange();update();element.className='cost-settings';return element;
};
