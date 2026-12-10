import {parseTable, parseEntry} from './chain.mjs';
import {ROWS, row, ENTRANCE_FACTORIES} from './schema.mjs';
import {typeOfFactory} from './types.mjs';

// Reads parsed entries into the helper's area model. Fields the helper can
// edit become plain values; known read-only rules become `rules`; unknown
// calls become `preserved`. A field written with something other than
// literals (for example an `Ids.*` array) is listed in `locked` and never
// rewritten.

const sortNumbers = values => [...new Set(values)].sort((a, b) => a - b);

function ints(call, locked, field) {
  const values = [];
  for (const arg of call.args) {
    if (arg.value.kind === 'int') values.push(arg.value.value);
    else locked.add(field);
  }
  return values;
}
const argTexts = call => call.args.map(arg => arg.value.kind === 'int' ? arg.value.value : arg.text.trim());

function ruleOf(chain, call, source) {
  const r = row(chain, call.name);
  const args = argTexts(call);
  const argsText = source.slice(call.argsStart, call.argsEnd).trim();
  return {chain, method: call.name, label: r?.label ?? call.name, args, text: source.slice(call.start, call.end), description: r?.describe ? r.describe(args, argsText) : null};
}

/** @returns {import('../../types').AreaEntrance} */
export function emptyEntrance(kind = 'OBJECT') {
  return {kind, ids: [], regions: [], warnChunks: null, foundInChunks: null, onlyEntranceWarns: false, prioritized: false, overlayText: false,
    sharedText: false, direction: null, plane: null, onlyInRegions: null, carrying: [], rules: [], preserved: [], locked: []};
}

function readEntrance(chain, source) {
  const kind = ENTRANCE_FACTORIES[chain.factory.name];
  if (!kind) return null;
  const entrance = emptyEntrance(kind), locked = new Set();
  entrance.ids = chain.factory.args.map(arg => {
    if (arg.value.kind === 'int') return String(arg.value.value);
    if (arg.value.kind === 'constant' && ['ObjectID', 'ObjectID1', 'NpcID'].includes(arg.value.owner)) return arg.value.text;
    locked.add('ids');
    return arg.text.trim();
  });
  for (const call of chain.calls) {
    const r = row('entrance', call.name);
    if (!r) { entrance.preserved.push({chain: 'entrance', method: call.name, text: source.slice(call.start, call.end)}); continue; }
    if (!r.editable) { entrance.rules.push(ruleOf('entrance', call, source)); continue; }
    switch (r.field) {
      case 'regions': entrance.regions.push(...ints(call, locked, 'regions')); break;
      case 'warnChunks': entrance.warnChunks = [...(entrance.warnChunks ?? []), ...ints(call, locked, 'warnChunks')]; break;
      case 'foundInChunks': entrance.foundInChunks = [...(entrance.foundInChunks ?? []), ...ints(call, locked, 'foundInChunks')]; break;
      case 'onlyInRegions': entrance.onlyInRegions = [...(entrance.onlyInRegions ?? []), ...ints(call, locked, 'onlyInRegions')]; break;
      case 'carrying': {
        const value = call.args[0]?.value;
        if (call.args.length === 1 && value.kind === 'int') entrance.carrying.push(String(value.value));
        else if (call.args.length === 1 && value.kind === 'constant' && value.owner === 'ItemID') entrance.carrying.push(value.text);
        else { locked.add('carrying'); entrance.rules.push(ruleOf('entrance', call, source)); }
        break;
      }
      case 'direction': {
        const value = call.args[0]?.value;
        if (call.args.length === 1 && value.kind === 'constant' && value.owner === 'EntranceDirection') entrance.direction = value.name;
        else { locked.add('direction'); entrance.rules.push(ruleOf('entrance', call, source)); }
        break;
      }
      case 'plane': {
        const values = call.args.map(arg => arg.value);
        if (values.length === 1 && values[0].kind === 'int' && entrance.plane === null) entrance.plane = values[0].value;
        else { locked.add('plane'); entrance.rules.push(ruleOf('entrance', call, source)); }
        break;
      }
      default: entrance[r.field] = true;
    }
  }
  entrance.regions = sortNumbers(entrance.regions);
  entrance.carrying = [...new Set(entrance.carrying)];
  entrance.locked = [...locked];
  return entrance;
}

function readSafeguard(chain, source) {
  const name = chain.factory.args[0]?.value;
  const lobby = chain.calls.filter(call => call.name === 'lobby').flatMap(call => call.args.filter(a => a.value.kind === 'int').map(a => a.value.value));
  return {name: name?.kind === 'string' ? name.value : chain.factory.args[0]?.text ?? '', lobby: sortNumbers(lobby), text: source.slice(chain.start, chain.end)};
}

