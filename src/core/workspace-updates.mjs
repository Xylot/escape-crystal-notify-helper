import {entryId} from './drafts.mjs';
import {latestCommit} from './plugin/fetch.mjs';
import {api} from './wiki.mjs';
import {fetchLocationCatalog} from './locations.mjs';
import {fetchWikiMapVersion,snapshotMapVersion} from './wiki-map-version.mjs';

export async function readJSON(url) {
  const response = await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(20000)});
  if (!response.ok) throw new Error('Request failed (HTTP '+response.status+').');
  return response.json();
}

export const pluginHead = () => latestCommit(readJSON);

export function wikiDifferences(snapshot, pages, locations, mapVersion) {
  const changed = [];
  for (const [name,revision] of [['Boss',snapshot.catalog?.revision],['List of dungeons',snapshot.dungeons?.[0]?.catalogRevision]]) {
    const page = pages.find(p=>p.title===name);
    if (!page?.lastrevid) throw new Error('Could not verify the '+name+' page.');
    if (page.lastrevid!==revision) changed.push(name==='Boss'?'boss list':'dungeon list');
  }
  // Category membership can change without a new revision on the category page.
  const saved = new Set(snapshot.locations?.map(row=>row.wikiTitle));
  if (locations.length!==saved.size || locations.some(row=>!saved.has(row.wikiTitle))) changed.push('locations');
  if (mapVersion!==snapshotMapVersion(snapshot)) changed.push('map version');
  return changed;
}

export async function checkWiki(snapshot) {
  const [data,catalog,mapVersion] = await Promise.all([
    api({action:'query',prop:'info',titles:'Boss|List of dungeons',formatversion:'2'}),
    fetchLocationCatalog(),
    fetchWikiMapVersion(readJSON),
  ]);
  return wikiDifferences(snapshot,data.query?.pages??[],catalog.locations,mapVersion);
}

export function draftConflicts(drafts, areas) {
  const byId = new Map(areas.map(area=>[area.id,area.raw.replaceAll('\r\n','\n')]));
  return drafts.filter(d=>d.baseRaw ? byId.get(d.id)!==d.baseRaw.replaceAll('\r\n','\n') : byId.has(d.id)||byId.has(entryId(d)));
}
