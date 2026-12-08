import {useEffect,useMemo,useState} from 'react';
import {brushChunk} from './core/coverage-brush.mjs';
import {RegionMap} from './Map';
import {encounterLocations,refreshedLocation} from './core/encounter.mjs';
import {chunkRegion} from './core/drafts.mjs';
import {regionId,regionOrigin} from './core/coordinates.mjs';
import {areaTileSource} from './core/tile-source.mjs';
import {outlineCoverage} from './core/map-outline.mjs';
import {isDungeon,isMinigame} from './core/plugin/types.mjs';
import {entranceDestinations,fetchTransports} from './core/transports.mjs';
import type {Boss,Draft,Location} from './types';

export type Brush='regions'|'warn'|'exclude';
type Edit=(change:Partial<Draft>)=>void;
const sorted=(values:number[])=>[...new Set(values)].sort((a,b)=>a-b);
const validChunk=(id:number)=>Number.isInteger(id)&&id>=0&&id<=4194303;
const sameChoice=(a:Location,b:Location)=>a.x===b.x&&a.y===b.y&&a.source===b.source&&a.plane===b.plane&&a.mapId===b.mapId&&JSON.stringify(a.outline)===JSON.stringify(b.outline);

export const BRUSHES:{value:Brush;label:string;hint:string}[]=[
  {value:'regions',label:'Whole regions',hint:'Click a region to add or remove it'},
  {value:'warn',label:'Warns only here',hint:'Click chunks. Once any are chosen, only chosen chunks warn'},
  {value:'exclude',label:'Never warns here',hint:'Click chunks that never warn, such as a safe corner'},
];

/** Toggle a chunk with a brush, keeping the two chunk lists apart and inside the regions. */
type Props={boss:Boss;draft:Draft;update:Edit;onError:(message:string)=>void;onLoad:()=>void;loading?:boolean;context?:Location;onContext?:(location:Location)=>void};

/** Where the area's entrance objects lead, from Shortest Path's transport list. */
function useEntranceDestinations(boss:Boss,draft:Draft){
  const entrance=draft.entrance,objectsOnly=!entrance||entrance.kind!=='NPC';
  const ids=objectsOnly?entrance?.ids??[]:[];
  const objects=useMemo(()=>boss.maps.flatMap(m=>m.entranceObjects??[]),[boss.maps]);
  const key=JSON.stringify([ids,entrance?.regions,entrance?.onlyInRegions,entrance?.warnChunks,entrance?.foundInChunks,draft.objectChunks,objects]);
  const [found,setFound]=useState<Location[]>([]);
  useEffect(()=>{
    if(!ids.length&&!objects.length){setFound([]);return;}
    let live=true;
    fetchTransports().then(rows=>{if(live)setFound(entranceDestinations(rows,{ids,objects,
      regions:[...(entrance?.regions??[]),...(entrance?.onlyInRegions??[])],
      chunks:[...(entrance?.warnChunks??[]),...(entrance?.foundInChunks??[]),...Object.values(draft.objectChunks??{}).flat()]}) as Location[]);}).catch(()=>{if(live)setFound([]);});
    return ()=>{live=false;};
  },[key]);
  return found;
}

