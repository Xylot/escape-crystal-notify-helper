import test from 'node:test';
import assert from 'node:assert/strict';
import {draftConflicts,wikiDifferences} from '../src/core/workspace-updates.mjs';
import {mergeSnapshots} from '../src/core/snapshot.mjs';
import {AREAS_PATH} from '../src/core/plugin/layout.mjs';

const catalog={revision:23},dungeons=[{catalogRevision:42}],locations=[{wikiTitle:'Town'},{wikiTitle:'Forest'}];
const snap={catalog,dungeons,locations,wikiMapVersion:'2026-12-05_a'};
const pages=[{title:'List of dungeons',lastrevid:42},{title:'Boss',lastrevid:23}];

test('wiki checks compare both page revisions, location titles and the map version',()=>{
  assert.deepEqual(wikiDifferences(snap,pages,[...locations].reverse(),snap.wikiMapVersion),[]);
  assert.deepEqual(wikiDifferences(snap,pages,[locations[0],{wikiTitle:'Island'}],snap.wikiMapVersion),['locations']);
  assert.deepEqual(wikiDifferences(snap,pages.map(p=>({...p,lastrevid:99})),locations,'2026-12-07_a'),['boss list','dungeon list','map version']);
  assert.throws(()=>wikiDifferences(snap,pages.slice(0,1),locations,snap.wikiMapVersion),/verify/);
});

test('draft warnings include renamed additions and removed or changed plugin entries',()=>{
  const areas=[{id:'BOSS_A',raw:'A\n'},{id:'BOSS_B',raw:'B'}];
  const drafts=[
    {id:'BOSS_A',baseRaw:'A\r\n'},
    {id:'BOSS_B',baseRaw:'Previous'},
    {id:'BOSS_C',baseRaw:'Removed'},
    {id:'BOSS_D',type:'BOSS',name:'A',baseRaw:null},
    {id:'BOSS_E',type:'BOSS',name:'E',baseRaw:null}
  ];
  assert.deepEqual(draftConflicts(drafts,areas),drafts.slice(1,4));
});

test('partial refresh markers and plugin warnings follow their own source across reloads',()=>{
  const published={...snap,version:2,pluginFetchedAt:'2026-12-01',wikiFetchedAt:'2026-12-01',warnings:['old']};
  const saved={...published,baseCommit:'commit',sources:{[AREAS_PATH]:'areas'},warnings:['new'],wikiIncomplete:['locations'],pluginFetchedAt:'2026-12-02',wikiFetchedAt:'2026-12-02'};
  const result=mergeSnapshots(published,saved);
  assert.deepEqual(result.wikiIncomplete,['locations']);
  assert.deepEqual(result.warnings,['new']);
  assert.deepEqual(mergeSnapshots({...published,wikiFetchedAt:'2026-12-03'},saved).wikiIncomplete,[]);
});
