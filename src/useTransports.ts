import {useEffect,useMemo,useState} from 'react';
import {entranceDestinations,fetchTransports,type Transport} from './core/transports.mjs';
import type {Boss,Draft,Location} from './types';

/** Shortest Path's transport rows, loaded once the page needs them. */
export function useTransportRows(enabled:boolean){
  const [rows,setRows]=useState<Transport[]|null>(null);
  useEffect(()=>{
    if(!enabled||rows)return;
    let live=true;
    fetchTransports().then(found=>{if(live)setRows(found);}).catch(()=>{/* Destinations are optional extras. */});
    return ()=>{live=false;};
  },[enabled]);
  return rows;
}

type Placed={id:string;x:number;y:number};
/** What is known about the entrance: its object IDs, where it is, and objects placed on wiki maps. */
export function entranceQuery(draft:Draft,objects:Placed[]=[]){
  const entrance=draft.entrance;
  return {
    ids:entrance&&entrance.kind!=='NPC'?entrance.ids:[],objects,
    regions:[...(entrance?.regions??[]),...(entrance?.onlyInRegions??[])],
    chunks:[...(entrance?.warnChunks??[]),...(entrance?.foundInChunks??[]),...Object.values(draft.objectChunks??{}).flat()],
  };
}

/** Where the area's entrance leads, from Shortest Path's transport list. */
export function useEntranceDestinations(boss:Boss,draft:Draft,extra:Placed[]=[]):Location[]{
  const objects=useMemo(()=>[...boss.maps.flatMap(m=>m.entranceObjects??[]),...extra],[boss.maps,JSON.stringify(extra)]);
  const query=entranceQuery(draft,objects),key=JSON.stringify(query);
  const rows=useTransportRows(query.ids.length>0||objects.length>0);
  return useMemo(()=>rows&&(query.ids.length||objects.length)?entranceDestinations(rows,query):[],[rows,key]);
}
