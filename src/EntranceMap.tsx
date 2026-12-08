import {useEffect,useMemo,useRef,useState} from 'react';
import {RegionMap} from './Map';
import {encounterLocations,refreshedLocation} from './core/encounter.mjs';
import {draftLayout,chunkRegion} from './core/drafts.mjs';
import {emptyEntrance} from './core/plugin/read.mjs';
import {approachChange,toggleApproachRegion,entranceArenaFallback} from './core/entrance-area.mjs';
import {regionOrigin} from './core/coordinates.mjs';
import {areaTileSource} from './core/tile-source.mjs';
import type {Boss,Draft,Location} from './types';
import EntranceDestinations from './EntranceDestinations';
import {useEntranceDestinations} from './useTransports';

type Brush='regions'|'warn'|'found';
type Edit=(change:Partial<Draft>)=>void;
const sorted=(values:number[])=>[...new Set(values)].sort((a,b)=>a-b);
const validChunk=(id:number)=>Number.isInteger(id)&&id>=0&&id<=4194303;
const BRUSHES:{value:Brush;label:string;hint:string}[]=[
  {value:'regions',label:'Way-in regions',hint:'Click a region to add it to the way in'},
  {value:'warn',label:'Warns only here',hint:'Click chunks. Once any are chosen, only they warn on the way in'},
  {value:'found',label:'Entrance is here',hint:'Click the chunks the entrance stands in'},
];

type Props={boss:Boss;draft:Draft;update:Edit;onError:(message:string)=>void;onLoad:()=>void;loading?:boolean;context?:Location;onContext?:(location:Location)=>void};

