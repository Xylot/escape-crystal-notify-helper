import {FORMAT, PLUGIN_REPO, PROPOSAL_VERSION, AREAS_PATH} from './layout.mjs';
import {ROWS} from './schema.mjs';
import {readRaw, readTable} from './read.mjs';
import {applyChanges} from './write.mjs';
import {AREA_KEYS, ENTRANCE_KEYS, validateChange, validateFields, validateTable, newIssues} from './validate.mjs';

// A proposal carries the fields a person changed, never Java. The worker
// writes the Java from the plugin's current source, so a proposal made before
// an unrelated upstream edit still applies; one that touches a field changed
// upstream is a conflict the person resolves in the helper.
//
//   {version: 5, format, schemaHash, repository, baseCommit, changes: [
//     {id, type, action: 'add',    baseRaw: null, fields: {…every field}},
//     {id, type, action: 'edit',   baseRaw, fields: {…changed fields; entrance: {…changed entrance fields} | null}},
//     {id, type, action: 'remove', baseRaw}]}

function fnv(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 0x01000193) >>> 0; }
  return hash.toString(16).padStart(8, '0');
}
/** Changes whenever the fields a proposal may carry, or how they are written, change. */
export const SCHEMA_HASH = fnv(JSON.stringify([FORMAT, AREA_KEYS, ENTRANCE_KEYS,
  Object.entries(ROWS).map(([chain, rows]) => rows.map(r => [chain, r.method, r.field, r.editable, r.rank]))]));

const numbers = values => [...new Set((values ?? []).map(Number))].sort((a, b) => a - b);
const optional = values => values?.length ? numbers(values) : null;
const sortedObject = value => Object.fromEntries(Object.entries(value ?? {}).map(([k, v]) => [Number(k), v]).sort(([a], [b]) => a - b));
const AREA_NORMAL = {
  name: v => v, icon: v => v ?? null, crystalLimit: v => v ?? null, teleportDisabled: v => !!v, deathType: v => v ?? 'ALL_HARDCORE', onlyInInstance: v => !!v,
  regions: numbers, planeAll: v => v ?? null, planeByRegion: sortedObject, warnChunks: optional, excludeChunks: numbers, untilQuest: v => v ?? null,
};
const ENTRANCE_NORMAL = {
  kind: v => v, ids: v => (v ?? []).map(String), regions: numbers, warnChunks: optional, onlyEntranceWarns: v => !!v, prioritized: v => !!v, overlayText: v => !!v,
  foundInChunks: optional, direction: v => v ?? null, plane: v => v ?? null, onlyInRegions: optional,
  carrying: v => [...new Set((v ?? []).map(String))], sharedText: v => !!v,
};

