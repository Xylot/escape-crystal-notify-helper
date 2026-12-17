import {useEffect,useRef,useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {selectionBox} from './core/map-selection.mjs';
import {Icon} from './Icons';
import type {Tool} from './MapTools';
import {regionOrigin,chunkOrigin,squareTileUrls} from './core/coordinates.mjs';
import {paintGrid} from './core/map-grid.mjs';
import {sparseMapBounds} from './core/map-framing.mjs';
import type {Location} from './types';
type Props={selected:number[];existing:number[];locations:Location[];center:[number,number];plane:number;tool:Tool;onSelect:(ids:number[])=>void;chunks:number[];chunkMode:boolean;tileSource?:Location['tiles'];marked?:number[];markTone?:'exclude'|'found'};
class MapTiles extends L.GridLayer {public createTile(_coords:L.Coords,_done:L.DoneCallback):HTMLElement{return document.createElement('div');}}
function shadeTerrain(tile:HTMLElement,state:Props){
 const region=Number(tile.dataset.region),base=tile.children[0] as HTMLImageElement,color=tile.children[1] as HTMLImageElement;
 const restricted=state.chunks.length>0;
 base.style.filter=!restricted&&state.selected.includes(region)?'none':'grayscale(100%)';
 let path='';if(restricted){const rx=region>>8,ry=region&255;for(let x=0;x<8;x++)for(let y=0;y<8;y++)if(state.chunks.includes(((rx*8+x)<<11)|(ry*8+y))){const px=x*32,py=(7-y)*32;path+=`M${px} ${py}h32v32h-32Z`;}}
 color.style.display=path?'block':'none';color.style.clipPath=path?`path('${path}')`:'';
}
const mapHint=()=>matchMedia('(pointer:coarse)').matches?'Drag to pan · Pinch to zoom':'Drag to pan · Scroll to zoom';
function ExpandMap(){
 const [expanded,setExpanded]=useState(false);
 const trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
   if(!expanded)return;
   const pane=trigger.current?.closest<HTMLElement>('.location-pane');
   if(!pane)return;
   const hidden:HTMLElement[]=[];
   // Keep the same Leaflet instance and prevent focus from leaving the expanded tools.
   for(let child:HTMLElement=pane;child.parentElement&&child.id!=='main-content';child=child.parentElement){
     for(const sibling of child.parentElement.children){
       if(sibling!==child&&sibling instanceof HTMLElement&&!sibling.inert){
         sibling.inert=true;
         hidden.push(sibling);
       }
     }
   }
   const wide=window.matchMedia('(min-width:761px) and (min-height:521px)');
   const exit=()=>setExpanded(false);
   const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')exit()};
   document.addEventListener('keydown',escape);
   wide.addEventListener('change',exit);
   return ()=>{
     hidden.forEach(el=>el.inert=false);
     document.removeEventListener('keydown',escape);
     wide.removeEventListener('change',exit);
   };
 },[expanded]);
 return <button type="button" className="expand-map" ref={trigger} aria-pressed={expanded} onClick={()=>setExpanded(value=>!value)}>{expanded?'Done':'Expand'}</button>;
}

