import {TYPE_NAMES, areaType, isEncounter} from './types.mjs';
import {DEATH_TYPES, DIRECTION_VALUES, ENTRANCE_FACTORIES} from './schema.mjs';
import {CRYSTAL_LIMIT} from './layout.mjs';

// Two layers of checks:
//   validateChange  one proposed change on its own: only known fields, each a
//                   value the writer can put in Java without escaping trouble.
//   validateTable   the whole table after the change, mirroring the plugin's
//                   AreaTableTest so a proposal fails here, not in the PR's CI.
// Messages name the area and say what to change.

const MAX_REGION = 65535, MAX_CHUNK = 4194303;
export const AREA_KEYS = ['name', 'icon', 'crystalLimit', 'teleportDisabled', 'deathType', 'onlyInInstance', 'regions', 'planeAll', 'planeByRegion',
  'warnChunks', 'excludeChunks', 'untilQuest', 'entrance'];
export const ENTRANCE_KEYS = ['kind', 'ids', 'regions', 'warnChunks', 'onlyEntranceWarns', 'prioritized', 'overlayText', 'foundInChunks', 'direction', 'plane',
  'onlyInRegions', 'carrying', 'sharedText'];

const fail = (id, message) => { throw new Error(`${id}: ${message}`); };
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

function ints(id, value, {label, max, min = 0, limit = 256, optional = false, nonEmpty = false}) {
  if (value == null && optional) return;
  if (!Array.isArray(value) || value.length > limit) fail(id, `${label} must be a list of at most ${limit}.`);
  if (nonEmpty && !value.length) fail(id, `Add at least one ${label.toLowerCase().replace(/s$/, '')}.`);
  for (const v of value) if (!isInt(v, min, max)) fail(id, `${label} must be whole numbers from ${min} to ${max}; got ${JSON.stringify(v)}.`);
  if (new Set(value).size !== value.length) fail(id, `${label} lists the same number twice.`);
}
const flagValue = (id, key, v) => { if (v !== undefined && typeof v !== 'boolean') fail(id, `${key} must be true or false.`); };
const plane = (id, label, v, optional = true) => { if (!(optional && v == null) && !isInt(v, 0, 3)) fail(id, `${label} must be a floor from 0 to 3.`); };

// Control characters, Unicode line breaks and backslashes never belong in a name.
const badNameCharacter = c => { const code = c.codePointAt(0); return code < 32 || code === 127 || code === 0x2028 || code === 0x2029 || c === String.fromCharCode(92); };
export function validName(name) {
  return typeof name === 'string' && name.trim() === name && name.length > 0 && name.length <= 160 && ![...name].some(badNameCharacter);
}

