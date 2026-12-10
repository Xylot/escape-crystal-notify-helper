import {parseEntry, parseTable, maskJava} from './chain.mjs';
import {readRaw} from './read.mjs';
import {row, ENTRANCE_FACTORIES} from './schema.mjs';
import {areaType, AREA_TYPES} from './types.mjs';
import {ENUM_NAME, IMPORTS, STATIC_IMPORTS} from './layout.mjs';

// Writes area models back to the plugin's table. An edit is reconciled against
// the entry as written: calls for fields that did not change keep their text,
// position and comments; a changed field's calls are replaced at the position
// the plugin's own entries put them. Calls the helper does not understand, and
// fields read as `locked`, are never touched.

const WRAP = `enum ${ENUM_NAME} {\n`;
const FACTORY_OF_KIND = Object.fromEntries(Object.entries(ENTRANCE_FACTORIES).map(([factory, kind]) => [kind, factory]));

const javaString = text => `"${text.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
const numbers = values => [...new Set((values ?? []).map(Number))].sort((a, b) => a - b);
const optionalNumbers = values => values?.length ? numbers(values) : null;
const call = (method, args = []) => ({method, text: `${method}(${args.join(', ')})`});
const flag = method => value => value ? [call(method)] : [];
const list = method => value => value?.length ? [call(method, numbers(value))] : [];

function planeCalls({all, by}) {
  const calls = all == null ? [] : [call('onPlane', [all])];
  const groups = new Map();
  for (const [region, plane] of Object.entries(by ?? {})) groups.set(plane, [...(groups.get(plane) ?? []), Number(region)]);
  for (const plane of [...groups.keys()].sort((a, b) => a - b)) calls.push(call('onPlane', [plane, ...numbers(groups.get(plane))]));
  return calls;
}
const sortedObject = value => Object.fromEntries(Object.entries(value ?? {}).sort(([a], [b]) => Number(a) - Number(b)));

/**
 * Each editable field: the calls that hold it, its comparable value and the
 * calls that write it. `lock` is the name the reader puts in `locked`.
 */
const AREA_FIELDS = [
  {field: 'icon', methods: ['icon'], value: m => m.icon ?? null, calls: v => v ? [call('icon', [v])] : []},
  {field: 'crystalLimit', methods: ['crystalLimit'], value: m => m.crystalLimit ?? null, calls: v => v == null ? [] : [call('crystalLimit', [v])]},
  {field: 'teleportDisabled', methods: ['teleportDisabled'], value: m => !!m.teleportDisabled, calls: flag('teleportDisabled')},
  {field: 'deathType', methods: ['groupHardcoreOnly', 'safe'], value: m => m.deathType ?? 'ALL_HARDCORE',
    calls: v => v === 'SAFE' ? [call('safe')] : v === 'GROUP_HARDCORE_ONLY' ? [call('groupHardcoreOnly')] : []},
  {field: 'onlyInInstance', methods: ['onlyInInstance'], value: m => !!m.onlyInInstance, calls: flag('onlyInInstance')},
  {field: 'regions', methods: ['regions'], value: m => numbers(m.regions), calls: list('regions')},
  {field: 'planes', methods: ['onPlane'], value: m => ({all: m.planeAll ?? null, by: sortedObject(m.planeByRegion)}), calls: planeCalls},
  {field: 'warnChunks', methods: ['warnsInChunks'], value: m => optionalNumbers(m.warnChunks), calls: list('warnsInChunks')},
  {field: 'excludeChunks', methods: ['excludeChunks'], value: m => numbers(m.excludeChunks), calls: list('excludeChunks')},
  {field: 'untilQuest', methods: ['untilQuestCompleted'], value: m => m.untilQuest ?? null, calls: v => v ? [call('untilQuestCompleted', [v])] : []},
];

const ENTRANCE_FIELDS = [
  {field: 'regions', methods: ['regions'], value: e => numbers(e.regions), calls: list('regions')},
  {field: 'warnChunks', methods: ['warnsInChunks'], value: e => optionalNumbers(e.warnChunks), calls: list('warnsInChunks')},
  {field: 'onlyEntranceWarns', methods: ['onlyEntranceWarns'], value: e => !!e.onlyEntranceWarns, calls: flag('onlyEntranceWarns')},
  {field: 'prioritized', methods: ['prioritized'], value: e => !!e.prioritized, calls: flag('prioritized')},
  {field: 'overlayText', methods: ['overlayText'], value: e => !!e.overlayText, calls: flag('overlayText')},
  {field: 'foundInChunks', methods: ['foundInChunks'], value: e => optionalNumbers(e.foundInChunks), calls: list('foundInChunks')},
  {field: 'direction', methods: ['insideWhen'], value: e => e.direction ?? null, calls: v => v ? [call('insideWhen', [`EntranceDirection.${v}`])] : []},
  {field: 'plane', methods: ['onPlane'], value: e => e.plane ?? null, calls: v => v == null ? [] : [call('onPlane', [v])]},
  {field: 'onlyInRegions', methods: ['onlyInRegions'], value: e => optionalNumbers(e.onlyInRegions), calls: list('onlyInRegions')},
  {field: 'carrying', methods: ['whenCarrying'], value: e => [...new Set((e.carrying ?? []).map(String))], calls: v => v.map(item => call('whenCarrying', [item]))},
  {field: 'sharedText', methods: ['sharedText'], value: e => !!e.sharedText, calls: flag('sharedText')},
];

export const AREA_FIELD_NAMES = ['name', ...AREA_FIELDS.map(f => f.field)];
export const ENTRANCE_FIELD_NAMES = ['kind', 'ids', ...ENTRANCE_FIELDS.map(f => f.field)];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The calls of a chain as editable items, each with the text that leads into it. */
function items(source, chain) {
  let previous = chain.factory.end;
  return chain.calls.map(c => {
    const item = {method: c.name, sep: source.slice(previous, c.start), text: source.slice(c.start, c.end)};
    previous = c.end;
    return item;
  });
}

function insert(chainName, list, added) {
  const r = row(chainName, added.method).rank;
  let at = -1;
  list.forEach((item, index) => { const other = row(chainName, item.method)?.rank; if (other != null && other <= r) at = index; });
  const previousSep = at >= 0 ? list[at].sep : list[0]?.sep ?? '.';
  // Calls go on the line of the call before them unless the chain puts each call on its own line.
  const sep = previousSep.includes('\n') && !list.some(item => !item.sep.includes('\n')) ? previousSep.slice(previousSep.lastIndexOf('\n')) : '.';
  list.splice(at + 1, 0, {method: added.method, sep, text: added.text});
}

/**
 * Rewrite one chain. `fields` lists what may change; `locked` is what the base
 * reader could not read as literals. Returns the chain's new text.
 */
function reconcile({chainName, list = [], fields, next, base, locked = [], factoryText}) {
  list = [...list];
  for (const f of fields) {
    const wanted = f.value(next);
    if (base && (locked.includes(f.field) || same(wanted, f.value(base)))) continue;
    for (let i = list.length - 1; i >= 0; i--) if (f.methods.includes(list[i].method)) list.splice(i, 1);
    for (const added of f.calls(wanted)) insert(chainName, list, added);
  }
  return factoryText + list.map(item => item.sep + item.text).join('');
}

function layout(id, chains, indent) {
  if (chains.length === 1) return `${id}(${chains[0]})`;
  return `${id}(\n${indent}${indent}${chains.join(`,\n${indent}${indent}`)}\n${indent})`;
}

function entranceIdTexts(entrance, base, baseChain, source, entranceId) {
  if (baseChain && same(entrance.ids, base.ids) && entrance.kind === base.kind) return source.slice(baseChain.factory.argsStart, baseChain.factory.argsEnd);
  return entrance.ids.map(String).map(id => /^\d+$/.test(id) ? entranceId(id, entrance.kind) : id).join(', ');
}

/**
 * One entry's text from a model. With `base` (the entry's current text), the
 * result keeps everything that did not change. `entranceId(id, kind)` turns a
 * numeric ID into a RuneLite constant where one exists.
 * Returns {raw, dropped}: `dropped` lists calls removed because what they
 * referred to is gone.
 */
export function writeEntry(model, {base = null, entranceId = id => id, indent = '\t'} = {}) {
  const type = areaType(model.type);
  if (!type) throw new Error(`${model.id}: unknown area type ${model.type}.`);
  const dropped = [];
  const baseRaw = base?.replaceAll('\r\n', '\n') ?? null;
  const source = baseRaw == null ? '' : `${WRAP}${baseRaw};\n}`;
  const entry = baseRaw == null ? null : parseEntry(baseRaw);
  const baseModel = baseRaw == null ? null : readRaw(baseRaw);
  if (baseModel && baseModel.id !== model.id) throw new Error(`${model.id}: an entry’s ID can’t change, because it keys players’ saved settings.`);
  if (baseModel && baseModel.type !== model.type) throw new Error(`${model.id}: an entry’s type can’t change.`);
  const locked = baseModel?.locked ?? [];
  const [areaChain, ...rest] = entry?.chains ?? [];

  // Area chain.
  let factoryText;
  if (areaChain && (locked.includes('name') || model.name === baseModel.name)) factoryText = source.slice(areaChain.factory.start, areaChain.factory.end);
  else factoryText = `${type.factory}(${javaString(model.name)})`;
  const areaText = reconcile({chainName: 'area', list: areaChain ? items(source, areaChain) : [], fields: AREA_FIELDS, next: model, base: baseModel, locked, factoryText});

  // The entrance, then the safeguard, then anything the reader kept as written.
  const baseEntranceChain = rest.find(c => !c.opaque && ENTRANCE_FACTORIES[c.factory.name]) ?? null;
  const safeguardChain = rest.find(c => !c.opaque && c.factory.name === 'safeguard') ?? null;
  const others = rest.filter(c => c !== baseEntranceChain && c !== safeguardChain);
  let entranceText = null;
  if (locked.includes('entrance') || model.entrance === undefined) entranceText = baseEntranceChain ? source.slice(baseEntranceChain.start, baseEntranceChain.end) : null;
  else if (model.entrance) {
    const next = model.entrance, prior = baseModel?.entrance ?? null;
    const kept = baseEntranceChain && prior ? baseEntranceChain : null;
    const ids = kept && prior.locked.includes('ids') ? source.slice(kept.factory.argsStart, kept.factory.argsEnd) : entranceIdTexts(next, prior, kept, source, entranceId);
    const factory = `${FACTORY_OF_KIND[next.kind] ?? 'object'}(${ids})`;
    let list = kept ? items(source, kept) : [];
    if (kept && !prior.locked.includes('ids') && !next.ids.some(id => prior.ids.includes(id))) {
      // None of the old IDs remain, so calls that named them describe something else now.
      const stale = list.filter(item => row('entrance', item.method)?.field === 'lifecycle');
      dropped.push(...stale.map(item => item.text));
      list = list.filter(item => !stale.includes(item));
    }
    entranceText = reconcile({chainName: 'entrance', list, fields: ENTRANCE_FIELDS, next, base: kept ? prior : null, locked: prior?.locked ?? [], factoryText: factory});
  } else if (baseEntranceChain) {
    dropped.push(source.slice(baseEntranceChain.start, baseEntranceChain.end));
  }
  // A safeguard is kept even without its entrance, so validation refuses the change rather than losing it.
  const safeguardText = safeguardChain ? source.slice(safeguardChain.start, safeguardChain.end) : null;

  const chains = [areaText, entranceText, safeguardText, ...others.map(c => source.slice(c.start, c.end))].filter(Boolean);
  const baseChains = (entry?.chains ?? []).map(c => source.slice(c.start, c.end));
  // Same chains as before: splice them into the entry so its own line breaks and comments stay.
  if (entry && baseChains.length === chains.length && !(entranceText && !baseEntranceChain)) {
    let raw = '', at = entry.start;
    const order = [areaChain, baseEntranceChain, safeguardChain, ...others].filter(Boolean);
    const texts = [areaText, ...(baseEntranceChain ? [entranceText] : []), ...(safeguardChain ? [safeguardText] : []), ...others.map(c => source.slice(c.start, c.end))];
    const byStart = order.map((c, index) => ({c, text: texts[index]})).sort((a, b) => a.c.start - b.c.start);
    for (const {c, text} of byStart) { raw += source.slice(at, c.start) + text; at = c.end; }
    raw += source.slice(at, entry.end);
    return {raw, dropped};
  }
  return {raw: layout(model.id, chains, indent), dropped};
}

const ownersIn = text => new Set([...maskJava(text, true).matchAll(/\b([A-Z][A-Za-z]+)\.[A-Z][A-Z0-9_]*/g)].map(m => m[1]));
const factoriesIn = text => new Set([...maskJava(text, true).matchAll(/(?<![.\w])(object|npc|objectOrNpc)\s*\(/g)].map(m => m[1]));

/** Add imports the new text needs and the file lacks. */
export function addImports(source, text) {
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const mask = maskJava(source, true);
  const have = new Set([...mask.matchAll(/^import\s+(static\s+)?([\w.]+)\s*;/gm)].map(m => `${m[1] ? 'static ' : ''}${m[2]}`));
  const wildcard = path => [...have].some(h => h.endsWith('.*') && path.startsWith(h.slice(h.startsWith('static ') ? 7 : 0, -1)));
  const needed = [
    ...[...ownersIn(text)].filter(owner => IMPORTS[owner]).map(owner => ({path: IMPORTS[owner], isStatic: false})),
    ...[...factoriesIn(text)].map(name => ({path: STATIC_IMPORTS[name], isStatic: true})),
  ].filter(i => !have.has(`${i.isStatic ? 'static ' : ''}${i.path}`) && !wildcard(i.path));
  for (const {path, isStatic} of needed) {
    const lines = [...maskJava(source, true).matchAll(/^import\s+(static\s+)?([\w.*]+)\s*;[^\n]*\n?/gm)].map(m => ({isStatic: !!m[1], path: m[2], start: m.index, end: m.index + m[0].length}));
    if (!lines.length) throw new Error('The plugin’s area table has no imports to add to.');
    const group = lines.filter(l => l.isStatic === isStatic);
    const after = group.filter(l => l.path < path).at(-1);
    const before = group.find(l => l.path > path);
    const at = after ? after.end : before ? before.start : isStatic ? lines.at(-1).end : lines[0].start;
    source = `${source.slice(0, at)}import ${isStatic ? 'static ' : ''}${path};${eol}${source.slice(at)}`;
  }
  return source;
}

/** Where a new entry of this type and ID goes: after the last of its type that sorts before it. */
function insertionPoint(table, id, type) {
  const ofType = table.entries.filter(e => e.id.startsWith(areaType(type).prefix) && areaType(type).prefix === longestPrefix(e.id));
  const before = ofType.filter(e => e.id < id).at(-1);
  if (before) return {after: before};
  if (ofType.length) return {before: ofType[0]};
  const order = AREA_TYPES.map(t => t.type);
  for (let i = order.indexOf(type) - 1; i >= 0; i--) {
    const last = table.entries.filter(e => longestPrefix(e.id) === AREA_TYPES[i].prefix).at(-1);
    if (last) return {after: last};
  }
  return {after: table.entries.at(-1)};
}
const longestPrefix = id => [...AREA_TYPES].sort((a, b) => b.prefix.length - a.prefix.length).find(t => id.startsWith(t.prefix))?.prefix ?? null;

/**
 * Apply proposal changes to the table's source.
 *   {id, type, action: 'add', model}         a new entry
 *   {id, action: 'edit', fields}             fields over the entry as it is now
 *   {id, action: 'remove'}
 * Returns {source, report: [{id, action, dropped}]}.
 */
export function applyChanges(original, changes, options = {}) {
  const crlf = original.includes('\r\n');
  let source = original.replaceAll('\r\n', '\n');
  const report = [];
  for (const change of changes) {
    const table = parseTable(source);
    const current = table.entries.find(e => e.id === change.id);
    if (change.action === 'remove') {
      if (!current) throw new Error(`${change.id} is no longer in the plugin’s table.`);
      const index = table.entries.indexOf(current);
      const [from, to] = index > 0 ? [table.entries[index - 1].end, current.end] : [current.start, table.entries[1]?.start ?? current.end];
      source = source.slice(0, from) + source.slice(to);
      report.push({id: change.id, action: 'remove', dropped: []});
      continue;
    }
    if (change.action === 'add') {
      if (current) throw new Error(`${change.id} is already in the plugin’s table.`);
      const {raw, dropped} = writeEntry(change.model, {...options, indent: table.indent});
      const place = insertionPoint(table, change.id, change.model.type);
      source = place.after
        ? `${source.slice(0, place.after.end)},\n${table.indent}${raw}${source.slice(place.after.end)}`
        : `${source.slice(0, place.before.start)}${raw},\n${table.indent}${source.slice(place.before.start)}`;
      source = addImports(source, raw);
      report.push({id: change.id, action: 'add', dropped});
      continue;
    }
    if (change.action === 'edit') {
      if (!current) throw new Error(`${change.id} is no longer in the plugin’s table.`);
      const base = readRaw(current.raw);
      const model = {...base, ...change.fields, id: base.id, type: base.type};
      if (change.fields.entrance) model.entrance = {...(base.entrance ?? {}), ...change.fields.entrance};
      const {raw, dropped} = writeEntry(model, {...options, base: current.raw, indent: table.indent});
      source = source.slice(0, current.start) + raw + source.slice(current.end);
      if (raw !== current.raw) source = addImports(source, raw);
      report.push({id: change.id, action: 'edit', dropped});
      continue;
    }
    throw new Error(`Unknown change ${change.action} for ${change.id}.`);
  }
  return {source: crlf ? source.replaceAll('\n', '\r\n') : source, report};
}
