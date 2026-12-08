import {chunkId,regionId} from './coordinates.mjs';
import {outlineCoverage} from './map-outline.mjs';

// Shortest Path (BSD-2-Clause) lists where doors, stairs, lifts and other objects take the player.
export const TRANSPORTS_SOURCE='https://github.com/Skretzo/shortest-path/blob/master/src/main/resources/transports/transports.tsv';
const TRANSPORTS_RAW='https://raw.githubusercontent.com/Skretzo/shortest-path/master/src/main/resources/transports/transports.tsv';

/** @typedef {{x:number,y:number,plane:number}} Point */
/** @typedef {{origin:Point,destination:Point,label:string,id:string}} Transport */
/** @param {unknown} text @returns {Point|null} */
const point=text=>{
  const m=String(text??'').trim().match(/^(\d+) (\d+) ([0-3])$/);
  if(!m)return null;
  const [x,y,plane]=m.slice(1).map(Number);
  return x<16384&&y<16384?{x,y,plane}:null;
};

/** Rows that use an object: origin, destination, its menu text and object ID. @param {string} text @returns {Transport[]} */
export function parseTransports(text){
  /** @type {Transport[]} */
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

/** @type {Promise<Transport[]>|null} */
let cached=null;
/** @param {typeof fetch} [get] @returns {Promise<Transport[]>} */
export function fetchTransports(get=fetch){
  cached??=get(TRANSPORTS_RAW,{signal:AbortSignal.timeout(20000)}).then(r=>{if(!r.ok)throw new Error(`Shortest Path transports returned ${r.status}`);return r.text();}).then(parseTransports).catch(error=>{cached=null;throw error;});
  return cached;
}

/**
 * Where the area's entrance objects lead. A row counts when its object ID is an
 * entrance ID and its origin is where the entrance is known to be (any place, if
 * nothing is known), or within a few tiles of a placed entrance object. An ID
 * alone that leads to many places is too common to say which one is meant.
 * @param {Transport[]} rows
 * @param {{ids?:string[],regions?:number[],chunks?:number[],objects?:{id:string,x:number,y:number}[]}} [entrance]
 * @returns {import('../types').Location[]}
 */
export function entranceDestinations(rows,{ids=[],regions=[],chunks=[],objects=[]}={}){
  const wanted=new Set(ids.map(String)),regionSet=new Set(regions),chunkSet=new Set(chunks);
  const anywhere=!regionSet.size&&!chunkSet.size&&!objects.length;
  /** @type {import('../types').Location[]} */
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
      source:TRANSPORTS_SOURCE,title:`${row.label} → ${d.x}, ${d.y}`,revision:null,verified:false});
  }
  // With no place to match against, a common ID such as a ladder matches all over the map.
  return anywhere&&found.length>6?[]:found;
}

/**
 * Whether a place is already offered: inside an option's outline, or in the
 * region of an option's point, on the same floor when both floors are known.
 * @param {import('../types').Location} place @param {import('../types').Location[]} options
 */
export function alreadyOffered(place,options){
  const chunk=chunkId(place.x,place.y);
  return options.some(option=>{
    if(option.plane!==null&&place.plane!==null&&option.plane!==place.plane)return false;
    if(!option.outline)return option.region===place.region;
    try{return outlineCoverage(option.outline).chunks.includes(chunk);}catch{return false;}
  });
}

/** The object a transport row uses, placed where the object dump has it (or the row's own tile). */
function placedObject(row,data){
  const o=row.origin,region=regionId(o.x,o.y);
  const near=(data?.regions?.[String(region)]?.locs??[]).filter(l=>String(l.id)===row.id&&l.level===o.plane&&Math.abs(l.x-o.x)<=4&&Math.abs(l.y-o.y)<=4)
    .sort((a,b)=>Math.hypot(a.x-o.x,a.y-o.y)-Math.hypot(b.x-o.x,b.y-o.y))[0];
  const type=data?.types?.[row.id];
  const name=type?.displayName??type?.name??(row.label.split(' ').slice(1).join(' ')||row.label);
  return {id:row.id,name,x:near?.x??o.x,y:near?.y??o.y,plane:o.plane};
}

/**
 * Ways into an area: transports that start outside its regions and land inside
 * them, grouped by the chunk they start in like the object dump's suggestions.
 * @param {Transport[]} rows
 * @param {{regions:number[],data?:any,limit?:number}} area
 * @returns {import('../types').Location[]}
 */
export function entrancesInto(rows,{regions,data,limit=12}){
  const inside=new Set(regions),groups=new Map();
  for(const row of rows){
    const {origin:o,destination:d}=row;
    if(!inside.has(regionId(d.x,d.y))||inside.has(regionId(o.x,o.y)))continue;
    const object=placedObject(row,data),key=`${chunkId(object.x,object.y)}:${object.plane}`;
    if(!groups.has(key))groups.set(key,[]);
    const group=groups.get(key);
    if(!group.some(g=>g.id===object.id&&g.x===object.x&&g.y===object.y))group.push(object);
  }
  return [...groups.values()].slice(0,limit).map(objects=>{
    const first=objects[0],ids=[...new Set(objects.map(o=>o.id))].sort((a,b)=>Number(a)-Number(b));
    const title=`${[...new Set(objects.map(o=>o.name))].join(' / ')} · ${ids.length===1?'Object':'Objects'} ${ids.join(', ')}`;
    return {x:first.x,y:first.y,pinX:first.x,pinY:first.y,region:regionId(first.x,first.y),plane:first.plane,mapId:null,
      role:'entrance',title,caption:`Leads into the area · ${title} · from Shortest Path’s transports`,source:TRANSPORTS_SOURCE,revision:null,verified:false,
      notificationChunks:[chunkId(first.x,first.y)],entranceObjects:objects.map(({id,name,x,y})=>({id,name,x,y}))};
  });
}
