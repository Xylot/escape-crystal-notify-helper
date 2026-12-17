import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionBox,mapChange} from '../src/core/map-selection.mjs';
import {chunkId,regionId} from '../src/core/coordinates.mjs';
import {draftLayout,mergeDraft} from '../src/core/drafts.mjs';
import {emptyEntrance} from '../src/core/plugin/read.mjs';

const a=regionId(3200,3200), b=regionId(3264,3200);
const c=chunkId(3200,3200), d=chunkId(3200,3208), e=chunkId(3264,3200);
const draft={regions:[a],warnChunks:null,excludeChunks:[],planeByRegion:{},entrance:null};

test('box selection starts at the clicked corner and snaps inclusive edges',()=>{
  const box=selectionBox({x:3265,y:3200},{x:3263,y:3215},'warn');
  assert.deepEqual(box.bounds,[[3200,3256],[3216,3272]]);
  assert.deepEqual(box.ids,[e,e+1,e-2048,e-2047]);
  assert.deepEqual(selectionBox({x:3265,y:3200},{x:3263,y:3215},'regions').ids,[b,a]);
  assert.deepEqual(selectionBox({x:0,y:0},{x:16383,y:16383},'regions').ids,[]);
});

test('mixed boxes only add or only remove, cleaning up removed region rules',()=>{
  const input={...draft,warnChunks:[c],excludeChunks:[d],planeByRegion:{[a]:2}};
  assert.deepEqual(mapChange(input,'coverage','regions',[b,a]).regions,[a,b]);
  const removed=mergeDraft(input,mapChange(input,'coverage','regions',[a,b]));
  assert.deepEqual(removed.regions,[]);
  assert.equal(removed.warnChunks,null);
  assert.deepEqual(removed.excludeChunks,[]);
  assert.deepEqual(removed.planeByRegion,{});
});

test('warning selection adds missing regions, respects existing chunks and removes exclusions',()=>{
  const updated=mapChange({...draft,warnChunks:[d],excludeChunks:[c]},'coverage','warn',[c,d,e]);
  assert.deepEqual(updated,{regions:[a,b],warnChunks:[c,d,e],excludeChunks:[]});
  assert.equal(mapChange(updated,'coverage','warn',[c,d,e]).warnChunks,null);
});

test('an invalid exclusion rejects the entire box without mutating the draft',()=>{
  assert.match(mapChange(draft,'coverage','exclude',[c,e]),/Add region/);
  assert.deepEqual(draft.excludeChunks,[]);
  assert.match(mapChange({...draft,warnChunks:[c,d]},'coverage','exclude',[c,d]),/only chunk/);
});

test('approach cannot overlap coverage and removing the final region retains the chosen layout',()=>{
  const input={...draft,entrance:{...emptyEntrance(),regions:[b],warnChunks:[e],onlyEntranceWarns:false}};
  assert.match(mapChange(input,'entrance','regions',[a]),/already in Coverage/);
  assert.match(mapChange(input,'entrance','warn',[c]),/already in Coverage/);
  const result=mergeDraft(input,mapChange(input,'entrance','regions',[b]));
  assert.equal(draftLayout(result),'dangerous');
  assert.deepEqual(result.entrance.regions,[]);
  assert.equal(result.entrance.warnChunks,null);
});

test('entrance detection can be drawn inside the area without changing warning coverage',()=>{
  const input={...draft,entrance:emptyEntrance()};
  const result=mapChange(input,'entrance','found',[c,d]);
  assert.deepEqual(result.entrance.foundInChunks,[c,d]);
  assert.deepEqual(result.entrance.regions,[]);
  assert.equal(result.entrance.warnChunks,null);
  assert.equal(mapChange(result,'entrance','found',[d,c]).entrance.foundInChunks,null);
});
