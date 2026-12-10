import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {snapshotAreas} from '../src/core/snapshot.mjs';
import {AREAS_PATH} from '../src/core/plugin/layout.mjs';
import {emptyEntrance} from '../src/core/plugin/read.mjs';
import {draftFromArea,newDraft,mergeDraft,unchanged,changedSections,draftLayout,withLayout,exportProblem,stripUi,UI_KEYS} from '../src/core/drafts.mjs';
import {approachChange,toggleApproachRegion} from '../src/core/entrance-area.mjs';
import {brushChunk} from '../src/core/coverage-brush.mjs';
import {guidedSteps,crystalLimitState,questConstant,questName,validCrystalLimit,validIcon,stepDone,directionText} from '../src/core/questions.mjs';
import {buildLibrary,inDefaultView,matchesQuery,isSupported} from '../src/core/library.mjs';
import {SUPPORT_GROUPS,AREA_WIKI_TITLES} from '../src/core/catalog.mjs';
import {DUNGEON_ALIASES} from '../src/core/dungeons.mjs';
import {migrateDraft,migrateWorkspace} from '../src/core/migrations/drafts-v1.mjs';
import {chunkId,regionOrigin} from '../src/core/coordinates.mjs';

const snapshot=JSON.parse(readFileSync(new URL('../public/data/snapshot.json',import.meta.url)));
const areas=snapshotAreas(snapshot);
const area=id=>areas.find(a=>a.id===id);
/** The first chunk of a region, offset by whole chunks. */
const chunkIn=(region,dx=0,dy=0)=>{const p=regionOrigin(region);return chunkId(p.x+dx*8,p.y+dy*8);};

// ---- Drafts ----

test('an untouched draft of a plugin area is unchanged; an edit marks only its section',()=>{
  const draft=draftFromArea(area('BOSS_OBOR'));
  assert.equal(unchanged(draft),true);
  const edited=mergeDraft(draft,{crystalLimit:6});
  assert.equal(unchanged(edited),false);
  assert.deepEqual(changedSections(edited),['details']);
  assert.deepEqual(changedSections(newDraft({id:'BOSS_X',type:'BOSS',name:'X'})),['details','coverage','entrance']);
});

test('removing a region drops the chunk and floor rules that belonged to it',()=>{
  const a=4000,b=4001,draft={...newDraft({id:'BOSS_X',type:'BOSS',name:'X',regions:[a,b]}),warnChunks:[chunkIn(a),chunkIn(b)],excludeChunks:[chunkIn(b,1)],planeByRegion:{[b]:1}};
  const next=mergeDraft(draft,{regions:[a]});
  assert.deepEqual(next.warnChunks,[chunkIn(a)]);assert.deepEqual(next.excludeChunks,[]);assert.deepEqual(next.planeByRegion,{});
});

test('UI-only answers never reach a saved change',()=>{
  const draft={...newDraft({id:'BOSS_X',type:'BOSS',name:'X'}),setupProgress:2,layoutChoice:'lobby',needsReview:true};
  const clean=stripUi(draft);
  for(const key of UI_KEYS)assert.ok(!(key in clean),key);
});

// ---- Entrance layout ----

test('the chosen layout holds while the way in has no regions yet; regions then decide it',()=>{
  const draft={...newDraft({id:'BOSS_X',type:'BOSS',name:'X',regions:[4000]}),entrance:emptyEntrance()};
  assert.equal(draftLayout(draft),'inside');
  assert.equal(draftLayout({...draft,layoutChoice:'dangerous'}),'dangerous');
  assert.equal(draftLayout({...draft,layoutChoice:'inside',entrance:{...draft.entrance,regions:[4001]}}),'dangerous');
  assert.equal(draftLayout({...draft,entrance:{...draft.entrance,regions:[4001],onlyEntranceWarns:true}}),'lobby');
  assert.deepEqual(withLayout({...draft.entrance,regions:[4001],warnChunks:[1]},'inside').regions,[]);
});

test('a way in never takes the area’s own regions, and a lobby warns only at the entrance',()=>{
  const draft={...newDraft({id:'BOSS_X',type:'BOSS',name:'X',regions:[4000]}),entrance:emptyEntrance(),layoutChoice:'dangerous'};
  const dangerous=approachChange(draft,{regions:[4000,4001],chunks:[chunkIn(4001)]}).entrance;
  assert.deepEqual(dangerous.regions,[4001]);assert.deepEqual(dangerous.warnChunks,[chunkIn(4001)]);assert.equal(dangerous.onlyEntranceWarns,false);
  const lobby=approachChange({...draft,layoutChoice:'lobby'},{regions:[4001],chunks:[chunkIn(4001)]}).entrance;
  assert.equal(lobby.onlyEntranceWarns,true);assert.equal(lobby.warnChunks,null);
  // Only the area's regions: the entrance is inside, found by its chunks.
  const inside=approachChange(draft,{regions:[4000],chunks:[chunkIn(4000)]}).entrance;
  assert.deepEqual(inside.regions,[]);assert.deepEqual(inside.foundInChunks,[chunkIn(4000)]);
  const toggled=toggleApproachRegion({...draft,entrance:{...emptyEntrance(),regions:[4001,4002],warnChunks:[chunkIn(4002)]}},4002).entrance;
  assert.deepEqual(toggled.regions,[4001]);assert.equal(toggled.warnChunks,null);
});

