// The wiki's maps other than the world map (mapId -1) follow the game's
// world-map layouts, which move whole sections in 8×8 chunks to fit a dungeon
// on one map. Taverley Underground (mapId 20) draws the Ice Queen's Lair's
// grey room 64 tiles west and 32 north of where it is in game. A wiki
// location on such a map has the coordinates of where the layout draws it,
// so its region can be wrong. The wiki doesn't publish the offsets, but the
// world map draws every chunk where it really is: when a location's chunk
// looks different on the two maps, the location has been moved.
import {regionId, wikiRegionTileUrl} from './coordinates.mjs';

const TILE_PX = 4, CHUNK_PX = 8 * TILE_PX; // zoom 2: 256 px per 64-tile region
// Unmoved chunks render identically. Allow a little for map icons that a
// neighbouring section draws over the edge of the chunk.
const MOVED_SHARE = 0.25;
const MAX_POINTS = 8;

/** The points of a location to check, one per chunk. */
export function layoutPoints(location) {
  const points = [[location.pinX ?? location.x, location.pinY ?? location.y], ...(location.outline ?? []).flat()];
  const chunks = new Map();
  for (const [x, y] of points) {
    const px = Math.floor(x), py = Math.floor(y);
    if (px < 0 || py < 0 || px > 16383 || py > 16383) continue;
    const key = `${px >> 3},${py >> 3}`;
    if (!chunks.has(key)) chunks.set(key, [px, py]);
  }
  return [...chunks.values()].slice(0, MAX_POINTS);
}

/** The pixel box of the chunk containing (x, y) in its region's tile. */
export function chunkBox(x, y) {
  return {left: ((x % 64) >> 3) * CHUNK_PX, top: (7 - ((y % 64) >> 3)) * CHUNK_PX, size: CHUNK_PX};
}

const pixel = (image, x, y) => {
  if (!image) return [0, 0, 0, 0];
  const i = (y * image.width + x) * 4;
  return [image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3]];
};
const drawn = ([r, g, b, a]) => a > 0 && r + g + b > 30;

/**
 * How a chunk compares across the two maps: null when the layout draws
 * nothing there (nothing to compare), otherwise the share of pixels that differ.
 * @param {{width:number,data:ArrayLike<number>}|null} layout
 * @param {{width:number,data:ArrayLike<number>}|null} world null when the world map has no image
 */
export function chunkDifference(layout, world, box) {
  let shown = 0, differing = 0;
  for (let y = box.top; y < box.top + box.size; y++) for (let x = box.left; x < box.left + box.size; x++) {
    const a = pixel(layout, x, y), b = pixel(world, x, y);
    if (drawn(a)) shown++;
    if (a.some((value, i) => Math.abs(value - b[i]) > 16) && (drawn(a) || drawn(b))) differing++;
  }
  return shown ? differing / (box.size * box.size) : null;
}

/**
 * Marks each location drawn away from its real position with moved: true.
 * Locations on the world map, or that can't be checked, are returned as they were.
 * @param {any[]} locations
 * @param {(url: string) => Promise<{width:number,data:ArrayLike<number>}|null>} loadPixels null for a missing image (404). It throws when it can't
 *   read the image; an error with `blocked` set means the request itself failed, which is how a browser sees the wiki's 404 page.
 */
export async function markMovedLocations(locations, loadPixels) {
  return Promise.all(locations.map(async location => {
    const tiles = location.tiles;
    if (!tiles || tiles.mapId === -1 || !Number.isInteger(tiles.mapId)) return location;
    const plane = location.plane ?? tiles.plane ?? 0;
    // A layout can also draw a section on another floor than the world map
    // does: the Wolf Den is on floor 0 of its own map but floor 1 of the world map.
    let worldPlane = plane;
    for (const [x, y] of layoutPoints(location)) {
      const region = regionId(x, y), box = chunkBox(x, y);
      // The layout tile first: it comes from the same server, so once it has
      // loaded, a blocked request for the world tile is the wiki's 404 page.
      let layout;
      try { layout = await loadPixels(wikiRegionTileUrl(region, tiles, plane)); } catch { continue; }
      if (!layout) continue;
      const share = await worldDifference(loadPixels, layout, region, tiles, worldPlane, box);
      if (share === undefined || share === null || share <= MOVED_SHARE) continue;
      // Only the first mismatch may change the floor; later chunks must agree with it.
      if (worldPlane === plane) {
        const floor = await otherFloor(loadPixels, layout, region, tiles, plane, box);
        if (floor !== null) { worldPlane = floor; continue; }
      }
      return {...location, moved: true};
    }
    return worldPlane === plane ? location : {...location, plane: worldPlane, tiles: {...tiles, plane: worldPlane}};
  }));
}

/** The layout chunk's difference from the world map on a floor; undefined when it can't be told. */
async function worldDifference(loadPixels, layout, region, tiles, plane, box) {
  let world;
  try { world = await loadPixels(wikiRegionTileUrl(region, {...tiles, mapId: -1}, plane)); }
  catch (error) { if (!error?.blocked) return undefined; world = null; }
  return chunkDifference(layout, world, box);
}

/** The world map floor that draws the layout's chunk the same, if one does. */
async function otherFloor(loadPixels, layout, region, tiles, plane, box) {
  for (const floor of [0, 1, 2, 3]) {
    if (floor === plane) continue;
    const share = await worldDifference(loadPixels, layout, region, tiles, floor, box);
    if (share !== undefined && share !== null && share <= MOVED_SHARE) return floor;
  }
  return null;
}
