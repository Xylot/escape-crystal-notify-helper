import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

// The scripts CI runs (refresh, apply-proposal, …) fetch from the network or
// write files as soon as they load, so the suite never imports them. A syntax
// error in one would only show up as a failed workflow step; check them here.
const scripts = readdirSync(new URL('../scripts/', import.meta.url)).filter(name => /\.m?js$/.test(name));

test('every script parses', () => {
  assert.ok(scripts.includes('refresh.mjs'));
  for (const name of scripts) {
    const result = spawnSync(process.execPath, ['--check', new URL(`../scripts/${name}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], {encoding: 'utf8'});
    assert.equal(result.status, 0, `${name} doesn't parse:\n${result.stderr}`);
  }
});
