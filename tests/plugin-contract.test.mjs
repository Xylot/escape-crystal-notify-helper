import test from 'node:test';
import assert from 'node:assert/strict';
import {readRaw} from '../src/core/plugin/read.mjs';
import {contractDisagreements, itemResolver} from '../src/core/plugin/contract.mjs';
import {contractProblems} from '../src/core/plugin/fetch.mjs';
import {idResolver} from '../src/core/plugin/validate.mjs';
import {CONTRACT_DSL_PATH} from '../src/core/plugin/layout.mjs';

const resolve = {resolveId: idResolver({objects: ['A', 'B', 'DOOR'], npcs: []}), itemId: itemResolver({21992: 'VORKATHPET'})};
const entrance = (fields = {}) => ({kind: 'OBJECT', ids: [2], regions: [], warnChunks: null, onlyEntranceWarns: false, foundInChunks: null, direction: null,
  prioritized: false, plane: null, onlyInRegions: null, sharedText: false, overlayText: false, ...fields});
const built = (fields = {}) => ({id: 'BOSS_TEST', name: 'Test', type: 'BOSS', deathType: 'ALL_HARDCORE', regions: [100], warnChunks: null, excludeChunks: [],
  planeByRegion: {}, onlyInInstance: false, teleportDisabled: false, untilQuest: null, safe: null, panelIcon: 21992, crystalLimit: 4,
  entrance: entrance(), safeguard: null, ...fields});
const check = (raw, plugin) => contractDisagreements([readRaw(raw)], {areas: [plugin], defaultCrystalLimit: 4}, resolve);

test('a matching entry has no disagreements, resolving constants and the default crystal limit', () => {
  const result = check('BOSS_TEST(boss("Test").icon(ItemID.VORKATHPET).onPlane(1).regions(100), object(ObjectID.DOOR))',
    built({planeByRegion: {100: 1}}));
  assert.deepEqual(result, {problems: [], unchecked: []});
});

test('each field that differs is named with both readings', () => {
  const {problems} = check('BOSS_TEST(boss("Test").regions(100, 101).crystalLimit(6), object(1).prioritized())', built());
  assert.equal(problems.length, 4);
  assert.match(problems.join('\n'), /regions: the helper reads \[100,101\], the plugin builds \[100\]/);
  assert.match(problems.join('\n'), /crystal limit: the helper reads 6, the plugin builds 4/);
  assert.match(problems.join('\n'), /entrance IDs/);
  assert.match(problems.join('\n'), /keep Enter first/);
});

test('conditional safety stays a kept rule, while safe() alone is the safe death rule', () => {
  assert.deepEqual(check('BOSS_TEST(boss("Test").regions(100).safeWhileVarbits(Map.of(1, 1)), object(2))',
    built({safe: {varbits: {1: 1}}})).problems, []);
  assert.deepEqual(check('BOSS_TEST(boss("Test").regions(100).safe(), object(2))', built({safe: {varbits: {}}})).problems, []);
  assert.match(check('BOSS_TEST(boss("Test").regions(100), object(2))', built({safe: {varbits: {}}})).problems.join('\n'), /death rule/);
});

test('IDs the helper cannot work out are reported as unchecked, not as a mismatch', () => {
  const result = check('BOSS_TEST(boss("Test").regions(100), object(Ids.BUILT_IN_CODE))', built({entrance: entrance({ids: [5, 6]})}));
  assert.deepEqual(result.problems, []);
  assert.match(result.unchecked[0], /Ids\.BUILT_IN_CODE/);
});

test('a missing, extra or reordered area is reported once for the table', () => {
  const {problems} = contractDisagreements([readRaw('BOSS_TEST(boss("Test").regions(100), object(2))')],
    {areas: [built(), built({id: 'BOSS_OTHER'})]}, resolve);
  assert.match(problems[0], /missing BOSS_OTHER/);
});

test('every builder method the plugin documents has a schema row, including ones the plugin sets itself', () => {
  const dsl = {chains: {area: [{name: 'regions'}, {name: 'safeWhileVarbits'}], entrance: [{name: 'crystalDisabled'}, {name: 'logoutBug'}], safeguard: [{name: 'lobby'}]}};
  assert.deepEqual(contractProblems({[CONTRACT_DSL_PATH]: dsl}), []);
  assert.match(contractProblems({[CONTRACT_DSL_PATH]: {chains: {area: [{name: 'somethingNew'}]}}})[0], /area\.somethingNew/);
});

test('an entrance’s items are checked against the plugin’s, by ID', () => {
  const items = {itemId: itemResolver({19685: 'CATA_TOTEM'})};
  const checkItems = (raw, carriedItems) => contractDisagreements([readRaw(raw)],
    {areas: [built({panelIcon: null, entrance: entrance({carriedItems})})], defaultCrystalLimit: 4}, {...resolve, ...items});
  assert.deepEqual(checkItems('BOSS_TEST(boss("Test").regions(100), object(2).whenCarrying(ItemID.CATA_TOTEM))', [19685]), {problems: [], unchecked: []});
  assert.match(checkItems('BOSS_TEST(boss("Test").regions(100), object(2))', [19685]).problems.join('\n'), /items carried: the helper reads \[\], the plugin builds \[19685\]/);
  // A plugin contract from before item conditions has no carriedItems: none are expected.
  assert.deepEqual(checkItems('BOSS_TEST(boss("Test").regions(100), object(2))', undefined).problems, []);
  assert.match(checkItems('BOSS_TEST(boss("Test").regions(100), object(2).whenCarrying(ItemID.UNKNOWN_THING))', [1]).unchecked.join('\n'), /UNKNOWN_THING/);
});