/** The fields a proposal may carry, normalized so equal settings compare equal. */
export function fieldValues(model) {
  const fields = Object.fromEntries(Object.entries(AREA_NORMAL).map(([key, f]) => [key, f(model[key])]));
  fields.entrance = model.entrance ? Object.fromEntries(Object.entries(ENTRANCE_NORMAL).map(([key, f]) => [key, f(model.entrance[key])])) : null;
  return fields;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** The fields that differ, with only the changed entrance fields when both have one. */
export function diffFields(base, next) {
  const a = fieldValues(base), b = fieldValues(next), diff = {};
  for (const key of Object.keys(AREA_NORMAL)) if (!same(a[key], b[key])) diff[key] = b[key];
  if (!a.entrance || !b.entrance) { if (!same(a.entrance, b.entrance)) diff.entrance = b.entrance; }
  else {
    const entrance = {};
    for (const key of Object.keys(ENTRANCE_NORMAL)) if (!same(a.entrance[key], b.entrance[key])) entrance[key] = b.entrance[key];
    if (Object.keys(entrance).length) diff.entrance = entrance;
  }
  return diff;
}
/** Field paths a diff touches, such as regions or entrance.direction. */
const paths = diff => Object.entries(diff).flatMap(([key, value]) => key === 'entrance' && value ? Object.keys(value).map(k => `entrance.${k}`) : [key]);

/**
 * The change for one area. `base` is the entry's model as the person last
 * synced it (null for a new area); `next` is their edited model.
 */
export function buildChange(next, base) {
  if (!base) return {id: next.id, type: next.type, action: 'add', baseRaw: null, fields: fieldValues(next)};
  if (next === null) return {id: base.id, type: base.type, action: 'remove', baseRaw: base.raw};
  return {id: base.id, type: base.type, action: 'edit', baseRaw: base.raw, fields: diffFields(base, next)};
}

export function buildProposal({baseCommit, changes}) {
  return validateProposal({version: PROPOSAL_VERSION, format: FORMAT, schemaHash: SCHEMA_HASH, repository: PLUGIN_REPO, baseCommit,
    changes: changes.filter(c => c.action !== 'edit' || Object.keys(c.fields).length)});
}

export function validateProposal(proposal) {
  if (proposal?.version !== PROPOSAL_VERSION) throw new Error(proposal?.version < PROPOSAL_VERSION
    ? 'This proposal was made by an older version of the helper. Open the helper again and export your drafts once more.'
    : 'Unsupported proposal version.');
  if (proposal.format !== FORMAT || proposal.repository !== PLUGIN_REPO) throw new Error('This proposal is for a different plugin table.');
  if (proposal.schemaHash !== SCHEMA_HASH) throw new Error('The helper changed since this proposal was made. Reload the helper and export again.');
  if (!/^[a-f0-9]{40}$/.test(proposal.baseCommit ?? '')) throw new Error('Sync the plugin before exporting: a verified plugin commit is required.');
  if (!Array.isArray(proposal.changes) || !proposal.changes.length || proposal.changes.length > 100) throw new Error('A proposal holds 1–100 changes.');
  const ids = new Set();
  for (const change of proposal.changes) {
    validateChange(change);
    if (ids.has(change.id)) throw new Error(`${change.id} is in the proposal twice.`);
    ids.add(change.id);
  }
  return proposal;
}

/**
 * Apply a proposal to the plugin's current table source. Upstream edits to
 * fields the proposal doesn't touch are kept; overlapping ones are refused.
 * The result must pass every table-wide rule it didn't already fail.
 * Returns {files: {[path]: text}, report, warnings}.
 */
export function applyProposal(source, proposal, {entranceId, resolveId} = {}) {
  validateProposal(proposal);
  const table = readTable(source);
  const current = new Map(table.areas.map(a => [a.id, a]));
  const conflicts = [];
  for (const change of proposal.changes) {
    const now = current.get(change.id);
    if (change.action === 'add') { if (now) conflicts.push(`${change.id} was added to the plugin since you started. Open it in the helper and merge your settings.`); continue; }
    if (!now) { conflicts.push(`${change.id} was removed from the plugin since you started.`); continue; }
    if (now.raw === change.baseRaw.replaceAll('\r\n', '\n')) continue;
    if (change.action === 'remove') { conflicts.push(`${change.id} changed upstream since you chose to remove it.`); continue; }
    const upstream = new Set(paths(diffFields(readRaw(change.baseRaw), now)));
    const overlap = paths(change.fields).filter(path => upstream.has(path) || (path === 'entrance' && [...upstream].some(p => p.startsWith('entrance'))) || (path.startsWith('entrance.') && upstream.has('entrance')));
    if (overlap.length) conflicts.push(`${change.id}: ${overlap.join(', ')} also changed upstream. Sync the plugin and review your draft.`);
  }
  if (conflicts.length) throw new Error(`Conflict: ${conflicts.join(' ')}`);

  const changes = proposal.changes.map(change => {
    if (change.action !== 'add') return change;
    return {...change, model: {...change.fields, id: change.id, type: change.type}};
  });
  const {source: next, report} = applyChanges(source, changes, {entranceId});
  const after = readTable(next);
  // Each edited entry, as written, must still hold valid values.
  for (const change of proposal.changes) {
    if (change.action === 'remove') continue;
    const model = after.areas.find(a => a.id === change.id);
    const {entrance, ...fields} = fieldValues(model);
    validateFields(change.id, {...fields, entrance});
  }
  const issues = newIssues(validateTable(table.areas, {resolveId}), validateTable(after.areas, {resolveId}));
  const errors = issues.filter(i => i.level === 'error');
  if (errors.length) throw new Error(errors.map(i => i.message).join(' '));
  return {files: {[AREAS_PATH]: next}, report, warnings: issues.filter(i => i.level === 'warning')};
}
