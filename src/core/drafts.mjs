import {readRaw, readTable, emptyEntrance} from './plugin/read.mjs';
import {writeEntry} from './plugin/write.mjs';
import {buildChange, buildProposal, applyProposal, diffFields, fieldValues} from './plugin/proposal.mjs';
import {AREA_KEYS} from './plugin/validate.mjs';
import {authorsEntrance, areaId, areaType} from './plugin/types.mjs';
import {AREAS_PATH} from './plugin/layout.mjs';
import {chunkOrigin, regionId} from './coordinates.mjs';

// A draft is an area model being edited: the plugin's own fields, plus the
// entry it started from (baseRaw, null for a new area) and a few UI-only
// fields. A draft for an existing entry holds every field, so the editor shows
// what the plugin does today; exporting sends only the fields that differ.

export const UI_KEYS = ['editFlow', 'setupProgress', 'entranceSetupProgress', 'objectChunks', 'entranceViewPlane', 'needsReview', 'layoutChoice'];
const clone = value => value == null ? value : structuredClone(value);
const pick = (value, keys) => Object.fromEntries(keys.map(key => [key, clone(value[key])]));
const ZERO_COMMIT = '0'.repeat(40);

const baseCache = new Map();
/** The model of the entry a draft started from, or null. */
/** @param {any} draft @returns {import('../types').Area|null} */
export function baseOf(draft) {
  if (!draft?.baseRaw) return null;
  if (!baseCache.has(draft.baseRaw)) {
    if (baseCache.size > 200) baseCache.clear();
    baseCache.set(draft.baseRaw, readRaw(draft.baseRaw));
  }
  return baseCache.get(draft.baseRaw);
}

export function blankFields(name = '') {
  return {name, deathType: 'ALL_HARDCORE', regions: [], warnChunks: null, excludeChunks: [], planeAll: null, planeByRegion: {},
    onlyInInstance: false, teleportDisabled: false, untilQuest: null, icon: null, crystalLimit: null, entrance: null};
}

/** A draft showing an entry exactly as the plugin has it. */
/** @param {import('../types').Area} area @returns {import('../types').Draft} */
export function draftFromArea(area) {
  return {id: area.id, type: area.type, baseRaw: area.raw, ...pick(area, AREA_KEYS)};
}

/** A draft for an area the plugin doesn't have yet. */
/** @param {{id: string, type: import('../types').AreaType, name: string, regions?: number[]}} options @returns {import('../types').Draft} */
export function newDraft({id, type, name, regions = []}) {
  return {id, type, baseRaw: null, ...blankFields(name), regions: [...regions]};
}

/** Set up a supported area again from empty answers; it still updates the same entry. */
/** @param {import('../types').Boss} row @param {import('../types').Draft|undefined} previous @returns {import('../types').Draft} */
export function freshDraft(row, previous) {
  return {...newDraft({id: row.id, type: row.type, name: row.name}), baseRaw: previous?.baseRaw ?? row.entry?.raw ?? null, editFlow: 'fresh'};
}

/**
 * The enum constant the draft writes. An area the plugin already has keeps its
 * own, because it keys players' saved settings; a new area's follows its name,
 * so renaming it before it is added renames the constant too.
 */
export function entryId(draft) {
  if (draft.baseRaw) return draft.id;
  const id = areaId(draft.name ?? '', draft.type);
  return id === areaType(draft.type)?.prefix ? draft.id : id;
}

/** The area model a draft describes, for the writer and validator. */
export function draftModel(draft) {
  const base = baseOf(draft);
  const model = {...pick(draft, AREA_KEYS), id: entryId(draft), type: draft.type};
  if (model.entrance) model.entrance = {...emptyEntrance(model.entrance.kind), ...(base?.entrance ?? {}), ...model.entrance};
  return model;
}

export const draftChange = draft => buildChange(draftModel(draft), baseOf(draft));

/** Fields that differ from the plugin's entry; every field for a new area. */
export function draftDiff(draft) {
  const base = baseOf(draft);
  return base ? diffFields(base, draftModel(draft)) : fieldValues(draftModel(draft));
}

export const SECTIONS = {
  details: ['name', 'deathType', 'icon', 'crystalLimit', 'teleportDisabled', 'untilQuest'],
  coverage: ['regions', 'warnChunks', 'excludeChunks', 'planeAll', 'planeByRegion', 'onlyInInstance'],
  entrance: ['entrance'],
};
export function changedSections(draft) {
  if (!draft.baseRaw) return Object.keys(SECTIONS);
  const diff = Object.keys(draftDiff(draft));
  return Object.entries(SECTIONS).filter(([, keys]) => keys.some(key => diff.includes(key))).map(([section]) => section);
}
/** True when the draft changes nothing, so it needn't be kept. */
export const unchanged = draft => !!draft.baseRaw && draft.editFlow !== 'fresh' && !Object.keys(draftDiff(draft)).length;

const inRegions = (chunks, regions) => chunks.filter(id => Number.isInteger(id) && id >= 0 && id <= 4194303 && regions.includes(chunkRegion(id)));
export const chunkRegion = id => { const p = chunkOrigin(id); return regionId(p.x, p.y); };

