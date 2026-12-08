import {PLUGIN_REPO, PLUGIN_BRANCH, SOURCE_PATHS, CONTRACT_PATHS, CONTRACT_DSL_PATH, pluginRawUrl} from './layout.mjs';
import {readTable} from './read.mjs';
import {knownMethods} from './schema.mjs';

// One way to load the plugin: the browser's Sync, the refresh script and the
// worker all call this with their own `fetchText`.

/** The latest commit on the plugin's branch. */
export async function latestCommit(fetchJSON) {
  const commit = await fetchJSON(`https://api.github.com/repos/${PLUGIN_REPO}/commits/${PLUGIN_BRANCH}`);
  if (!/^[a-f0-9]{40}$/.test(commit?.sha ?? '')) throw new Error('GitHub didn’t return a plugin commit.');
  return commit.sha;
}

/** Marks an error as the plugin's format changing, as opposed to a network failure. */
function formatError(error) { error.pluginFormat = true; return error; }

/**
 * The plugin's sources at a commit, checked by parsing them. Contract files
 * are optional; a missing one is reported, not fatal.
 * `fetchText(url)` resolves to the text, or null for a 404.
 * @param {(url: string) => Promise<string|null>} fetchText @param {string} sha @returns {Promise<{sha: string, sources: Record<string, string>, contract: any, areas: import('../../types').Area[], problems: string[]}>}
 */
export async function fetchPluginSources(fetchText, sha) {
  const sources = {};
  for (const path of SOURCE_PATHS) {
    const text = await fetchText(pluginRawUrl(path, sha));
    if (text == null) throw formatError(new Error(`The plugin no longer has ${path}. The helper needs an update to read this plugin version.`));
    sources[path] = text;
  }
  const contract = {};
  for (const path of CONTRACT_PATHS) {
    const text = await fetchText(pluginRawUrl(path, sha)).catch(() => null);
    if (text != null) try { contract[path] = JSON.parse(text); } catch { /* A broken contract file is reported by contractProblems. */ }
  }
  let table;
  try { table = readTable(sources[SOURCE_PATHS[0]]); }
  catch (error) { throw formatError(error); }
  return {sha, sources, contract, areas: table.areas, problems: contractProblems(contract)};
}

/** Builder methods the plugin documents that the helper has no row for. */
export function contractProblems(contract) {
  const dsl = contract?.[CONTRACT_DSL_PATH];
  if (!dsl?.chains) return [];
  const problems = [];
  for (const [chain, methods] of Object.entries(dsl.chains)) {
    if (!['area', 'entrance', 'safeguard'].includes(chain)) { problems.push(`The plugin has a new kind of rule chain, ${chain}.`); continue; }
    for (const method of methods.map(m => m.name ?? m)) {
      if (!knownMethods(chain).has(method)) problems.push(`The plugin added ${chain}.${method}(…), which the helper shows read-only until it’s supported.`);
    }
  }
  return problems;
}
