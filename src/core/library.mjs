import {bossKey, supportFor, AREA_WIKI_TITLES} from './catalog.mjs';
import {DUNGEON_ALIASES} from './dungeons.mjs';
import {typeOf, areaType, coverageOnly} from './plugin/types.mjs';

// The library joins the wiki's encounters with the plugin's areas. Each row is
// one thing a contributor can open: a wiki encounter (with the plugin area that
// covers it, if any), a plugin area the wiki lists nowhere, or a draft.

const EXCLUDED_ENCOUNTERS = new Map([
  ...['Callisto', 'Chaos Elemental', 'Chaos Fanatic', 'Scorpia', 'Venenatis', "Vet'ion", 'Revenant maledictus'].map(name => [bossKey(name), 'Beyond the Escape Crystal’s Wilderness level limit.']),
  ...['Gemstone Crab', 'Tempoross'].map(name => [bossKey(name), 'This encounter is not dangerous.']),
  [bossKey("Phosani's Nightmare"), 'Already covered by existing plugin support.'],
]);
export function encounterExclusion(boss) {
  return [boss.name, boss.wikiTitle, boss.id?.replace(/^BOSS_/, '')].filter(Boolean).map(name => EXCLUDED_ENCOUNTERS.get(bossKey(name))).find(Boolean) ?? null;
}

/** The library collection an area belongs to, from its type. */
const typeCategories = value => {
  const type = typeOf(value);
  return type === 'BOSS' ? null : [areaType(type).collection];
};
const wikiTitleOf = area => AREA_WIKI_TITLES[area.id] ?? DUNGEON_ALIASES[area.id] ?? area.name;

function row(wiki, area) {
  const base = wiki ?? {id: area.id, name: area.name, wikiTitle: wikiTitleOf(area), maps: [], links: [], warnings: [], categories: []};
  return {
    ...base,
    id: area?.id ?? base.id, type: area?.type ?? typeOf(base), name: area?.name ?? base.name, wikiTitle: base.wikiTitle,
    entry: area ?? null, regions: area ? [...area.regions] : base.regions ?? [],
    // A location drawn away from its real position would pin and suggest the
    // wrong region, so the editor never uses it; the Sources panel lists it.
    maps: (base.maps ?? []).filter(m => !m.moved), movedMaps: (base.maps ?? []).filter(m => m.moved),
    links: base.links ?? [], warnings: base.warnings ?? [],
    categories: typeCategories(area ?? base) ?? base.categories ?? [], locationTitles: base.locationTitles ?? [],
  };
}

export function buildLibrary(candidates, imports, areas, drafts) {
  return createLibraryResolver(candidates, imports, areas)(drafts);
}

// Support matching depends on the plugin and the wiki, not on drafts, so it's computed once.
export function createLibraryResolver(candidates, imports, areas) {
  const isRaid = value => typeOf(value) === 'RAID';
  const raidKeys = new Set([...candidates, ...imports, ...areas].filter(isRaid).flatMap(raid => [raid.name, raid.wikiTitle].filter(Boolean).map(bossKey)));
  // A boss is a raid member only through explicit wiki section membership, never a shared location.
  const raidMembers = new Set([...candidates, ...imports].filter(b => !isRaid(b) && (b.raidTitle || b.categories?.some(c => raidKeys.has(bossKey(c))))).flatMap(b => [b.name, b.wikiTitle].filter(Boolean).map(bossKey)));
  const isRaidMember = b => !isRaid(b) && !b.entry && (b.raidTitle || [b.name, b.wikiTitle].filter(Boolean).some(name => raidMembers.has(bossKey(name))));
  const input = new Map(candidates.map(b => [b.id, b]));
  imports.forEach(b => input.set(b.id, {...input.get(b.id), ...b}));
  const rows = new Map(), used = new Set();
  for (const wiki of input.values()) {
    const type = typeOf(wiki), place = type === 'DUNGEON' || type === 'AREA';
    const support = place
      // A dungeon or area is covered by its own area of that type, or by an encounter of the
      // same name (the Barrows crypts are the Barrows boss area); only the former is its entry.
      ? [...areas.filter(a => a.type === type && (a.id === wiki.id || bossKey(wikiTitleOf(a)) === bossKey(wiki.wikiTitle) || bossKey(a.name) === bossKey(wiki.name))),
        ...supportFor(wiki, areas.filter(a => a.type !== type))]
      : supportFor(wiki, areas);
    // The same enum constant is the strongest match: a different one would collide with it on export.
    const direct = areas.find(a => a.id === wiki.id && typeOf(a) === type)
      ?? support.find(a => (!place || a.type === type) && (bossKey(a.name) === bossKey(wiki.name) || bossKey(wikiTitleOf(a)) === bossKey(wiki.wikiTitle)));
    if (direct && !support.includes(direct)) support.unshift(direct);
    if (direct) used.add(direct.id);
    const next = {...row(wiki, direct), supportKnown: areas.length > 0, supportedBy: support.map(a => ({id: a.id, name: a.name}))};
    if (!rows.has(next.id) || direct) rows.set(next.id, next);
  }
  for (const area of areas) {
    if (used.has(area.id) || rows.has(area.id)) continue;
    rows.set(area.id, {...row(null, area), supportKnown: true, supportedBy: [{id: area.id, name: area.name}]});
  }
  return drafts => {
    const merged = new Map(rows);
    for (const draft of Object.values(drafts)) {
      if (merged.has(draft.id)) continue;
      merged.set(draft.id, {id: draft.id, type: draft.type, name: draft.name, wikiTitle: draft.name, entry: null, regions: [...draft.regions],
        maps: [], links: [], warnings: ['Not in the current catalog. Review its changes.'], categories: typeCategories(draft) ?? [], supportedBy: [], supportKnown: areas.length > 0});
    }
    return [...merged.values()].filter(b => !isRaidMember(b) && !encounterExclusion(b)).sort((a, b) => a.name.localeCompare(b.name));
  };
}

/** Whether the plugin already covers this row. */
export const isSupported = row => !!row.entry || !!row.supportedBy?.length;

/**
 * Whether a row shows in the library before any search or collection is chosen.
 * The default view is for repeatable encounters: one-off quest or event bosses
 * and coverage-only areas live in their collections. A supported area is always
 * shown, so a boss that is also a quest boss, such as Vorkath, is never hidden.
 */
export function inDefaultView(row) {
  if (isSupported(row)) return true;
  const oneOff = !!row.categories?.length && row.categories.every(c => /quest|event/i.test(c));
  return !coverageOnly(row) && !oneOff;
}

/** Case-insensitive search over the name and the wiki title. */
export function matchesQuery(row, query) {
  const q = String(query ?? '').trim().toLowerCase();
  return !q || row.name.toLowerCase().includes(q) || !!row.wikiTitle?.toLowerCase().includes(q);
}
