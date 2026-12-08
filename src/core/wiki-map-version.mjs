// The wiki's rendered map tiles live under a dated version, such as
// 2026-11-25_a, and older versions are deleted. A version stored with a
// location therefore goes stale, so tile URLs use the newest version known:
// the snapshot's, refreshed daily, or a newer one seen in freshly loaded maps.

export const MAP_VERSION = /^\d{4}-\d{2}-\d{2}_[A-Za-z0-9]+$/;
const TILE_VERSION = /maps\.runescape\.wiki\/osrs\/versions\/([A-Za-z0-9_-]+)\/tiles\//;

/** The newest of these versions; they sort by date. */
export function newestMapVersion(...versions) {
  return versions.flat().filter(v => typeof v === 'string' && MAP_VERSION.test(v)).sort().at(-1) ?? null;
}

/** The newest version in a snapshot: its own field or any location's tiles. */
export function snapshotMapVersion(snapshot) {
  const locations = [...(snapshot?.candidates ?? []), ...(snapshot?.dungeons ?? []), ...(snapshot?.locations ?? [])].flatMap(boss => boss.maps ?? []);
  return newestMapVersion(snapshot?.wikiMapVersion, locations.map(location => location.tiles?.version));
}

/**
 * The wiki's current map version, read by rendering a tiny map through its API.
 * @param {(url: string) => Promise<any>} fetchJSON
 */
export async function fetchWikiMapVersion(fetchJSON) {
  const text = '<mapframe x="3222" y="3218" plane="0" mapID="-1" width="10" height="10" zoom="2"></mapframe>';
  const url = `https://oldschool.runescape.wiki/api.php?action=parse&format=json&formatversion=2&origin=*&contentmodel=wikitext&prop=text&text=${encodeURIComponent(text)}`;
  const data = await fetchJSON(url);
  const version = String(data?.parse?.text ?? '').match(TILE_VERSION)?.[1];
  if (!version || !MAP_VERSION.test(version)) throw new Error('The wiki didn’t return a map version.');
  return version;
}
