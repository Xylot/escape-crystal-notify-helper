import test from 'node:test';
import assert from 'node:assert/strict';
import {gamevalCodeId} from '../src/core/gameval-code.mjs';
import {exportOptions} from '../src/core/export-options.mjs';
import {draftFromArea,newDraft,draftChange,draftProposal,previewEntry,exportProblem} from '../src/core/drafts.mjs';
import {emptyEntrance} from '../src/core/plugin/read.mjs';
import {applyProposal} from '../src/core/plugin/proposal.mjs';
import {AREAS_PATH} from '../src/core/plugin/layout.mjs';
import {snapshotAreas} from '../src/core/snapshot.mjs';
import {prepare} from '../worker/pr-service.mjs';
import {FakeGitHub,MemoryStore,env,snapshot,input} from './pr-fixtures.mjs';

const source=snapshot.sources[AREAS_PATH];

test('numeric IDs become public gameval constants; ObjectID1 constants use the public ObjectID class',()=>{
  assert.equal(gamevalCodeId('32534','OBJECT'),'ObjectID.GB_MOSS_DOOR_IN');
  assert.equal(gamevalCodeId('ObjectID1.GB_MOSS_DOOR_IN','OBJECT'),'ObjectID.GB_MOSS_DOOR_IN');
  assert.equal(gamevalCodeId('ObjectID.GB_MOSS_DOOR_IN','OBJECT'),'ObjectID.GB_MOSS_DOOR_IN');
});

test('object and NPC numeric IDs resolve independently; unknown IDs stay numeric',()=>{
  assert.match(gamevalCodeId('1','OBJECT'),/^ObjectID\./);
  assert.match(gamevalCodeId('1','NPC'),/^NpcID\./);
  assert.equal(gamevalCodeId('999999999','OBJECT'),'999999999');
  assert.equal(gamevalCodeId('999999999','NPC'),'999999999');
});

test('a numeric entrance ID is written as the same constant in the preview, the patch and the PR',async()=>{
  const constant=gamevalCodeId('1','OBJECT');
  const draft={...newDraft({id:'BOSS_GAMEVAL_TEST',type:'BOSS',name:'Gameval test',regions:[4000]}),regions:[4000],
    entrance:{...emptyEntrance(),ids:['1'],regions:[4001]}};
  const options=exportOptions(source),call=`object(${constant})`,has=text=>assert.ok(text.includes(call),text);
  has(previewEntry(draft,options));
  const proposal=JSON.parse(JSON.stringify(draftProposal(snapshot,[draft])));
  assert.deepEqual(proposal.changes[0].fields.entrance.ids,['1'],'the proposal keeps what the contributor entered');
  has(applyProposal(source,proposal,options).files[AREAS_PATH]);
  const store=new MemoryStore();
  const result=await prepare({...input,changes:[draftChange(draft)],contexts:{BOSS_GAMEVAL_TEST:{arena:{x:3200,y:3200,plane:0}}},sources:{BOSS_GAMEVAL_TEST:['https://oldschool.runescape.wiki/w/Gameval']}},'1',new FakeGitHub(),store,env);
  has((await store.get(result.id,'1')).afterFiles[AREAS_PATH]);
  assert.deepEqual(result.states.BOSS_GAMEVAL_TEST.after.entrance.ids,[constant]);
});

test('the shared-entrance rule sees a numeric ID and its constant as the same entrance',()=>{
  const obor=snapshotAreas(snapshot).find(a=>a.id==='BOSS_OBOR');
  const draft={...draftFromArea(obor),entrance:{...obor.entrance,ids:['32534']}};
  assert.equal(exportProblem(snapshot,[draft]),'');
  assert.match(exportProblem(snapshot,[draft],exportOptions(source)),/share the entrance ID/);
});
