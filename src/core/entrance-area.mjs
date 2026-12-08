import {chunkId, chunkOrigin, regionId, regionOrigin} from './coordinates.mjs';
import {emptyEntrance} from './plugin/read.mjs';
import {draftLayout} from './drafts.mjs';
import {encounterLocations} from './encounter.mjs';

// What the entrance map edits. The plugin's entrance has:
//   regions        where the way in is (empty when it stands inside the area)
//   warnChunks     the chunks of those regions that warn (null: all of them)
//   foundInChunks  where the entrance object itself is looked for
// The map edits regions and warnChunks; picking an object fills foundInChunks.

const sorted = values => [...new Set(values)].sort((a, b) => a - b);
export const chunkRegion = id => { const p = chunkOrigin(id); return regionId(p.x, p.y); };
const validChunk = id => Number.isInteger(id) && id >= 0 && id <= 4194303;

/** The regions the entrance map shows for a draft. */
/** @param {import('../types').Draft} draft @returns {number[]} */
export function entranceMapRegions(draft) {
  const e = draft.entrance;
  if (e?.regions.length) return e.regions;
  if (e?.foundInChunks?.length) return sorted(e.foundInChunks.filter(validChunk).map(chunkRegion));
  return [];
}

/** A change setting where the way in is. Inside the area, only the object's chunks matter. */
/** @param {import('../types').Draft} draft @param {{regions: number[], chunks?: number[]}} area @returns {{entrance: import('../types').AreaEntrance}} */
export function approachChange(draft, {regions, chunks = []}) {
  const entrance = draft.entrance ?? emptyEntrance();
  const layout = draftLayout(draft) ?? 'dangerous';
  // The way in never shares a region with the area itself; an entrance that
  // stands in the area's regions is inside it.
  const own = new Set(draft.regions);
  const nextRegions = layout === 'inside' ? [] : sorted([...regions, ...chunks.map(chunkRegion)]).filter(region => !own.has(region));
  if (!nextRegions.length) return {entrance: {...entrance, regions: [], warnChunks: null, foundInChunks: chunks.length ? sorted(chunks) : entrance.foundInChunks}};
  const warn = chunks.filter(id => nextRegions.includes(chunkRegion(id)));
  return {entrance: {...entrance, regions: nextRegions, onlyEntranceWarns: layout === 'lobby', warnChunks: warn.length && layout !== 'lobby' ? sorted(warn) : null}};
}

/** Toggle one region of the way in. */
/** @param {import('../types').Draft} draft @param {number} region @returns {{entrance: import('../types').AreaEntrance}} */
export function toggleApproachRegion(draft, region) {
  const entrance = draft.entrance ?? emptyEntrance();
  const regions = entrance.regions.includes(region) ? entrance.regions.filter(r => r !== region) : sorted([...entrance.regions, region]);
  const warnChunks = entrance.warnChunks?.filter(id => regions.includes(chunkRegion(id))) ?? null;
  const onlyEntranceWarns = draft.layoutChoice ? draft.layoutChoice === 'lobby' : entrance.onlyEntranceWarns;
  return {entrance: {...entrance, regions, onlyEntranceWarns, warnChunks: warnChunks?.length && !onlyEntranceWarns ? warnChunks : null}};
}

/**
 * Pick entrance IDs. `placements` are where each picked object was seen; their
 * chunks become detection chunks and are remembered per ID, so removing an
 * ID also removes the chunks it added.
 */
/** @param {import('../types').Draft} draft @param {string[]} ids @param {import('../types').EntranceKind} kind @param {Record<string, {x: number, y: number}[]>} [placements] @returns {{entrance: import('../types').AreaEntrance, objectChunks: Record<string, number[]>}} */
export function selectEntranceIds(draft, ids, kind, placements = {}) {
  const entrance = draft.entrance ?? emptyEntrance(kind);
  const sameKind = entrance.kind === kind;
  const objectChunks = Object.fromEntries(ids.filter(id => sameKind && draft.objectChunks?.[id]).map(id => [id, draft.objectChunks[id]]));
  for (const [id, points] of Object.entries(placements)) if (ids.includes(id)) objectChunks[id] = sorted([...(objectChunks[id] ?? []), ...points.map(p => chunkId(p.x, p.y))]);
  const known = Object.values(objectChunks).flat();
  const allLocated = ids.length > 0 && ids.every(id => objectChunks[id]?.length);
  const previous = sameKind ? (entrance.foundInChunks ?? []).filter(id => !Object.values(draft.objectChunks ?? {}).flat().includes(id)) : [];
  const found = sorted([...(allLocated ? [] : previous), ...known]);
  return {entrance: {...entrance, kind, ids, foundInChunks: found.length ? found : null}, objectChunks};
}

/** Use a map suggestion's objects as the entrance, with its area as the way in. */
/** @param {import('../types').Draft} draft @param {import('../types').Location} location @returns {Partial<import('../types').Draft>} */
export function suggestedEntranceChange(draft, location) {
  const objects = location.entranceObjects ?? [];
  if (!objects.length) throw new Error('Choose a suggestion that shows entrance objects.');
  const placements = {};
  for (const object of objects) {
    if (regionId(object.x, object.y) !== location.region) throw new Error('The suggested objects must be in the entrance’s region.');
    (placements[object.id] ??= []).push(object);
  }
  const area = approachChange(draft, {regions: [location.region], chunks: location.notificationChunks ?? []});
  const withArea = {...draft, ...area, objectChunks: {}};
  return {...area, ...selectEntranceIds(withArea, Object.keys(placements), 'OBJECT', placements), entranceViewPlane: location.plane ?? 0};
}

/** With no wiki entrance, offer the selected arena as where the entrance is. */
export function entranceArenaFallback(boss, draft, arena) {
  if (encounterLocations(boss).entrance.length || !draft.regions.length) return null;
  const chunks = draft.warnChunks?.length ? [...draft.warnChunks] : [];
  const regions = chunks.length ? sorted(chunks.map(chunkRegion)) : [...draft.regions];
  const region = arena && regions.includes(arena.region) ? arena.region : regions[0], p = regionOrigin(region);
  const location = arena && arena.region === region ? {...arena} : {x: p.x + 32, y: p.y + 32, region, plane: 0, mapId: null, role: 'location', title: 'Selected arena area', source: '', revision: null, verified: false};
  return {location: {...location, caption: 'Defaults to the selected arena area'}, coverage: {regions, chunks}};
}
