import test from 'node:test';
import assert from 'node:assert/strict';
import Parser from 'wikiparser-node';
import {readFile} from 'node:fs/promises';
import {extractBossCatalog,reconcileCatalog,supportFor} from '../src/core/catalog.mjs';
import {buildLibrary,createLibraryResolver,encounterExclusion} from '../src/core/library.mjs';
import {readRaw} from '../src/core/plugin/read.mjs';
import {snapshotAreas} from '../src/core/snapshot.mjs';
const areaOf=(raw,extra={})=>({...readRaw(raw),...extra});
const page=text=>({text,title:'Boss',revision:123});

// The daily refresh rewrites this snapshot, so check only what doesn't change
// with the plugin: whether the raid has an entry yet depends on the refresh date.
test('bundled snapshot exposes The Fractured Archive as a raid',async()=>{
  const snapshot=JSON.parse(await readFile(new URL('../public/data/snapshot.json',import.meta.url),'utf8'));
  const raid=buildLibrary(snapshot.candidates,[],snapshotAreas(snapshot),{}).find(b=>b.wikiTitle==='The Fractured Archive');
  assert.ok(raid);
  assert.equal(raid.type,'RAID');
  assert.ok(raid.categories.includes('Raids'));
});

test('cached catalog matching gives the same rows as a fresh build and reuses unchanged rows',()=>{
  const candidates=[{id:'BOSS_TEST',name:'Test',wikiTitle:'Test',maps:[]},{id:'BOSS_NEW',name:'New',wikiTitle:'New',maps:[]}];
  const areas=[areaOf('BOSS_TEST(boss("Test").regions(1), object(1))')];
  const resolve=createLibraryResolver(candidates,[],areas);
  const original=resolve({});
  const newBoss=original.find(b=>b.id==='BOSS_NEW');
  for(const drafts of [{BOSS_NEW:{id:'BOSS_NEW',type:'BOSS',name:'New',regions:[]}},{BOSS_TEST:{id:'BOSS_TEST',type:'BOSS',name:'Test',regions:[1],baseRaw:areas[0].raw}},{}]){
    const actual=resolve(drafts);
    assert.deepEqual(actual,buildLibrary(candidates,[],areas,drafts));
    assert.equal(actual.find(b=>b.id==='BOSS_NEW'),newBoss);
  }
  assert.ok(original.find(b=>b.id==='BOSS_TEST').entry.entrance);
});
test('unneeded encounters stay excluded across catalog refreshes, imports, entries and saved drafts',()=>{
  const names=['Callisto','Chaos Elemental','Chaos Fanatic','Scorpia','Venenatis',"Vet'ion",'Revenant maledictus','Gemstone Crab','Tempoross',"Phosani's Nightmare"];
  const excluded=names.map((name,i)=>({id:`BOSS_TEST_${i}`,type:'BOSS',name,wikiTitle:name,regions:[1]}));
  const keep=['Artio','Spindel','Calvar’ion','The Nightmare','Maggot King'].map(name=>({id:`BOSS_${name.toUpperCase().replace(/[^A-Z]/g,'_')}`,type:'BOSS',name,wikiTitle:name,regions:[]}));
  const drafts=Object.fromEntries(excluded.map(b=>[b.id,{...b,baseRaw:null}]));
  const before=JSON.stringify(drafts);
  for(const rows of [buildLibrary([...excluded,...keep],[],[],{}),buildLibrary(keep,excluded,[],{}),buildLibrary(keep,[],excluded,{}),buildLibrary(keep,[],[],drafts)])assert.deepEqual(new Set(rows.map(b=>b.name)),new Set(keep.map(b=>b.name)));
  assert.equal(JSON.stringify(drafts),before);
  assert.ok(encounterExclusion({name:'PHOSANI’S_NIGHTMARE'}));
  assert.ok(encounterExclusion({name:'A renamed import',wikiTitle:'Revenant_maledictus'}));
  assert.ok(encounterExclusion({id:'BOSS_CHAOS_ELEMENTAL',name:'Old label'}));
});
test('Boss column with colspan, multiple bosses, raid sections and missing locations',()=>{
  const data=extractBossCatalog(Parser,page(`==List of bosses==
===World bosses===
{| class="wikitable"
!colspan=2|Boss
!Location
!Drops
|-
|[[Alpha|Alpha boss]] & [[Beta]]
|[[File:Alpha.png]]
|[[Cave]]
|[[Not a boss]]
|-
|[[Gamma]]
|[[File:Gamma.png]]
|Unknown
|[[Loot]]
|}
===Raids===
====Chambers of Xeric====
{|
!colspan=2|Boss
!Mechanics
|-
|[[Tekton]]
|[[File:Tekton.png]]
|[[Magic]]
|}`));
  assert.deepEqual(data.bosses.map(b=>b.name),['Alpha','Beta','Chambers of Xeric','Gamma','Tekton']);
  assert.deepEqual(data.bosses[0].locationTitles,['Cave']);
  assert.deepEqual(data.bosses[3].locationTitles,[]);
  assert.deepEqual(data.bosses[4].locationTitles,['Chambers of Xeric']);
});

