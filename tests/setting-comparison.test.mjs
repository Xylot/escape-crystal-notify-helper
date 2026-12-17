import test from 'node:test';
import assert from 'node:assert/strict';
import {comparisonRows} from '../src/core/comparison.mjs';
import {reviewState} from '../src/core/pr-states.mjs';
import {snapshotAreas} from '../src/core/snapshot.mjs';
import {AREAS_PATH} from '../src/core/plugin/layout.mjs';
import {buildChange} from '../src/core/plugin/proposal.mjs';
import {prepare} from '../worker/pr-service.mjs';
import {input,snapshot,env,MemoryStore,FakeGitHub} from './pr-fixtures.mjs';

const area=snapshotAreas(snapshot).find(a=>a.id==='BOSS_KING_BLACK_DRAGON');
const before=reviewState(area);
const differences=pair=>comparisonRows(pair).filter(row=>row.changed);

test('coverage differences identify the exact added and removed IDs',()=>{
  const after={...before,regions:[before.regions[1],13579]};
  const rows=differences({before,after});
  assert.deepEqual(rows.map(row=>row.label),['Regions']);
  assert.deepEqual(rows[0].removed,[String(before.regions[0])]);
  assert.deepEqual(rows[0].added,['13579']);
});

test('removed entrances retain the old settings in the comparison',()=>{
  const after={...before,entrance:null,layout:null};
  const rows=differences({before,after});
  assert.equal(rows.find(row=>row.label==='Entrance layout').to,'None');
  assert.equal(rows.find(row=>row.label==='Entrance IDs').from,before.entrance.ids.join(', '));
  assert.equal(rows.find(row=>row.label==='Detection chunks').to,undefined);
  assert.ok(rows.every(row=>row.section==='entrance'));
});

test('a new encounter only has proposed values and a removal only has originals',()=>{
  const added=comparisonRows({before:null,after:before});
  const removed=comparisonRows({before,after:null});
  assert.ok(added.length>0);
  assert.ok(added.every(row=>row.from===undefined&&row.changed));
  assert.ok(removed.every(row=>row.to===undefined&&row.changed));
  assert.deepEqual(differences({before,after:before}),[]);
});

test('prepared comparison does not attribute unrelated upstream changes to the contributor',async()=>{
  const gh=new FakeGitHub();
  const updated=area.raw.replace(area.name,'Upstream dragon');
  assert.notEqual(area.raw,updated);
  gh.sources={...snapshot.sources,[AREAS_PATH]:snapshot.sources[AREAS_PATH].replace(area.raw,updated)};
  const onlyInInstance=!area.onlyInInstance;
  const change=buildChange({...area,onlyInInstance},area);
  const p=await prepare({...input,changes:[change],contexts:{[area.id]:{arena:{x:2271,y:4698,plane:0},entrance:{x:3016,y:3849,plane:0}}},sources:{[area.id]:['https://oldschool.runescape.wiki/w/King_Black_Dragon']}},'1',gh,new MemoryStore(),env);
  const pair=p.states[area.id];
  assert.equal(pair.before.name,'Upstream dragon');
  assert.equal(pair.after.name,pair.before.name);
  assert.deepEqual(differences(pair).map(row=>row.label),['Only inside an instance']);
  assert.deepEqual(gh.calls,[]);
});
