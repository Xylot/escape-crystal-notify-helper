import {chunkId,regionId} from './coordinates.mjs';

// Shortest Path (BSD-2-Clause) lists where doors, stairs, lifts and other objects take the player.
export const TRANSPORTS_SOURCE='https://github.com/Skretzo/shortest-path/blob/master/src/main/resources/transports/transports.tsv';
const TRANSPORTS_RAW='https://raw.githubusercontent.com/Skretzo/shortest-path/master/src/main/resources/transports/transports.tsv';

const point=text=>{
  const m=String(text??'').trim().match(/^(\d+) (\d+) ([0-3])$/);
  if(!m)return null;
  const [x,y,plane]=m.slice(1).map(Number);
  return x<16384&&y<16384?{x,y,plane}:null;
};

/** Rows that use an object: origin, destination, its menu text and object ID. */
export function parseTransports(text){
  const rows=[];
  for(const line of String(text).split(/\r?\n/)){
    if(!line.trim()||line.startsWith('#'))continue;
    const [from,to,menu]=line.split('\t');
    const origin=point(from),destination=point(to),m=String(menu??'').trim().match(/^(.+?)\s+(\d+)$/);
    if(!origin||!destination||!m)continue;
    rows.push({origin,destination,label:m[1],id:m[2]});
  }
  return rows;
}

let cached=null;
export function fetchTransports(get=fetch){
  cached??=get(TRANSPORTS_RAW,{signal:AbortSignal.timeout(20000)}).then(r=>{if(!r.ok)throw new Error(`Shortest Path transports returned ${r.status}`);return r.text();}).then(parseTransports).catch(error=>{cached=null;throw error;});
  return cached;
}

/**
 * Where the area's entrance objects lead. A row counts when its object ID is an
 * entrance ID and its origin is where the entrance is known to be (any place, if
 * nothing is known), or within a few tiles of a placed entrance object. An ID
 * alone that leads to many places is too common to say which one is meant.
 */
export function entranceDestinations(rows,{ids=[],regions=[],chunks=[],objects=[]}={}){
  const wanted=new Set(ids.map(String)),regionSet=new Set(regions),chunkSet=new Set(chunks);
  const anywhere=!regionSet.size&&!chunkSet.size&&!objects.length;
  const found=[];
  for(const row of rows){
    const {origin:o,destination:d}=row;
    const placed=objects.some(p=>String(p.id)===row.id&&Math.abs(p.x-o.x)<=3&&Math.abs(p.y-o.y)<=3);
    const known=wanted.has(row.id)&&(anywhere||regionSet.has(regionId(o.x,o.y))||chunkSet.has(chunkId(o.x,o.y)));
    if(!placed&&!known)continue;
    // A door or gate that only moves a step is not a new place.
    if(regionId(o.x,o.y)===regionId(d.x,d.y)&&o.plane===d.plane)continue;
    if(found.some(f=>f.x===d.x&&f.y===d.y&&f.plane===d.plane))continue;
    found.push({x:d.x,y:d.y,region:regionId(d.x,d.y),plane:d.plane,mapId:null,role:'location',transport:true,
      caption:`Where ${row.label} (object ${row.id}) at ${o.x}, ${o.y} leads · from Shortest Path’s transports`,
      source:TRANSPORTS_SOURCE,title:`${row.label} leads here`,revision:null,verified:false});
  }
  // With no place to match against, a common ID such as a ladder matches all over the map.
  return anywhere&&found.length>6?[]:found;
}
