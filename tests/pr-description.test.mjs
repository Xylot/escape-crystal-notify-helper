import test from 'node:test';
import assert from 'node:assert/strict';
import {stateBody} from '../worker/pr-description.mjs';
import {cleanPresentation} from '../src/core/pr-presentation.mjs';
import {itemIconName} from '../src/core/item-icon.mjs';
import {readRaw} from '../src/core/plugin/read.mjs';
import {reviewState} from '../src/core/pr-states.mjs';

const state = raw => reviewState(readRaw(raw));
const brutus = state('BOSS_BRUTUS(boss("Brutus").icon(ItemID.COWBOSSPET).crystalLimit(5).onlyInInstance().groupHardcoreOnly().regions(13107).warnsInChunks(1), npc(123).foundInChunks(1).prioritized())');

test('description puts readable settings and images before the collapsed technical details', () => {
  const record = {presentation: {[brutus.id]: {images: ['100']}}, evidence: {panels: [{id: 'map', bossId: brutus.id, kind: 'arena'}], sources: {[brutus.id]: ['https://oldschool.runescape.wiki/w/Brutus']}}};
  const body = stateBody(record, brutus, {map: 'https://example.com/map.png'});
  const ordered = ['- Name: Brutus', '- Dangerous for: Group hardcore only', '- Only inside an instance: Yes', '- Crystal limit: 5 seconds', '- Entrance: Inside the area', '### Side panel icon: Beef', '### Entrance model', '### Region and chunk screenshots', '<summary>Every setting</summary>', '- Detection chunks: 1', '### Wiki sources'];
  let previous = -1;
  for (const text of ordered) { const at = body.indexOf(text); assert.ok(at > previous, text); previous = at; }
  assert.match(body, /https:\/\/static\.runelite\.net\/cache\/item\/icon\/33124\.png/);
  assert.match(body, /!\[Brutus arena\]\(https:\/\/example\.com\/map\.png\)/);
  assert.match(stateBody(record, {...brutus, icon: '27352'}, {}), /icon\/27352\.png/);
  const orion = stateBody(record, {...brutus, icon: '34646'}, {});
  assert.match(orion, /### Side panel icon: Orion/);
  assert.doesNotMatch(orion, /Unknown/);
});

test('rules the helper keeps as written are listed for reviewers', () => {
  const kept = {...brutus, preserved: ['.someFutureCall(1)']};
  const body = stateBody({presentation: {}, evidence: {panels: [], sources: {}}}, kept, {});
  assert.match(body, /Kept as written:[\s\S]*\.someFutureCall\(1\)/);
});

test('dungeons describe coverage only, without icons or entrance models', () => {
  const dungeon = state('DUNGEON_TEST(dungeon("Test dungeon").regions(1234))');
  const body = stateBody({presentation: {}, evidence: {panels: [], sources: {}}}, dungeon, {});
  assert.doesNotMatch(body, /Side panel icon|Entrance model/);
  assert.match(body, /- Name: Test dungeon/);
});

test('future wiki pet names and provenance are frozen in reviews and PR descriptions', () => {
  const c = {id: 'RAIDS_FUTURE', type: 'RAID', baseRaw: null, fields: {}};
  const future = {...state('RAIDS_FUTURE(raid("Future raid").icon(2000000001).regions(1234))')};
  const pet = {itemId: '2000000001', name: 'Future pet', source: 'https://oldschool.runescape.wiki/w/Future_pet', revision: 81};
  const presentation = JSON.parse(JSON.stringify(cleanPresentation([c], {[c.id]: {pet}})));
  const record = {presentation, evidence: {panels: [], sources: {[c.id]: []}}};
  assert.equal(itemIconName(future.icon, presentation[c.id].pet), 'Future pet');
  const body = stateBody(record, future, {});
  assert.match(body, /### Side panel icon: Future pet/);
  assert.match(body, /Future_pet\?oldid=81/);
  const changed = stateBody(record, {...future, icon: '2000000002'}, {});
  assert.doesNotMatch(changed, /Future pet|Future_pet\?oldid/);
  for (const invalid of [{...pet, source: 'https://example.com'}, {...pet, revision: 0}, {...pet, name: 'Bad\nname'}]) assert.throws(() => cleanPresentation([c], {[c.id]: {pet: invalid}}), /wiki pet reference/);
  assert.equal(cleanPresentation([c], {})[c.id].pet, undefined);
});
