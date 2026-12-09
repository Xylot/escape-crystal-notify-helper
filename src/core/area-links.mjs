import {bossKey} from './catalog.mjs';

// A contributor can mark a library row as covered by a plugin area the name
// matching in catalog.mjs doesn't find, such as Cerberus' Lair, which the
// Cerberus boss area covers. The links are saved in the browser and make the
// row read as supported, by that area.

export const LINKS_STORAGE = 'escape-crystal-covered-by:v1';

/** The saved links, row ID → plugin area ID. */
/** @param {Pick<Storage, 'getItem'>} storage @returns {Record<string, string>} */
export function readLinks(storage) {
  try {
    const value = JSON.parse(storage.getItem(LINKS_STORAGE) || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([row, area]) => typeof row === 'string' && typeof area === 'string'));
  } catch { return {}; }
}

/**
 * The rows with their links applied: a row the plugin doesn't cover yet, linked
 * to an area the plugin has, is supported by that area. A link to an area the
 * plugin no longer has is ignored, and a row the plugin now covers keeps its own support.
 * @template {{id: string, entry?: any, supportedBy?: {id: string, name: string}[]}} T
 * @param {T[]} rows @param {Record<string, string>} links @param {{id: string, name: string}[]} areas
 * @returns {(T & {linkedTo?: string})[]}
 */
export function applyLinks(rows, links, areas) {
  if (!Object.keys(links).length) return rows;
  const byId = new Map(areas.map(area => [area.id, area]));
  return rows.map(row => {
    const area = byId.get(links[row.id]);
    if (!area || row.entry || row.supportedBy?.length || area.id === row.id) return row;
    return {...row, supportedBy: [{id: area.id, name: area.name}], linkedTo: area.id};
  });
}

/**
 * Plugin areas likely to cover a row, best first, each with why:
 * a supported encounter the wiki places at this location, an area named
 * inside this row's name, or an area sharing a region with its wiki maps.
 * @param {{id: string, name: string, wikiTitle: string, maps?: {region: number}[]}} row
 * @param {{name: string, wikiTitle: string, locationTitles?: string[], entry?: {id: string}|null, supportedBy?: {id: string}[]}[]} rows
 * @template {{id: string, name: string, regions: number[]}} A
 * @param {A[]} areas
 * @returns {{area: A, reason: string}[]}
 */
export function linkSuggestions(row, rows, areas) {
  const keys = new Set([row.name, row.wikiTitle].filter(Boolean).map(bossKey));
  const byId = new Map(areas.map(area => [area.id, area]));
  /** @type {Map<string, {area: A, reason: string}>} */
  const found = new Map();
  /** @param {A|undefined} area @param {string} reason */
  const add = (area, reason) => { if (area && area.id !== row.id && !found.has(area.id)) found.set(area.id, {area, reason}); };
  for (const other of rows) {
    if (!(other.locationTitles ?? []).some(title => keys.has(bossKey(title)))) continue;
    for (const id of [other.entry?.id, ...(other.supportedBy ?? []).map(s => s.id)].filter(Boolean)) add(byId.get(id), `The wiki places ${other.name} here`);
  }
  const rowKey = bossKey(row.name);
  for (const area of areas) {
    const key = bossKey(area.name);
    if (key.length >= 4 && rowKey.includes(key)) add(area, `Named in ${row.name}`);
  }
  const regions = new Set((row.maps ?? []).map(map => map.region));
  for (const area of areas) if (area.regions.some(region => regions.has(region))) add(area, 'Shares a region with its wiki map');
  return [...found.values()];
}