/** The map for the area's own coverage: regions, then chunks that warn or never warn. */
export default function CoverageMap({boss,draft,update,onError,onLoad,loading,context,onContext}:Props) {
  const locations=useMemo(()=>encounterLocations(boss).arena as Location[],[boss]);
  const destinations=useEntranceDestinations(boss,draft);
  const all=useMemo(()=>{const wiki=[...locations,...boss.maps.filter(m=>!locations.some(l=>sameChoice(l,m)))];return [...wiki,...destinations.filter(d=>!wiki.some(l=>sameChoice(l,d)))];},[locations,boss.maps,destinations]);
  const [choice,setChoice]=useState(''),[manual,setManual]=useState<Location|null>(null),[plane,setPlane]=useState<number|null>(null),[jump,setJump]=useState('');
  const [brush,setBrush]=useState<Brush>(()=>draft.excludeChunks.length?'exclude':draft.warnChunks?.length?'warn':'regions');
  const [jumpCenter,setJumpCenter]=useState<[number,number]|null>(null),[recenter,setRecenter]=useState(0);
  const saved=refreshedLocation(context,all) as Location|undefined;
  const regionFallback=useMemo<Location|null>(()=>{const region=draft.regions[0];if(region===undefined)return null;const p=regionOrigin(region);return {x:p.x+32,y:p.y+32,region,plane:null,mapId:null,role:'location',caption:'Selected coverage · check it in game',source:'',title:'Selected region',revision:null,verified:false};},[draft.regions[0]]);
  const selected=manual??(choice!==''?all[Number(choice)]:undefined)??saved??locations[0]??regionFallback;
  const shownPlane=plane??selected?.plane??0;
  const center=useMemo<[number,number]>(()=>jumpCenter??(selected?[selected.x,selected.y]:[3200,3200]),[selected?.x,selected?.y,jumpCenter,recenter]);
  const warn=useMemo(()=>(draft.warnChunks??[]).filter(validChunk),[draft.warnChunks]);
  const exclude=useMemo(()=>draft.excludeChunks.filter(validChunk),[draft.excludeChunks]);
  useEffect(()=>{if(selected)onContext?.({...selected,plane:shownPlane});},[selected,shownPlane]);

  function selectArea(location:Location){
    try{
      const coverage=location.outline?outlineCoverage(location.outline):{regions:[location.region],chunks:[]};
      update({regions:sorted([...draft.regions,...coverage.regions]),...(coverage.chunks.length?{warnChunks:sorted([...(draft.warnChunks??[]),...coverage.chunks])}:{})});
      if(coverage.chunks.length)setBrush('warn');
    }catch(error){onError((error as Error).message);}
  }

  const kind=isDungeon(boss)?'Dungeon':isMinigame(boss)?'Minigame':'Area';
  return <section className="location-pane arena" aria-label={`${kind} coverage`}>
    <div className="location-heading"><div><span className="location-icon">◇</span><h2>{kind} coverage</h2></div><span className="badge">{draft.regions.length?`${draft.regions.length} ${draft.regions.length===1?'region':'regions'}`:'Choose regions'}</span></div>
    <div className="location-choice"><label><span className="sr-only">Map location</span><select value={manual?'manual':String(selected?all.indexOf(selected):-1)} onChange={event=>{setChoice(event.target.value);setManual(null);setPlane(null);setJumpCenter(null);}}>
      <option value="manual" disabled>Typed coordinates</option>
      {selected&&!all.includes(selected)&&!manual&&<option value="-1" disabled>{selected.title} · Region {selected.region}</option>}
      {!selected&&<option value="-1">Choose a location</option>}
      {all.map((location,index)=><option key={index} value={String(index)}>{location.title}{location.music?' · music area':''}{location.transport?' · entrance destination':''}{location.outline?` · outline${location.plane!==null?` · floor ${location.plane}`:''}`:` · Region ${location.region}`}{location.role==='entrance'?' · entrance':''}</option>)}
    </select></label>{selected&&selected!==regionFallback&&<button type="button" className="add-location" onClick={()=>selectArea(selected)}>{selected.outline?'Add outline':`Add region ${selected.region}`}</button>}<label className="plane-control">Floor <select aria-label="Map floor" value={shownPlane} onChange={event=>setPlane(Number(event.target.value))}>{[0,1,2,3].map(p=><option key={p}>{p}</option>)}</select></label></div>
    <div className="pane-tools brush-tools">
      <div className="brush-switch" role="radiogroup" aria-label="What a click does">{BRUSHES.map(item=><button key={item.value} type="button" role="radio" aria-checked={brush===item.value} className={`brush-${item.value} ${brush===item.value?'chosen':''}`} onClick={()=>setBrush(item.value)}><span className="brush-swatch" aria-hidden="true"/>{item.label}</button>)}</div>
      {(warn.length>0||exclude.length>0)&&<button type="button" className="text-button" onClick={()=>update({warnChunks:null,excludeChunks:[]})}>Clear chunks</button>}
      <button type="button" className="recenter" onClick={()=>{setJumpCenter(null);setRecenter(n=>n+1);}}>⌖ Recenter</button>
      <form className="pane-jump" onSubmit={event=>{event.preventDefault();try{const parts=jump.trim().split(/[\s,]+/);if(parts.length!==2)throw new Error('Enter X, Y coordinates.');const [x,y]=parts.map(Number);if(!Number.isInteger(x)||!Number.isInteger(y))throw new Error('Coordinates are whole numbers.');setJumpCenter([x,y]);setManual({x,y,region:regionId(x,y),plane:shownPlane,mapId:null,role:'location',caption:'Typed coordinates',source:'',title:'Typed coordinates',revision:null,verified:false});}catch(error){onError((error as Error).message);}}}><input aria-label="Jump to coordinates" value={jump} onChange={event=>setJump(event.target.value)} placeholder="Jump to X, Y"/><button>Go →</button></form>
    </div>
    {selected?<RegionMap tileSource={selected.tiles??areaTileSource(boss.maps)} selected={draft.regions} existing={boss.entry?.regions??[]} locations={selected.outline?[selected]:[selected]} center={center} plane={shownPlane}
      chunks={warn} marked={exclude} markTone="exclude" chunkMode={brush!=='regions'} hint={BRUSHES.find(b=>b.value===brush)!.hint}
      onChunkToggle={id=>{const change=brushChunk(draft,brush==='regions'?'warn':brush,id) as Partial<Draft>|string;if(typeof change==='string')onError(change);else update(change);}}
      onToggle={id=>update({regions:draft.regions.includes(id)?draft.regions.filter(n=>n!==id):sorted([...draft.regions,id])})}/>
    :<div className="missing-location"><span>◇</span><h3>{loading?'Finding wiki locations…':'No location yet'}</h3><p>Load the wiki’s locations, or jump to coordinates you know.</p><button disabled={loading} onClick={onLoad}>{loading?'Loading…':'Load wiki locations'}</button></div>}
    <div className="pane-caption"><span className="dot gold"/>{selected?selected.caption||'Wiki map · check this location in game':'No coordinates assumed'}{selected?.source&&<a href={selected.source} target="_blank" rel="noreferrer">Source ↗</a>}</div>
  </section>;
}
