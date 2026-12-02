import test from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../sidecars/panel/store.mjs';
import {initial} from '../sidecars/panel/parser.mjs';

test('session detail uses rollout cwd first and fills missing cwd from thread metadata',()=>{
  const root=join(tmpdir(),'project'),worktree=join(tmpdir(),'worktree');
  const store=new Store(tmpdir());
  store.db.threads=['db-only','incomplete','logged'].map(id=>({id,cwd:root}));
  store.files.set('incomplete',{state:initial('incomplete')});
  store.files.set('logged',{state:{...initial('logged'),cwd:worktree}});
  assert.equal(store.detail('db-only').cwd,root);
  assert.equal(store.detail('incomplete').cwd,root);
  assert.equal(store.detail('logged').cwd,worktree);
  assert.equal(store.detail('db-only').dataSource,'metadata-only');
});
