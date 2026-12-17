import {useState} from 'react';
import {chunkOrigin,regionOrigin,regionId,squareTileUrls} from './core/coordinates.mjs';
import type {Draft,Location} from './types';
import {entranceDestinations} from './core/transports.mjs';
import {useTransportRows} from './useTransports';
import {inArea} from './EntranceDestinations';
import {MoidThumbnail} from './EntrancePortraits';

export type EntranceMapChoice={location:Location;chunks:number[];regions:number[];label:string;current?:boolean};
function MapPreview({choice}:{choice:EntranceMapChoice}){
  const {location,chunks,regions}=choice;
  const points=chunks.length?chunks.map(chunkOrigin):regions.map(regionOrigin);
  const size=chunks.length?8:64;
  const minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x+size));
  const minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y+size));
  const width=Math.max(48,maxX-minX+16,(maxY-minY+16)*1.5),height=width/1.5;
  const left=(minX+maxX-width)/2,top=(minY+maxY+height)/2;
  const tiles=[];
  for(let x=Math.max(0,Math.floor(left/64));x<=Math.min(255,Math.floor((left+width)/64));x++)for(let y=Math.max(0,Math.floor((top-height)/64));y<=Math.min(255,Math.floor(top/64));y++){
    const id=regionId(x*64,y*64),plane=location.plane??0;
    if(width*height>64*64*64&&!regions.includes(id))continue;
    tiles.push({id,x:x*64-left,y:top-(y+1)*64,urls:squareTileUrls(id,location.tiles,plane)});
  }
  const [attempts,setAttempts]=useState<Record<number,number>>({});
  const attempt=(id:number)=>attempts[id]??0;
  return <div className="entrance-choice-preview">
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {tiles.filter(tile=>attempt(tile.id)<tile.urls.length).map(tile=><image key={tile.urls[attempt(tile.id)]} href={tile.urls[attempt(tile.id)]} x={tile.x} y={tile.y} width={64} height={64} onError={()=>setAttempts(old=>({...old,[tile.id]:(old[tile.id]??0)+1}))}/>)}
      {points.map((p,i)=><rect key={i} x={p.x-left} y={top-p.y-size} width={size} height={size} className="entrance-choice-chunk" vectorEffect="non-scaling-stroke"/>)}
      {location.notificationChunks&&(location.entranceObjects??[location]).map((point,i)=><circle key={i} cx={point.x-left} cy={top-point.y} r={width/65} className="entrance-choice-pin" vectorEffect="non-scaling-stroke"/>)}
    </svg>
    {tiles.length>0&&tiles.every(tile=>attempt(tile.id)>=tile.urls.length)&&<span className="entrance-choice-unavailable">Map image unavailable</span>}
  </div>;
}

export default function EntranceMapChoices({choices,loading,onChoose,onManual,onUse,canUse,quickReview,draft}:{draft?:Draft;choices:EntranceMapChoice[];loading:boolean;onChoose:(choice:EntranceMapChoice)=>void;onManual:()=>void;onUse:(choice:EntranceMapChoice)=>void;canUse:boolean;quickReview:boolean}){
  const rows=useTransportRows(choices.some(choice=>!!choice.location.entranceObjects?.length));
  const ordered=[...choices].sort((a,b)=>Number(!!b.location.entranceObjects?.length)-Number(!!a.location.entranceObjects?.length));
  return <section className="entrance-map-choices" aria-label="Entrance suggestions">
    <div className="suggestion-actions"><strong>Suggested entrances</strong><button type="button" onClick={onManual}>Mark on map →</button></div>
    <div className="entrance-suggestion-list">{ordered.map((choice,i)=>{
      const objects=[...new Map((choice.location.entranceObjects??[]).map(object=>[object.id,object])).values()];
      const leads=rows&&objects.length?entranceDestinations(rows,{objects:choice.location.entranceObjects}):[];
      return <article className="entrance-suggestion" aria-label={choice.label} key={`${choice.location.source}:${choice.location.x}:${choice.location.y}:${i}`}>
        <button type="button" className="entrance-suggestion-map" aria-label={`Edit map for ${choice.label}`} onClick={()=>onChoose(choice)}><MapPreview choice={choice}/></button>
        <div className="entrance-suggestion-details"><div className="entrance-choice-label"><strong>{choice.label}</strong><span>{choice.current?'Current selection · ':''}{choice.chunks.length?`${choice.chunks.length} ${choice.chunks.length===1?'chunk':'chunks'}`:'Whole area'} · Plane {choice.location.plane??0}</span></div>
          {leads.length>0&&<ul className="entrance-suggestion-leads" aria-label="Where these entrances lead">{leads.map(place=><li key={`${place.x}:${place.y}:${place.plane}`} title={place.caption}>Leads to {place.title}{draft?(inArea(draft,place)?' · in the area':' · not in the area’s coverage'):''}</li>)}</ul>}
          {objects.length>0&&<div className="entrance-suggestion-objects">{objects.map(object=><div className="entrance-suggestion-object" key={object.id}>{object.name&&<strong>{object.name}</strong>}<MoidThumbnail id={object.id} compact/></div>)}</div>}
          <div className="entrance-suggestion-actions"><button type="button" onClick={()=>onChoose(choice)}>Edit on map</button>{objects.length>0&&<button type="button" className="primary" disabled={!canUse} title={canUse?undefined:'Choose Yes or No above'} onClick={()=>onUse(choice)}>{quickReview?'Use entrances & review':'Use objects'}</button>}</div>
        </div>
      </article>;
    })}</div>
    {loading&&<p role="status">Finding nearby entrance maps…</p>}
    <div className="entrance-choice-footer"><span>Maps · OSRS Wiki / Explv · Jagex</span><button type="button" onClick={onManual}>Choose manually →</button></div>
  </section>;
}