test('new raids are discoverable and authorable without plugin support',()=>{
  const catalog=extractBossCatalog(Parser,page(`===Raids===
====The Fractured Archive====
{|
!Boss
|-
|[[Archive Guardian]]
|}
=====Final encounter=====
{|
!Boss
|-
|[[Final guardian]]
|}
===World bosses===
{|
!Boss
|-
|[[Unrelated boss]]
|}`));
  const library=buildLibrary(catalog.bosses,[],entries,{});
  const raid=library.find(b=>b.name==='The Fractured Archive');
  assert.equal(raid.id,'RAIDS_THE_FRACTURED_ARCHIVE');
  assert.equal(raid.type,'RAID');
  assert.deepEqual(raid.categories,['Raids']);
  assert.deepEqual(raid.supportedBy,[]);
  assert.equal(raid.entry,null);
  for(const name of ['Archive Guardian','Final guardian']){
    assert.equal(catalog.bosses.find(b=>b.name===name).raidTitle,'The Fractured Archive');
    assert.equal(library.find(b=>b.name===name),undefined);
  }
  assert.deepEqual(library.find(b=>b.name==='Unrelated boss').locationTitles,[]);
  const source=areaOf('RAIDS_THE_FRACTURED_ARCHIVE(raid("The Fractured Archive").regions(1234))');
  const supported=buildLibrary(catalog.bosses,[],[...entries,source],{}).filter(b=>b.id===raid.id);
  assert.equal(supported.length,1);
  assert.equal(supported[0].entry.raw,source.raw);
  assert.ok(supported[0].categories.includes('Raids'));
});

test('raid members stay hidden across cached catalogs, imports, source entries and drafts',()=>{
  const raid={id:'RAIDS_FUTURE',type:'RAID',name:'Future raid',wikiTitle:'Future raid',categories:['World bosses','Raids']};
  const member={id:'BOSS_RAID_GUARDIAN',name:'Raid guardian',wikiTitle:'Raid guardian',categories:['Future raid','Quest bosses']};
  const unrelated={id:'BOSS_OUTSIDE',name:'Outside boss',wikiTitle:'Outside boss',categories:['World bosses'],locationTitles:['Future raid']};
  const drafts={[member.id]:{...member,baseRaw:null}};
  const before=JSON.stringify(drafts);
  const library=buildLibrary([raid,member,unrelated],[{...member,categories:[]}],[],drafts);
  assert.deepEqual(library.map(b=>b.name),['Future raid','Outside boss']);
  // A member the plugin covers with its own area stays editable.
  const covered=buildLibrary([raid,member,unrelated],[],[areaOf('BOSS_RAID_GUARDIAN(boss("Raid guardian").regions(1))')],{});
  assert.ok(covered.find(b=>b.name==='Raid guardian').entry);
  assert.deepEqual(library.find(b=>b.id===raid.id).categories,['Raids']);
  assert.equal(JSON.stringify(drafts),before);
});

test('legacy snapshot raid bosses are hidden without needing a wiki refresh',async()=>{
  const snapshot=JSON.parse(await readFile(new URL('../public/data/snapshot.json',import.meta.url),'utf8'));
  const library=buildLibrary(snapshot.candidates,[],snapshotAreas(snapshot),{});
  for(const name of ['Tekton','Akkha','Verzik Vitur'])assert.equal(library.find(b=>b.name===name),undefined);
  for(const name of ['Chambers of Xeric','Theatre of Blood','Tombs of Amascut','The Fractured Archive'])assert.ok(library.find(b=>b.name===name)?.categories.includes('Raids'));
});

