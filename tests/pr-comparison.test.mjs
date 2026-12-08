import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshotAreas} from '../src/core/snapshot.mjs';
import {buildChange} from '../src/core/plugin/proposal.mjs';
import {readRaw} from '../src/core/plugin/read.mjs';
import {proposalStates,stateDifferences} from '../src/core/pr-states.mjs';
import {evidencePlan,panelSize} from '../src/core/pr-evidence.mjs';
import {prepare,submit,publicRecord} from '../worker/pr-service.mjs';
import {snapshot,FakeGitHub,MemoryStore,env,png,change,input} from './pr-fixtures.mjs';

const areas=snapshotAreas(snapshot);
const area=id=>structuredClone(areas.find(a=>a.id===id));
const KBD_CONTEXT={arena:{x:2271,y:4698,plane:0},entrance:{x:3016,y:3849,plane:0}};
/** A proposal input that edits one plugin area. */
function edit(id,patch,context=KBD_CONTEXT){
  const base=area(id),next=patch(structuredClone(base));
  return {...input,changes:[buildChange(next,base)],contexts:{[id]:context},sources:{[id]:[`https://oldschool.runescape.wiki/w/${id}`]}};
}
const section=(body,state)=>body.split(`<summary>${state}</summary>`)[1].split('</details>')[0];
const payload=p=>({title:p.title,introduction:p.introduction,images:p.evidence.panels.map(panel=>({id:panel.id,png:png(panelSize(panel).width,panelSize(panel).height)}))});

