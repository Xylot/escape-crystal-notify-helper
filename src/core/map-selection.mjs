import {regionId,chunkId} from './coordinates.mjs';
import {brushChunk} from './coverage-brush.mjs';
import {chunkRegion,mergeDraft,draftLayout} from './drafts.mjs';
import {toggleApproachRegion} from './entrance-area.mjs';
import {emptyEntrance} from './plugin/read.mjs';

const sorted = ids => [...new Set(ids)].sort((a,b) => a-b);

// A box snaps both corners to the active grid. Start at the first click,
// even when the second corner is southwest of it.
export function selectionBox(start,end,tool) {
  const size = tool === 'regions' ? 64 : 8;
  const snap = n => Math.floor(n/size)*size;
  const x = snap(start.x), y = snap(start.y), right = snap(end.x), top = snap(end.y);
  const width = Math.abs(right-x)/size + 1, height = Math.abs(top-y)/size + 1;
  const count = width*height;
  const bounds = [[Math.min(y,top),Math.min(x,right)],[Math.max(y,top)+size,Math.max(x,right)+size]];
  if(count>512) return {bounds,count,ids:[]};
  const id = tool === 'regions' ? regionId : chunkId;
  const ids = [];
  for(let i=0;i<width;i++) for(let j=0;j<height;j++)
    ids.push(id(x+i*size*Math.sign(right-x),y+j*size*Math.sign(top-y)));
  return {bounds,count,ids};
}

// The first cell decides whether to add or remove. Already-matching cells
// stay put. Reject the entire edit when a single cell is incompatible.
export function mapChange(draft,scope,tool,ids) {
  if(!ids.length) return 'Select a smaller box (up to 512 cells).';
  const approach = scope==='entrance';
  const area = approach ? draft.entrance ?? emptyEntrance() : draft;
  const key = {regions:'regions',warn:'warnChunks',exclude:'excludeChunks',found:'foundInChunks'}[tool];
  const current = new Set(area[key]??[]);
  const remove = current.has(ids[0]);
  const affected = ids.filter(id=>current.has(id)===remove);
  const cells = new Set(affected);
  const values = remove ? [...current].filter(id=>!cells.has(id)) : sorted([...current,...affected]);
  if(!approach){
    if(tool==='regions') return {regions:values};
    let next=draft;
    for(const id of affected){
      const change=brushChunk(next,tool,id);
      if(typeof change==='string')return change;
      next=mergeDraft(next,change);
    }
    return {regions:next.regions,warnChunks:next.warnChunks,excludeChunks:next.excludeChunks};
  }
  if(tool==='found')return {entrance:{...area,foundInChunks:values.length?values:null}};
  const regions=tool==='regions'?affected:affected.map(chunkRegion);
  const conflict=regions.find(id=>draft.regions.includes(id));
  if(!remove&&conflict!==undefined)return 'Region '+conflict+' is already in Coverage. Choose a region outside it or use the inside layout.';
  if(tool==='warn')return {entrance:{...area,regions:sorted([...area.regions,...regions]),warnChunks:values.length?values:null}};
  let next=draft;
  for(const region of affected)next={...next,...toggleApproachRegion(next,region)};
  return {entrance:next.entrance,layoutChoice:draftLayout(draft)};
}