test('imported raids and saved raid drafts remain in the Raids collection',()=>{
  const raid={id:'RAIDS_NEW',type:'RAID',name:'New raid',wikiTitle:'New raid',categories:[],regions:[]};
  assert.deepEqual(buildLibrary([], [raid], [], {})[0].categories,['Raids']);
  assert.deepEqual(buildLibrary([], [], [], {[raid.id]:raid})[0].categories,['Raids']);
});
test('quest lists include boss subjects, nested variants, and multiple-boss quests',()=>{
  const data=extractBossCatalog(Parser,page(`==Quest bosses==
*The [[Alpha]] is fought during [[Quest One]].
**Its [[Alpha (ghost)|ghost]] appears in [[Quest Two]].
===Quests with multiple bosses===
*[[Quest Three]] has two bosses: [[Beta]] and [[Gamma]].
*The [[Recipe for Disaster]] quest ends at [[Recipe for Disaster#Final|a subquest]]. Six bosses must be defeated: [[Culinaromancer]] and [[Flambeed]].
==Boss slayer==
{|
!Boss
|-
|[[Barrows brothers]] (not [[Barrows chest|chests]])
|}`));
  assert.deepEqual(data.bosses.map(b=>b.name),['Alpha','Alpha (ghost)','Beta','Culinaromancer','Flambeed','Gamma']);
});
test('duplicates retain all categories and fail closed if page layout is unrecognized',()=>{
  const data=extractBossCatalog(Parser,page('==Quest bosses==\n*[[Alpha]] is a boss.\n*[[Alpha]] appears again.'));
  assert.equal(data.bosses.length,1);assert.throws(()=>extractBossCatalog(Parser,page('[[Alpha]] unrelated prose.')),/No boss/);
});
const entries=[areaOf('BOSS_BARROWS(boss("Barrows").regions(14131))'),areaOf('RAIDS_CHAMBERS_OF_XERIC(raid("Chambers of Xeric").regions(12889))')];
test('grouped boss support and raids use membership, not shared geography',()=>{
  assert.equal(supportFor({name:'Ahrim the Blighted'},entries)[0].id,'BOSS_BARROWS');
  assert.equal(supportFor({name:'Tekton'},entries)[0].id,'RAIDS_CHAMBERS_OF_XERIC');
  assert.equal(supportFor({name:'Unknown boss',locationTitles:['Barrows']},entries).length,0);
});
test('support changes immediately when plugin source changes and missing maps stay listed',()=>{
  const bosses=extractBossCatalog(Parser,page('==Quest bosses==\n*[[Ahrim the Blighted]]\n*[[Unknown boss]]')).bosses;
  assert.equal(reconcileCatalog(bosses,entries).filter(b=>!b.supportedBy.length).length,1);
  assert.equal(reconcileCatalog(bosses,[]).filter(b=>!b.supportedBy.length).length,2);
  const library=buildLibrary(bosses,[],entries,{});assert.ok(library.some(b=>b.name==='Unknown boss'&&!b.maps.length));
  assert.equal(library.find(b=>b.name==='Ahrim the Blighted').entry,null);
});

test('area IDs join apostrophes to their word, and saved work moves to the new ID',async()=>{
  const {areaId}=await import('../src/core/plugin/types.mjs');
  const {migrateAreaIds}=await import('../src/core/migrations/area-ids.mjs');
  assert.equal(areaId("Jormungand's Prison",'DUNGEON'),'DUNGEON_JORMUNGANDS_PRISON');
  assert.equal(areaId('Giants’ Den','DUNGEON'),'DUNGEON_GIANTS_DEN');
  assert.equal(areaId('Kalphite Cave','DUNGEON'),'DUNGEON_KALPHITE_CAVE');
  const old={id:'DUNGEON_JORMUNGAND_S_PRISON',type:'DUNGEON',name:"Jormungand's Prison"};
  const kept={id:'BOSS_CUSTOM_S_ID',type:'BOSS',name:'Renamed boss'};
  const result=migrateAreaIds({drafts:{[old.id]:old,[kept.id]:kept},imports:[old],snapshot:{dungeons:[old],candidates:[kept]}});
  assert.deepEqual(Object.keys(result.drafts).sort(),['BOSS_CUSTOM_S_ID','DUNGEON_JORMUNGANDS_PRISON']);
  assert.equal(result.drafts.DUNGEON_JORMUNGANDS_PRISON.id,'DUNGEON_JORMUNGANDS_PRISON');
  assert.equal(result.imports[0].id,'DUNGEON_JORMUNGANDS_PRISON');
  assert.equal(result.snapshot.dungeons[0].id,'DUNGEON_JORMUNGANDS_PRISON');
  assert.equal(result.snapshot.candidates[0].id,'BOSS_CUSTOM_S_ID');
});
