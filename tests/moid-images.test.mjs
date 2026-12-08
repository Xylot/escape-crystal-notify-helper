import test from 'node:test';
import assert from 'node:assert/strict';
import {moidImage,parseMoidSelection,modelVariants} from '../src/core/moid-images.mjs';
import {cleanChanges} from '../src/core/pr-evidence.mjs';
import {buildChange} from '../src/core/plugin/proposal.mjs';
import {readRaw} from '../src/core/plugin/read.mjs';
test('MOID always uses the first orientation and preserves exact ID source links',()=>{
  assert.deepEqual(moidImage('58440'),{id:'58440',url:'https://chisel.weirdgloop.org/static/img/osrs-object/58440_orient0.png',source:'https://chisel.weirdgloop.org/moid/object_id.html#58440'});
  assert.throws(()=>moidImage('../58440'),/numeric/);
});
test('independent picture selection accepts bounded IDs, ranges, and the supplied MOID URL',()=>{
  assert.deepEqual(parseMoidSelection('https://chisel.weirdgloop.org/moid/object_id.html#58439-58442'),['58439','58440','58441','58442']);
  assert.deepEqual(parseMoidSelection('58440, 58440 58441'),['58440','58441']);
  for(const value of ['1-9999','5-1','https://example.com/#58440','58440x',''])assert.throws(()=>parseMoidSelection(value));
});
test('reference pictures remain outside the exported entrance configuration',()=>{
  const change={...buildChange(readRaw('BOSS_TEST(boss("Test").regions(12682), object(58439))'),null),entranceImage:'58440'};
  const exported=cleanChanges([change])[0];assert.deepEqual(exported.fields.entrance.ids,['58439']);assert.equal(exported.entranceImage,undefined);
  assert.ok(!JSON.stringify(exported).includes('58440'));
});

test('parent collage finds all descendant variants without siblings, duplicates, sentinels, or cycles',()=>{
  const types={100:{forms:[{locId:101},{locId:102},{locId:-1},{locId:101}]},101:{forms:[{locId:103}]},103:{forms:[{locId:100}]},999:{forms:[{locId:100},{locId:998}]}};
  assert.deepEqual(modelVariants(types,'100'),['101','102','103']);
  assert.deepEqual(modelVariants(types,'102'),[]);
  assert.deepEqual(modelVariants(types,'555'),[]);
  assert.throws(()=>modelVariants({1:{forms:Array.from({length:129},(_,i)=>({locId:i+2}))}},'1'),/128/);
});
