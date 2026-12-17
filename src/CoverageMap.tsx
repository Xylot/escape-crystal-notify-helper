import {Feedback} from './Feedback';
import {useEffect,useMemo,useRef,useState} from 'react';
import {MapJump,MapTools,useMapEdits,type Tool} from './MapTools';
import {Icon} from './Icons';
import {RegionMap} from './Map';
import {encounterLocations,refreshedLocation} from './core/encounter.mjs';
import {regionOrigin} from './core/coordinates.mjs';
import {areaTileSource} from './core/tile-source.mjs';
import {outlineCoverage} from './core/map-outline.mjs';
import {isDungeon,isMinigame} from './core/plugin/types.mjs';
import {alreadyOffered} from './core/transports.mjs';
import {useEntranceDestinations} from './useTransports';
import type {Boss,Draft,Location} from './types';

type Edit=(change:Partial<Draft>)=>void;
const sorted=(values:number[])=>[...new Set(values)].sort((a,b)=>a-b);
const validChunk=(id:number)=>Number.isInteger(id)&&id>=0&&id<=4194303;
const sameChoice=(a:Location,b:Location)=>a.x===b.x&&a.y===b.y&&a.source===b.source&&a.plane===b.plane&&a.mapId===b.mapId&&JSON.stringify(a.outline)===JSON.stringify(b.outline);

type Props={boss:Boss;draft:Draft;update:Edit;onError:(message:string)=>void;onLoad:()=>void;loading?:boolean;context?:Location;onContext?:(location:Location)=>void};

/** The map for the area's own coverage: regions, then chunks that warn or never warn. */
export default function CoverageMap({boss,draft,update,onError,onLoad,loading,context,onContext}:Props) {
  const jump=useRef<HTMLButtonElement>(null);
  const locations=useMemo(()=>encounterLocations(boss).arena as Location[],[boss]);
  const destinations=useEntranceDestinations(boss,draft);
  const all=useMemo(()=>{const wiki=[...locations,...boss.maps.filter(m=>!locations.some(l=>sameChoice(l,m)))];// Only offer a destination the wiki's options don't already cover.
    return [...wiki,...destinations.filter(d=>!alreadyOffered(d,wiki))];},[locations,boss.maps,destinations]);
  const [choice,setChoice]=useState(''),[manual,setManual]=useState<Location|null>(null),[plane,setPlane]=useState<number|null>(null);
  const [brush,setBrush]=useState<Tool>('regions');
  const history=useMapEdits(draft,'coverage',update,onError);
  const saved=refreshedLocation(context,all) as Location|undefined;
  const regionFallback=useMemo<Location|null>(()=>{const region=draft.regions[0];if(region===undefined)return null;const p=regionOrigin(region);return {x:p.x+32,y:p.y+32,region,plane:null,mapId:null,role:'location',caption:'Selected coverage · check it in game',source:'',title:'Selected region',revision:null,verified:false};},[draft.regions[0]]);
  const selected=manual??(choice!==''?all[Number(choice)]:undefined)??saved??locations[0]??regionFallback;
  const shownPlane=plane??selected?.plane??0;
  const center=useMemo<[number,number]>(()=>selected?[selected.x,selected.y]:[3200,3200],[selected?.x,selected?.y,manual]);
  const warn=useMemo(()=>(draft.warnChunks??[]).filter(validChunk),[draft.warnChunks]);
  const exclude=useMemo(()=>draft.excludeChunks.filter(validChunk),[draft.excludeChunks]);
  useEffect(()=>{if(selected)onContext?.({...selected,plane:shownPlane});},[selected,shownPlane]);

  function selectArea(location:Location){
    try{
      const coverage=location.outline?outlineCoverage(location.outline):{regions:[location.region],chunks:[]};
      history.commit({regions:sorted([...draft.regions,...coverage.regions]),...(coverage.chunks.length?{warnChunks:sorted([...(draft.warnChunks??[]),...coverage.chunks])}:{})});
      if(coverage.chunks.length)setBrush('warn');
    }catch(error){onError((error as Error).message);}
  }

  const kind=isDungeon(boss)?'Dungeon':isMinigame(boss)?'Minigame':'Area';
  return <section className="location-pane arena" aria-label={`${kind} coverage`}>
    <div className="location-heading"><div><span className="location-icon">◇</span><h2>{kind} coverage</h2></div><button type="button" disabled={loading} onClick={onLoad} className="refresh-map" aria-label="Refresh wiki locations" title="Refresh wiki locations"><Icon name="sync" size={15}/><span>{loading?'Loading…':'Refresh wiki'}</span></button></div>
    <div className="location-choice"><label><span className="sr-only">Map location</span><select value={manual?'manual':String(selected?all.indexOf(selected):-1)} onChange={event=>{setChoice(event.target.value);setManual(null);setPlane(null);}}>
      <option value="manual" disabled>{manual?'Region '+manual.region+' · '+manual.x+', '+manual.y:'Manual location'}</option>
      {selected&&!all.includes(selected)&&!manual&&<option value="-1" disabled>{selected.title} · Region {selected.region}</option>}
      {!selected&&<option value="-1">Choose a location</option>}
      {all.map((location,index)=><option key={index} value={String(index)}>{location.title}{location.music?' · music area':''}{location.transport?' · entrance destination':''}{location.outline?` · outline${location.plane!==null?` · floor ${location.plane}`:''}`:` · Region ${location.region}`}{location.role==='entrance'?' · entrance':''}</option>)}
    </select></label>{selected&&selected!==regionFallback&&(selected.outline||!draft.regions.includes(selected.region))&&<button type="button" className="add-location" onClick={()=>selectArea(selected)}>{selected.outline?'Add outline':`Add region ${selected.region}`}</button>}<MapJump trigger={jump} regions={draft.regions} plane={shownPlane} onJump={setManual} onError={onError}/><label className="plane-control">View floor <select aria-label="Map floor" value={shownPlane} onChange={event=>setPlane(Number(event.target.value))}>{[0,1,2,3].map(p=><option key={p}>{p}</option>)}</select></label></div>
    <MapTools scope="coverage" tools={['regions','warn','exclude']} tool={brush} choose={setBrush}
      counts={{regions:draft.regions.length,warn:warn.length,exclude:exclude.length}} history={history}
      clear={()=>history.commit(brush==='warn'?{warnChunks:null}:{excludeChunks:[]})}/>
    {selected?<RegionMap tileSource={selected.tiles??areaTileSource(boss.maps)} selected={draft.regions} existing={boss.entry?.regions??[]} locations={[selected]} center={center} plane={shownPlane}
      chunks={warn} marked={exclude} markTone="exclude" chunkMode={brush!=='regions'}
      tool={brush} onSelect={ids=>history.select(brush,ids)}/>
    :<div className="missing-location">
      <Feedback icon="map" tone={loading?'loading':'empty'}
        title={loading?'Finding wiki locations…':boss.locationsLoaded?'No usable wiki coordinates':'Choose an area'}
        detail={loading?'You can jump to a known region while the wiki loads.':'Enter a region ID or an X, Y coordinate pair to center the map.'}>
        <button type="button" onClick={()=>jump.current?.click()}>Jump to coordinates</button>
        {!loading&&<button type="button" onClick={onLoad}>{boss.locationsLoaded?'Check wiki again':'Load wiki locations'}</button>}
      </Feedback>
    </div>}
    <div className="pane-caption"><span className="dot gold"/>{selected?selected.caption||'Wiki map · check this location in game':'No coordinates assumed'}{selected?.source&&<a href={selected.source} target="_blank" rel="noreferrer">Source ↗</a>}</div>
  </section>;
}
