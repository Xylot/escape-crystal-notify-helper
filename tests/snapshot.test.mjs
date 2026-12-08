import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeSnapshots,pluginFetchedAt,wikiFetchedAt,areaSource,SNAPSHOT_VERSION} from '../src/core/snapshot.mjs';
import {AREAS_PATH} from '../src/core/plugin/layout.mjs';
const snapshot=(plugin,wiki,name)=>({version:SNAPSHOT_VERSION,generatedAt:plugin,pluginFetchedAt:plugin,wikiFetchedAt:wiki,baseCommit:name,sources:{[AREAS_PATH]:name},candidates:[name],dungeons:[name],catalog:{fetchedAt:wiki},warnings:[]});
const early='2026-10-20T00:00:00Z',middle='2026-10-23T00:00:00Z',late='2026-10-26T00:00:00Z';

test('newer local plugin cannot hide newly published wiki encounters',()=>{
  const published=snapshot(middle,middle,'published'),saved=snapshot(late,early,'saved');
  const merged=mergeSnapshots(published,saved);
  assert.equal(areaSource(merged),'saved');assert.equal(merged.baseCommit,'saved');
  assert.equal(merged.candidates,published.candidates);assert.equal(merged.dungeons,published.dungeons);
  assert.equal(pluginFetchedAt(merged),late);assert.equal(wikiFetchedAt(merged),middle);
});
test('newer local wiki cannot retain older plugin code',()=>{
  const published=snapshot(middle,middle,'published'),saved=snapshot(early,late,'saved');
  const merged=mergeSnapshots(published,saved);
  assert.equal(areaSource(merged),'published');assert.equal(merged.candidates,saved.candidates);
});
test('a snapshot saved before the area table never supplies plugin code',()=>{
  const published=snapshot(middle,middle,'published'),saved={...snapshot(late,late,'saved'),version:1,source:'old enum',sources:undefined};
  const merged=mergeSnapshots(published,saved);
  assert.equal(areaSource(merged),'published');assert.equal(merged.baseCommit,'published');
  assert.equal(merged.candidates,saved.candidates);assert.equal(merged.version,SNAPSHOT_VERSION);
});
test('missing and invalid dates cannot replace published data',()=>{
  const published=snapshot(middle,middle,'published'),saved=snapshot('invalid','invalid','saved');
  assert.equal(areaSource(mergeSnapshots(published,saved)),'published');
  delete saved.catalog;assert.equal(mergeSnapshots(published,saved).candidates,published.candidates);
  assert.equal(mergeSnapshots(published),published);
});