/** Apply a change, keeping chunk and floor rules inside the regions they belong to. */
/** @template T @param {T} draft @param {Partial<T>} change @returns {T} */
export function mergeDraft(draft, change) {
  const next = {...draft, ...change};
  if ('regions' in change) {
    if (next.warnChunks && !('warnChunks' in change)) { const kept = inRegions(next.warnChunks, next.regions); next.warnChunks = kept.length ? kept : null; }
    if (!('excludeChunks' in change)) next.excludeChunks = inRegions(next.excludeChunks ?? [], next.regions);
    if (!('planeByRegion' in change)) next.planeByRegion = Object.fromEntries(Object.entries(next.planeByRegion ?? {}).filter(([region]) => next.regions.includes(Number(region))));
  }
  if (change.entrance && draft.entrance && change.entrance.regions !== draft.entrance.regions && next.entrance.warnChunks && !('warnChunks' in change.entrance && change.entrance.warnChunks !== draft.entrance.warnChunks)) {
    const kept = inRegions(next.entrance.warnChunks, next.entrance.regions);
    next.entrance = {...next.entrance, warnChunks: kept.length ? kept : null};
  }
  return next;
}

export const editEntrance = (draft, change) => mergeDraft(draft, {entrance: {...(draft.entrance ?? emptyEntrance()), ...change}});

// ---- How the entrance relates to the area ----

/**
 * inside     the entrance stands in the area's own regions, such as a gate
 *            inside the arena; it has no regions of its own
 * dangerous  the way in is dangerous too: the entrance's regions warn
 * lobby      the way in is safe: only the entrance itself warns
 */
export const ENTRANCE_LAYOUTS = ['inside', 'dangerous', 'lobby'];
/** @param {any} entrance @returns {import('../types').EntranceLayout|null} */
export function entranceLayout(entrance) {
  if (!entrance) return null;
  if (!entrance.regions?.length) return 'inside';
  return entrance.onlyEntranceWarns ? 'lobby' : 'dangerous';
}
/**
 * The layout the editor shows: the entrance's own, or the one the contributor
 * chose while its way-in regions aren't set yet.
 * @returns {import('../types').EntranceLayout|null}
 */
export function draftLayout(draft) {
  if (draft.entrance?.regions?.length) return entranceLayout(draft.entrance);
  return draft.layoutChoice ?? (draft.entrance ? 'inside' : null);
}

/** The entrance with a layout applied. `approach` is used when the entrance has no regions yet. */
/** @param {import('../types').AreaEntrance|null|undefined} entrance @param {string} layout @param {number[]} [approach] @returns {import('../types').AreaEntrance} */
export function withLayout(entrance, layout, approach = []) {
  const base = entrance ?? emptyEntrance();
  if (layout === 'inside') return {...base, regions: [], warnChunks: null, onlyEntranceWarns: false};
  const regions = base.regions.length ? base.regions : [...approach];
  return {...base, regions, onlyEntranceWarns: layout === 'lobby', warnChunks: layout === 'lobby' ? null : base.warnChunks};
}

// ---- Checking and previewing ----

/** The entry this draft writes, or the reason it can't. */
export function previewEntry(draft, {entranceId} = {}) {
  try { return writeEntry(draftModel(draft), {base: baseOf(draft)?.raw ?? null, ...(entranceId ? {entranceId} : {})}).raw; }
  catch (error) { return error.message; }
}

/**
 * Every problem with exporting these drafts against the plugin's current
 * source: field errors, conflicts and table-wide rules. '' when ready.
 */
export function exportProblem(snapshot, drafts, options = {}) {
  if (!drafts.length) return 'Choose at least one draft to export.';
  const source = snapshot.sources?.[AREAS_PATH] ?? null;
  if (!source) return 'Sync the plugin before exporting.';
  for (const draft of drafts) {
    if (authorsEntrance(draft) === false && draft.entrance && !baseOf(draft)?.entrance) return `${draft.name}: dungeons, minigames and areas don’t have entrances in the helper.`;
  }
  try {
    applyProposal(source, buildProposal({baseCommit: snapshot.baseCommit ?? ZERO_COMMIT, changes: drafts.map(draftChange)}), options);
    return '';
  } catch (error) { return error.message; }
}

/**
 * New-area drafts whose area the plugin now has, added since the draft was
 * started. They can't be exported as new areas any more.
 * @template {{id: string, baseRaw?: string|null}} T @param {any} snapshot @param {T[]} drafts @returns {T[]}
 */
export function addedUpstream(snapshot, drafts) {
  const source = snapshot.sources?.[AREAS_PATH] ?? null;
  if (!source) return [];
  let ids;
  try { ids = new Set(readTable(source).areas.map(area => area.id)); } catch { return []; }
  return drafts.filter(draft => !draft.baseRaw && (ids.has(draft.id) || ids.has(entryId(draft))));
}

/** Warnings, such as a crystal limit that has no effect, for drafts that are otherwise ready. */
export function exportWarnings(snapshot, drafts, options = {}) {
  const source = snapshot.sources?.[AREAS_PATH] ?? null;
  if (!source) return [];
  try { return applyProposal(source, buildProposal({baseCommit: snapshot.baseCommit ?? ZERO_COMMIT, changes: drafts.map(draftChange)}), options).warnings; }
  catch { return []; }
}

/** The proposal for these drafts. Throws with the reason when they can't be exported. */
export function draftProposal(snapshot, drafts) {
  if (!/^[a-f0-9]{40}$/.test(snapshot.baseCommit ?? '')) throw new Error('Sync the plugin before exporting: a verified plugin commit is required.');
  return buildProposal({baseCommit: snapshot.baseCommit, changes: drafts.map(draftChange)});
}

/** Drop UI-only fields, for the parts of a draft that are saved with a change. */
export function stripUi(draft) {
  const result = {...draft};
  for (const key of UI_KEYS) delete result[key];
  return result;
}
