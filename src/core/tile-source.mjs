// Which wiki map a square's image comes from. Explv's tiles are years old and
// show newer areas (such as The Fractured Archive) as black, so any wiki map the
// area's locations name beats Explv. The wiki's world map (mapId -1) covers
// every region, so it's preferred when a square has no location of its own,
// and it's the last resort when the area has no wiki location at all.
import {knownWikiMapVersion} from './coordinates.mjs';

/**
 * @param {Array<{region?: number, plane?: number|null, tiles?: {version: string, mapId: number, plane: number}|null}>} locations the area's wiki locations
 * @param {{region?: number, plane?: number, context?: {tiles?: any}|null}} [options]
 * @returns {{version: string, mapId: number, plane: number}|undefined}
 */
export function areaTileSource(locations = [], {region, plane, context} = {}) {
  const withTiles = locations.filter(location => location?.tiles);
  const inSquare = region == null ? undefined
    : withTiles.find(location => location.region === region && (plane == null || location.plane === plane || location.plane == null));
  const version = knownWikiMapVersion();
  return inSquare?.tiles ?? context?.tiles ?? withTiles.find(location => location.tiles.mapId === -1)?.tiles ?? withTiles[0]?.tiles
    ?? (version ? {version, mapId: -1, plane: plane ?? 0} : undefined);
}