/** One parsed entry → area model. `source` is the text the spans index into. */
export function readArea(entry, source) {
  const [areaChain, ...others] = entry.chains;
  if (!areaChain || areaChain.opaque) throw new Error(`${entry.id}: the area must start with boss(…), raid(…), dungeon(…), minigame(…) or area(…).`);
  const type = typeOfFactory(areaChain.factory.name);
  if (!type) throw new Error(`${entry.id}: unknown area type ${areaChain.factory.name}(…).`);
  const nameArg = areaChain.factory.args[0]?.value;
  const locked = new Set();
  const area = {
    id: entry.id, type: type.type, name: nameArg?.kind === 'string' ? nameArg.value : entry.id, raw: entry.raw.replaceAll('\r\n', '\n'),
    deathType: 'ALL_HARDCORE', regions: [], warnChunks: null, excludeChunks: [], planeAll: null, planeByRegion: {},
    onlyInInstance: false, teleportDisabled: false, untilQuest: null, icon: null, crystalLimit: null,
    entrance: null, safeguard: null, rules: [], preserved: [], locked: [],
  };
  if (nameArg?.kind !== 'string') locked.add('name');
  let safe = false, groupHardcoreOnly = false, conditionalSafe = false;
  for (const call of areaChain.calls) {
    const r = row('area', call.name);
    if (!r) { area.preserved.push({chain: 'area', method: call.name, text: source.slice(call.start, call.end)}); continue; }
    if (!r.editable) {
      area.rules.push(ruleOf('area', call, source));
      if (r.field === 'safeRule') conditionalSafe = true;
      continue;
    }
    switch (call.name) {
      case 'icon': area.icon = call.args[0]?.text.trim() ?? null; if (call.args.length !== 1 || call.args[0].value.kind === 'opaque') locked.add('icon'); break;
      case 'crystalLimit': if (call.args[0]?.value.kind === 'int') area.crystalLimit = call.args[0].value.value; else locked.add('crystalLimit'); break;
      case 'teleportDisabled': area.teleportDisabled = true; break;
      case 'groupHardcoreOnly': groupHardcoreOnly = true; break;
      case 'safe': safe = true; break;
      case 'onlyInInstance': area.onlyInInstance = true; break;
      case 'regions': area.regions.push(...ints(call, locked, 'regions')); break;
      case 'warnsInChunks': area.warnChunks = [...(area.warnChunks ?? []), ...ints(call, locked, 'warnChunks')]; break;
      case 'excludeChunks': area.excludeChunks.push(...ints(call, locked, 'excludeChunks')); break;
      case 'onPlane': {
        const values = call.args.map(arg => arg.value);
        if (!values.length || values.some(v => v.kind !== 'int')) { locked.add('planes'); break; }
        const [plane, ...regions] = values.map(v => v.value);
        if (regions.length) for (const region of regions) area.planeByRegion[region] = plane;
        else area.planeAll = plane;
        break;
      }
      case 'untilQuestCompleted': {
        const value = call.args[0]?.value;
        if (value?.kind === 'constant' && value.owner === 'Quest') area.untilQuest = value.text; else locked.add('untilQuest');
        break;
      }
    }
  }
  area.deathType = safe ? 'SAFE' : groupHardcoreOnly ? 'GROUP_HARDCORE_ONLY' : 'ALL_HARDCORE';
  if (conditionalSafe) { locked.add('deathType'); area.safeRule = true; }
  area.regions = sortNumbers(area.regions);
  for (const chain of others) {
    if (chain.opaque) { area.preserved.push({chain: 'entry', method: null, text: chain.text}); locked.add('entrance'); continue; }
    if (chain.factory.name === 'safeguard') { area.safeguard = readSafeguard(chain, source); continue; }
    const entrance = readEntrance(chain, source);
    if (entrance && !area.entrance) area.entrance = entrance;
    else { area.preserved.push({chain: 'entry', method: chain.factory.name, text: source.slice(chain.start, chain.end)}); locked.add('entrance'); }
  }
  area.locked = [...locked];
  return area;
}

/** The whole table: models in table order, plus what the writer needs. */
/** @returns {{areas: import('../../types').Area[], constants: Record<string, any>, [key: string]: any}} */
export function readTable(source) {
  const table = parseTable(source);
  return {...table, areas: table.entries.map(entry => readArea(entry, source))};
}

/** A single entry's text, as stored in drafts and proposals. */
/** @returns {import('../../types').Area} */
export function readRaw(raw) {
  if (!raw) return null;
  const entry = parseEntry(raw);
  return readArea({...entry, raw}, `enum SupportedAreas {\n${raw};\n}`);
}

/** Every method used in a table, by chain, for the contract test. */
export function usedMethods(source) {
  const table = parseTable(source), used = {area: new Set(), entrance: new Set(), safeguard: new Set()};
  for (const entry of table.entries) {
    entry.chains.forEach((chain, index) => {
      if (chain.opaque) return;
      const kind = index === 0 ? 'area' : chain.factory.name === 'safeguard' ? 'safeguard' : 'entrance';
      used[kind].add(chain.factory.name);
      chain.calls.forEach(call => used[kind].add(call.name));
    });
  }
  return used;
}

export {ROWS};
