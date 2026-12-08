import {readFile, stat} from 'node:fs/promises';
import {join} from 'node:path';
import {readTable, usedMethods} from '../src/core/plugin/read.mjs';
import {writeEntry} from '../src/core/plugin/write.mjs';
import {knownMethods} from '../src/core/plugin/schema.mjs';
import {validateTable} from '../src/core/plugin/validate.mjs';
import {contractProblems} from '../src/core/plugin/fetch.mjs';
import {contractDisagreements, itemResolver} from '../src/core/plugin/contract.mjs';
import {exportOptions} from '../src/core/export-options.mjs';
import {ITEM_NAMES} from '../src/core/item-ids.mjs';
import {AREAS_PATH, CONTRACT_AREAS_PATH, CONTRACT_DSL_PATH} from '../src/core/plugin/layout.mjs';

// Checks the plugin table the way the editor will use it: every entry reads,
// writes back byte for byte when unchanged, and the table passes the plugin's
// own rules. Methods the helper doesn't know are reported, since the editor
// keeps them as written but can't edit them.
//
//   node scripts/check-plugin.mjs [snapshot.json]      the published snapshot (default)
//   node scripts/check-plugin.mjs ../escape-crystal-notify
//                                                      a plugin checkout; also compares
//                                                      the helper's reading with the
//                                                      plugin's contract/ files
//
// The plugin's CI runs the second form against its pull requests.

const target = process.argv[2] ?? 'public/data/snapshot.json';
const checkout = (await stat(target)).isDirectory();
const optional = async path => { try { return JSON.parse(await readFile(join(target, path), 'utf8')); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } };

let source, label, contract = {};
if (checkout) {
  source = await readFile(join(target, AREAS_PATH), 'utf8');
  label = `Plugin checkout ${target}`;
  contract = {[CONTRACT_AREAS_PATH]: await optional(CONTRACT_AREAS_PATH), [CONTRACT_DSL_PATH]: await optional(CONTRACT_DSL_PATH)};
} else {
  const snapshot = JSON.parse(await readFile(target, 'utf8'));
  source = snapshot.sources?.[AREAS_PATH];
  if (!source) throw new Error(`The snapshot has no ${AREAS_PATH}. Run npm run refresh.`);
  label = `Plugin ${snapshot.baseCommit}`;
}

const table = readTable(source);
const failures = [], notes = [];
for (const area of table.areas) {
  const written = writeEntry(area, {base: area.raw}).raw;
  if (written !== area.raw) failures.push(`${area.id} doesn't write back unchanged.`);
}
const options = exportOptions(source);
for (const issue of validateTable(table.areas, options).filter(i => i.level === 'error')) failures.push(`${issue.id}: ${issue.message}`);
const used = usedMethods(source);
for (const chain of ['area', 'entrance', 'safeguard']) {
  for (const method of [...used[chain]].filter(m => !knownMethods(chain).has(m))) console.warn(`::warning::The plugin uses ${method}() in ${chain} chains, which the helper keeps as written but can't edit.`);
}

if (checkout) {
  for (const problem of contractProblems(contract)) console.warn(`::warning::${problem}`);
  const areas = contract[CONTRACT_AREAS_PATH];
  if (!areas) notes.push(`No ${CONTRACT_AREAS_PATH}, so the helper's reading wasn't compared with the plugin's.`);
  else {
    const {problems, unchecked} = contractDisagreements(table.areas, areas, {resolveId: options.resolveId, itemId: itemResolver(ITEM_NAMES)});
    failures.push(...problems);
    for (const item of unchecked) console.warn(`::notice::Not compared: ${item}`);
    if (!problems.length) notes.push(`Every area matches ${CONTRACT_AREAS_PATH}${unchecked.length ? ` (${unchecked.length} value${unchecked.length === 1 ? '' : 's'} not compared)` : ''}.`);
  }
}

for (const failure of failures) console.error(`::error::${failure}`);
if (failures.length) process.exit(1);
console.log(`${label}: ${table.areas.length} areas read, write back unchanged and pass the table rules.`);
for (const note of notes) console.log(note);