export function RegionMap(props:Props){
 const host=useRef<HTMLDivElement>(null),map=useRef<L.Map|null>(null),grid=useRef<L.GridLayer|null>(null),imagery=useRef<L.GridLayer|null>(null),pins=useRef<L.LayerGroup|null>(null);
 const latest=useRef(props);latest.current=props;
 // Callers may build tileSource afresh on every render (areaTileSource does), so
 // compare it by value: a new object with the same map must not reset the view.
 const sourceKey=props.tileSource?`${props.tileSource.version}:${props.tileSource.mapId}:${props.tileSource.plane}`:'';
 const framing=useRef({enabled:true,epoch:0,tiles:new Map<number,boolean>()});
 const [terrain,setTerrain]=useState<'pending'|'missing'|'shown'>('pending');
 const [box,setBox]=useState(false);
 const [start,setStart]=useState<{x:number;y:number}|null>(null);
 const first=useRef(start);
 const preview=useRef<L.Rectangle|null>(null);
 const armed=useRef(false);
 function resetBox(){
  first.current=null;setStart(null);
  preview.current?.remove();preview.current=null;
  if(readout.current)readout.current.textContent=mapHint();
 }
 useEffect(()=>{resetBox();},[props.tool,props.plane,props.center,box]);
 const [fine,setFine]=useState(false),[zoom,setZoom]=useState(2),[workerMode,setWorkerMode]=useState(false);
 armed.current=box;
 const fineRef=useRef(false);fineRef.current=fine;const readout=useRef<HTMLElement>(null);
 useEffect(()=>{
  if(!host.current)return;
  const m=L.map(host.current,{crs:L.CRS.Simple,minZoom:0,maxZoom:5,zoomSnap:.25,zoomDelta:.5,wheelPxPerZoomLevel:100,wheelDebounceTime:30,doubleClickZoom:false,zoomControl:false,attributionControl:true,preferCanvas:true}).setView([props.center[1],props.center[0]],2);
  map.current=m;L.control.zoom({position:'bottomright'}).addTo(m);m.attributionControl.addAttribution('<a href="https://maps.runescape.wiki/osrs/">OSRS Wiki</a> / <a href="https://github.com/Explv/osrs_map_tiles">Explv</a> · Jagex');
  let fitFrame=0,active=true;
  const fitSparseTerrain=()=>{
   cancelAnimationFrame(fitFrame);fitFrame=requestAnimationFrame(()=>{
    const state=framing.current,s=latest.current;if(!active||!state.enabled||!host.current?.clientHeight)return;
    const bounds=sparseMapBounds(s.center,state.tiles,s.selected) as L.LatLngTuple[]|null;if(!bounds)return;
    const target=L.latLngBounds(bounds),padding=L.point(48,104);
    const nextZoom=Math.min(3.5,m.getBoundsZoom(target,false,padding));
    state.enabled=false;
    if(nextZoom>m.getZoom())m.fitBounds(target,{paddingTopLeft:[24,24],paddingBottomRight:[24,80],maxZoom:3.5,animate:false});
   });
  };
  const manualNavigation=()=>{framing.current.enabled=false;};
  const element=host.current;
  element.addEventListener('pointerdown',manualNavigation,{capture:true});
  element.addEventListener('wheel',manualNavigation,{capture:true,passive:true});
  element.addEventListener('keydown',manualNavigation,{capture:true});
  const options={tileSize:256,minNativeZoom:2,maxNativeZoom:2,noWrap:true,keepBuffer:2,updateWhenZooming:false,bounds:L.latLngBounds([0,0],[16384,16384])};
  const images=new MapTiles({...options,pane:'tilePane'});
  images.createTile=(coords,done)=>{const tile=document.createElement('div');tile.dataset.region=String((coords.x<<8)|(-coords.y-1));const img=document.createElement('img'),color=document.createElement('img');for(const element of [img,color]){element.alt='';element.style.cssText='position:absolute;inset:0;width:256px;height:256px;max-width:none;';tile.appendChild(element);}const id=Number(tile.dataset.region),s=latest.current,epoch=framing.current.epoch;const settled=(available:boolean)=>{if(epoch===framing.current.epoch){framing.current.tiles.set(id,available);fitSparseTerrain();}done(undefined,tile);};const urls=squareTileUrls(id,s.tileSource,s.plane);let attempt=0;const show=(url:string)=>{img.src=url;color.src=url;};img.onload=()=>settled(true);img.onerror=()=>{if(++attempt<urls.length){show(urls[attempt]);return;}tile.style.visibility='hidden';settled(false);};show(urls[0]);shadeTerrain(tile,s);return tile;};
  images.on('loading',()=>setTerrain('pending'));
  images.on('load',()=>{
    if(!active)return;
    const tiles=images.getContainer()?.querySelectorAll<HTMLElement>('[data-region]');
    const available=Array.from(tiles??[]).some(tile=>framing.current.tiles.get(Number(tile.dataset.region)));
    setTerrain(available?'shown':'missing');
  });
  images.addTo(m);imagery.current=images;
  let worker:Worker|null=null,sequence=0;const jobs=new Map<number,{tile:HTMLCanvasElement;state:any;done:L.DoneCallback}>();
  const fallback=()=>{worker?.terminate();worker=null;setWorkerMode(false);for(const job of jobs.values()){paintGrid(job.tile.getContext('2d'),job.state);job.done(undefined,job.tile);}jobs.clear();};
  try{if(typeof OffscreenCanvas!=='undefined'){worker=new Worker(new URL('./map.worker.js',import.meta.url),{type:'module'});setWorkerMode(true);worker.onmessage=({data})=>{const job=jobs.get(data.id);jobs.delete(data.id);if(job){if(data.bitmap){job.tile.getContext('2d')?.drawImage(data.bitmap,0,0);data.bitmap.close();}else paintGrid(job.tile.getContext('2d'),job.state);job.done(undefined,job.tile);}else data.bitmap?.close();};worker.onerror=fallback;}}catch{fallback();}
  const overlay=new MapTiles({...options,pane:'overlayPane'});
  overlay.createTile=(coords,done)=>{const tile=document.createElement('canvas');tile.width=tile.height=256;tile.style.pointerEvents='none';const s=latest.current;const state={region:(coords.x<<8)|(-coords.y-1),selected:s.selected,existing:s.existing,chunks:s.chunks,chunkMode:s.chunkMode,fine:fineRef.current,marked:s.marked??[],markTone:s.markTone??'exclude'};if(worker){const id=++sequence;jobs.set(id,{tile,state,done});worker.postMessage({id,state});}else {paintGrid(tile.getContext('2d'),state);setTimeout(()=>done(undefined,tile),0);}return tile;};
  overlay.addTo(m);grid.current=overlay;pins.current=L.layerGroup().addTo(m);
  m.on('zoomend',()=>setZoom(m.getZoom()));
  type Point={x:number;y:number};
  function cell(point:L.LatLng):Point|null{
    const x=Math.floor(point.lng),y=Math.floor(point.lat);
    return x<0||y<0||x>16383||y>16383?null:{x,y};
  }
  function show(point:Point){
    const s=latest.current;
    const {ids,count,bounds}=selectionBox(first.current??point,point,s.tool);
    const layer=s.tool==='regions'?s.selected:s.tool==='warn'?s.chunks:s.marked??[];
    const selected=new Set(layer);
    const remove=selected.has(ids[0]);
    const color=remove?'#e86b51':'#6650ce';
    const area=L.latLngBounds(bounds as L.LatLngTuple[]);
    if(!preview.current)preview.current=L.rectangle(area,{interactive:false,weight:2,dashArray:'5 3',fillOpacity:.15}).addTo(m);
    preview.current.setBounds(area).setStyle({color});
    if(readout.current){
      const noun=s.chunkMode?'chunk':'region';
      const affected=ids.filter(id=>selected.has(id)===remove).length;
      const label=count===1?noun+' '+ids[0]:affected+' '+noun+(affected===1?'':'s');
      const action=first.current&&point===first.current?(remove?'Remove from ':'Add from '):(remove?'Remove ':'Add ');
      readout.current.textContent=ids.length?action+label+' · '+point.x+', '+point.y:'Box too large · 512 cells max';
    }
  }
  function select(point:Point){
    if(armed.current&&!first.current){first.current=point;setStart(point);show(point);return;}
    const s=latest.current;
    const {ids}=selectionBox(first.current??point,point,s.tool);
    resetBox();
    s.onSelect(ids);
  }
  m.on('click',(e:L.LeafletMouseEvent)=>{const point=cell(e.latlng);if(point)select(point);});
  let frame=0;
  m.on('mousemove',(e:L.LeafletMouseEvent)=>{
    if(matchMedia('(hover:none)').matches)return;
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{const point=cell(e.latlng);if(point)show(point);});
  });
  m.on('mouseout movestart',()=>{cancelAnimationFrame(frame);preview.current?.remove();preview.current=null;});
  const keyboard=(e:KeyboardEvent)=>{
    if(e.target!==element)return;
    if(e.key==='Escape'){resetBox();setBox(false);}
    if(e.key==='Enter'&&!e.repeat){e.preventDefault();const point=cell(m.getCenter());if(point)select(point);}
  };
  element.addEventListener('keydown',keyboard);
  const resize=new ResizeObserver(()=>{m.invalidateSize({pan:true});fitSparseTerrain();});resize.observe(host.current);
  return()=>{active=false;framing.current.epoch++;cancelAnimationFrame(frame);cancelAnimationFrame(fitFrame);element.removeEventListener('pointerdown',manualNavigation,true);element.removeEventListener('wheel',manualNavigation,true);element.removeEventListener('keydown',manualNavigation,true);element.removeEventListener('keydown',keyboard);resize.disconnect();worker?.terminate();jobs.clear();m.remove();map.current=null;};
 },[]);
 useEffect(()=>{framing.current={enabled:true,epoch:framing.current.epoch+1,tiles:new Map()};map.current?.setView([props.center[1],props.center[0]],2,{animate:false});imagery.current?.redraw();},[props.center,sourceKey,props.plane]);
 useEffect(()=>{grid.current?.redraw();imagery.current?.getContainer()?.querySelectorAll<HTMLElement>('[data-region]').forEach(tile=>shadeTerrain(tile,props));},[props.selected,props.existing,props.chunks,props.chunkMode,props.marked,props.markTone,fine]);
 useEffect(()=>{
  const group=pins.current;if(!group)return;group.clearLayers();
  for(const pin of props.locations){if(pin.plane!==null&&pin.plane!==props.plane)continue;if(props.tileSource&&pin.mapId!==null&&Number(pin.mapId)!==props.tileSource.mapId)continue;
   if(pin.outline){L.polygon(pin.outline.map(ring=>ring.map(([x,y])=>[y,x] as L.LatLngTuple)),{color:'#3388ff',weight:3,fillOpacity:.08,interactive:false}).addTo(group);continue;}
   const point:L.LatLngExpression=[pin.pinY??pin.y+(pin.mtype==='pin'?.5:0),pin.pinX??pin.x+(pin.mtype==='pin'?.5:0)];
   if(pin.mtype==='pin'){const icon=L.divIcon({className:'wiki-pointer',iconSize:[26,42],iconAnchor:[13,42],html:'<svg width="26" height="42" viewBox="0 0 26 42"><path d="M13 0C5.8 0 0 5.8 0 13c0 9 13 29 13 29s13-20 13-29C26 5.8 20.2 0 13 0Z" fill="#ff4141"/><circle cx="13" cy="13" r="5.5" fill="white"/></svg>'});L.marker(point,{icon,interactive:false}).addTo(group);}else L.circleMarker(point,{radius:6,color:'#d9a54b',fillOpacity:1,interactive:false}).addTo(group);
  }
 },[props.locations,props.plane,sourceKey]);
 function fit(){
   const m=map.current;if(!m)return;
   const bounds=L.latLngBounds([]);
   const active=props.tool==='warn'?props.chunks:props.tool==='regions'?[]:props.marked??[];
   for(const id of active){
     const {x,y}=chunkOrigin(id);
     bounds.extend([y,x]);bounds.extend([y+8,x+8]);
   }
   if(!active.length)for(const id of props.selected){
     const {x,y}=regionOrigin(id);
     bounds.extend([y,x]);bounds.extend([y+64,x+64]);
   }
   framing.current.enabled=false;
   if(bounds.isValid())m.fitBounds(bounds,{padding:[24,24],maxZoom:3,animate:false});
   else m.setView([props.center[1],props.center[0]],2,{animate:false});
 }
 return <div className="map-wrap selection-map" data-renderer={workerMode?'worker':'canvas'}>
   <div className="map-command">
     <button type="button" onClick={()=>{resetBox();setBox(!box);}} aria-pressed={box}>Box select</button>
     <button type="button" onClick={fit}>Fit selection</button>
     <button type="button" aria-label="Recenter" title="Recenter" onClick={()=>map.current?.setView([props.center[1],props.center[0]],2,{animate:false})}><Icon name="compass" size={16}/></button>
     {!props.chunkMode&&<button type="button" onClick={()=>setFine(v=>!v)} aria-pressed={fine}>Grid</button>}
     <ExpandMap/>
     <span className="map-zoom">{(2**(zoom-2)).toFixed(2)}×</span>
   </div>
   <div ref={host} className="map" aria-label="OSRS selection map. Pan with arrow keys and press Enter to select the center."/>
   {!box&&terrain!=='shown'&&<div className="box-prompt terrain-state" role="status">
     {terrain==='pending'?'Loading map tiles…':<>No map imagery here. Grid available.<button type="button" onClick={()=>imagery.current?.redraw()}>Retry tiles</button></>}
   </div>}
   {box&&<div className="box-prompt" role="status">{start?'Choose the opposite corner':'Choose the first corner'}<button type="button" onClick={()=>{resetBox();setBox(false);}}>Cancel</button></div>}
   <code className="map-readout" ref={readout}>{mapHint()}</code>
 </div>;
}
