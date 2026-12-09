import {fetchDungeonCatalog, retainDungeonLocations} from '../src/core/dungeons.mjs';
import {fetchLocationCatalog} from '../src/core/locations.mjs';
import Parser from 'wikiparser-node';
import {readFile, writeFile, mkdir, appendFile} from 'node:fs/promises';
import {importWiki} from '../src/core/wiki.mjs';
import {fetchBossCatalog, reconcileCatalog} from '../src/core/catalog.mjs';
import {latestCommit, fetchPluginSources} from '../src/core/plugin/fetch.mjs';
import {FORMAT} from '../src/core/plugin/layout.mjs';
import {SNAPSHOT_VERSION} from '../src/core/snapshot.mjs';
import {fetchWikiMapVersion} from '../src/core/wiki-map-version.mjs';

// Refreshes public/data/snapshot.json from the plugin and the OSRS Wiki.
// A plugin the helper can't read fails this script, so CI shows it instead of
// publishing a snapshot that silently stops matching the plugin.

// The GitHub token goes to GitHub only. Other sites shouldn't see it, and the
// wiki's API rejects any request with an Authorization header it didn't issue.
const GITHUB_HOSTS = new Set(['api.github.com', 'raw.githubusercontent.com']);
function headersFor(url) {
  const headers = {'User-Agent': 'EscapeCrystalContentEditor/0.2'};
  if (process.env.GH_TOKEN && GITHUB_HOSTS.has(new URL(url).hostname)) headers.Authorization = `Bearer ${process.env.GH_TOKEN}`;
  return headers;
}
async function get(url) {
  const r = await fetch(url, {headers: headersFor(url), signal: AbortSignal.timeout(30000)});
  if (!r.ok) { const e = new Error(`${url}: HTTP ${r.status}`); e.status = r.status; throw e; }
  return r;
}
const fetchText = async url => { try { return await (await get(url)).text(); } catch (e) { if (e.status === 404) return null; throw e; } };

const old = JSON.parse(await readFile('public/data/snapshot.json', 'utf8'));
const sha = await latestCommit(async url => (await get(url)).json());
let plugin;
try { plugin = await fetchPluginSources(fetchText, sha); }
catch (error) {
  if (!error.pluginFormat) throw error;
  // Not a network problem: the plugin changed in a way this helper can't read.
  console.error(`::error::The helper can't read plugin commit ${sha}: ${error.message}`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, 'plugin_incompatible=true\n');
  process.exit(2);
}
const warnings = [...plugin.problems];

const [catalog, dungeonCatalog] = await Promise.all([fetchBossCatalog(Parser), fetchDungeonCatalog(Parser)]);
const dungeons = retainDungeonLocations(dungeonCatalog.dungeons, old.dungeons);
// If Category:Locations fails to load, keep the published list, as with the map version.
let locations = old.locations ?? [];
try { locations = retainDungeonLocations((await fetchLocationCatalog()).locations, old.locations); }
catch (error) { warnings.push(`Kept the previous Category:Locations list: ${error.message}`); }
// Keep every discovered boss, even when no location is available.
const candidates = reconcileCatalog(catalog.bosses, plugin.areas).map(b => {
  const prior = old.candidates.find(c => c.wikiTitle === b.wikiTitle);
  return {...b, maps: prior?.maps ?? [], links: prior?.links ?? [], warnings: prior?.warnings ?? [], locationsLoaded: prior?.locationsLoaded ?? false};
});
// Keep discovery quick. Enrich other entries on demand, or all of them with --enrich.
for (const boss of candidates.filter(b => b.wikiTitle === 'Shellbane gryphon' || process.argv.includes('--enrich') && !b.supportedBy.length)) {
  try { const data = await importWiki(Parser, boss.wikiTitle, boss.locationTitles); Object.assign(boss, {maps: data.maps, links: data.links, warnings: data.warnings, locationsLoaded: true}); }
  catch (error) { boss.warnings.push(`Location refresh failed: ${error.message}`); }
}
const now = new Date().toISOString();
let wikiMapVersion = old.wikiMapVersion ?? null;
try { wikiMapVersion = await fetchWikiMapVersion(async url => (await get(url)).json()); }
catch (error) { warnings.push(`Kept the previous wiki map version: ${error.message}`); }
const snapshot = {version: SNAPSHOT_VERSION, wikiMapVersion, format: FORMAT, generatedAt: now, pluginFetchedAt: now, wikiFetchedAt: now, baseCommit: sha, sources: plugin.sources,
  candidates, dungeons, locations, warnings, catalog: {source: catalog.source, revision: catalog.revision, count: candidates.length, fetchedAt: now}};
await mkdir('public/data', {recursive: true});
await writeFile('public/data/snapshot.json', JSON.stringify(snapshot, null, 2) + '\n');
for (const warning of warnings) console.warn(`::warning::${warning}`);
console.log(`Boss page revision ${catalog.revision}: ${candidates.length} bosses; ${candidates.filter(b => !b.supportedBy.length).length} unsupported. Plugin ${sha}: ${plugin.areas.length} areas. ${locations.length} wiki locations.`);
