import {AREAS_PATH, FORMAT} from './plugin/layout.mjs';
import {readTable} from './plugin/read.mjs';
import {newestMapVersion} from './wiki-map-version.mjs';

// Snapshot v2 carries the plugin's sources as fetched, plus the wiki catalog.
// Area models are read from the sources when loaded, so the snapshot never
// holds a second, possibly stale, copy of them.

export const SNAPSHOT_VERSION = 2;
/** @type {import('../types').Snapshot} */
export const EMPTY_SNAPSHOT = {version: SNAPSHOT_VERSION, format: FORMAT, generatedAt: null, pluginFetchedAt: null, wikiFetchedAt: null,
  baseCommit: null, sources: {}, candidates: [], dungeons: [], locations: [], warnings: [], wikiMapVersion: null};

const timestamp = value => Number.isFinite(Date.parse(value ?? '')) ? Date.parse(value) : 0;
export const pluginFetchedAt = snapshot => snapshot.pluginFetchedAt ?? snapshot.generatedAt ?? null;
export const wikiFetchedAt = snapshot => snapshot.wikiFetchedAt ?? snapshot.catalog?.fetchedAt ?? null;
export const areaSource = snapshot => snapshot?.sources?.[AREAS_PATH] ?? null;

/** Area models of a snapshot's plugin source; throws with the reason when it can't be read. */
/** @returns {import('../types').Area[]} */
export function snapshotAreas(snapshot) {
  const source = areaSource(snapshot);
  return source ? readTable(source).areas : [];
}

/** Keep the newer plugin data and the newer wiki data of the published and saved snapshots. */
export function mergeSnapshots(published, saved) {
  if (!saved) return published;
  // A saved snapshot from before the plugin's new table has no usable plugin data.
  const savedPlugin = saved.version === SNAPSHOT_VERSION && saved.baseCommit && areaSource(saved);
  const plugin = savedPlugin && timestamp(pluginFetchedAt(saved)) > timestamp(pluginFetchedAt(published)) ? saved : published;
  const wiki = saved.catalog && timestamp(wikiFetchedAt(saved)) > timestamp(wikiFetchedAt(published)) ? saved : published;
  return {...published, version: SNAPSHOT_VERSION, format: FORMAT, baseCommit: plugin.baseCommit, sources: plugin.sources, warnings: plugin.warnings ?? [], pluginFetchedAt: pluginFetchedAt(plugin),
    wikiIncomplete: wiki.wikiIncomplete ?? [], candidates: wiki.candidates, catalog: wiki.catalog, dungeons: wiki.dungeons ?? published.dungeons, locations: wiki.locations ?? published.locations ?? [], wikiFetchedAt: wikiFetchedAt(wiki),
    wikiMapVersion: newestMapVersion(published.wikiMapVersion, saved.wikiMapVersion)};
}
