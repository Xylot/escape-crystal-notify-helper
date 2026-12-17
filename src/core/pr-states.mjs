import {readRaw, readTable} from './plugin/read.mjs';
import {fieldValues} from './plugin/proposal.mjs';
import {entranceLayout, baseOf, draftModel} from './drafts.mjs';
import {coverageOnly} from './plugin/types.mjs';

// Before and after views of each changed area, read from the plugin's own text
// so a PR shows what the plugin will do, including rules the helper keeps but
// doesn't edit.

/** A plain, serializable view of an area model. */
/** @returns {any} */
export function reviewState(area) {
  if (!area) return null;
  const fields = fieldValues(area);
  return {id: area.id, type: area.type, ...fields,
    layout: entranceLayout(fields.entrance),
    rules: [...area.rules, ...(area.entrance?.rules ?? [])].map(rule => rule.description ?? rule.text),
    preserved: [...area.preserved, ...(area.entrance?.preserved ?? [])].map(item => item.text),
    safeguard: area.safeguard ? area.safeguard.name : null};
}

/** Before and after views of a draft, for the editor's review and the PR models. */
/** @returns {{before: any, after: any}} */
export function draftStates(draft) {
  const base = baseOf(draft);
  const after = {...draftModel(draft), rules: base?.rules ?? [], preserved: base?.preserved ?? [], safeguard: base?.safeguard ?? null};
  return {before: reviewState(base), after: reviewState(after)};
}

/**
 * {id: {before, after}} for each change. `after` comes from the source the
 * proposal produced, so it is exactly what the PR commits.
 */
export function proposalStates(changes, afterSource, beforeSource = null) {
  // A draft can predate unrelated upstream edits. Compare against the same
  // commit used for the patch, including those edits on both sides.
  const upstream = beforeSource == null ? null : new Map(readTable(beforeSource).areas.map(area => [area.id,area]));
  const after = new Map(readTable(afterSource).areas.map(area => [area.id, area]));
  return Object.fromEntries(changes.map(change => {
    let before = null;
    try { before = upstream ? reviewState(upstream.get(change.id)) : change.baseRaw ? reviewState(readRaw(change.baseRaw)) : null; }
    catch { throw new Error(`Conflict: ${change.id} has an unreadable original entry. Sync the plugin.`); }
    return [change.id, {before, after: change.action === 'remove' ? null : reviewState(after.get(change.id))}];
  }));
}

const DEATH = {ALL_HARDCORE: 'Every hardcore account', GROUP_HARDCORE_ONLY: 'Group hardcore only', SAFE: 'Safe for everyone'};
const LAYOUT = {inside: 'Inside the area', dangerous: 'Dangerous approach', lobby: 'Safe lobby; only the entrance warns'};
const seconds = value => value == null ? 'Plugin default' : `${value} seconds`;
const floors = state => [state.planeAll != null ? `floor ${state.planeAll} everywhere` : null, ...Object.entries(state.planeByRegion ?? {}).map(([r, p]) => `region ${r}: floor ${p}`)].filter(Boolean);

/** The lines a reviewer reads, in plain words. */
/** @param {any} state @returns {[string, string][]} */
export function stateLines(state) {
  const e = state.entrance;
  return [
    ['Name', state.name],
    ['Dangerous for', DEATH[state.deathType]],
    ['Only inside an instance', state.onlyInInstance ? 'Yes' : 'No'],
    // Dungeons and minigames only show these when their entry actually sets them.
    ...[
      ['Teleport disabled', state.teleportDisabled ? 'Yes' : 'No', state.teleportDisabled],
      ['Crystal limit', seconds(state.crystalLimit), state.crystalLimit != null],
      ['Side panel icon', state.icon ?? 'None', state.icon != null],
      ['Removed by quest', state.untilQuest?.replace(/^Quest\./, '').replaceAll('_', ' ').toLowerCase() ?? 'None', state.untilQuest != null],
    ].filter(([, , set]) => set || !coverageOnly(state)).map(([label, value]) => [label, value]),
    ['Regions', state.regions.join(', ')],
    ['Warns only in chunks', state.warnChunks?.join(', ') ?? 'Whole regions'],
    ['Never warns in chunks', state.excludeChunks.join(', ') || 'None'],
    ['Floor rules', floors(state).join('; ') || 'Every floor'],
    ...(e || !coverageOnly(state) ? [['Entrance', e ? `${LAYOUT[state.layout]} · ${e.kind.replaceAll('_', ' ').toLowerCase()} ${e.ids.join(', ')}` : 'None']] : []),
    ...(e ? [
      ['Entrance regions', e.regions.join(', ') || 'The area’s own'],
      ['Entrance warns only in chunks', e.warnChunks?.join(', ') ?? (e.regions.length ? 'Whole regions' : '—')],
      ['Detection chunks', e.foundInChunks?.join(', ') ?? 'Anywhere in its regions'],
      ['Keep “Enter” first', e.prioritized ? 'Yes' : 'No'],
      ['Warning text under the entrance', e.overlayText ? 'Yes' : 'No'],
      ['One warning for side-by-side objects', e.sharedText ? 'Yes' : 'No'],
      ['Inside direction', e.direction?.replaceAll('_', ' ').toLowerCase() ?? 'Not set'],
      ['Entrance floor', e.plane ?? 'Any'],
      ['Only while the player is in', e.onlyInRegions?.join(', ') ?? 'Anywhere'],
      ['Only while carrying', e.carrying?.join(', ') || 'Nothing needed'],
    ] : []),
    ...state.rules.map(rule => ['Kept as written', rule]),
  ].map(([label, value]) => [label, String(value)]);
}

/** Lines that differ between two states, for the PR's “What changes” list. */
export function stateDifferences(before, after) {
  const a = new Map(before ? stateLines(before) : []), b = new Map(after ? stateLines(after) : []);
  const added = [], removed = [];
  for (const [label, value] of b) if (a.get(label) !== value) added.push(`${label}: ${value}`);
  for (const [label, value] of a) if (b.get(label) !== value) removed.push(`${label}: ${value}`);
  return {added, removed};
}
