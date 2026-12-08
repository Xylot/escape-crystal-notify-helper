import test from 'node:test';
import assert from 'node:assert/strict';
import {extractLocationCatalog,fetchLocationCatalog,distinctLocations} from '../src/core/locations.mjs';
import {buildLibrary,inDefaultView} from '../src/core/library.mjs';
import {applyProposal,buildChange,buildProposal} from '../src/core/plugin/proposal.mjs';
import {readRaw,readTable} from '../src/core/plugin/read.mjs';
import {AREAS_PATH} from '../src/core/plugin/layout.mjs';
import {snapshot} from './pr-fixtures.mjs';
import {validateChange} from '../src/core/plugin/validate.mjs';
import {areaId,coverageOnly,usesLocationMap} from '../src/core/plugin/types.mjs';
import {encounterScope} from '../src/core/pr-presentation.mjs';
import {guidedSteps} from '../src/core/questions.mjs';

const members=[{ns:0,title:'Falador'},{ns:14,title:'Category:Banks'},{ns:0,title:'Al Kharid'},{ns:0,title:'Falador'},{ns:0,title:"Giants' Den"}];

test('location catalog keeps unique articles as AREA rows in the Areas collection',()=>{
  const catalog=extractLocationCatalog(members,'2026-12-08T00:00:00Z');
  assert.deepEqual(catalog.locations.map(l=>l.name),['Al Kharid','Falador',"Giants' Den"]);
  const falador=catalog.locations[1];
  assert.equal(falador.id,'AREA_FALADOR');assert.equal(falador.type,'AREA');assert.deepEqual(falador.categories,['Areas']);
  assert.equal(catalog.locations[2].id,'AREA_GIANTS_DEN');
  assert.match(catalog.source,/Category%3ALocations$/);
  assert.throws(()=>extractLocationCatalog([{ns:14,title:'Category:Banks'}]),/No location pages/);
});

test('location catalog follows the API continuation for pages only',async()=>{
  const requests=[];
  const pages=[{query:{categorymembers:[{ns:0,title:'Falador'}]},continue:{cmcontinue:'page|next'}},{query:{categorymembers:[{ns:0,title:'Varrock'}]}}];
  const catalog=await fetchLocationCatalog(async params=>{requests.push(params);return pages[requests.length-1];});
  assert.deepEqual(catalog.locations.map(l=>l.name),['Falador','Varrock']);
  assert.equal(requests[0].cmtitle,'Category:Locations');assert.equal(requests[0].cmnamespace,'0');assert.equal(requests[0].cmtype,'page');
  assert.equal(requests[1].cmcontinue,'page|next');
});

test('locations already listed as a dungeon, boss or other plugin area keep only that row',()=>{
  const {locations}=extractLocationCatalog(members);
  const dungeon={id:'DUNGEON_GIANTS_DEN',type:'DUNGEON',name:"Giants' Den",wikiTitle:"Giants' Den"};
  assert.deepEqual(distinctLocations(locations,[dungeon],[]).map(l=>l.name),['Al Kharid','Falador']);
  const area={id:'MG_FALADOR',type:'MINIGAME',name:'Falador'};
  assert.deepEqual(distinctLocations(locations,[],[area]).map(l=>l.name),['Al Kharid',"Giants' Den"]);
  // An AREA entry of the same name is the row's own entry, so the row stays.
  assert.equal(distinctLocations(locations,[],[{...area,id:'AREA_FALADOR',type:'AREA'}]).length,3);
});

test('an AREA plugin entry is the entry of its location row, and areas are coverage only',()=>{
  const {locations}=extractLocationCatalog(members);
  const entry=readRaw('AREA_FALADOR(area("Falador").regions(11828))');
  assert.equal(entry.type,'AREA');
  const rows=buildLibrary(locations,[],[entry],{});
  const falador=rows.find(r=>r.id==='AREA_FALADOR');
  assert.equal(falador.entry?.id,'AREA_FALADOR');assert.deepEqual(falador.categories,['Areas']);
  assert.equal(rows.filter(r=>r.name==='Falador').length,1);
  // Unsupported areas live in their collection, like dungeons.
  assert.equal(inDefaultView(rows.find(r=>r.name==='Al Kharid')),false);
  assert.equal(coverageOnly(entry),true);assert.equal(usesLocationMap(entry),true);
  assert.deepEqual(guidedSteps({type:'AREA'}),['coverage','review']);
  assert.equal(encounterScope(entry),'area');
});

test('new areas write the area factory and reject entrances and other prefixes',()=>{
  const change=buildChange(readRaw('AREA_TEST_TOWN(area("Test town").regions(12850))'),null);
  validateChange(change);
  // Added after the last minigame; every other entry stays as written.
  const source=snapshot.sources[AREAS_PATH],after=applyProposal(source,buildProposal({baseCommit:'a'.repeat(40),changes:[change]})).files[AREAS_PATH];
  const added=readTable(after).areas.find(e=>e.id===change.id);
  assert.equal(added.type,'AREA');assert.equal(added.entrance,null);assert.equal(added.raw,'AREA_TEST_TOWN(area("Test town").regions(12850))');
  for(const e of readTable(source).areas)assert.equal(readTable(after).areas.find(a=>a.id===e.id).raw,e.raw);
  assert.equal(areaId('Test town','AREA'),'AREA_TEST_TOWN');
  assert.throws(()=>validateChange({...change,id:'BOSS_TEST_TOWN'}),/must start with AREA_/);
  assert.throws(()=>validateChange(buildChange({...readRaw('AREA_TEST_TOWN(area("Test town").regions(12850))'),entrance:readRaw('X(boss("x"), object(1))').entrance},null)),/areas don’t have entrances/);
});
