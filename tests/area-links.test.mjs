import test from 'node:test';
import assert from 'node:assert/strict';
import {applyLinks, linkSuggestions, readLinks, LINKS_STORAGE} from '../src/core/area-links.mjs';
import {isSupported} from '../src/core/library.mjs';

const cerberus = {id: 'BOSS_CERBERUS', name: 'Cerberus', regions: [4883, 5140, 5395]};
const zulrah = {id: 'BOSS_ZULRAH', name: 'Zulrah', regions: [9007]};
const areas = [cerberus, zulrah];
const lair = {id: 'AREA_CERBERUS_LAIR', name: "Cerberus' Lair", wikiTitle: "Cerberus' Lair", entry: null, supportedBy: [], maps: []};

test('a linked row reads as supported by the area it is linked to', () => {
  const [linked] = applyLinks([lair], {[lair.id]: cerberus.id}, areas);
  assert.deepEqual(linked.supportedBy, [{id: cerberus.id, name: 'Cerberus'}]);
  assert.equal(linked.linkedTo, cerberus.id);
  assert.equal(isSupported(linked), true);
});

test('a link to an area the plugin no longer has, or on a row it already covers, changes nothing', () => {
  assert.equal(applyLinks([lair], {[lair.id]: 'BOSS_GONE'}, areas)[0], lair);
  const covered = {...lair, supportedBy: [{id: zulrah.id, name: 'Zulrah'}]};
  assert.equal(applyLinks([covered], {[lair.id]: cerberus.id}, areas)[0], covered);
  const own = {...lair, entry: {id: lair.id}};
  assert.equal(applyLinks([own], {[lair.id]: cerberus.id}, areas)[0], own);
});

test('suggestions: the encounter the wiki places here, an area named in the row, a shared region', () => {
  const boss = {name: 'Cerberus', wikiTitle: 'Cerberus', locationTitles: ["Cerberus' Lair"], entry: cerberus, supportedBy: [{id: cerberus.id}]};
  assert.deepEqual(linkSuggestions(lair, [boss], areas).map(s => [s.area.id, s.reason]), [[cerberus.id, 'The wiki places Cerberus here']]);
  assert.deepEqual(linkSuggestions(lair, [], areas).map(s => [s.area.id, s.reason]), [[cerberus.id, "Named in Cerberus' Lair"]]);
  const mapped = {...lair, name: 'Snake island', wikiTitle: 'Snake island', maps: [{region: 9007}]};
  assert.deepEqual(linkSuggestions(mapped, [], areas).map(s => s.area.id), [zulrah.id]);
});

test('saved links are read back, and anything unreadable is dropped', () => {
  const storage = value => ({getItem: key => key === LINKS_STORAGE ? value : null});
  assert.deepEqual(readLinks(storage('{"AREA_A":"BOSS_B","AREA_C":4}')), {AREA_A: 'BOSS_B'});
  assert.deepEqual(readLinks(storage('[1]')), {});
  assert.deepEqual(readLinks(storage('{bad')), {});
  assert.deepEqual(readLinks(storage(null)), {});
});