/** Field values of an area or a partial edit. Throws on the first problem. */
export function validateFields(id, fields, {partial = false} = {}) {
  for (const key of Object.keys(fields)) if (!AREA_KEYS.includes(key)) fail(id, `the helper can’t change ${key}.`);
  const has = key => !partial || key in fields;
  if (has('name') && !validName(fields.name)) fail(id, 'the name must be 1–160 characters, without line breaks, backslashes or spaces at either end.');
  if (has('icon') && fields.icon != null && !/^(ItemID\.[A-Z][A-Z0-9_]*|[1-9]\d{0,9})$/.test(String(fields.icon))) fail(id, 'the icon must be an item ID or a RuneLite ItemID constant.');
  if (has('crystalLimit') && fields.crystalLimit != null && !isInt(fields.crystalLimit, CRYSTAL_LIMIT.min, CRYSTAL_LIMIT.max)) fail(id, `the crystal limit must be ${CRYSTAL_LIMIT.min}–${CRYSTAL_LIMIT.max} seconds, or left to the plugin’s default.`);
  if (has('deathType') && !DEATH_TYPES.includes(fields.deathType)) fail(id, 'choose who a death here matters for.');
  for (const key of ['teleportDisabled', 'onlyInInstance']) flagValue(id, key, fields[key]);
  if (has('regions')) ints(id, fields.regions, {label: 'Regions', max: MAX_REGION, nonEmpty: true});
  if (has('warnChunks')) ints(id, fields.warnChunks, {label: 'Warning chunks', max: MAX_CHUNK, optional: true, limit: 4096});
  if (has('excludeChunks')) ints(id, fields.excludeChunks ?? [], {label: 'Excluded chunks', max: MAX_CHUNK, limit: 4096});
  if (has('planeAll')) plane(id, 'The floor', fields.planeAll);
  if (has('planeByRegion') && fields.planeByRegion != null) {
    if (typeof fields.planeByRegion !== 'object' || Array.isArray(fields.planeByRegion)) fail(id, 'floor rules must map regions to floors.');
    for (const [region, p] of Object.entries(fields.planeByRegion)) {
      if (!/^\d+$/.test(region) || Number(region) > MAX_REGION) fail(id, `floor rule region ${region} isn’t a region ID.`);
      plane(id, `The floor for region ${region}`, p, false);
    }
  }
  if (has('untilQuest') && fields.untilQuest != null && !/^Quest\.[A-Z][A-Z0-9_]*$/.test(fields.untilQuest)) fail(id, 'choose a quest from the list.');
  if (fields.entrance != null) validateEntrance(id, fields.entrance, {partial});
  return fields;
}

export function validateEntrance(id, entrance, {partial = false} = {}) {
  if (typeof entrance !== 'object' || Array.isArray(entrance)) fail(id, 'the entrance must be a set of fields.');
  for (const key of Object.keys(entrance)) if (!ENTRANCE_KEYS.includes(key)) fail(id, `the helper can’t change the entrance’s ${key}.`);
  const has = key => !partial || key in entrance;
  if (has('kind') && !Object.values(ENTRANCE_FACTORIES).includes(entrance.kind)) fail(id, 'the entrance must be an object, an NPC, or either.');
  if (has('ids')) {
    if (!Array.isArray(entrance.ids) || !entrance.ids.length || entrance.ids.length > 32) fail(id, 'the entrance needs 1–32 IDs.');
    for (const v of entrance.ids) if (!/^([1-9]\d{0,9}|0|(ObjectID|NpcID)\.[A-Z][A-Z0-9_]*)$/.test(String(v))) fail(id, `entrance ID ${v} isn’t an object or NPC ID.`);
    if (new Set(entrance.ids.map(String)).size !== entrance.ids.length) fail(id, 'the entrance lists the same ID twice.');
  }
  if (has('regions')) ints(id, entrance.regions ?? [], {label: 'Entrance regions', max: MAX_REGION});
  for (const key of ['warnChunks', 'foundInChunks']) if (has(key)) ints(id, entrance[key], {label: key === 'warnChunks' ? 'Entrance warning chunks' : 'Detection chunks', max: MAX_CHUNK, optional: true, limit: 4096});
  if (has('onlyInRegions')) ints(id, entrance.onlyInRegions, {label: 'Player regions', max: MAX_REGION, optional: true});
  if (has('carrying')) {
    const items = entrance.carrying ?? [];
    if (!Array.isArray(items) || items.length > 16) fail(id, 'the entrance can need at most 16 items.');
    for (const v of items) if (!/^([1-9]\d{0,9}|ItemID\.[A-Z][A-Z0-9_]*)$/.test(String(v))) fail(id, `item ${v} isn’t an item ID or RuneLite ItemID constant.`);
    if (new Set(items.map(String)).size !== items.length) fail(id, 'the entrance needs the same item twice.');
  }
  for (const key of ['onlyEntranceWarns', 'prioritized', 'overlayText', 'sharedText']) flagValue(id, key, entrance[key]);
  if (has('direction') && entrance.direction != null && !DIRECTION_VALUES.includes(entrance.direction)) fail(id, 'choose a direction from the compass.');
  if (has('plane')) plane(id, 'The entrance floor', entrance.plane);
}

