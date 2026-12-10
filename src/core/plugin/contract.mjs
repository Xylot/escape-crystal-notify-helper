import {CRYSTAL_LIMIT} from './layout.mjs';

// Checks the helper's reading of SupportedAreas.java against the plugin's own:
// contract/supported-areas.json, which the plugin's build writes from the
// definitions it actually constructs. A disagreement means read.mjs or
// schema.mjs no longer matches the plugin.

const sorted = values => values == null ? null : [...values].map(Number).sort((a, b) => a - b);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Disagreements between the helper's areas and the plugin's contract, and the
 * values the helper can't work out from the source (such as IDs built with
 * IntStream.concat), which are left unchecked.
 * @param {import('../../types').Area[]} areas the helper's reading of the table
 * @param {{areas: any[], defaultCrystalLimit?: number}} contract contract/supported-areas.json
 * @param {{resolveId: (text: string) => Array<number|string>, itemId: (text: string) => number|string}} resolve
 * @returns {{problems: string[], unchecked: string[]}}
 */
export function contractDisagreements(areas, contract, {resolveId, itemId}) {
  const problems = [], unchecked = [];
  const mine = areas.map(a => a.id), theirs = contract.areas.map(a => a.id);
  if (!same(mine, theirs)) {
    const missing = theirs.filter(id => !mine.includes(id)), extra = mine.filter(id => !theirs.includes(id));
    problems.push(missing.length || extra.length
      ? `Areas differ: the helper is missing ${missing.join(', ') || 'none'} and has extra ${extra.join(', ') || 'none'}.`
      : 'The helper reads the areas in a different order from the plugin.');
  }
  const byId = new Map(contract.areas.map(a => [a.id, a]));
  const defaultLimit = contract.defaultCrystalLimit ?? CRYSTAL_LIMIT.fallback;
  const ids = values => values.flatMap(v => resolveId(String(v)));
  for (const area of areas) {
    const plugin = byId.get(area.id);
    if (!plugin) continue;
    const check = (label, helper, expected) => { if (!same(helper, expected)) problems.push(`${area.id} ${label}: the helper reads ${JSON.stringify(helper)}, the plugin builds ${JSON.stringify(expected)}.`); };
    check('name', area.name, plugin.name);
    check('type', area.type, plugin.type);
    // safe() alone makes an area safe; safeWhileVarbits and onlyWithSetting only
    // sometimes, and the helper keeps those as written rules (area.safeRule).
    const alwaysSafe = plugin.safe != null && !Object.keys(plugin.safe.varbits).length && !area.safeRule;
    check('death rule', area.deathType, alwaysSafe ? 'SAFE' : plugin.deathType);
    check('has a safe rule', area.deathType === 'SAFE' || !!area.safeRule, plugin.safe != null);
    check('regions', sorted(area.regions), plugin.regions);
    check('warning chunks', sorted(area.warnChunks), plugin.warnChunks);
    check('excluded chunks', sorted(area.excludeChunks), plugin.excludeChunks);
    const floors = {};
    if (area.planeAll != null) for (const region of area.regions) floors[region] = area.planeAll;
    Object.assign(floors, area.planeByRegion);
    check('floor rules', sortKeys(floors), sortKeys(plugin.planeByRegion));
    check('only inside an instance', area.onlyInInstance, plugin.onlyInInstance);
    check('Teleport Disabled', area.teleportDisabled, plugin.teleportDisabled);
    check('quest', area.untilQuest?.replace(/^Quest\./, '') ?? null, plugin.untilQuest);
    if (plugin.panelIcon != null && area.icon != null) check('icon', itemId(area.icon), plugin.panelIcon);
    if (plugin.crystalLimit != null) check('crystal limit', area.crystalLimit ?? defaultLimit, plugin.crystalLimit);
    check('safeguard', area.safeguard?.name ?? null, plugin.safeguard?.name ?? null);
    const e = area.entrance, p = plugin.entrance;
    check('has an entrance', !!e, !!p);
    if (!e || !p) continue;
    check('entrance kind', e.kind, p.kind);
    const resolved = ids(e.ids);
    if (resolved.some(id => typeof id !== 'number')) unchecked.push(`${area.id} entrance IDs: the helper can’t work out ${resolved.filter(id => typeof id !== 'number').join(', ')}.`);
    else check('entrance IDs', resolved, p.ids);
    check('entrance regions', sorted(e.regions), p.regions);
    check('entrance warning chunks', sorted(e.warnChunks), p.warnChunks);
    check('only the entrance warns', e.onlyEntranceWarns, p.onlyEntranceWarns);
    check('detection chunks', sorted(e.foundInChunks), p.foundInChunks);
    check('inside direction', e.direction?.replace(/^EntranceDirection\./, '') ?? null, p.direction);
    check('keep Enter first', e.prioritized, p.prioritized);
    check('entrance floor', e.plane, p.plane);
    check('only while the player is in', sorted(e.onlyInRegions), p.onlyInRegions);
    const items = (e.carrying ?? []).map(item => itemId(item));
    if (items.some(item => typeof item !== 'number')) unchecked.push(`${area.id} entrance items: the helper canâ€™t work out ${items.filter(item => typeof item !== 'number').join(', ')}.`);
    else check('items carried', sorted(items), p.carriedItems ?? []);
    check('shared warning', e.sharedText, p.sharedText);
    check('warning text', e.overlayText, p.overlayText);
  }
  return {problems, unchecked};
}

const sortKeys = map => Object.fromEntries(Object.entries(map ?? {}).map(([k, v]) => [String(k), Number(v)]).sort(([a], [b]) => Number(a) - Number(b)));

/** Resolves `ItemID.X` to its number with the item name table, leaving numbers as they are. */
export function itemResolver(itemNames) {
  let ids;
  return text => {
    const value = String(text).trim();
    if (/^\d+$/.test(value)) return Number(value);
    ids ??= new Map(Object.entries(itemNames).map(([id, name]) => [name, Number(id)]));
    return ids.get(value.replace(/^ItemID\./, '')) ?? value;
  };
}