// ---- Coverage brush ----

test('the warn brush restricts warnings to chosen chunks and adds their region',()=>{
  const draft=newDraft({id:'DUNGEON_X',type:'DUNGEON',name:'X',regions:[4000]});
  const change=brushChunk(draft,'warn',chunkIn(4001));
  assert.deepEqual(change.regions,[4000,4001]);assert.deepEqual(change.warnChunks,[chunkIn(4001)]);
  const off=brushChunk({...draft,...change},'warn',chunkIn(4001));
  assert.equal(off.warnChunks,null);
});

test('the exclude brush moves a chunk out of the warning set, but never empties a restriction',()=>{
  const draft={...newDraft({id:'DUNGEON_X',type:'DUNGEON',name:'X',regions:[4000]}),warnChunks:[chunkIn(4000),chunkIn(4000,1)]};
  const moved=brushChunk(draft,'exclude',chunkIn(4000));
  assert.deepEqual(moved.excludeChunks,[chunkIn(4000)]);assert.deepEqual(moved.warnChunks,[chunkIn(4000,1)]);
  assert.match(brushChunk({...draft,...moved},'exclude',chunkIn(4000,1)),/only chunk that warns/);
  assert.match(brushChunk(draft,'exclude',chunkIn(4005)),/Add region 4005/);
  const whole=newDraft({id:'DUNGEON_Y',type:'DUNGEON',name:'Y',regions:[4000]});
  assert.deepEqual(brushChunk(whole,'exclude',chunkIn(4000)),{excludeChunks:[chunkIn(4000)],warnChunks:null});
});

// ---- Questions ----

test('only bosses and raids are asked about details and an entrance',()=>{
  assert.deepEqual(guidedSteps({type:'BOSS'}),['details','coverage','entrance','review']);
  assert.deepEqual(guidedSteps({type:'RAID'}),['details','coverage','entrance','review']);
  assert.deepEqual(guidedSteps({type:'DUNGEON'}),['coverage','review']);
  assert.deepEqual(guidedSteps({type:'MINIGAME'}),['coverage','review']);
});

test('the crystal limit applies only with an entrance the crystal can teleport out of',()=>{
  const boss=newDraft({id:'BOSS_X',type:'BOSS',name:'X'});
  assert.equal(crystalLimitState(boss).applies,false);
  assert.equal(crystalLimitState({...boss,entrance:emptyEntrance()}).applies,true);
  assert.match(crystalLimitState({...boss,entrance:emptyEntrance(),teleportDisabled:true}).reason,/Teleport Disabled/);
  assert.equal(crystalLimitState({...boss,type:'DUNGEON'}).shown,false);
  assert.ok(validCrystalLimit(null)&&validCrystalLimit(2)&&validCrystalLimit(300));
  assert.ok(!validCrystalLimit(1)&&!validCrystalLimit(301)&&!validCrystalLimit(2.5));
});

test('typed quest names and icons become valid Java',()=>{
  assert.equal(questConstant('Desert Treasure II'),'Quest.DESERT_TREASURE_II');
  assert.equal(questConstant("Monkey Madness I"),'Quest.MONKEY_MADNESS_I');
  assert.equal(questConstant("Hazeel's Cult"),'Quest.HAZEELS_CULT');
  assert.equal(questConstant('Quest.DRAGON_SLAYER_II'),'Quest.DRAGON_SLAYER_II');
  assert.equal(questConstant('  '),null);assert.equal(questConstant('2'),null);
  assert.equal(questName('Quest.DRAGON_SLAYER_II'),'Dragon slayer ii');
  assert.ok(validIcon('ItemID.VORKATHPET')&&validIcon('4151')&&validIcon(null));
  assert.ok(!validIcon('ItemID.X); evil(')&&!validIcon('0'));
  assert.match(directionText('EASTWARD_INCLUSIVE'),/east counts as inside, including/);
});

test('a guided step is done only when its answers are complete',()=>{
  const draft={...newDraft({id:'BOSS_X',type:'BOSS',name:'X'}),setupProgress:3};
  assert.equal(stepDone('details',draft),true);
  assert.equal(stepDone('coverage',draft),false);
  assert.equal(stepDone('entrance',{...draft,entrance:{...emptyEntrance(),ids:['1']}}),true);
  assert.equal(stepDone('entrance',{...draft,entrance:{...emptyEntrance(),ids:['1'],regions:[]},layoutChoice:'dangerous'}),true);
});