/** One proposal change on its own. */
export function validateChange(change) {
  if (!change || typeof change !== 'object') throw new Error('A change is missing.');
  const {id, type, action} = change;
  if (typeof id !== 'string' || !/^[A-Z][A-Z0-9_]{0,79}$/.test(id)) throw new Error(`${JSON.stringify(id)} isn’t a valid area ID.`);
  if (!['add', 'edit', 'remove'].includes(action)) fail(id, `unknown change ${action}.`);
  if (!TYPE_NAMES.includes(type)) fail(id, `unknown area type ${type}.`);
  if (!id.startsWith(areaType(type).prefix)) fail(id, `a ${areaType(type).label.toLowerCase()}’s ID must start with ${areaType(type).prefix}.`);
  if (action !== 'add' && (typeof change.baseRaw !== 'string' || change.baseRaw.length > 20000)) fail(id, 'the original entry is missing. Sync the plugin and export again.');
  if (action === 'add' && change.baseRaw != null) fail(id, 'a new area has no original entry.');
  if (action === 'add') {
    validateFields(id, change.fields);
    if (change.fields.entrance && !areaType(type).authorEntrance) fail(id, `${areaType(type).collection.toLowerCase()} don’t have entrances in the helper.`);
  }
  if (action === 'edit') {
    if (!change.fields || !Object.keys(change.fields).length) fail(id, 'nothing changed.');
    validateFields(id, change.fields, {partial: true});
  }
  return change;
}

// ---- Table-wide rules ----

const instancePlanes = area => {
  const rules = area.rules.filter(r => r.method === 'onInstancePlanes');
  return rules.length ? new Set(rules.flatMap(r => r.args.map(Number))) : null;
};
const ownRegions = area => new Set(area.regions);
const entranceRegions = area => new Set(area.entrance?.regions ?? []);
const allRegions = area => new Set([...area.regions, ...(area.entrance?.regions ?? [])]);
function planeRules(area) {
  const rules = new Map();
  if (area.planeAll != null) for (const region of area.regions) rules.set(region, area.planeAll);
  for (const [region, p] of Object.entries(area.planeByRegion ?? {})) rules.set(Number(region), p);
  return rules;
}
function chunkRule(area, region) {
  if (area.regions.includes(region)) return area.warnChunks ? new Set(area.warnChunks) : null;
  if (area.entrance?.regions.includes(region)) return area.entrance.warnChunks ? new Set(area.entrance.warnChunks) : null;
  return null;
}
const disjoint = (a, b) => ![...a].some(v => b.has(v));
/** No place in this region is in both areas. */
function toldApart(a, b, region) {
  const af = instancePlanes(a), bf = instancePlanes(b);
  if (af && bf && disjoint(af, bf)) return true;
  const ap = planeRules(a).get(region), bp = planeRules(b).get(region);
  if (ap != null && bp != null && ap !== bp) return true;
  const ac = chunkRule(a, region), bc = chunkRule(b, region);
  return !!(ac && bc && disjoint(ac, bc));
}
const canBeSafe = area => area.deathType === 'GROUP_HARDCORE_ONLY' || area.safeRule;
const isDangerous = area => area.deathType === 'ALL_HARDCORE' && !area.safeRule;
const ruleIds = (area, method) => area.entrance?.rules.filter(r => r.method === method).flatMap(r => r.args.map(String)) ?? [];

/**
 * Every problem in a table of area models. `resolveId(text)` turns an ID's
 * text (12345, ObjectID.X, NpcID.Y, Ids.Z) into numbers where it can, so
 * constants and literals compare. Returns [{level, id, rule, message, related}].
 */
