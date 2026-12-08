import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {applyProposal} from '../src/core/plugin/proposal.mjs';
import {AREAS_PATH} from '../src/core/plugin/layout.mjs';
import {exportOptions} from '../src/core/export-options.mjs';

// Applies a helper proposal to a plugin checkout: the maintainer workflow's
// path for proposals sent without the PR backend.

const [file, root = '.'] = process.argv.slice(2);
if (!file) throw new Error('Usage: node scripts/apply-proposal.mjs proposal.json /path/to/plugin');
const text = await readFile(file, 'utf8');
if (Buffer.byteLength(text) > 200000) throw new Error('The proposal is larger than 200 KB.');
const proposal = JSON.parse(text);
const target = path.resolve(root, AREAS_PATH);
const source = await readFile(target, 'utf8');
const {files, report, warnings} = applyProposal(source, proposal, exportOptions(source));
await writeFile(target, files[AREAS_PATH]);
for (const warning of warnings) console.warn(`::warning::${warning.message}`);
for (const item of report) for (const call of item.dropped) console.warn(`::warning::${item.id}: removed ${call}, which referred to entrance IDs that are gone.`);
console.log(`Applied ${proposal.changes.length} change${proposal.changes.length === 1 ? '' : 's'} to ${AREAS_PATH}.`);
