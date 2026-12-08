import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTransports,entranceDestinations,alreadyOffered} from '../src/core/transports.mjs';

const TSV=`# Origin\tDestination\tmenuOption menuTarget objectID\tSkills\tItems\tQuests\tVarbits\tVarPlayers\tDuration\tDisplay info
# Twilight Temple lift to the Ruins of Tapoyauik\t\t\t\t\t\t\t\t\t
1642 3222 0\t1631 9632 0\tUse Lift Platform 54524\t\t\tThe Heart of Darkness\t\t\t\t
1631 9632 0\t1642 3222 0\tUse Lift Platform 54521\t\t\tThe Heart of Darkness\t\t\t\t
3097 3107 0\t3098 3107 0\tOpen Door 9398\t\t\t\t\t\t1\t
2762 2942 0\t2762 2943 0\t\t\t\t\t\t\t\t
`;

test('parses object transports and skips comments and rows without an object',()=>{
  const rows=parseTransports(TSV);
  assert.equal(rows.length,3);
  assert.deepEqual(rows[0],{origin:{x:1642,y:3222,plane:0},destination:{x:1631,y:9632,plane:0},label:'Use Lift Platform',id:'54524'});
});

test('an entrance object leads to its destination, not back or a step away',()=>{
  const rows=parseTransports(TSV);
  const found=entranceDestinations(rows,{ids:['54524','9398']});
  assert.equal(found.length,1);
  assert.deepEqual([found[0].x,found[0].y,found[0].plane,found[0].region],[1631,9632,0,6550]);
  assert.equal(found[0].transport,true);
});

test('a known entrance place filters rows elsewhere',()=>{
  const rows=parseTransports(TSV);
  assert.equal(entranceDestinations(rows,{ids:['54524'],regions:[12345]}).length,0);
  assert.equal(entranceDestinations(rows,{ids:['54524'],regions:[6450]}).length,1);
  assert.equal(entranceDestinations(rows,{objects:[{id:'54524',x:1641,y:3221}]}).length,1);
});

test('a common ID with no known place is too ambiguous to offer',()=>{
  const rows=Array.from({length:8},(_,i)=>({origin:{x:3200+i*64,y:3200,plane:0},destination:{x:3200+i*64,y:9600,plane:0},label:'Climb-down Ladder',id:'16680'}));
  assert.equal(entranceDestinations(rows,{ids:['16680']}).length,0);
  assert.equal(entranceDestinations(rows,{ids:['16680'],regions:[12850]}).length,1);
});

test('a destination inside an offered outline or region is already offered',()=>{
  const lift={x:1631,y:9632,region:6550,plane:0};
  const outline={region:0,plane:0,outline:[[[1568,9600],[1568,9664],[1728,9664],[1728,9600],[1568,9600]]]};
  assert.equal(alreadyOffered(lift,[outline]),true);
  assert.equal(alreadyOffered(lift,[{...outline,plane:1}]),false);
  assert.equal(alreadyOffered(lift,[{region:6550,plane:null}]),true);
  assert.equal(alreadyOffered(lift,[{region:6551,plane:0}]),false);
});
