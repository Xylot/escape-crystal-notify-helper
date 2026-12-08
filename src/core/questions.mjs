import {CRYSTAL_LIMIT} from './plugin/layout.mjs';
import {isEncounter, authorsEntrance} from './plugin/types.mjs';
import {entranceLayout} from './drafts.mjs';

// The questions the editor asks, as data. The guided flow shows them one at a
// time; the section editor shows them together. Labels are what players see in
// game, not what the plugin's builder calls them.

export const DEATH_CHOICES = [
  {value: 'ALL_HARDCORE', title: 'Every hardcore account', description: 'Hardcore ironmen and hardcore group ironmen lose their status here.'},
  {value: 'GROUP_HARDCORE_ONLY', title: 'Hardcore group ironmen only', description: 'A death here only costs a hardcore group its status.'},
  {value: 'SAFE', title: 'Safe for everyone', description: 'Nobody loses hardcore status here.'},
];

export const LAYOUT_CHOICES = [
  {value: 'inside', title: 'Inside the area', description: 'The way in stands in the area itself, such as a gate inside the arena.'},
  {value: 'dangerous', title: 'Dangerous approach', description: 'Walking up to the entrance is already dangerous, so its surroundings warn too.'},
  {value: 'lobby', title: 'Safe lobby', description: 'The area around the entrance is safe. Only the entrance itself warns.'},
];

export const DIRECTION_CHOICES = [
  {value: 'NORTHWARD', label: 'North', short: 'N'},
  {value: 'EASTWARD', label: 'East', short: 'E'},
  {value: 'SOUTHWARD', label: 'South', short: 'S'},
  {value: 'WESTWARD', label: 'West', short: 'W'},
];

export const KIND_CHOICES = [
  {value: 'OBJECT', label: 'Object', description: 'A door, cave, ladder or other scenery.'},
  {value: 'NPC', label: 'NPC', description: 'A character players talk to or use to enter.'},
  {value: 'OBJECT_OR_NPC', label: 'Either', description: 'The ID can appear as an object or an NPC.'},
];

/** Which guided steps an area type has. */
export function guidedSteps(value) {
  return authorsEntrance(value) ? ['details', 'coverage', 'entrance', 'review'] : ['coverage', 'review'];
}

/**
 * Whether the crystal limit does anything for this draft, and why not.
 * It only applies to an encounter with an entrance that the crystal can
 * teleport out of.
 */
export function crystalLimitState(draft) {
  if (!isEncounter(draft)) return {applies: false, shown: false, reason: 'Only bosses and raids have a crystal limit.'};
  if (draft.teleportDisabled) return {applies: false, shown: true, reason: 'Teleport Disabled is on, so the crystal can’t act on a limit here.'};
  if (!draft.entrance) return {applies: false, shown: true, reason: 'Takes effect once the area has an entrance.'};
  return {applies: true, shown: true, reason: ''};
}

export const validCrystalLimit = value => value == null || (Number.isInteger(value) && value >= CRYSTAL_LIMIT.min && value <= CRYSTAL_LIMIT.max);
export const validIcon = value => value == null || /^(ItemID\.[A-Z][A-Z0-9_]*|[1-9]\d{0,9})$/.test(String(value));

/** A quest constant from what a person types: “Desert Treasure II” → Quest.DESERT_TREASURE_II. */
export function questConstant(text) {
  const value = String(text ?? '').trim();
  if (!value) return null;
  if (/^Quest\.[A-Z][A-Z0-9_]*$/.test(value)) return value;
  const name = value.normalize('NFKD').replace(/['’]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase();
  return /^[A-Z]/.test(name) ? `Quest.${name}` : null;
}
export const questName = constant => constant ? constant.replace(/^Quest\./, '').replaceAll('_', ' ').toLowerCase().replace(/^\w/, c => c.toUpperCase()) : '';

/** The floor rule as one of three plain choices. */
export function floorMode(draft) {
  if (Object.keys(draft.planeByRegion ?? {}).length) return 'region';
  return draft.planeAll != null ? 'one' : 'any';
}

/** What the inside-direction setting means, in words. */
export function directionText(direction) {
  if (!direction) return 'Inside is wherever the area’s regions say.';
  const base = DIRECTION_CHOICES.find(d => direction.startsWith(d.value));
  const inclusive = direction.endsWith('_INCLUSIVE');
  return `Past the entrance to the ${base?.label.toLowerCase()} counts as inside${inclusive ? ', including the entrance’s own tile' : ''}.`;
}

/** Plain progress for a draft: which guided steps are answered. */
export function stepDone(step, draft) {
  if (step === 'details') return !!draft.name && !!draft.deathType && (draft.setupProgress ?? 0) >= 3;
  if (step === 'coverage') return draft.regions.length > 0;
  if (step === 'entrance') return !!draft.entrance?.ids?.length && (entranceLayout(draft.entrance) === 'inside' || draft.entrance.regions.length > 0);
  return false;
}
