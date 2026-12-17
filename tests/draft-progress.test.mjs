import {test} from 'node:test';
import assert from 'node:assert/strict';
import {draftProgress,draftStatus} from '../src/core/draft-progress.mjs';
import {newDraft,draftFromArea} from '../src/core/drafts.mjs';
import {readFileSync} from 'node:fs';
import {snapshotAreas} from '../src/core/snapshot.mjs';

test('guided drafts resume the last section or first incomplete step',()=>{
  const draft=newDraft({id:'BOSS_TEST',type:'BOSS',name:'Test'});
  assert.equal(draftProgress(draft).resume,'details');
  draft.setupProgress=3;
  assert.equal(draftProgress(draft).resume,'coverage');
  assert.equal(draftProgress(draft,'review').resume,'review');
  draft.regions=[1234];
  assert.equal(draftProgress(draft,'overview').resume,'entrance');
  assert.equal(draftStatus(draft,'Missing entrance'),'In progress');
  assert.equal(draftStatus(draft,''),'Ready');
  draft.needsReview=true;
  assert.equal(draftStatus(draft,''),'Needs review');
});

test('coverage drafts ignore irrelevant sections and fall back to review after setup',()=>{
  const draft=newDraft({id:'AREA_TEST',type:'AREA',name:'Test',regions:[1234]});
  assert.deepEqual(draftProgress(draft,'entrance').steps,['coverage']);
  assert.equal(draftProgress(draft,'entrance').resume,'review');
  assert.equal(draftStatus(draft,'Conflict'),'Needs review');
});

test('existing area drafts distinguish changed sections and support details even for dungeons',()=>{
  const snapshot=JSON.parse(readFileSync(new URL('../public/data/snapshot.json',import.meta.url),'utf8'));
  const d=draftFromArea(snapshotAreas(snapshot).find(a=>a.type==='DUNGEON'));
  d.name+=' updated';
  assert.deepEqual(draftProgress(d).marked,['details']);
  assert.equal(draftProgress(d).resume,'overview');
  assert.equal(draftProgress(d,'details').resume,'details');
  assert.equal(draftProgress(d,'entrance').resume,'overview');
});
