import {useEffect,useRef,useState} from 'react';
import {mergeDraft} from './core/drafts.mjs';
import {regionId,regionOrigin} from './core/coordinates.mjs';
import {mapChange} from './core/map-selection.mjs';
import {Icon} from './Icons';
import type {Draft,Location} from './types';

export type Tool='regions'|'warn'|'exclude'|'found';
type Scope='coverage'|'entrance';
type Edit=(change:Partial<Draft>)=>void;
type Snapshot=Partial<Draft>;

function geometry(d:Draft,scope:Scope):Snapshot {
  return scope==='entrance' ? {entrance:d.entrance,layoutChoice:d.layoutChoice} :
    {regions:d.regions,warnChunks:d.warnChunks,excludeChunks:d.excludeChunks,planeByRegion:d.planeByRegion};
}

// Within an existing edit, the main Undo works on applied drafts. Map undo
// works on a single click or box, without rolling back unrelated fields.
export function useMapEdits(draft:Draft,scope:Scope,update:Edit,onError:(message:string)=>void){
  const history=useRef<{before:Snapshot;after:Snapshot}[]>([]);
  const cursor=useRef(0);
  const current=geometry(draft,scope);
  const matching=(value?:Snapshot)=>value&&JSON.stringify(value)===JSON.stringify(current);
  const undo=history.current[cursor.current-1],redo=history.current[cursor.current];
  function commit(change:Snapshot){
    if(!matching(undo?.after)&&!matching(redo?.before))cursor.current=0;
    const after=geometry(mergeDraft(draft,change) as Draft,scope);
    if(matching(after))return;
    history.current=history.current.slice(0,cursor.current).slice(-49);
    history.current.push({before:current,after});
    cursor.current=history.current.length;
    update(change);
  }
  return {
    commit,
    select:(tool:Tool,ids:number[])=>{
      const change=mapChange(draft,scope,tool,ids) as Snapshot|string;
      if(typeof change==='string')onError(change);
      else commit(change);
    },
    undo:matching(undo?.after)?()=>{cursor.current--;update(undo.before);}:undefined,
    redo:matching(redo?.before)?()=>{cursor.current++;update(redo.after);}:undefined,
  };
}

const labels={regions:'Regions',warn:'Warn only',exclude:'Exclude',found:'Entrance location'};
const hints={
  regions:'Select whole 64 × 64 regions. Select again to remove.',
  warn:'Only selected 8 × 8 chunks will warn. Clear the last one to warn across whole regions.',
  exclude:'Exclude safe chunks inside your regions. Select again to restore.',
  found:'Mark the 8 × 8 chunks containing the entrance object or NPC.',
};

type ToolsProps={
  tools:Tool[]; tool:Tool; choose:(tool:Tool)=>void;
  counts:Partial<Record<Tool,number>>; history:ReturnType<typeof useMapEdits>;
  clear:()=>void; scope:Scope;
};
export function MapTools({tools,tool,choose,counts,history,clear,scope}:ToolsProps){
  return <div className="selection-tools">
    <div className="selection-row">
      <div role="group" aria-label="Selection tool" className="selection-options">
        {tools.map(id=><button type="button" key={id} aria-pressed={id===tool} className={'brush-'+id} onClick={()=>choose(id)}>
          <span className="brush-swatch"/>{labels[id]} <b>{counts[id]??0}</b>
        </button>)}
      </div>
      <div className="selection-history">
        <button type="button" title="Undo map edit" aria-label="Undo map edit" onClick={history.undo} disabled={!history.undo}>↶</button>
        <button type="button" title="Redo map edit" aria-label="Redo map edit" onClick={history.redo} disabled={!history.redo}>↷</button>
      </div>
    </div>
    <div className="selection-hint" role="status">
      <span>{tool==='regions'&&scope==='entrance'?'Select approach regions outside the area. Select again to remove.':hints[tool]}</span>
      {tool!=='regions'&&!!counts[tool]&&<button type="button" onClick={clear}>Clear {counts[tool]} {counts[tool]===1?'chunk':'chunks'}</button>}
    </div>
  </div>;
}

export function MapJump({plane,regions,onJump,onError,trigger}:{trigger:React.Ref<HTMLButtonElement>;plane:number;regions:number[];onJump:(location:Location)=>void;onError:(message:string)=>void}){
  const [open,setOpen]=useState(false);
  const root=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!open)return;
    const outside=(event:Event)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('focusin',outside);
    };
  },[open]);
  function jump(x:number,y:number){
    onJump({x,y,region:regionId(x,y),plane,mapId:null,role:'location',caption:'Manual location',source:'',title:'Manual location',revision:null,verified:false});
    setOpen(false);
    root.current?.querySelector('button')?.focus({preventScroll:true});
  }
  return <div className="map-jump" ref={root}>
    <button ref={trigger} type="button" aria-expanded={open} onClick={()=>setOpen(!open)}><Icon name="compass" size={16}/>Jump</button>
    {open&&<form onKeyDown={e=>{if(e.key==='Escape')setOpen(false);}} onSubmit={e=>{
      e.preventDefault();
      try{
        const parts=String(new FormData(e.currentTarget).get('point')).trim().split(/[\s,]+/);
        if(!parts.every(v=>/^\d+$/.test(v))||parts.length>2)throw Error('Enter one region ID or two coordinates.');
        const [a,b]=parts.map(Number);
        const origin=parts.length===1?regionOrigin(a):null;
        const x=origin?origin.x+32:a,y=origin?origin.y+32:b;
        jump(x,y);
      }catch(error){onError((error as Error).message);}
    }}>
      <label>Region ID or X, Y<input autoFocus required name="point" placeholder="12682 or 3200, 3200"/></label>
      <button type="submit">Go</button>
      {!!regions.length&&<div className="jump-list"><strong>Selected regions</strong>
        {regions.map(id=><button type="button" key={id} onClick={()=>{
          const {x,y}=regionOrigin(id);jump(x+32,y+32);
        }}>{id}</button>)}
      </div>}
    </form>}
  </div>;
}

// Both panels stay mounted so switching views preserves map position and edit history.
export function MapPanels({count=0,entrance=false}:{count?:number;entrance?:boolean}){
  const [settings,setSettings]=useState(false);
  return <div className="phone-panels" role="group" aria-label="Map view" data-settings={settings}>
    <button type="button" aria-pressed={!settings} onClick={()=>setSettings(false)}><Icon name="map" size={16}/>Map</button>
    <button type="button" aria-pressed={settings} onClick={()=>setSettings(true)}><Icon name="layers" size={16}/>{entrance?'Approach details':'Settings · '+count+(count===1?' region':' regions')}</button>
  </div>;
}
