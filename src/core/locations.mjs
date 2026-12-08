import {bossKey} from './catalog.mjs';
import {areaId, typeOf} from './plugin/types.mjs';
import {api, wikiUrl} from './wiki.mjs';

// General areas come from the wiki's Category:Locations: towns, islands, mines,
// regions and anything else that is not a boss, raid, dungeon or minigame.
export const LOCATIONS_CATEGORY = 'Category:Locations';

/** Library rows for the category's articles; subcategories and other namespaces are skipped. */
export function extractLocationCatalog(members, fetchedAt = null) {
  const found = new Map();
  for (const member of members) {
    if (member.ns !== 0) continue;
    const title = String(member.title).trim();
    const key = bossKey(title);
    if (!title || found.has(key)) continue;
    found.set(key, {id: areaId(title, 'AREA'), type: 'AREA', name: title, wikiTitle: title, categories: ['Areas'],
      catalogSource: wikiUrl(LOCATIONS_CATEGORY), regions: [], entry: null, maps: [], links: [], warnings: [], locationTitles: []});
  }
  if (!found.size) throw new Error('No location pages were recognized. The previous catalog is unchanged.');
  return {source: wikiUrl(LOCATIONS_CATEGORY), fetchedAt, locations: [...found.values()].sort((a, b) => a.name.localeCompare(b.name))};
}

/** Every article in Category:Locations, following the API's continuation. */
export async function fetchLocationCatalog(request = api) {
  const members = [];
  let next = {};
  // The category holds about 1,200 pages; the cap only stops a runaway continuation.
  for (let page = 0; page < 20; page++) {
    const data = await request({action: 'query', list: 'categorymembers', cmtitle: LOCATIONS_CATEGORY, cmnamespace: '0', cmtype: 'page', cmlimit: 'max', formatversion: '2', ...next});
    members.push(...(data.query?.categorymembers ?? []));
    if (!data.continue?.cmcontinue) return extractLocationCatalog(members, new Date().toISOString());
    next = {cmcontinue: data.continue.cmcontinue};
  }
  throw new Error('Category:Locations did not finish loading. The previous catalog is unchanged.');
}

/**
 * Locations not already listed as something more specific. The category also
 * holds dungeons, boss lairs and minigames; those keep their own rows, as does
 * any plugin area of another type with the same name.
 */
export function distinctLocations(locations = [], others = [], areas = []) {
  const keys = new Set([...others, ...areas.filter(a => typeOf(a) !== 'AREA')]
    .flatMap(row => [row.name, row.wikiTitle].filter(Boolean).map(bossKey)));
  return locations.filter(row => !keys.has(bossKey(row.wikiTitle)) && !keys.has(bossKey(row.name)));
}
