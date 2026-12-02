"""Read-only, schema-tolerant metadata bridge. Never creates or migrates Codex DB."""
import sqlite3,json,sys,pathlib

def read(path):
    uri=pathlib.Path(path).resolve().as_uri()+'?mode=ro'
    with sqlite3.connect(uri,uri=True,timeout=2) as db:
        db.execute('PRAGMA query_only=ON')
        tables={r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        result={}
        for table,allowed in {'threads':['id','title','model','rollout_path','archived','updated_at','cwd','tokens_used'], 'session_model_ids':['session_id','kind','external_key','ordinal'], 'thread_attachments':['id','thread_id','attachment_type','identity_key']}.items():
            cols=[r[1] for r in db.execute('PRAGMA table_info('+table+')')] if table in tables else []
            selected=[x for x in allowed if x in cols]
            result[table]=[dict(zip(selected,r)) for r in db.execute('SELECT '+','.join(selected)+' FROM '+table)] if selected else []
        return result
if __name__=='__main__':
    try:print(json.dumps(read(sys.argv[1])))
    except (sqlite3.Error,OSError) as e:print(json.dumps({'error':str(e),'threads':[],'session_model_ids':[],'thread_attachments':[]}))
