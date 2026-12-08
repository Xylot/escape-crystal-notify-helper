import test from 'node:test';
import assert from 'node:assert/strict';
import {chunkBox, chunkDifference, layoutPoints, markMovedLocations} from '../src/core/layout-check.mjs';
import {buildLibrary} from '../src/core/library.mjs';

const tile = (fill = () => [0, 0, 0, 255]) => {
  const data = new Uint8ClampedArray(256 * 256 * 4);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) data.set(fill(x, y), (y * 256 + x) * 4);
  return {width: 256, height: 256, data};
};
// A grey room filling the chunk at tiles (8–15, 8–15) of its region: pixels 32–63 across, 192–223 down.
const room = tile((x, y) => x >= 32 && x < 64 && y >= 192 && y < 224 ? [90, 90, 90, 255] : [0, 0, 0, 255]);
const black = tile();
const tiles = {version: '2026-11-25_a', mapId: 20, plane: 0};
// Region 11420 is (44, 156): x 2816–2879, y 9984–10047. The room's chunk starts at (2824, 9992).
const pin = {x: 2828, y: 9996, region: 11420, plane: 0, mapId: '20', role: 'location', title: 'Grey room', tiles};
const loader = images => async url => {
  const map = url.match(/rendered\/(-?\d+)\//)[1];
  if (!(map in images)) throw new Error('unexpected ' + url);
  return images[map];
};

test('the chunk box matches the wiki tile’s pixel layout, top row first', () => {
  assert.deepEqual(chunkBox(2828, 9996), {left: 32, top: 192, size: 32});
  assert.deepEqual(chunkBox(2816, 10047), {left: 0, top: 0, size: 32});
});

test('a chunk drawn the same on both maps isn’t moved', async () => {
  assert.equal(chunkDifference(room, room, chunkBox(2828, 9996)), 0);
  const [checked] = await markMovedLocations([pin], loader({'20': room, '-1': room}));
  assert.equal(checked.moved, undefined);
});

test('a chunk the layout draws where the world map has nothing is moved', async () => {
  for (const world of [black, null]) {
    const [checked] = await markMovedLocations([pin], loader({'20': room, '-1': world}));
    assert.equal(checked.moved, true);
  }
});

test('a chunk the world map draws on another floor keeps its place on that floor', async () => {
  // The Wolf Den: floor 0 of its own map, floor 1 of the world map.
  const floors = async url => {
    const [, map, plane] = url.match(/rendered\/(-?\d+)\/2\/(\d)_/);
    if (map === '20') return room;
    return plane === '1' ? room : black;
  };
  const [checked] = await markMovedLocations([pin], floors);
  assert.equal(checked.moved, undefined);
  assert.equal(checked.plane, 1);
  assert.equal(checked.tiles.plane, 1);
  assert.equal(pin.plane, 0);
  // A room the world map draws on no floor is still moved.
  const [moved] = await markMovedLocations([pin], loader({'20': room, '-1': black}));
  assert.equal(moved.moved, true);
  assert.equal(moved.plane, 0);
});

test('a blocked world-map request after the layout loaded is the wiki’s 404 page', async () => {
  const blocked = Object.assign(new Error('Failed to fetch'), {blocked: true});
  const [checked] = await markMovedLocations([pin], async url => { if (url.includes('/-1/')) throw blocked; return room; });
  assert.equal(checked.moved, true);
  const [unknown] = await markMovedLocations([pin], async url => { if (url.includes('/-1/')) throw new Error('HTTP 500'); return room; });
  assert.equal(unknown.moved, undefined);
});

test('an empty chunk, a world-map location or a failed download leaves the location as it was', async () => {
  assert.equal(chunkDifference(black, room, chunkBox(2828, 9996)), null);
  const [empty] = await markMovedLocations([pin], loader({'20': black, '-1': room}));
  assert.equal(empty.moved, undefined);
  const world = {...pin, tiles: {...tiles, mapId: -1}};
  assert.equal((await markMovedLocations([world], () => { throw new Error('not checked'); }))[0], world);
  const [failed] = await markMovedLocations([pin], async () => { throw new Error('offline'); });
  assert.equal(failed, pin);
});

test('an outline is checked at each chunk it touches', () => {
  const outline = {...pin, outline: [[[2820, 9990], [2830, 9990], [2830, 10000], [2820, 10000]]]};
  // Four corners in four chunks, plus the pin's own chunk.
  assert.equal(layoutPoints(outline).length, 5);
});

test('the library keeps moved locations out of an area’s maps and lists them apart', () => {
  const moved = {...pin, moved: true}, real = {...pin, x: 2850, y: 9900, region: 11418};
  const [row] = buildLibrary([{id: 'DUNGEON_ICE_QUEEN_S_LAIR', type: 'DUNGEON', name: "Ice Queen's Lair", wikiTitle: "Ice Queen's Lair", maps: [real, moved], links: [], warnings: [], categories: ['Dungeons']}], [], [], {});
  assert.deepEqual(row.maps, [real]);
  assert.deepEqual(row.movedMaps, [moved]);
});
