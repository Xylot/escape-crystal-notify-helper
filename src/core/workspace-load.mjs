import {migrateAreaIds} from './migrations/area-ids.mjs';
import {SNAPSHOT_VERSION} from './snapshot.mjs';

const record=value=>value && typeof value==='object' && !Array.isArray(value);
const row=value=>record(value)&&typeof value.id==='string'&&typeof value.name==='string';
const libraryRow=value=>row(value) && (value.maps==null||(Array.isArray(value.maps)&&value.maps.every(record))) &&
  (value.categories==null||(Array.isArray(value.categories)&&value.categories.every(c=>typeof c==='string')));

export function validSnapshot(data){
  return data?.version===SNAPSHOT_VERSION && record(data.sources) &&
    Array.isArray(data.candidates) && data.candidates.every(libraryRow) &&
    [data.locations,data.dungeons].every(list=>list==null||(Array.isArray(list)&&list.every(libraryRow)));
}

export function readWorkspace(raw){
  const data=JSON.parse(raw);
  if(data?.version!==2 || (data.snapshot!=null&&!validSnapshot(data.snapshot)) ||
    (data.drafts!=null&&(!record(data.drafts)||!Object.values(data.drafts).every(d=>row(d)&&Array.isArray(d.regions)))) ||
    (data.imports!=null&&(!Array.isArray(data.imports)||!data.imports.every(libraryRow)))){
    throw new Error('Unrecognized workspace format');
  }
  return migrateAreaIds(data);
}

export async function fetchLibrary(url,signal){
  const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(20000)]),cache:'no-cache'});
  if(!response.ok)throw new Error('Library unavailable');
  const snapshot=await response.json();
  if(!validSnapshot(snapshot))throw new Error('Invalid library');
  return migrateAreaIds({snapshot}).snapshot;
}
