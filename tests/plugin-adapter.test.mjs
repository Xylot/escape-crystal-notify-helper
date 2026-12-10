import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readTable, readRaw, usedMethods} from '../src/core/plugin/read.mjs';
import {writeEntry, applyChanges, addImports} from '../src/core/plugin/write.mjs';
import {knownMethods} from '../src/core/plugin/schema.mjs';

// The plugin's area table as of Xylot/escape-crystal-notify 0b12084.
const SOURCE = readFileSync(new URL('./fixtures/SupportedAreas.java', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const table = readTable(SOURCE);
const area = id => table.areas.find(a => a.id === id);
const entryText = (source, id) => readTable(source).areas.find(a => a.id === id)?.raw;

test('reads every entry of the real table', () => {
  assert.equal(table.areas.length, 147);
  const counts = Object.groupBy(table.areas, a => a.type);
  assert.deepEqual(Object.keys(counts).sort(), ['BOSS', 'DUNGEON', 'MINIGAME', 'RAID']);
  assert.equal(area('MG_NIGHTMARE_ZONE').deathType, 'GROUP_HARDCORE_ONLY');
  assert.deepEqual(area('BOSS_PERILOUS_MOONS').entrance.onlyInRegions, [5782]);
  assert.equal(area('BOSS_PERILOUS_MOONS').planeByRegion[5525], 0);
  assert.equal(area('BOSS_DOOM_OF_MOKHAIOTL').safeguard.name, 'Doom');
  assert.equal(area('BOSS_MAD_ANGEL').entrance.direction, 'WESTWARD');
  // Only the entries written with shared constants or a conditional rule are locked.
  assert.deepEqual(table.areas.filter(a => a.locked.length || a.entrance?.locked.length).map(a => a.id).sort(), ['BOSS_NIGHTMARE', 'BOSS_ZULRAH']);
});

test('every method in the table has a schema row', () => {
  const used = usedMethods(SOURCE);
  for (const chain of ['area', 'entrance', 'safeguard']) {
    assert.deepEqual([...used[chain]].filter(m => !knownMethods(chain).has(m)), [], chain);
  }
});

test('an unchanged model writes back byte for byte', () => {
  for (const a of table.areas) assert.equal(writeEntry(a, {base: a.raw}).raw, a.raw, a.id);
  assert.equal(applyChanges(SOURCE, table.areas.map(a => ({id: a.id, action: 'edit', fields: {}}))).source, SOURCE);
});

test('a model written from scratch reads back as the same model', () => {
  const plain = m => JSON.stringify({...m, raw: null, entrance: m.entrance && {...m.entrance}});
  for (const a of table.areas) {
    if (a.locked.length || a.rules.length || a.preserved.length || a.safeguard || a.entrance?.rules.length || a.entrance?.preserved.length) continue;
    const written = readRaw(writeEntry(a).raw);
    assert.equal(plain(written), plain(a), a.id);
  }
});

test('an edit replaces only the calls of the fields that changed', () => {
  const {source} = applyChanges(SOURCE, [
    {id: 'BOSS_OBOR', action: 'edit', fields: {entrance: {direction: 'NORTHWARD_INCLUSIVE', regions: [12440]}}},
    {id: 'BOSS_ZULRAH', action: 'edit', fields: {crystalLimit: 7, teleportDisabled: true}},
  ]);
  assert.equal(entryText(source, 'BOSS_OBOR'), area('BOSS_OBOR').raw.replace(
    '.foundInChunks(791757).sharedText()',
    '.regions(12440).foundInChunks(791757).insideWhen(EntranceDirection.NORTHWARD_INCLUSIVE).sharedText()'));
  // Zulrah's comment and its conditional safe rule stay exactly as written.
  assert.equal(entryText(source, 'BOSS_ZULRAH'), area('BOSS_ZULRAH').raw.replace('.crystalLimit(2).regions', '.crystalLimit(7).teleportDisabled().regions'));
  assert.equal(source.split('\n').length, SOURCE.split('\n').length);
});

test('unchanged lists keep their written order; changed lists are written sorted', () => {
  const volcanic = area('MG_VOLCANIC_MINE');
  assert.match(writeEntry({...volcanic, deathType: 'SAFE'}, {base: volcanic.raw}).raw, /\.safe\(\)\.regions\(15263, 15262\)/);
  assert.match(writeEntry({...volcanic, regions: [15263, 15262, 15000]}, {base: volcanic.raw}).raw, /\.regions\(15000, 15262, 15263\)/);
});

test('fields written with shared constants are never rewritten', () => {
  const nightmare = area('BOSS_NIGHTMARE');
  const {raw} = writeEntry({...nightmare, regions: [15515, 15516], entrance: {...nightmare.entrance, ids: ['1']}}, {base: nightmare.raw});
  assert.match(raw, /objectOrNpc\(Ids\.NIGHTMARE_ENTRY_PORTAL_AND_NPCS\)/);
  assert.match(raw, /\.clearedOnDespawn\(Ids\.NIGHTMARE_ENTRY_NPCS\)/);
  assert.match(raw, /\.regions\(15515, 15516\)/);
  const zulrah = area('BOSS_ZULRAH');
  assert.equal(writeEntry({...zulrah, deathType: 'ALL_HARDCORE'}, {base: zulrah.raw}).raw, zulrah.raw);
});

test('adding an entrance lays the entry out over lines; removing one keeps its safeguard for validation to refuse', () => {
  const skotizo = area('BOSS_SKOTIZO');
  const added = writeEntry({...skotizo, entrance: {...readRaw('X(boss("x"), object(1))').entrance, ids: ['12345'], foundInChunks: [5]}}, {base: skotizo.raw});
  assert.equal(added.raw, 'BOSS_SKOTIZO(\n\t\tboss("Skotizo").icon(ItemID.SKOTIZOPET).crystalLimit(2).regions(9048),\n\t\tobject(12345).foundInChunks(5)\n\t)');
  const doom = area('BOSS_DOOM_OF_MOKHAIOTL');
  const removed = writeEntry({...doom, entrance: null}, {base: doom.raw});
  const [, areaLine, , safeguardLine] = doom.raw.split('\n');
  assert.equal(removed.raw, `BOSS_DOOM_OF_MOKHAIOTL(\n${areaLine}\n${safeguardLine}\n\t)`);
  assert.equal(removed.dropped.length, 1);
  assert.equal(readRaw(removed.raw).safeguard.name, 'Doom');
});

test('replacing every entrance ID drops calls that named the old ones', () => {
  const nightmareLike = readRaw('BOSS_X(boss("X").regions(1), npc(NpcID.A, NpcID.B).regions(2).goneWhenChanged(NpcID.A).closest())');
  const {raw, dropped} = writeEntry({...nightmareLike, entrance: {...nightmareLike.entrance, ids: ['NpcID.C']}}, {base: nightmareLike.raw});
  assert.equal(raw, 'BOSS_X(boss("X").regions(1), npc(NpcID.C).regions(2).closest())');
  assert.deepEqual(dropped, ['goneWhenChanged(NpcID.A)']);
  // Keeping one of them keeps the call.
  assert.match(writeEntry({...nightmareLike, entrance: {...nightmareLike.entrance, ids: ['NpcID.A']}}, {base: nightmareLike.raw}).raw, /goneWhenChanged/);
});

test('numeric entrance IDs become constants through the given lookup, by kind', () => {
  const base = readRaw('BOSS_X(boss("X").regions(1))');
  const entranceId = (id, kind) => `${kind === 'NPC' ? 'NpcID' : 'ObjectID'}.ID_${id}`;
  const {raw} = writeEntry({...base, entrance: {...readRaw('X(boss("x"), npc(1))').entrance, ids: ['7', 'NpcID.KEPT']}}, {base: base.raw, entranceId});
  assert.match(raw, /npc\(NpcID\.ID_7, NpcID\.KEPT\)/);
});

test('new entries go in their type group in name order, with the imports they need', () => {
  const model = {...readRaw('MG_ZZZ(minigame("Zzz").regions(2))'), untilQuest: 'Quest.DRAGON_SLAYER_I'};
  const withoutQuest = SOURCE.replace('import net.runelite.api.Quest;\n', '');
  const {source} = applyChanges(withoutQuest, [
    {id: 'MG_ZZZ', action: 'add', model},
    {id: 'BOSS_NEW_BOSS', action: 'add', model: {...readRaw('BOSS_NEW_BOSS(boss("New Boss").regions(3))'), deathType: 'SAFE'}},
  ]);
  assert.match(source, /MG_VOLCANIC_MINE\(minigame\("Volcanic Mine"\)\.regions\(15263, 15262\)\),\n\tMG_ZZZ\(minigame\("Zzz"\)\.regions\(2\)\.untilQuestCompleted\(Quest\.DRAGON_SLAYER_I\)\);/);
  assert.match(source, /\tBOSS_MYSTERIOUS_FIGURE\([\s\S]*?\),\n\tBOSS_NEW_BOSS\(boss\("New Boss"\)\.safe\(\)\.regions\(3\)\),\n\tBOSS_NEX\(/);
  assert.match(source, /import net\.runelite\.api\.Quest;/);
  assert.equal(readTable(source).areas.length, 149);
});

test('imports are added in order, once', () => {
  const source = 'import b.Z;\nimport net.runelite.api.gameval.ItemID;\nimport static x.y;\n\nenum SupportedAreas { A(boss("a")); }';
  const next = addImports(source, 'A(boss("a").icon(ItemID.X), npc(NpcID.Y).insideWhen(EntranceDirection.NORTHWARD))');
  assert.equal(next.split('\n').slice(0, 6).join('\n'),
    'import b.Z;\nimport com.escapecrystalnotify.location.entrances.EntranceDirection;\nimport net.runelite.api.gameval.ItemID;\nimport net.runelite.api.gameval.NpcID;\nimport static com.escapecrystalnotify.location.entrances.EntranceDefinition.npc;\nimport static x.y;');
  assert.equal(addImports(next, 'npc(NpcID.Z)'), next);
});

test('CRLF files stay CRLF', () => {
  const crlf = SOURCE.replaceAll('\n', '\r\n');
  const {source} = applyChanges(crlf, [{id: 'BOSS_OBOR', action: 'edit', fields: {crystalLimit: 3}}, {id: 'DUNGEON_LIGHTHOUSE', action: 'remove'}]);
  assert.equal(source.replaceAll('\r\n', '').includes('\n'), false);
  assert.match(source, /boss\("Obor"\)\.icon\(ItemID\.HILLGIANT_BOSS_CLUB\)\.crystalLimit\(3\)\.regions/);
  assert.doesNotMatch(source, /DUNGEON_LIGHTHOUSE/);
});

test('comments, strings and unusual spacing survive parsing and edits', () => {
  const raw = 'BOSS_X(\n\t\t// a note, with (parens)\n\t\tboss("It\\"s, (odd)") /* inline */ .regions(1 , 2)\n\t\t\t.safe(),\n\t\tobject(5)\n\t)';
  const model = readRaw(raw);
  assert.equal(model.name, 'It"s, (odd)');
  assert.deepEqual(model.regions, [1, 2]);
  assert.equal(writeEntry(model, {base: raw}).raw, raw);
  assert.equal(writeEntry({...model, teleportDisabled: true}, {base: raw}).raw,
    raw.replace('(odd)")', '(odd)").teleportDisabled()'));
  // A chain with one call per line gets new calls on lines of their own.
  const lines = 'BOSS_Y(boss("Y")\n\t\t\t.icon(ItemID.A)\n\t\t\t.regions(1))';
  assert.equal(writeEntry({...readRaw(lines), deathType: 'SAFE'}, {base: lines}).raw, 'BOSS_Y(boss("Y")\n\t\t\t.icon(ItemID.A)\n\t\t\t.safe()\n\t\t\t.regions(1))');
});

test('an ID or type change is refused', () => {
  const obor = area('BOSS_OBOR');
  assert.throws(() => writeEntry({...obor, id: 'BOSS_OBOR_2'}, {base: obor.raw}), /saved settings/);
  assert.throws(() => writeEntry({...obor, type: 'RAID'}, {base: obor.raw}), /type/);
  assert.throws(() => applyChanges(SOURCE, [{id: 'BOSS_OBOR', action: 'add', model: obor}]), /already/);
  assert.throws(() => applyChanges(SOURCE, [{id: 'BOSS_GONE', action: 'edit', fields: {}}]), /no longer/);
});

// ---- Validation and proposals ----
import {validateTable, validateChange, idResolver, overlaps} from '../src/core/plugin/validate.mjs';
import {buildChange, buildProposal, applyProposal, diffFields, SCHEMA_HASH} from '../src/core/plugin/proposal.mjs';
import {AREAS_PATH} from '../src/core/plugin/layout.mjs';

const COMMIT = '0b12084'.padEnd(40, '0');
const proposal = changes => buildProposal({baseCommit: COMMIT, changes});
const resolveId = idResolver({constants: table.constants});
const apply = (changes, source = SOURCE) => applyProposal(source, proposal(changes), {resolveId});
const edit = (id, change) => { const base = area(id); return buildChange(change(structuredClone(base)), base); };

test('the real table has no errors, and the crystal limits it never uses are warnings', () => {
  const issues = validateTable(table.areas, {resolveId});
  assert.deepEqual(issues.filter(i => i.level === 'error'), []);
  assert.deepEqual(issues.filter(i => i.rule === 'crystal-limit-unused').map(i => i.id), ['BOSS_BARROWS', 'BOSS_CRAZY_ARCHAEOLOGIST', 'BOSS_SKOTIZO']);
});

test('the safe-or-dangerous rule matches the plugin: Nightmare Zone is told apart from the King Black Dragon by floor', () => {
  assert.deepEqual(overlaps(area('MG_NIGHTMARE_ZONE'), table.areas).map(o => [o.id, o.apart]), [['BOSS_KING_BLACK_DRAGON', true]]);
  const without = table.areas.map(a => a.id === 'MG_NIGHTMARE_ZONE' ? {...a, rules: []} : a);
  assert.match(validateTable(without, {resolveId}).find(i => i.rule === 'told-apart').message, /King Black Dragon would make Nightmare Zone dangerous in region 9033/);
});

test('an edit carries only the changed fields and applies over unrelated upstream edits', () => {
  const change = edit('BOSS_OBOR', a => { a.crystalLimit = 3; a.entrance.direction = 'EASTWARD'; return a; });
  assert.deepEqual(change.fields, {crystalLimit: 3, entrance: {direction: 'EASTWARD'}});
  // Upstream, someone changed Obor's icon meanwhile.
  const upstream = SOURCE.replace('boss("Obor").icon(ItemID.HILLGIANT_BOSS_CLUB)', 'boss("Obor").icon(ItemID.OBORPET)');
  const {files} = apply([change], upstream);
  assert.match(files[AREAS_PATH], /boss\("Obor"\)\.icon\(ItemID\.OBORPET\)\.crystalLimit\(3\)\.regions\(12441\),\n\t\tobject\([^)]*\)\.foundInChunks\(791757\)\.insideWhen\(EntranceDirection\.EASTWARD\)\.sharedText\(\)/);
  // The same field changed upstream is a conflict.
  const clash = SOURCE.replace('boss("Obor").icon(ItemID.HILLGIANT_BOSS_CLUB)', 'boss("Obor").icon(ItemID.HILLGIANT_BOSS_CLUB).crystalLimit(4)');
  assert.throws(() => apply([change], clash), /crystalLimit also changed upstream/);
});

test('a new area is written from its fields and checked against the whole table', () => {
  const fresh = {...readRaw('BOSS_TEST_BOSS(boss("Test Boss").regions(4000))'), icon: 'ItemID.ABYSSAL_WHIP', crystalLimit: 6,
    entrance: {...readRaw('X(boss("x"), object(1))').entrance, ids: ['ObjectID.TEST_DOOR'], regions: [4001], foundInChunks: [5]}};
  const {files, warnings} = apply([buildChange(fresh, null)]);
  assert.match(files[AREAS_PATH], /\tBOSS_TEST_BOSS\(\n\t\tboss\("Test Boss"\)\.icon\(ItemID\.ABYSSAL_WHIP\)\.crystalLimit\(6\)\.regions\(4000\),\n\t\tobject\(ObjectID\.TEST_DOOR\)\.regions\(4001\)\.foundInChunks\(5\)\n\t\),/);
  assert.deepEqual(warnings, []);
  // A name already in use, or an entrance ID another boss has, is refused.
  assert.throws(() => apply([buildChange({...fresh, name: 'Obor'}, null)]), /same name as BOSS_OBOR/);
  assert.throws(() => apply([buildChange({...fresh, entrance: {...fresh.entrance, ids: ['ObjectID.ZALCANO_BARRIER']}}, null)]), /share the entrance ID ObjectID\.ZALCANO_BARRIER/);
  assert.throws(() => apply([buildChange({...fresh, entrance: {...fresh.entrance, regions: [4000]}}, null)]), /region 4000 for both the area and its entrance/);
});

test('changes are checked field by field before anything is written', () => {
  const ok = edit('BOSS_OBOR', a => ({...a, crystalLimit: 5}));
  assert.throws(() => validateChange({...ok, fields: {crystalLimit: 1}}), /2–300 seconds/);
  assert.throws(() => validateChange({...ok, fields: {name: 'Bad\name'}}), /backslashes/);
  assert.throws(() => validateChange({...ok, fields: {icon: 'ItemID.X); evil('}}), /item ID/);
  assert.throws(() => validateChange({...ok, fields: {entrance: {ids: ['1); x(']}}}), /isn’t an object or NPC ID/);
  assert.throws(() => validateChange({...ok, fields: {raw: 'x'}}), /can’t change raw/);
  assert.throws(() => validateChange({...ok, id: 'RAIDS_OBOR'}), /must start with BOSS_/);
  assert.throws(() => validateChange({...buildChange({...readRaw('DUNGEON_X(dungeon("X").regions(1))'), entrance: area('BOSS_OBOR').entrance}, null)}), /dungeons don’t have entrances/);
  assert.throws(() => applyProposal(SOURCE, {...proposal([ok]), schemaHash: 'old'}), /Reload the helper/);
  assert.throws(() => applyProposal(SOURCE, {...proposal([ok]), version: 4}), /older version of the helper/);
  assert.equal(typeof SCHEMA_HASH, 'string');
});

test('removing an entrance that a safeguard needs is refused', () => {
  assert.throws(() => apply([edit('BOSS_DOOM_OF_MOKHAIOTL', a => ({...a, entrance: null}))]), /needs an entrance|needs detection chunks/);
});

test('diffs ignore order and treat an empty chunk list as none', () => {
  const a = area('MG_VOLCANIC_MINE');
  assert.deepEqual(diffFields(a, {...a, regions: [15262, 15263], warnChunks: []}), {});
});

test('an entrance’s item conditions read, write and validate as an editable list', () => {
  const raw = 'BOSS_X(\n\t\tboss("X").regions(1),\n\t\tobject(28900).fromAnyRegion().whenCarrying(ItemID.CATA_TOTEM).whenCarrying(19679)\n\t)';
  const model = readRaw(raw);
  assert.deepEqual(model.entrance.carrying, ['ItemID.CATA_TOTEM', '19679']);
  assert.equal(writeEntry(model, {base: raw}).raw, raw);
  // Removing one item leaves the other in place, after the rules the plugin writes before it.
  assert.equal(writeEntry({...model, entrance: {...model.entrance, carrying: ['ItemID.CATA_TOTEM']}}, {base: raw}).raw,
    raw.replace('.whenCarrying(19679)', ''));
  const skotizo = area('BOSS_SKOTIZO');
  const added = writeEntry({...skotizo, entrance: {...readRaw('X(boss("x"), object(1))').entrance, ids: ['ObjectID.CATA_ALTAR'], carrying: ['ItemID.CATA_TOTEM']}}, {base: skotizo.raw});
  assert.match(added.raw, /object\(ObjectID\.CATA_ALTAR\)\.whenCarrying\(ItemID\.CATA_TOTEM\)/);
  assert.deepEqual(readRaw(added.raw).entrance.carrying, ['ItemID.CATA_TOTEM']);
});

test('an area’s item condition is kept as written, not edited', () => {
  const model = readRaw('BOSS_X(boss("X").regions(1).whenCarrying(ItemID.CATA_TOTEM))');
  assert.deepEqual(model.rules.map(r => [r.method, r.description]), [['whenCarrying', 'Only while the player carries cata totem']]);
});

test('entrance items must be item IDs or ItemID constants, each once', () => {
  const ok = edit('BOSS_OBOR', a => ({...a, crystalLimit: 5}));
  assert.doesNotThrow(() => validateChange({...ok, fields: {entrance: {carrying: ['ItemID.CATA_TOTEM', '19679']}}}));
  assert.throws(() => validateChange({...ok, fields: {entrance: {carrying: ['ItemID.X); evil(']}}}), /isn’t an item ID/);
  assert.throws(() => validateChange({...ok, fields: {entrance: {carrying: ['19679', '19679']}}}), /same item twice/);
});
