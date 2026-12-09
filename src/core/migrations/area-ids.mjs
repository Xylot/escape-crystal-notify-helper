import {areaId,legacyAreaId,typeOf} from '../plugin/types.mjs';

// Area IDs once split apostrophes into their own word (DUNGEON_JORMUNGAND_S_PRISON).
// Move saved drafts, imports and catalog rows to the joined ID (DUNGEON_JORMUNGANDS_PRISON).
/** @param {{id:string,name:string,type?:string}} row @returns {string|null} */
export function renamedAreaId(row){
  if(!row?.id||!row.name)return null;
  const type=row.type??typeOf(row),next=areaId(row.name,type);
  return next!==row.id&&row.id===legacyAreaId(row.name,type)?next:null;
}
const rename=row=>{const next=renamedAreaId(row);return next?{...row,id:next}:row;};

/** Saved workspaces are parsed JSON, so the result is as loosely typed as its input. @param {{drafts?:Record<string,any>,imports?:any[],snapshot?:any,[key:string]:any}} saved @returns {any} */
export function migrateAreaIds(saved){
  const drafts={};
  for(const [key,draft] of Object.entries(saved.drafts??{})){
    const next=key===draft?.id?renamedAreaId(draft):null;
    // A draft already saved under the new ID wins over an old copy.
    if(next&&!saved.drafts?.[next])drafts[next]={...draft,id:next};else drafts[key]=draft;
  }
  const snapshot=saved.snapshot&&{...saved.snapshot,
    ...(saved.snapshot.candidates?{candidates:saved.snapshot.candidates.map(rename)}:{}),
    ...(saved.snapshot.dungeons?{dungeons:saved.snapshot.dungeons.map(rename)}:{}),
    ...(saved.snapshot.locations?{locations:saved.snapshot.locations.map(rename)}:{})};
  return {...saved,drafts,imports:(saved.imports??[]).map(rename),snapshot};
}