// ---- Library ----

const library=buildLibrary([...snapshot.candidates,...snapshot.dungeons],[],areas,{});

test('every plugin area reaches the library, matched by enum constant before name',()=>{
  const listed=new Set(library.flatMap(row=>row.supportedBy.map(s=>s.id)));
  assert.deepEqual(areas.filter(a=>!listed.has(a.id)).map(a=>a.id),[]);
  const guild=library.find(row=>row.id==='DUNGEON_WARRIORS_GUILD');
  assert.equal(guild.entry?.id,'DUNGEON_WARRIORS_GUILD');
});

test('support tables only name areas that exist in the plugin',()=>{
  const ids=new Set(areas.map(a=>a.id));
  for(const id of [...Object.keys(SUPPORT_GROUPS),...Object.keys(AREA_WIKI_TITLES),...Object.keys(DUNGEON_ALIASES)])assert.ok(ids.has(id),`${id} is not in the plugin`);
});

test('the default view keeps supported quest bosses, and search reaches everything',()=>{
  const vorkath=library.find(row=>row.id==='BOSS_VORKATH');
  assert.ok(vorkath.categories.includes('Quest bosses'));
  assert.ok(isSupported(vorkath)&&inDefaultView(vorkath));
  const oneOff={name:'Quest only',wikiTitle:'Quest only',categories:['Quest bosses'],type:'BOSS',entry:null,supportedBy:[]};
  assert.equal(inDefaultView(oneOff),false);
  assert.equal(inDefaultView({...oneOff,categories:['Quest bosses','Slayer bosses']}),true);
  assert.equal(inDefaultView({...oneOff,type:'DUNGEON',categories:['Dungeons']}),false);
  assert.ok(matchesQuery(vorkath,' vork ')&&matchesQuery(vorkath,'')&&!matchesQuery(vorkath,'zulrah'));
});

// ---- Export ----

test('a new area whose enum constant is already taken can’t be exported',()=>{
  // A new area's constant comes from its name, so naming it after an existing one takes that one's constant.
  const draft={...newDraft({id:'BOSS_SOME_WIKI_ROW',type:'BOSS',name:'Obor',regions:[4000]})};
  assert.match(exportProblem(snapshot,[draft]),/BOSS_OBOR was added to the plugin/);
  assert.equal(exportProblem({...snapshot,sources:{}},[draft]),'Sync the plugin before exporting.');
  assert.ok(snapshot.sources[AREAS_PATH]);
});

// ---- Migration ----

test('v1 drafts become v5 drafts; existing entries are flagged for review',()=>{
  const old={id:'BOSS_OBOR',name:'Obor',regionType:'BOSSES',deathType:'UNSAFE_HCGIM',regions:[12441],recommendedSeconds:6,metadataBase:{recommendedSeconds:4}};
  const draft=migrateDraft(old,areas);
  assert.equal(draft.deathType,'GROUP_HARDCORE_ONLY');assert.equal(draft.crystalLimit,6);assert.equal(draft.needsReview,true);
  assert.equal(draft.baseRaw,area('BOSS_OBOR').raw);
  const fresh=migrateDraft({id:'BOSS_NEW_THING',name:'New thing',regionType:'BOSSES',regions:[4000],deathType:'SAFE'},areas);
  assert.equal(fresh.baseRaw,null);assert.equal(fresh.deathType,'SAFE');assert.equal(fresh.needsReview,undefined);
});

test('a migrated way in that shared the arena’s region becomes an entrance inside the area',()=>{
  const old={id:'BOSS_NEW_THING',name:'New thing',regionType:'BOSSES',regions:[4000],entranceRegion:4000,entranceNotifyChunks:[chunkIn(4000)],entranceDangerous:true,entrance:{ids:['1'],objectType:'GAME_OBJECT',chunks:[chunkIn(4000)]}};
  const draft=migrateDraft(old,areas);
  assert.deepEqual(draft.entrance.regions,[]);assert.equal(draft.entrance.warnChunks,null);
  assert.equal(draftLayout(draft),'inside');assert.equal(draft.needsReview,true);
});

test('a separately saved entrance draft folds into its area, or is dropped with a note',()=>{
  const {drafts,notes}=migrateWorkspace({drafts:{
    a:{id:'BOSS_OBOR_ENTRANCE',name:'Obor entrance',regions:[12698],chunks:[],deathType:'UNSAFE'},
    b:{id:'BOSS_GONE_ENTRANCE',name:'Gone entrance',regions:[1],chunks:[],deathType:'UNSAFE'},
  }},areas);
  assert.deepEqual(drafts.BOSS_OBOR.entrance.regions,[12698]);
  assert.equal(drafts.BOSS_GONE,undefined);
  assert.match(notes.join(),/Gone entrance: its area is no longer in the plugin/);
});
