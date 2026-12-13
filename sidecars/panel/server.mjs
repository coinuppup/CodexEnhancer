import manifest from '../../package.json' with {type:'json'};
import http from 'node:http';
import {readFile,realpath,stat} from 'node:fs/promises';
import {extname,resolve,sep,basename} from 'node:path';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const panel=new URL('./',import.meta.url), reader=new URL('../reader/',import.meta.url), assets=new URL('../../assets/',import.meta.url);
const officeNames=new Set(['xlsx.full.min.js','jszip.min.js','docx-preview.min.js','PptxViewJS.min.js','chart.umd.js']);
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.pdf':'application/pdf'};
export async function authorizeFile(path,roots,granted=new Set()) {
  const actual=await realpath(path), allowed=await Promise.all(roots.map(root=>realpath(resolve(root)).catch(()=>null)));
  if(!granted.has(actual)&&!allowed.some(root=>root&&(actual===root||actual.startsWith(root.endsWith(sep)?root:root+sep))))throw new Error('File outside explicitly allowed roots');
  if(!/\.(pdf|docx|pptx|xlsx|xls|csv|tsv|txt|md|png|jpe?g|webp)$/i.test(actual))throw new Error('File type not allowed');
  const info=await stat(actual);if(!info.isFile()||info.size>100*1024*1024)throw new Error('File exceeds 100 MiB limit');
  return actual;
}
export function createServer(store) {
  const documents=new Map();
  const server=http.createServer(async(req,res)=>{
    const send=(status,data,type='application/json',extra={})=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
      'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'self' http://127.0.0.1:* http://localhost:* https://chatgpt.com app:; object-src 'none'",...extra});res.end(type==='application/json'?JSON.stringify(data):data);};
    try {
      const host=`127.0.0.1:${server.address().port}`,url=new URL(req.url,`http://${host}`);
      const viewerNavigation=['/','/reader/'].includes(url.pathname)&&req.headers['sec-fetch-mode']==='navigate';
      if(req.headers.host!==host||!viewerNavigation&&(req.headers.origin&&req.headers.origin!==`http://${host}`||req.headers['sec-fetch-site']==='cross-site'))return send(403,{error:'Local same-origin access only'});
      if(req.method!=='GET')return send(405,{error:'Read-only API'});
      if(url.pathname==='/api/health')return send(200,{service:'codex-enhancer',version:2,release:manifest.version,build:store.build,pid:process.pid,scanning:store.scanning,cdpPort:store.cdpPort,cdp:store.cdpStatus||'starting',mount:store.mountStatus});
      if(url.pathname==='/api/snapshot')return send(200,store.snapshot(url.searchParams.get('session')));
      if(url.pathname==='/api/session'){const s=store.detail(url.searchParams.get('id'));return send(s?200:404,s||{error:'Session not found'});}
      if(url.pathname.startsWith('/api/document/')) {
        const entry=documents.get(url.pathname.slice('/api/document/'.length));
        if(!entry||entry.expires<Date.now())return send(404,{error:'Document authorization expired'});
        // Recheck symlink resolution at use time, not only at grant time.
        if(await realpath(entry.path)!==entry.path)return send(403,{error:'Document changed'});
        const info=await stat(entry.path);if(info.size>100*1024*1024)return send(413,{error:'Document too large'});
        return send(200,await readFile(entry.path),'application/octet-stream',{'X-Document-Name':encodeURIComponent(basename(entry.path))});
      }
      let file;
      if(['/', '/styles.css','/app.js','/reader-launcher.js','/usage-view.js','/cost-view.js','/quota-view.js','/quota.css'].includes(url.pathname))file=new URL(url.pathname==='/'?'index.html':url.pathname.slice(1),panel);
      if(['/reader/','/reader/styles.css','/reader/reader.mjs'].includes(url.pathname))file=new URL(url.pathname==='/reader/'?'index.html':url.pathname.slice('/reader/'.length),reader);
      if(url.pathname==='/vendor/agy/quota-forecast.js')file=new URL('agy/quota-forecast.js',assets);
      if(url.pathname==='/vendor/agy/usage.js')file=new URL('agy/usage.js',assets);
      if(url.pathname.startsWith('/vendor/pdfjs/')) {
        const part=decodeURIComponent(url.pathname.slice('/vendor/pdfjs/'.length));
        if(!part.includes('..')&&!part.includes('\\')&&/^[\w./-]+$/.test(part))file=new URL('pdfjs/'+part,assets);
      }
      if(url.pathname.startsWith('/vendor/office/')) {const name=url.pathname.slice('/vendor/office/'.length);if(officeNames.has(name))file=new URL(name,assets);}
      if(file) {try{return send(200,await readFile(file),mime[extname(file.pathname)]||'application/octet-stream');}catch(error){if(error.code!=='ENOENT')throw error;}}
      send(404,{error:'Not found'});
    }catch(error){send(500,{error:error.message});}
  });
  server.grantDocument=async(path,roots,granted)=>{
    const actual=await authorizeFile(path,roots,granted);
    for(const [key,value]of documents)if(value.expires<Date.now())documents.delete(key);
    if(documents.size>=100)documents.delete(documents.keys().next().value);
    const token=randomBytes(24).toString('hex');documents.set(token,{path:actual,expires:Date.now()+30*60000});
    return `http://127.0.0.1:${server.address().port}/reader/#document=${token}`;
  };
  return server;
}
