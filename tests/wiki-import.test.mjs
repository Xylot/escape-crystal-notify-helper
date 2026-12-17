import {test} from 'node:test';
import assert from 'node:assert/strict';
import {findPages, importTitle, samePage, suggestedType} from '../src/core/wiki-import.mjs';

const rows=[
  {name:'Greater demon', type:'BOSS'},
  {name:'Demonic ruins', type:'AREA'},
  {name:'The Demon', wikiTitle:'Demon (quest)', type:'BOSS'},
  {name:'Demon cave', type:'DUNGEON'},
];

test('article links and section names resolve to a clean page title',()=>{
  assert.equal(importTitle(' https://oldschool.runescape.wiki/w/Demon_cave?oldid=3#Location '),'Demon cave');
  assert.equal(importTitle('The_Demon#Map'),'The Demon');
  assert.throws(()=>importTitle('https://example.com/w/Map'),/Wiki article/);
  assert.throws(()=>importTitle('https://oldschool.runescape.wiki/w/'));
  assert.throws(()=>importTitle('Chaos_Fanatic'),/Wilderness/);
});

test('rank exact titles and aliases above prefixes and partial matches',()=>{
  assert.deepEqual(findPages(rows,'demon','DUNGEON'),[rows[2],rows[3],rows[1],rows[0]]);
  assert.deepEqual(findPages(rows,'Demon (quest)','AREA'),[rows[2]]);
  assert.ok(samePage(rows[2],'the DEMON'));
  assert.ok(!samePage(rows[2],'demonic'));
});

test('recognize the type of known pages and respect the selected collection for ambiguous names',()=>{
  assert.equal(suggestedType(rows,'Demon_cave','BOSS'),'DUNGEON');
  assert.equal(suggestedType(rows,'New place','AREA'),'AREA');
  assert.equal(suggestedType([...rows,{name:'Demon cave',type:'RAID'}],'Demon cave','RAID'),'RAID');
});
