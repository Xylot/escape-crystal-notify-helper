import test from 'node:test';
import assert from 'node:assert/strict';
import {areaTileSource} from '../src/core/tile-source.mjs';

const world = {version: 'v', mapId: -1}, dungeon = {version: 'v', mapId: 42}, saved = {version: 'saved', mapId: -1};
const archive = [{region: 16471, plane: 0, tiles: world}];

test('a square without its own location uses the area’s wiki map, not Explv', () => {
  assert.equal(areaTileSource(archive, {region: 16214, plane: 0}), world);
});
test('the square’s own location wins, then the saved map', () => {
  const locations = [{region: 1, plane: 0, tiles: dungeon}, {region: 2, plane: 0, tiles: world}];
  assert.equal(areaTileSource(locations, {region: 1, plane: 0, context: {tiles: saved}}), dungeon);
  assert.equal(areaTileSource(locations, {region: 3, plane: 0, context: {tiles: saved}}), saved);
});
test('the world map is preferred over a map that covers only one area', () => {
  assert.equal(areaTileSource([{region: 1, tiles: dungeon}, {region: 2, tiles: world}], {region: 3}), world);
  assert.equal(areaTileSource([{region: 1, tiles: dungeon}], {region: 3}), dungeon);
});
test('an area with no wiki map and no known map version falls through to Explv', () => {
  // Runs before any version is noted in this file.
  assert.equal(areaTileSource([{region: 1, tiles: null}], {region: 1}), undefined);
  assert.equal(areaTileSource(), undefined);
});

test('wiki tile URLs use the newest map version known, never an older one', async () => {
  const {wikiRegionTileUrl, noteWikiMapVersion} = await import('../src/core/coordinates.mjs');
  const {newestMapVersion, snapshotMapVersion, fetchWikiMapVersion} = await import('../src/core/wiki-map-version.mjs');
  assert.equal(newestMapVersion('2026-08-12_a', null, ['2026-11-25_a', 'junk']), '2026-11-25_a');
  assert.equal(snapshotMapVersion({wikiMapVersion: '2026-10-01_a', candidates: [{maps: [{tiles: {version: '2026-11-25_a'}}]}]}), '2026-11-25_a');
  noteWikiMapVersion('2026-11-25_a'); noteWikiMapVersion('2026-01-01_a'); noteWikiMapVersion('../evil');
  assert.match(wikiRegionTileUrl(16214, {version: '2026-08-12_a', mapId: -1}, 0), /versions\/2026-11-25_a\/tiles\/rendered\/-1\/2\/0_63_86\.png$/);
  assert.match(wikiRegionTileUrl(16214, {version: '2027-01-01_a', mapId: -1}, 0), /versions\/2027-01-01_a\//);
  // With no wiki location at all, the area falls back to the world map at that version.
  assert.deepEqual(areaTileSource([], {region: 16214, plane: 1}), {version: '2026-11-25_a', mapId: -1, plane: 1});
  const version = await fetchWikiMapVersion(async url => {
    assert.match(url, /api\.php\?action=parse.*origin=\*/);
    return {parse: {text: '<a style="background-image: url(https://maps.runescape.wiki/osrs/versions/2026-12-01_b/tiles/rendered/-1/2/0_50_50.png)">'}};
  });
  assert.equal(version, '2026-12-01_b');
  await assert.rejects(fetchWikiMapVersion(async () => ({parse: {text: 'no map'}})), /didn’t return a map version/);
});

test('squares always come from the world map, never a layout that moves sections', async () => {
  const {squareTileUrls} = await import('../src/core/coordinates.mjs');
  // Taverley Underground (map 20) draws the Ice Queen's Lair's grey room in 11420; in game it's in 11675.
  const own = {version: '2026-11-25_a', mapId: 20, plane: 0};
  assert.deepEqual(squareTileUrls(11420, own).map(url => url.match(/rendered\/(-?\d+)\//)[1]), ['-1']);
  assert.deepEqual(squareTileUrls(11420, own), squareTileUrls(11420, {...own, mapId: -1}));
  assert.match(squareTileUrls(11419, undefined, 0)[0], /Explv/);
});
