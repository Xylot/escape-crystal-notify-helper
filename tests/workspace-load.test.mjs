import test from 'node:test';
import assert from 'node:assert/strict';
import {readWorkspace,validSnapshot,fetchLibrary} from '../src/core/workspace-load.mjs';
import {EMPTY_SNAPSHOT} from '../src/core/snapshot.mjs';

test('a saved workspace keeps draft regions, imports and the library for offline use',()=>{
  const draft={id:'BOSS_TEST',name:'Test',regions:[12682]};
  const data={version:2,drafts:{BOSS_TEST:draft},imports:[draft],snapshot:EMPTY_SNAPSHOT};
  assert.deepEqual(readWorkspace(JSON.stringify(data)),data);
});

test('unreadable or incompatible saves are not normalized into an empty workspace',()=>{
  for(const raw of ['broken','null','{"version":3}','{"version":2,"drafts":[]}',
    '{"version":2,"drafts":{"x":null}}','{"version":2,"imports":[null]}','{"version":2,"snapshot":{}}']){
    assert.throws(()=>readWorkspace(raw));
  }
});

test('a published library must provide usable lists, even when empty',async()=>{
  assert.equal(validSnapshot(EMPTY_SNAPSHOT),true);
  for(const data of [null,{}, {...EMPTY_SNAPSHOT,locations:[null]}, {...EMPTY_SNAPSHOT,candidates:'unavailable'}]){
    assert.equal(validSnapshot(data),false);
  }
  const signal=new AbortController().signal;
  await assert.rejects(fetchLibrary('data:application/json,{}',signal),/Invalid library/);
  const result=await fetchLibrary('data:application/json,'+encodeURIComponent(JSON.stringify(EMPTY_SNAPSHOT)),signal);
  assert.deepEqual(result,EMPTY_SNAPSHOT);
});
