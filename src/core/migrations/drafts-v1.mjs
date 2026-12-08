import {draftFromArea, newDraft} from '../drafts.mjs';
import {emptyEntrance} from '../plugin/read.mjs';
import {typeOf} from '../plugin/types.mjs';

// Drafts saved by the helper before the plugin's area table (workspace v1,
// proposals up to v4). Each becomes a v5 draft. Drafts of existing entries
// start from the plugin's current entry, so they are marked for review: the
// old baseline can't be compared with the new table.

const DEATH = {UNSAFE: 'ALL_HARDCORE', UNSAFE_HCGIM: 'GROUP_HARDCORE_ONLY', SAFE: 'SAFE'};
const KIND = {GAME_OBJECT: 'OBJECT', NPC: 'NPC', ANY: 'OBJECT_OR_NPC'};
const PLANE = {GROUND: 0, FIRST_FLOOR: 1, SECOND_FLOOR: 2};
const TYPE = {BOSSES: 'BOSS', RAIDS: 'RAID', DUNGEONS: 'DUNGEON'};
const list = values => Array.isArray(values) && values.length ? [...values] : null;

function entranceOf(old) {
  const config = old.entrance;
  const hasArea = old.entranceRegion !== undefined || old.entranceNotifyChunks?.length;
  if (!config?.ids?.length && !hasArea) return undefined;
  const entrance = emptyEntrance(KIND[config?.objectType] ?? 'OBJECT');
  if (config) {
    entrance.ids = config.ids.map(String);
    entrance.foundInChunks = list(config.chunks);
    entrance.prioritized = (config.overlay ?? old.entranceOverlay) === 'PRIORITIZED_WITH_HIGHLIGHT';
    entrance.direction = config.direction || null;
    entrance.plane = PLANE[config.plane] ?? null;
  }
  // Old drafts kept the approach as one region plus chunks that warn.
  if (!(old.bossInstanced ?? config?.bossInstanced)) {
    const chunks = old.entranceNotifyChunks ?? [];
    const regions = [...new Set([...(old.entranceRegion !== undefined ? [old.entranceRegion] : []), ...chunks.map(id => (((id >> 11) >> 3) << 8) | ((id & 2047) >> 3))])];
    entrance.regions = regions.sort((a, b) => a - b);
    entrance.warnChunks = list(chunks);
    entrance.onlyEntranceWarns = old.entranceDangerous === false;
  }
  return entrance;
}

/**
 * One old draft. `areas` is the current table; `_ENTRANCE` drafts are folded
 * into their area by migrateWorkspace.
 */
/**
 * Old drafts could share a region between the arena and the way in; the table
 * now refuses that. Those regions belong to the area, and a way in with none
 * left is an entrance inside the area.
 */
function separateApproach(draft) {
  const entrance = draft.entrance;
  if (!entrance?.regions?.length) return draft;
  const regions = entrance.regions.filter(r => !draft.regions.includes(r));
  if (regions.length === entrance.regions.length) return draft;
  const inRegions = id => regions.includes((((id >> 11) >> 3) << 8) | ((id & 2047) >> 3));
  const warn = entrance.warnChunks?.filter(inRegions) ?? null;
  draft.entrance = {...entrance, regions, warnChunks: regions.length && warn?.length ? warn : null, onlyEntranceWarns: regions.length ? entrance.onlyEntranceWarns : false};
  draft.needsReview = true;
  return draft;
}

export function migrateDraft(old, areas) {
  const type = TYPE[old.regionType] ?? typeOf(old);
  const current = areas.find(a => a.id === old.id);
  const draft = current ? draftFromArea(current) : newDraft({id: old.id, type, name: old.name});
  draft.name = old.name ?? draft.name;
  draft.deathType = DEATH[old.deathType] ?? draft.deathType;
  if (Array.isArray(old.regions)) draft.regions = [...old.regions].sort((a, b) => a - b);
  if (old.chunks !== undefined) draft.warnChunks = list(old.chunks);
  if (old.recommendedSeconds != null && (!current || old.recommendedSeconds !== old.metadataBase?.recommendedSeconds)) draft.crystalLimit = old.recommendedSeconds;
  if (old.petIcon && (!current || old.petIcon !== old.metadataBase?.petIcon)) draft.icon = old.petIcon;
  if (old.bossInstanced !== undefined || old.entrance?.bossInstanced !== undefined) draft.onlyInInstance = !!(old.bossInstanced ?? old.entrance?.bossInstanced);
  const entrance = entranceOf(old);
  if (entrance) draft.entrance = current?.entrance ? {...current.entrance, ...entrance, ids: entrance.ids.length ? entrance.ids : current.entrance.ids} : entrance;
  if (current) draft.needsReview = true;
  return separateApproach(draft);
}

/** A saved v1 workspace's drafts as v5 drafts. */
/** @returns {{drafts: Record<string, import('../../types').Draft>, notes: string[]}} */
export function migrateWorkspace(saved, areas) {
  const drafts = {}, notes = [];
  const old = Object.values(saved?.drafts ?? {});
  for (const draft of old) {
    if (draft.id?.endsWith('_ENTRANCE')) continue;
    try { drafts[draft.id] = migrateDraft(draft, areas); }
    catch (error) { notes.push(`${draft.name ?? draft.id}: ${error.message}`); }
  }
  // A separately saved entrance draft becomes its area's entrance.
  for (const draft of old.filter(d => d.id?.endsWith('_ENTRANCE'))) {
    const parent = draft.id.replace(/_ENTRANCE$/, '');
    const target = drafts[parent] ?? (areas.some(a => a.id === parent) ? migrateDraft({id: parent}, areas) : null);
    if (!target) { notes.push(`${draft.name}: its area is no longer in the plugin, so this entrance draft was dropped.`); continue; }
    const entrance = target.entrance ?? emptyEntrance();
    target.entrance = {...entrance, regions: [...draft.regions].sort((a, b) => a - b), warnChunks: list(draft.chunks), onlyEntranceWarns: draft.deathType === 'SAFE'};
    target.needsReview = true;
    drafts[parent] = separateApproach(target);
  }
  return {drafts, notes};
}
