import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

export const localDirectory=fileURLToPath(new URL('../.local/',import.meta.url));
const keys=new Set(['ce-locale','ce-strip-options','ce-model-rates-v1']);
export async function preferences(path=join(localDirectory,'preferences.json')) {
  let values={},pending=Promise.resolve();
  try{const saved=JSON.parse(await readFile(path,'utf8'));
    for(const [key,value] of Object.entries(saved))if(keys.has(key)&&typeof value==='string')values[key]=value;
  }catch(error){if(error.code!=='ENOENT')console.warn('Could not read CodexEnhancer preferences');}
  return {
    values,
    set(key,value){
      if(!keys.has(key)||typeof value!=='string'||value.length>65536)throw new Error('Unsupported preference');
      values[key]=value;
      pending=pending.catch(()=>{}).then(async()=>{
        await mkdir(dirname(path),{recursive:true,mode:0o700});
        const tmp=path+'.'+process.pid+'.tmp';
        await writeFile(tmp,JSON.stringify(values),{mode:0o600});await rename(tmp,path);
      });
      return pending;
    }
  };
}
