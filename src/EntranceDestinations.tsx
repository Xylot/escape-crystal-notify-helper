import {chunkId,chunkOrigin,regionId} from './core/coordinates.mjs';
import {TRANSPORTS_SOURCE} from './core/transports.mjs';
import type {Draft,Location} from './types';

/** Whether a destination falls in the area's coverage, as far as its regions and chunks say. */
export function inArea(draft:Draft,place:Location){
  if(!draft.regions.includes(place.region))return false;
  const chunk=chunkId(place.x,place.y),excluded=draft.excludeChunks.includes(chunk);
  // Once a region has warn chunks, only those chunks of it warn.
  const warn=(draft.warnChunks??[]).filter(id=>{const p=chunkOrigin(id);return regionId(p.x,p.y)===place.region;});
  return !excluded&&(!warn.length||warn.includes(chunk));
}

/** Where the entrance leads, and whether the area's coverage includes it. */
export default function EntranceDestinations({draft,destinations}:{draft:Draft;destinations:Location[]}){
  if(!destinations.length)return null;
  return <section className="entrance-destinations" aria-label="Where the entrance leads">
    <strong>Leads to</strong>
    <ul>{destinations.map(place=>{const inside=inArea(draft,place);return <li key={`${place.x}:${place.y}:${place.plane}`} title={place.caption}>
      <span>{place.title}</span><small>Floor {place.plane??0} · Region {place.region}</small>
      <span className={inside?'destination-in':'destination-out'}>{inside?'In the area':'Not in the area’s coverage'}</span>
    </li>;})}</ul>
    <a href={TRANSPORTS_SOURCE} target="_blank" rel="noreferrer">Shortest Path transports ↗</a>
  </section>;
}
