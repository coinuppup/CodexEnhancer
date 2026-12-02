// Table and column identifiers come exclusively from this local allowlist.
const columns={
  threads:['id','title','model','rollout_path','archived','updated_at','cwd','tokens_used'],
  session_model_ids:['session_id','kind','external_key','ordinal'],
  thread_attachments:['id','thread_id','attachment_type','identity_key']
};
export async function readMetadata(file){
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=2000');
    return Object.fromEntries(Object.entries(columns).map(([table,wanted])=>{
      const present=db.prepare('PRAGMA table_info('+table+')').all().map(col=>col.name);
      const selected=wanted.filter(name=>present.includes(name));
      return [table,selected.length?db.prepare('SELECT '+selected.join(',')+' FROM '+table).all():[]];
    }));
  }finally{db.close();}
}