export function validateTable(areas, {resolveId = text => /^\d+$/.test(text) ? [Number(text)] : [text]} = {}) {
  const issues = [];
  const error = (id, rule, message, related = []) => issues.push({level: 'error', id, rule, message, related});
  const warn = (id, rule, message, related = []) => issues.push({level: 'warning', id, rule, message, related});

  const byName = new Map(), byId = new Map();
  for (const area of areas) {
    if (byId.has(area.id)) error(area.id, 'unique-id', `${area.id} is in the table twice.`);
    byId.set(area.id, area);
    const other = byName.get(area.name.toLowerCase());
    if (other) error(area.id, 'unique-name', `${area.name} has the same name as ${other.id}. Give each area its own name.`, [other.id]);
    else byName.set(area.name.toLowerCase(), area);
  }

  for (const area of areas) {
    const own = ownRegions(area), entrance = entranceRegions(area), all = allRegions(area);
    if (!area.regions.length) error(area.id, 'regions', `${area.name} has no regions. Add the regions it covers.`);
    for (const region of entrance) if (own.has(region)) error(area.id, 'area-entrance-regions', `${area.name} lists region ${region} for both the area and its entrance. Keep it in one of them.`);
    for (const chunk of area.excludeChunks) if (!own.has(chunkRegion(chunk))) error(area.id, 'excluded-chunks', `${area.name} excludes chunk ${chunk}, which is outside its regions.`);
    for (const region of planeRules(area).keys()) if (!all.has(region)) error(area.id, 'floor-rules', `${area.name} has a floor rule for region ${region}, which is outside its regions.`);
    for (const chunk of area.warnChunks ?? []) if (!own.has(chunkRegion(chunk))) warn(area.id, 'warn-chunks', `${area.name} warns in chunk ${chunk}, outside its regions, so that chunk never warns.`);
    for (const chunk of area.entrance?.warnChunks ?? []) if (!entrance.has(chunkRegion(chunk))) warn(area.id, 'entrance-warn-chunks', `${area.name}’s entrance warns in chunk ${chunk}, outside the entrance’s regions, so that chunk never warns.`);
    if (area.safeguard && !area.entrance) error(area.id, 'safeguard-entrance', `${area.name} has a logout safeguard, which needs an entrance. Keep its entrance.`);
    if (area.crystalLimit != null && area.crystalLimit < CRYSTAL_LIMIT.min) error(area.id, 'crystal-limit', `${area.name}’s crystal limit is below ${CRYSTAL_LIMIT.min} seconds.`);
    if (area.crystalLimit != null && !(isEncounter(area) && area.entrance && !area.teleportDisabled))
      warn(area.id, 'crystal-limit-unused', `${area.name}’s crystal limit has no effect: only bosses and raids with an entrance, where the crystal can teleport, use it.`);
    if (area.entrance?.onlyEntranceWarns && !area.entrance.regions.length)
      warn(area.id, 'only-entrance-warns', `${area.name}’s entrance is set so only it warns, but it has no regions of its own, so nothing changes.`);
  }

  // Safe areas must be told apart from dangerous ones where they share a region.
  for (const safe of areas) {
    if (!canBeSafe(safe)) continue;
    const safeRegions = safe.safeRule ? allRegions(safe) : ownRegions(safe);
    for (const dangerous of areas) {
      if (dangerous === safe || !isDangerous(dangerous)) continue;
      const shared = allRegions(dangerous);
      for (const region of safeRegions) {
        if (shared.has(region) && !toldApart(safe, dangerous, region))
          error(safe.id, 'told-apart', `${dangerous.name} would make ${safe.name} dangerous in region ${region}. Limit one of them to chunks or floors that the other doesn’t use.`, [dangerous.id]);
      }
    }
  }

  // Entrance IDs, and the IDs that end or despawn an entrance, belong to one entrance each.
  const owners = new Map();
  const claim = (what, area, text) => {
    for (const value of resolveId(String(text))) {
      const key = `${what}:${value}`, other = owners.get(key);
      if (other && other !== area) error(area.id, `unique-${what}`, `${area.name} and ${other.name} share the ${what} ${text}.`, [other.id]);
      owners.set(key, area);
    }
  };
  for (const area of areas) for (const id of area.entrance?.ids ?? []) claim('entrance ID', area, id);
  for (const area of areas) {
    for (const [method, what] of [['despawnsAs', 'despawn ID'], ['goneWhenNpcSpawns', 'ending NPC ID']]) {
      for (const text of ruleIds(area, method)) {
        claim(what, area, text);
        for (const value of resolveId(text)) {
          const entranceOwner = owners.get(`entrance ID:${value}`);
          if (entranceOwner) error(area.id, `${what}-not-entrance`, `${area.name}’s ${what} ${text} is also ${entranceOwner.name}’s entrance.`, [entranceOwner.id]);
        }
      }
    }
  }

  // Each safeguard has its own lobby, holding its entrance's chunks, and its own regions.
  const lobbies = new Map(), safeguardRegions = new Map();
  for (const area of areas) {
    if (!area.safeguard || !area.entrance) continue;
    const lobby = new Set(area.safeguard.lobby);
    if (!area.entrance.foundInChunks?.length) error(area.id, 'safeguard-chunks', `${area.name}’s safeguarded entrance needs detection chunks.`);
    for (const chunk of area.entrance.foundInChunks ?? []) if (!lobby.has(chunk)) error(area.id, 'safeguard-chunks', `${area.name}’s entrance chunk ${chunk} is outside its safeguard lobby.`);
    for (const chunk of lobby) {
      const other = lobbies.get(chunk);
      if (other) error(area.id, 'safeguard-lobby', `${area.name} and ${other.name} share lobby chunk ${chunk}.`, [other.id]);
      lobbies.set(chunk, area);
    }
    for (const region of area.regions) {
      const other = safeguardRegions.get(region);
      if (other) error(area.id, 'safeguard-regions', `${area.name} and ${other.name} both have a safeguard and region ${region}.`, [other.id]);
      safeguardRegions.set(region, area);
    }
  }
  return issues;
}

