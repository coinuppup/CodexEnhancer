import * as pdfjs from '/vendor/pdfjs/build/pdf.mjs';
globalThis.pdfjsLib=pdfjs;
const {PDFViewer,EventBus,PDFLinkService,PDFFindController}=await import('/vendor/pdfjs/web/pdf_viewer.mjs');
pdfjs.GlobalWorkerOptions.workerSrc='/vendor/pdfjs/build/pdf.worker.mjs';
const $=id=>document.getElementById(id),eventBus=new EventBus(),linkService=new PDFLinkService({eventBus,externalLinkTarget:2,externalLinkRel:'noopener noreferrer'});
const findController=new PDFFindController({eventBus,linkService});
const viewer=new PDFViewer({container:$('viewerContainer'),viewer:$('viewer'),eventBus,linkService,findController,textLayerMode:1,annotationMode:pdfjs.AnnotationMode.ENABLE_FORMS});
linkService.setViewer(viewer);
let requestedPage=1;
let resizeFrame;const fitObserver=new ResizeObserver(()=>{cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(()=>{if(viewer.pdfDocument&&['page-width','page-fit'].includes($('scale').value))viewer.currentScaleValue=$('scale').value;});});fitObserver.observe($('viewerContainer'));
let task=null,current=null,downloadUrl=null,previousPage=1,busy=false;
const status=text=>$('status').textContent=text;
function layout(){document.querySelector('main').style.top=$('status').getBoundingClientRect().bottom+'px';}
window.addEventListener('resize',layout);layout();
eventBus.on('pagesinit',()=>{viewer.currentScaleValue='page-width';$('pageCount').textContent='/ '+viewer.pagesCount;$('page').max=viewer.pagesCount;viewer.currentPageNumber=Math.min(requestedPage,viewer.pagesCount);requestedPage=1;});
eventBus.on('pagechanging',e=>{$('page').value=e.pageNumber;});
eventBus.on('updatefindmatchescount',e=>{$('matches').textContent=`${e.matchesCount.current} / ${e.matchesCount.total}`;});
eventBus.on('updatefindcontrolstate',e=>{if(e.state===1)$('matches').textContent='未找到';});
eventBus.on('textlayerrendered',()=>{document.body.dataset.textReady='true';});
async function script(name){if(document.querySelector(`script[data-lib="${name}"]`))return;await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/vendor/office/'+name;s.dataset.lib=name;s.onload=resolve;s.onerror=()=>reject(new Error('阅读组件加载失败: '+name));document.head.append(s);});}
function outlineNodes(items,parent){for(const item of items||[]){const button=document.createElement('button');button.textContent=item.title;button.onclick=()=>{previousPage=viewer.currentPageNumber;linkService.goToDestination(item.dest);};parent.append(button);if(item.items?.length){const child=document.createElement('div');child.style.paddingLeft='12px';parent.append(child);outlineNodes(item.items,child);}}}
async function load(file){
 if(busy)return;if(file.size>100*1024*1024){status('文件超过 100 MiB，请使用系统阅读器。');return;}busy=true;status('正在解析…');
 try{
  if(task)await task.destroy();task=null;viewer.setDocument(null);linkService.setDocument(null);findController.setDocument(null);$('outline').replaceChildren();$('office').replaceChildren();document.body.dataset.textReady='false';
  current=file;$('welcome').hidden=true;const ext=file.name.split('.').pop().toLowerCase();$('name').textContent=file.name;
  if(downloadUrl)URL.revokeObjectURL(downloadUrl);downloadUrl=URL.createObjectURL(file);$('download').disabled=false;
  $('office').hidden=ext==='pdf';$('viewerContainer').hidden=ext!=='pdf';$('outline').hidden=true;
  for(const id of ['previous','next','page','back','zoomOut','zoomIn','scale','rotate','query','find','findNext','outlineToggle'])$(id).disabled=ext!=='pdf';
  const data=new Uint8Array(await file.arrayBuffer());
  if(ext==='pdf'){
   task=pdfjs.getDocument({data,cMapUrl:'/vendor/pdfjs/cmaps/',cMapPacked:true,standardFontDataUrl:'/vendor/pdfjs/standard_fonts/',wasmUrl:'/vendor/pdfjs/wasm/',isEvalSupported:false});
   task.onPassword=(update,reason)=>{const password=window.prompt(reason===2?'密码不正确，请重试':'请输入 PDF 密码');if(password===null){void task.destroy();status('已取消打开加密 PDF');}else update(password);};
   const doc=await task.promise;viewer.setDocument(doc);linkService.setDocument(doc);findController.setDocument(doc);
   const outline=await doc.getOutline();outlineNodes(outline,$('outline'));if(!outline?.length)$('outline').textContent='此文档没有目录';
   status(`${doc.numPages} 页 · 可选择文字、全文搜索、点击引用链接 · 本地 PDF.js ${pdfjs.version}`);
   // Explicit public test seam: no document bytes or paths exposed.
   globalThis.__ceReaderState=()=>({pages:doc.numPages,page:viewer.currentPageNumber,scale:viewer.currentScale,textReady:document.body.dataset.textReady==='true'});
  }else if(['xlsx','xls','csv','tsv'].includes(ext)){
   await script('xlsx.full.min.js');const wb=globalThis.XLSX.read(data,{type:'array'}),tabs=document.createElement('div'),content=document.createElement('div');tabs.className='sheets';$('office').append(tabs,content);
   const sheet=name=>{content.replaceChildren();const table=document.createElement('table');const rows=globalThis.XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,defval:''});for(const row of rows.slice(0,10000)){const tr=document.createElement('tr');for(const value of row){const td=document.createElement('td');td.textContent=String(value);tr.append(td);}table.append(tr);}content.append(table);status(`${name} · ${rows.length} 行（最多展示 10000 行）`);};
   for(const name of wb.SheetNames){const b=document.createElement('button');b.textContent=name;b.onclick=()=>sheet(name);tabs.append(b);}sheet(wb.SheetNames[0]);
  }else if(ext==='docx'){
   await script('jszip.min.js');await script('docx-preview.min.js');await globalThis.docx.renderAsync(data,$('office'),null,{inWrapper:true});status('Word 文档 · 本地渲染');
  }else if(ext==='pptx'){
   await script('jszip.min.js');await script('chart.umd.js');await script('PptxViewJS.min.js');
   // Repository viewer API is validated in integration tests before delivery.
   const controls=document.createElement('div'),canvas=document.createElement('canvas');controls.className='sheets';canvas.width=960;canvas.height=540;canvas.style.maxWidth='100%';$('office').append(controls,canvas);
   const preview=new globalThis.PptxViewJS.PPTXViewer({canvas,autoChartRerenderDelayMs:0});await preview.loadFile(data.buffer);await preview.render(canvas);
   const label=document.createElement('span');const update=()=>label.textContent=`${preview.getCurrentSlideIndex()+1} / ${preview.getSlideCount()}`;
   for(const [name,method]of [['上一页','previousSlide'],['下一页','nextSlide']]){const b=document.createElement('button');b.textContent=name;b.onclick=async()=>{await preview[method]();update();};controls.append(b);}controls.append(label);update();status('PowerPoint 文档 · 本地渲染');
  }else throw new Error('不支持的文件类型');
 }catch(error){status('无法打开文档：'+error.message);}finally{busy=false;layout();}
}
$('chooseFile').onclick=$('welcomeChoose').onclick=()=>$('file').click();
window.addEventListener('dragover',event=>{if(event.dataTransfer?.types.includes('Files'))event.preventDefault();});
window.addEventListener('drop',event=>{const file=event.dataTransfer?.files[0];if(file){event.preventDefault();void load(file);}});
window.addEventListener('message',event=>{if(event.origin===location.origin&&event.source===parent&&event.data?.type==='ce-open-document'&&event.data.file instanceof File)void load(event.data.file);});
for(const id of ['previous','next','page','back','zoomOut','zoomIn','scale','rotate','query','find','findNext','outlineToggle'])$(id).disabled=true;
$('file').onchange=()=>{if($('file').files[0])void load($('file').files[0]);};
$('download').onclick=()=>{if(!downloadUrl)return;const a=document.createElement('a');a.href=downloadUrl;a.download=current.name;a.click();};
$('outlineToggle').onclick=()=>{$('outline').hidden=!$('outline').hidden;};
$('previous').onclick=()=>viewer.previousPage();$('next').onclick=()=>viewer.nextPage();$('page').onchange=()=>{const n=Number($('page').value);if(n>=1&&n<=viewer.pagesCount)viewer.currentPageNumber=n;};
$('back').onclick=()=>{viewer.currentPageNumber=previousPage;};
$('viewer').addEventListener('click',e=>{if(e.target.closest('.annotationLayer a'))previousPage=viewer.currentPageNumber;},true);
$('zoomOut').onclick=()=>viewer.decreaseScale();$('zoomIn').onclick=()=>viewer.increaseScale();$('scale').onchange=()=>{viewer.currentScaleValue=$('scale').value;};$('rotate').onclick=()=>{viewer.pagesRotation=(viewer.pagesRotation+90)%360;};
function find(again=false){eventBus.dispatch('find',{source:window,type:again?'again':'',query:$('query').value,caseSensitive:false,entireWord:false,highlightAll:true,findPrevious:false});}
$('find').onclick=()=>find();$('findNext').onclick=()=>find(true);$('query').onkeydown=e=>{if(e.key==='Enter')find(true);};
window.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key==='f'){e.preventDefault();$('query').focus();}});
window.addEventListener('beforeunload',()=>{fitObserver.disconnect();cancelAnimationFrame(resizeFrame);task?.destroy();if(downloadUrl)URL.revokeObjectURL(downloadUrl);});
if(parent!==window)parent.postMessage({type:'ce-reader-ready'},location.origin);
const token=new URLSearchParams(location.hash.slice(1)).get('document');
if(token){try{const pageNumber=Number(new URLSearchParams(location.hash.slice(1)).get('page'));if(Number.isSafeInteger(pageNumber)&&pageNumber>0)requestedPage=pageNumber;const response=await fetch('/api/document/'+encodeURIComponent(token));if(!response.ok)throw new Error('文件授权已过期，请重新打开');const name=decodeURIComponent(response.headers.get('X-Document-Name')||'document.pdf');await load(new File([await response.blob()],name));}catch(error){status(error.message);}}