test('a details-only edit carries only those fields, yet both states keep the whole coverage, screenshots and model images',async()=>{
  const data=edit('BOSS_KING_BLACK_DRAGON',a=>({...a,name:'Updated dragon',deathType:'GROUP_HARDCORE_ONLY'}));
  const id='BOSS_KING_BLACK_DRAGON',gh=new FakeGitHub(),store=new MemoryStore();
  assert.deepEqual(Object.keys(data.changes[0].fields).sort(),['deathType','name']);
  data.presentation={[id]:{scope:'boss',beforeImages:['100'],images:['200']}};
  const p=await prepare(data,'1',gh,store,env);
  for(const phase of ['before','after']){
    const state=p.states[id][phase];
    assert.deepEqual(state.regions,[9033,12448]);assert.deepEqual(state.entrance.warnChunks,[785665,785666]);
    const panels=p.evidence.panels.filter(p=>p.state===phase);
    assert.deepEqual(panels.find(p=>p.kind==='notification').chunks,[785665,785666]);
    assert.deepEqual(panels.find(p=>p.kind==='entrance').chunks,[785665]);
    const body=section(p.body,phase==='before'?'Before':'After');
    assert.match(body,/Entrance warns only in chunks: 785665, 785666/);
    assert.ok(body.includes(`${phase==='before'?'100':'200'}_orient0.png`));
    assert.ok(!body.includes(`${phase==='before'?'200':'100'}_orient0.png`));
  }
  assert.match(section(p.body,'Before'),/Dangerous for: Every hardcore account/);
  assert.match(section(p.body,'After'),/Dangerous for: Group hardcore only/);
  assert.match(p.patch,/boss\("Updated dragon"\)\.icon\(ItemID\.KBDPET\)\.crystalLimit\(2\)\.groupHardcoreOnly\(\)/);
  // The stored record is frozen: later edits to the request don't reach it.
  data.presentation[id].beforeImages.push('300');
  const record=await store.get(p.id,'1');assert.deepEqual(record.presentation[id].beforeImages,['100']);
  await assert.rejects(submit(p.id,{...payload(p),images:payload(p).images.slice(1)},'1','contributor',gh,store),/every screenshot/);
  await submit(p.id,payload(p),'1','contributor',gh,store);
  assert.equal(gh.prs.length,1);assert.doesNotMatch(gh.prs[0].body,/evidence:\/\//);
  for(const panel of p.evidence.panels)assert.ok(gh.prs[0].body.includes(`/${panel.id}.png`));
  const manifest=gh.calls.find(c=>c[0]==='blob'&&c[2].startsWith('{'));
  assert.deepEqual(JSON.parse(manifest[2]).states,p.states);
  const legacy={...record};delete legacy.states;
  assert.doesNotMatch(publicRecord(legacy).body,/<summary>Before/);
});

test('entrance edits show independent before and after values and screenshots',async()=>{
  const data=edit('BOSS_KING_BLACK_DRAGON',a=>({...a,entrance:{...a.entrance,warnChunks:[785665],prioritized:false,direction:'NORTHWARD'}}));
  const p=await prepare(data,'1',new FakeGitHub(),new MemoryStore(),env),pair=p.states.BOSS_KING_BLACK_DRAGON;
  const diff=stateDifferences(pair.before,pair.after);
  assert.deepEqual(diff.added.sort(),['Entrance warns only in chunks: 785665','Inside direction: northward','Keep “Enter” first: No'].sort());
  assert.ok(diff.removed.includes('Entrance warns only in chunks: 785665, 785666'));
  const chunks=phase=>p.evidence.panels.filter(p=>p.state===phase&&p.kind==='notification').flatMap(p=>p.chunks);
  assert.ok(chunks('before').includes(785666));assert.ok(!chunks('after').includes(785666));
});

test('a new area in a mixed batch has no before state and one set of screenshots',async()=>{
  const data=edit('BOSS_KING_BLACK_DRAGON',a=>({...a,name:'Edited'}));
  const p=await prepare({...data,changes:[...data.changes,change],contexts:{...data.contexts,...input.contexts},sources:{...data.sources,...input.sources}},'1',new FakeGitHub(),new MemoryStore(),env);
  assert.equal((p.body.match(/<summary>Before<\/summary>/g)||[]).length,1);
  assert.equal(p.states[change.id].before,null);
  assert.equal(p.evidence.panels.filter(p=>p.bossId===change.id).length,1);
});

test('dungeon comparisons describe coverage only and show a restriction being removed',async()=>{
  const dungeon=areas.find(a=>a.type==='DUNGEON'&&!a.warnChunks&&a.regions.length===1);
  const data=edit(dungeon.id,a=>({...a,name:`${a.name} renamed`}),{arena:{x:3200,y:3200,plane:0}});
  const p=await prepare(data,'1',new FakeGitHub(),new MemoryStore(),env);
  assert.doesNotMatch(p.body,/Side panel icon|Entrance model/);
  assert.ok(p.evidence.panels.every(p=>p.kind==='arena'));
  const before={...p.states[dungeon.id].before,warnChunks:[1,2]},after={...before,warnChunks:null};
  assert.deepEqual(stateDifferences(before,after),{added:['Warns only in chunks: Whole regions'],removed:['Warns only in chunks: 1, 2']});
});

test('rules the helper keeps are shown in both states, and names are escaped as text',async()=>{
  const kept=areas.find(a=>a.rules.length&&a.entrance);
  const data=edit(kept.id,a=>({...a,name:'Name <details> & example'}));
  const p=await prepare(data,'1',new FakeGitHub(),new MemoryStore(),env);
  for(const phase of ['Before','After'])assert.match(section(p.body,phase),/Kept as written/);
  assert.doesNotMatch(p.body,/Name <details>/);
});

test('both states count toward the screenshot limit',()=>{
  const regions=Array.from({length:17},(_,i)=>(i*3<<8)|10);
  const base=readRaw(`BOSS_WIDE(boss("Wide").regions(${regions.join(', ')}))`),c={...buildChange({...base,name:'Renamed'},base),baseRaw:base.raw};
  const states={[c.id]:{before:{...base,rules:[],preserved:[]},after:{...base,name:'Renamed',rules:[],preserved:[]}}};
  assert.throws(()=>evidencePlan([c],states,{[c.id]:{arena:{x:1,y:650,plane:0}}},{[c.id]:input.sources[change.id]}),/32 screenshots/);
  assert.equal(typeof proposalStates,'function');
});
