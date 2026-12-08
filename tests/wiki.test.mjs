import test from 'node:test';
import assert from 'node:assert/strict';
import Parser from 'wikiparser-node';
import { extractWiki } from '../src/core/wiki.mjs';
test('WikiParser handles nested, multiline and standalone maps',()=>{
 const result=extractWiki(Parser,{title:'Shellbane Gryphon Cave',revision:42,text:`{{Infobox Location
 |name=Shellbane Gryphon Cave
 |map={{Map|x=3179|y=8876|mapID=-1|zoom=3}}
 }}
 {{Map|x=3176|y=2477|caption=The entrance to the cave.}}
 [[Shellbane gryphon|Boss]]`});
 assert.equal(result.maps.length,2);assert.equal(result.maps[0].region,12682);assert.equal(result.maps[0].mapId,'-1');assert.equal(result.maps[0].plane,null);assert.equal(result.maps[1].role,'entrance');
});
test('comments, nested caption markup and positional coordinate pairs',()=>{
 const result=extractWiki(Parser,{title:'Test',revision:1,text:'<!-- {{Map|x=1|y=2}} --> {{Map|3179,8876|3176,2477|caption=[[Cave|An entrance]]}}'});
 assert.equal(result.maps.length,2);assert.equal(result.maps[0].role,'entrance');
});
test('duplicate parameters and expression coordinates remain unresolved',()=>{
 const result=extractWiki(Parser,{title:'Test',revision:1,text:'{{Map|x=1|x=2|y=3}} {{Map|x={{#expr:1+2}}|y=4}}'});
 assert.equal(result.maps.length,0);assert.equal(result.warnings.length,2);
});
test('an image infobox map offers its music tracks, a Map infobox map does not',()=>{
 const image=extractWiki(Parser,{title:'Ruins of Tapoyauik',revision:1,text:`{{Infobox Location
 |name = Ruins of Tapoyauik
 |music = [[Lost to Time]]
 |map = [[File:Ruins of Tapoyauik map.png|300px]]
 }}`});
 assert.deepEqual(image.musicTracks,['Lost to Time']);
 const map=extractWiki(Parser,{title:'Cave',revision:1,text:`{{Infobox Location
 |music = [[Some Track]]
 |map = {{Map|x=3179|y=8876}}
 }}`});
 assert.deepEqual(map.musicTracks,[]);
});
test('music track unlock polygons become outlines with their floors',()=>{
 const result=extractWiki(Parser,{title:'Lost to Time',revision:1,text:`{{Infobox Music
 |map = {{Map|1568,9600|1568,9664|1728,9664|1728,9600|mapID=-1|group=1|mtype=polygon|bucket=yes|plane=0|height=200}}<!--
 -->{{Map|1408,9601|1408,9664|1472,9664|1472,9601|mapID=-1|group=1|mtype=polygon|bucket=yes|zoom=2|plane=1}}
 }}`});
 assert.equal(result.maps.length,2);assert.ok(result.maps.every(m=>m.outline));assert.deepEqual(result.maps.map(m=>m.plane),[0,1]);
});