const chunkRegion = chunk => (((chunk >> 11) * 8 >> 6) << 8) | ((chunk & 2047) * 8 >> 6);

/** Issues in `after` that `before` didn't have, so a proposal is judged only on what it changes. */
export function newIssues(before, after) {
  const key = issue => `${issue.level}|${issue.id}|${issue.message}`;
  const known = new Set(before.map(key));
  return after.filter(issue => !known.has(key(issue)));
}

/**
 * Other areas that share regions with this one, and how the plugin tells them
 * apart, for the overlap explanation in the editor.
 */
export function overlaps(area, areas) {
  const result = [];
  for (const other of areas) {
    if (other.id === area.id) continue;
    const shared = [...allRegions(area)].filter(region => allRegions(other).has(region));
    if (!shared.length) continue;
    result.push({id: other.id, name: other.name, regions: shared, apart: shared.every(region => toldApart(area, other, region)),
      deathType: other.deathType, safeRule: !!other.safeRule});
  }
  return result;
}

/** A resolver over RuneLite's name tables (index = ID) and the table's own `Ids` arrays. */
export function idResolver({objects = [], npcs = [], constants = {}} = {}) {
  let objectIds, npcIds;
  const resolve = (text, seen = new Set()) => {
    if (/^\d+$/.test(text)) return [Number(text)];
    const [owner, name] = text.split('.');
    if (owner === 'ObjectID' || owner === 'ObjectID1') {
      objectIds ??= new Map(objects.map((n, i) => [n, i]).filter(([n]) => n));
      return objectIds.has(name) ? [objectIds.get(name)] : [text];
    }
    if (owner === 'NpcID') {
      npcIds ??= new Map(npcs.map((n, i) => [n, i]).filter(([n]) => n));
      return npcIds.has(name) ? [npcIds.get(name)] : [text];
    }
    if (owner === 'Ids' && constants[name]?.values && !seen.has(name)) {
      seen.add(name);
      return constants[name].values.flatMap(v => v.kind === 'int' ? [v.value] : resolve(v.text, seen));
    }
    return [text];
  };
  return text => resolve(String(text).trim());
}
