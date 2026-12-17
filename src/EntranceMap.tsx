import {Feedback} from './Feedback';
import {useEffect,useMemo,useRef,useState} from 'react';
import {RegionMap} from './Map';
import {encounterLocations,refreshedLocation} from './core/encounter.mjs';
import {draftLayout} from './core/drafts.mjs';
import {emptyEntrance} from './core/plugin/read.mjs';
import {MapJump,MapTools,useMapEdits,type Tool} from './MapTools';
import {entranceArenaFallback} from './core/entrance-area.mjs';
import {chunkSelectionCenter} from './core/map-framing.mjs';
import {regionOrigin} from './core/coordinates.mjs';
import {areaTileSource} from './core/tile-source.mjs';
import type {Boss,Draft,Location} from './types';
import EntranceDestinations from './EntranceDestinations';
import {useEntranceDestinations} from './useTransports';

type Edit=(change:Partial<Draft>)=>void;
const validChunk=(id:number)=>Number.isInteger(id)&&id>=0&&id<=4194303;
type Props={boss:Boss;draft:Draft;update:Edit;onError:(message:string)=>void;onLoad:()=>void;loading?:boolean;context?:Location;onContext?:(location:Location)=>void};

/** The map for the way in: its regions, the chunks that warn, and where the entrance is found. */
export default function EntranceMap({boss,draft,update,onError,onLoad,loading,context,onContext}:Props) {
  const jump=useRef<HTMLButtonElement>(null);
  const entrance=draft.entrance??emptyEntrance();
  const layout=draftLayout(draft)??'inside';
  const tools:Tool[]=layout==='inside'?['found']:layout==='lobby'?['regions','found']:['regions','warn','found'];
  const [choice,setChoice]=useState<Tool>(tools[0]);
  const brush=tools.includes(choice)?choice:tools[0];
  const history=useMapEdits(draft,'entrance',update,onError);
  const [manual,setManual]=useState<Location|null>(null);
  const fallback=useMemo(()=>entranceArenaFallback(boss,draft,undefined),[boss,draft.regions,draft.warnChunks]);
  const locations=useMemo(()=>{const found=encounterLocations(boss).entrance as Location[];return found.length?found:fallback?[fallback.location as Location]:[];},[boss,fallback]);
  const shownRegions=layout==='inside'?draft.regions:entrance.regions;
  const regionFallback=useMemo<Location|null>(()=>{const region=shownRegions[0];if(region===undefined)return null;const p=regionOrigin(region);return {x:p.x+32,y:p.y+32,region,plane:null,mapId:null,role:'entrance',caption:'Selected way in · check it in game',source:'',title:'Selected region',revision:null,verified:false};},[shownRegions[0]]);
  const [initialDetection]=useState(()=>chunkSelectionCenter(entrance.foundInChunks??[]));
  const selected=manual??(refreshedLocation(context,locations) as Location|undefined)??(shownRegions.length?regionFallback:null)??locations[0]??regionFallback;
  const destinations=useEntranceDestinations(boss,draft,selected?.entranceObjects??[]);
  const [plane,setPlane]=useState<number|null>(null);
  const shownPlane=plane??entrance.plane??selected?.plane??0;
  const center=useMemo<[number,number]>(()=>!manual&&initialDetection?[initialDetection[0],initialDetection[1]]:selected?[selected.x,selected.y]:[3200,3200],[selected?.x,selected?.y,manual,initialDetection]);
  const warn=useMemo(()=>(entrance.warnChunks??[]).filter(validChunk),[entrance.warnChunks]);
  const found=useMemo(()=>(entrance.foundInChunks??[]).filter(validChunk),[entrance.foundInChunks]);
  useEffect(()=>{if(selected)onContext?.({...selected,plane:shownPlane});},[selected,shownPlane]);
  return <section className="location-pane entrance" aria-label="Way in">
    <div className="location-heading"><div><span className="location-icon">↳</span><h2>{layout==='inside'?'Where the entrance stands':'The way in'}</h2></div><span className="badge">{layout==='inside'?`${found.length||'No'} detection ${found.length===1?'chunk':'chunks'}`:`${entrance.regions.length||'No'} ${entrance.regions.length===1?'region':'regions'}`}</span></div>
    <div className="location-choice">
      <label><span className="sr-only">Entrance location</span>
        <select value={selected?locations.indexOf(selected):-1} onChange={event=>{setManual(locations[Number(event.target.value)]);setPlane(null);}}>
          {(!selected||!locations.includes(selected))&&<option value={-1} disabled>{selected?selected.title.startsWith('Region ')?selected.title:selected.title+' · Region '+selected.region:'Choose a location'}</option>}
          {locations.map((location,index)=><option key={index} value={index}>{location.title} · Region {location.region}</option>)}
        </select>
      </label>
      {selected&&layout!=='inside'&&!draft.regions.includes(selected.region)&&!shownRegions.includes(selected.region)&&
        <button type="button" onClick={()=>history.select('regions',[selected.region])}>Add region {selected.region}</button>}
      <MapJump trigger={jump} regions={shownRegions} plane={shownPlane} onJump={location=>setManual({...location,role:'entrance',title:'Region '+location.region+' · '+location.x+', '+location.y})} onError={onError}/>
      <label className="plane-control">View floor <select aria-label="Map floor" value={shownPlane} onChange={event=>setPlane(Number(event.target.value))}>{[0,1,2,3].map(p=><option key={p}>{p}</option>)}</select></label>
    </div>
    <MapTools scope="entrance" tools={tools} tool={brush} choose={setChoice} history={history}
      counts={{regions:shownRegions.length,warn:warn.length,found:found.length}}
      clear={()=>history.commit({entrance:{...entrance,...(brush==='found'?{foundInChunks:null}:{warnChunks:null})}})}/>
    {selected?<RegionMap tileSource={selected.tiles??areaTileSource(boss.maps)} selected={shownRegions} existing={layout==='inside'?[]:draft.regions} locations={selected.entranceObjects?.length?selected.entranceObjects.map(object=>({...selected,x:object.x,y:object.y,pinX:object.x,pinY:object.y})):[selected]} center={center} plane={shownPlane}
      chunks={warn} marked={found} markTone="found" chunkMode={brush!=='regions'}
      tool={brush} onSelect={ids=>history.select(brush,ids)}/>
    :<div className="missing-location">
      <Feedback icon="map" tone={loading?'loading':'empty'}
        title={loading?'Finding wiki locations…':boss.locationsLoaded?'No usable wiki coordinates':'Locate the entrance'}
        detail={loading?'You can jump to a known region while the wiki loads.':'Enter a region ID or an X, Y coordinate pair to center the map.'}>
        <button type="button" onClick={()=>jump.current?.click()}>Jump to coordinates</button>
        {!loading&&<button type="button" onClick={onLoad}>{boss.locationsLoaded?'Check wiki again':'Load wiki locations'}</button>}
      </Feedback>
    </div>}
    <div className="pane-caption"><span className="dot coral"/>{selected?selected.caption||'Wiki map · check this location in game':'No coordinates assumed'}{selected?.source&&<a href={selected.source} target="_blank" rel="noreferrer">Source ↗</a>}</div>
    <EntranceDestinations draft={draft} destinations={destinations}/>
  </section>;
}
