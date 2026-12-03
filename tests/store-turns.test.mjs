import test from 'node:test';
import assert from 'node:assert/strict';
import {appendFile, mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {consume, initial} from '../sidecars/panel/parser.mjs';
import {Store} from '../sidecars/panel/store.mjs';

const event = (type, payload, minute=0) => ({
  type, payload, timestamp: new Date(Date.UTC(2026, 11, 3, 0, minute)).toISOString()
});
const turn = (id, minute) => event('turn_context', {turn_id:id}, minute);
const lines = events => events.map(value=>JSON.stringify(value)+'\n').join('');

test('resumed rollouts contribute unique turns without changing request accounting', async t=>{
  const home=await mkdtemp(join(tmpdir(),'ce-turns-'));
  t.after(()=>rm(home,{recursive:true,force:true}));
  const dir=join(home,'sessions');
  await mkdir(dir);
  const first=join(dir,'first.jsonl'), resumed=join(dir,'resumed.jsonl');
  const meta=event('session_meta',{id:'same-thread'});
  await writeFile(first,lines([meta,turn('first',1),turn('overlap',2),turn(undefined,3),turn('3',4)]));
  await writeFile(resumed,lines([
    meta,turn('overlap',5),turn('latest',6),
    event('token_usage_record',{usage:{input_tokens:30,output_tokens:2,total_tokens:32}},7)
  ]));
  await writeFile(join(dir,'other.jsonl'),lines([event('session_meta',{id:'other-thread'}),turn('foreign',1)]));

  const store=new Store(home);
  await store.scan();
  const detail=store.detail('same-thread');
  assert.equal(detail.turns,5);
  assert.deepEqual(detail.turnHistory.map(item=>item.time),[1,2,3,4,6].map(minute=>turn(null,minute).timestamp));
  assert.equal(detail.requests,1);
  assert.equal(detail.total.total_tokens,32);
  assert.equal(store.snapshot().sessions.find(session=>session.id==='same-thread').turns,5);
  assert.equal(store.detail('other-thread').turns,1);

  await appendFile(first,lines([turn('added-later',8)]));
  await store.scan();
  assert.equal(store.detail('same-thread').turns,6);
  assert.equal(store.detail('same-thread').turnHistory.at(-1).id,'added-later');
});

test('counts turns that have aged out of the displayed histories',()=>{
  const store=new Store(tmpdir());
  const first=initial('thread'), resumed=initial('thread');
  for(let i=0;i<503;i++)consume(first,turn('turn-'+i,i));
  consume(resumed,turn('turn-0',0));
  consume(resumed,turn('turn-502',502));
  consume(resumed,turn('new',503));
  store.files.set('first',{state:first});
  store.files.set('resumed',{state:resumed});

  const session=store.sessions()[0];
  assert.equal(session.turns,504);
  assert.equal(session.turnHistory.length,500);
  assert.equal(session.turnHistory[0].id,'turn-4');
  assert.equal(session.turnHistory.at(-1).id,'new');
});
