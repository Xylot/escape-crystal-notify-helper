// Run explicitly against a local plugin checkout; never modifies a remote repo.
import {readFile, copyFile, mkdir, readdir} from 'node:fs/promises';
import path from 'node:path';
import {AREAS_PATH} from '../src/core/plugin/layout.mjs';
const root = process.argv[2];
if (!root) throw new Error('Usage: node scripts/install-plugin-workflow.mjs /path/to/plugin');
await readFile(path.join(root, AREAS_PATH));
const base = path.join(root, '.github/content-editor');
await mkdir(path.join(base, 'src/core/plugin'), {recursive: true});
await mkdir(path.join(base, 'scripts'), {recursive: true});
await mkdir(path.join(root, '.github/workflows'), {recursive: true});
for (const file of await readdir('src/core/plugin')) await copyFile(`src/core/plugin/${file}`, path.join(base, 'src/core/plugin', file));
for (const file of ['gameval-code.mjs', 'gameval-ids.mjs']) await copyFile(`src/core/${file}`, path.join(base, 'src/core', file));
await copyFile('scripts/apply-proposal.mjs', path.join(base, 'scripts/apply-proposal.mjs'));
await copyFile('integration/content-proposal.yml', path.join(root, '.github/workflows/content-proposal.yml'));
console.log('Installed the workflow and the proposal validator. Review and commit these files in the plugin checkout.');
