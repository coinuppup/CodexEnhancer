import {createHash} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=new URL('../',import.meta.url);
let current;
export function buildId(){
  return current??=fingerprint();
}
async function fingerprint(){
  const hash=createHash('sha256');
  const files=['package.json','launch.command','launch.cmd'];
  for(const dir of ['compat','sidecars','assets']){
    const entries=await readdir(new URL(dir+'/',root),{recursive:true,withFileTypes:true});
    for(const entry of entries)if(entry.isFile()){
      const folder=entry.parentPath||entry.path;
      files.push(relative(fileURLToPath(root),resolve(folder,entry.name)));
    }
  }
  for(const file of files.sort()){
    hash.update(file+'\0');
    hash.update(await readFile(new URL(file.split(sep).map(encodeURIComponent).join('/'),root)));
  }
  return hash.digest('hex');
}