/** The map for the way in: its regions, the chunks that warn, and where the entrance is found. */
export default function EntranceMap({boss,draft,update,onError,onLoad,loading,context,onContext}:Props) {
  const entrance=draft.entrance??emptyEntrance();
  const layout=draftLayout(draft)??'inside';
  const brushes=BRUSHES.filter(b=>layout==='inside'?b.value==='found':layout==='lobby'?b.value!=='warn':true);
  const [brush,setBrush]=useState<Brush>(brushes[0].value);
  useEffect(()=>{if(!brushes.some(b=>b.value===brush))setBrush(brushes[0].value);},[layout]);
  const fallback=useMemo(()=>entranceArenaFallback(boss,draft,undefined),[boss,draft.regions,draft.warnChunks]);
  const locations=useMemo(()=>{const found=encounterLocations(boss).entrance as Location[];return found.length?found:fallback?[fallback.location as Location]:[];},[boss,fallback]);
  const shownRegions=layout==='inside'?draft.regions:entrance.regions;
  const regionFallback=useMemo<Location|null>(()=>{const region=shownRegions[0];if(region===undefined)return null;const p=regionOrigin(region);return {x:p.x+32,y:p.y+32,region,plane:null,mapId:null,role:'entrance',caption:'Selected way in · check it in game',source:'',title:'Selected region',revision:null,verified:false};},[shownRegions[0]]);
  const selected=(refreshedLocation(context,locations) as Location|undefined)??(shownRegions.length?regionFallback:null)??locations[0]??regionFallback;
  const destinations=useEntranceDestinations(boss,draft,selected?.entranceObjects??[]);
  const [plane,setPlane]=useState<number|null>(null);
  const shownPlane=plane??entrance.plane??selected?.plane??0;
  const center=useMemo<[number,number]>(()=>selected?[selected.x,selected.y]:[3200,3200],[selected?.x,selected?.y]);
  const warn=useMemo(()=>(entrance.warnChunks??[]).filter(validChunk),[entrance.warnChunks]);
  const found=useMemo(()=>(entrance.foundInChunks??[]).filter(validChunk),[entrance.foundInChunks]);
  useEffect(()=>{if(selected)onContext?.({...selected,plane:shownPlane,region:shownRegions[0]??selected.region});},[selected,shownPlane,shownRegions[0]]);
  // A way in with no regions yet starts at the wiki's entrance location, once.
  const applied=useRef(false);
  useEffect(()=>{
    if(applied.current||loading||!selected||layout==='inside'||entrance.regions.length||selected===regionFallback)return;
    applied.current=true;
    const coverage=fallback&&selected===fallback.location?fallback.coverage:{regions:[selected.region],chunks:selected.notificationChunks??[]};
    update(approachChange(draft,coverage));
  },[selected,loading,layout]);

  function toggleChunk(id:number){
    if(brush==='found'){
      const next=found.includes(id)?found.filter(n=>n!==id):sorted([...found,id]);
      update({entrance:{...entrance,foundInChunks:next.length?next:null}});return;
    }
    const next=warn.includes(id)?warn.filter(n=>n!==id):sorted([...warn,id]);
    if(draft.regions.includes(chunkRegion(id))){onError(`That chunk is in the area’s region ${chunkRegion(id)}. The way in uses regions outside it.`);return;}
    update({entrance:{...entrance,regions:sorted([...entrance.regions,chunkRegion(id)]),warnChunks:next.length?next:null}});
  }
  return <section className="location-pane entrance" aria-label="Way in">
    <div className="location-heading"><div><span className="location-icon">↳</span><h2>{layout==='inside'?'Where the entrance stands':'The way in'}</h2></div><span className="badge">{layout==='inside'?`${found.length||'No'} detection ${found.length===1?'chunk':'chunks'}`:`${entrance.regions.length||'No'} ${entrance.regions.length===1?'region':'regions'}`}</span></div>
    <div className="pane-tools brush-tools">
      {brushes.length>1&&<div className="brush-switch" role="radiogroup" aria-label="What a click does">{brushes.map(item=><button key={item.value} type="button" role="radio" aria-checked={brush===item.value} className={`brush-${item.value} ${brush===item.value?'chosen':''}`} onClick={()=>setBrush(item.value)}><span className="brush-swatch" aria-hidden="true"/>{item.label}</button>)}</div>}
      {layout==='inside'&&<span className="pane-note">The entrance is inside the area, so the area’s regions are shown. Mark the chunks it stands in.</span>}
      <label className="plane-control">Floor <select aria-label="Map floor" value={shownPlane} onChange={event=>setPlane(Number(event.target.value))}>{[0,1,2,3].map(p=><option key={p}>{p}</option>)}</select></label>
    </div>
    {selected?<RegionMap tileSource={selected.tiles??areaTileSource(boss.maps)} selected={shownRegions} existing={layout==='inside'?[]:draft.regions} locations={selected.entranceObjects?.length?selected.entranceObjects.map(object=>({...selected,x:object.x,y:object.y,pinX:object.x,pinY:object.y})):[selected]} center={center} plane={shownPlane}
      chunks={warn} marked={found} markTone="found" chunkMode={brush!=='regions'} hint={brushes.find(b=>b.value===brush)?.hint}
      onChunkToggle={toggleChunk}
      onToggle={region=>{if(layout==='inside'){onError('This entrance is inside the area. Choose another layout to give it regions of its own.');return;}if(draft.regions.includes(region)){onError(`Region ${region} is part of the area. The way in uses regions outside it.`);return;}update(toggleApproachRegion(draft,region));}}/>
    :<div className="missing-location"><span>↳</span><h3>{loading?'Finding wiki locations…':'Entrance not located'}</h3><p>Load the wiki’s locations, or set the area first so its entrances can be suggested.</p><button disabled={loading} onClick={onLoad}>{loading?'Loading…':'Load wiki locations'}</button></div>}
    <div className="pane-caption"><span className="dot coral"/>{selected?selected.caption||'Wiki map · check this location in game':'No coordinates assumed'}{selected?.source&&<a href={selected.source} target="_blank" rel="noreferrer">Source ↗</a>}</div>
    <EntranceDestinations draft={draft} destinations={destinations}/>
  </section>;
}
