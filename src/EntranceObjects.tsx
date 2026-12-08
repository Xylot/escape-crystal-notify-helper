import {useEffect,useRef,useState} from 'react';
import EntrancePortraits,{MoidThumbnail} from './EntrancePortraits';
import RegionObjects from './RegionObjects';
import GamevalNames,{useGamevalNames} from './GamevalNames';
import {loadParser} from './parser';
import {findEntranceCandidates} from './core/wiki.mjs';
import {loadGameval,searchGameval,gamevalMatches,indexGameval} from './core/gameval.mjs';
import {loadRegionObjects,entranceObjectCandidates,objectsInEntranceChunks} from './core/region-objects.mjs';
import {selectEntranceIds,entranceMapRegions} from './core/entrance-area.mjs';
import {entranceLayout} from './core/drafts.mjs';
import {emptyEntrance} from './core/plugin/read.mjs';
import {KIND_CHOICES} from './core/questions.mjs';
import type {Boss,Draft,EntranceKind} from './types';

type Edit=(change:Partial<Draft>)=>void;
// The world-object and gameval lists call kinds GAME_OBJECT and NPC.
const kindOf=(objectType:string|undefined):EntranceKind=>objectType==='NPC'?'NPC':'OBJECT';
export const gamevalType=(kind:EntranceKind|undefined)=>kind==='NPC'?'NPC':'GAME_OBJECT';

/** Find the entrance's object or NPC IDs, and choose a picture of it for the PR. */
export default function EntranceObjects({boss,draft,update,onError,imageSelection,onImageSelect,startWith}:{
  boss:Boss;draft:Draft;update:Edit;onError:(message:string)=>void;imageSelection?:string|null;onImageSelect?:(id:string|null|undefined)=>void;startWith?:'region'|'manual';
}) {
  const gameval=useGamevalNames();
  const entrance=draft.entrance??emptyEntrance();
  const [method,setMethod]=useState<'region'|'gameval'|'wiki'|'manual'>(startWith??(entrance.ids.length?'manual':'region'));
  const [text,setText]=useState(entrance.ids.join(', '));
  const input=useRef<HTMLInputElement>(null);
  const [query,setQuery]=useState(draft.name),[results,setResults]=useState<any[]>([]),[busy,setBusy]=useState(false),[searched,setSearched]=useState(false);
  const [candidates,setCandidates]=useState<any[]>([]),[wikiBusy,setWikiBusy]=useState(false),[wikiSearched,setWikiSearched]=useState(false);
  useEffect(()=>{if(document.activeElement!==input.current)setText(entrance.ids.join(', '));},[entrance.ids]);
  const latest=useRef(draft);latest.current=draft;
  const searchRegions=entranceLayout(draft.entrance)==='inside'||!entranceMapRegions(draft).length?draft.regions:entranceMapRegions(draft);
  const chunks=entrance.foundInChunks??entrance.warnChunks??[];
  const choose=(ids:string[],kind:EntranceKind,placements:Record<string,{x:number;y:number}[]>={})=>update(selectEntranceIds(draft,ids,kind,placements));
  async function add(values:string[],objectType:string='GAME_OBJECT',placement?:{x:number;y:number}){
    const kind:EntranceKind=entrance.kind==='OBJECT_OR_NPC'?'OBJECT_OR_NPC':kindOf(objectType);
    const next=[...new Set([...(entrance.kind===kind?entrance.ids:[]),...values])];
    const placements:Record<string,{x:number;y:number}[]>=placement?Object.fromEntries(values.map(id=>[id,[placement]])):{};
    if(!placement&&kind!=='NPC'&&next.length&&searchRegions.length){
      try{
        const rows=objectsInEntranceChunks(entranceObjectCandidates(await loadRegionObjects(),searchRegions,[],null),chunks);
        for(const id of values){
          const numeric=/^\d+$/.test(id)?[id]:gamevalMatches(gameval.index??indexGameval(await loadGameval()),[id],'GAME_OBJECT').map((entry:{id:string})=>entry.id);
          const matches=rows.filter((row:any)=>numeric.includes(String(row.id))||row.forms.some((form:{locId:number})=>numeric.includes(String(form.locId))));
          if(matches.length)placements[id]=matches;
        }
      }catch(error){onError(`Couldn’t find where the object stands: ${(error as Error).message}. Mark its chunks on the map instead.`);}
    }
    if(latest.current!==draft)return;
    setText(next.join(', '));choose(next,kind,placements);
  }
  const selected=(id:string)=>entrance.ids.includes(id);
  return <div className="entrance-object-studio">
    {gameval.error?<p className="export-issue" role="status">RuneLite’s ID names didn’t load. {gameval.error} <button type="button" onClick={gameval.retry}>Try again</button></p>:!gameval.index&&<p className="muted" role="status">Loading RuneLite’s ID names…</p>}
    <div className="object-studio-grid"><section className="object-browser" aria-label="Find the entrance">
      <div className="object-methods" role="tablist" aria-label="How to find the entrance">{[['region','Nearby'],['gameval','Name or ID'],['wiki','Wiki'],['manual','Type IDs']].map(([value,label])=><button type="button" role="tab" key={value} aria-selected={method===value} className={method===value?'chosen':''} onClick={()=>setMethod(value as typeof method)}>{label}</button>)}</div>
      <div hidden={method!=='region'}><RegionObjects gameval={gameval} lockedArea boss={boss} selectedRegions={searchRegions} selectedChunks={chunks} selectedObjectChunks={draft.objectChunks} selectedIds={entrance.kind!=='NPC'?entrance.ids:[]} autoLoad={method==='region'} onError={onError} onUse={(id,placement)=>add([id],'GAME_OBJECT',placement)}/></div>
      <div hidden={method!=='manual'} className="manual-entrance"><label className="field">Object or NPC IDs<input ref={input} value={text} onChange={event=>{setText(event.target.value);choose(event.target.value.split(/[\s,]+/).filter(Boolean),entrance.kind);}} onBlur={()=>void add([],gamevalType(entrance.kind))} placeholder="58439, ObjectID.ENTRANCE_NAME"/></label><p className="muted">Numbers or RuneLite ObjectID / NpcID names, separated by commas.</p></div>
      <div hidden={method!=='gameval'} className="gameval-search"><form onSubmit={async event=>{event.preventDefault();setBusy(true);try{setResults(searchGameval(await loadGameval(),query));setSearched(true);}catch(error){onError((error as Error).message);}finally{setBusy(false);}}}><label className="field">Name or ID<input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Boss, place or number"/></label><button className="primary" disabled={busy||!query.trim()}>{busy?'Searching…':'Search'}</button></form>{searched&&!results.length&&<p className="muted">Nothing matches. Try a place name or a number.</p>}
        <div className="gameval-results">{results.map(c=><article className="object-result" key={`${c.file}.${c.name}`}>{c.objectType!=='NPC'&&<MoidThumbnail compact id={String(c.id)}/>}<div><strong>{c.name.toLowerCase().replaceAll('_',' ')}</strong><span>{c.id} · {c.objectType==='NPC'?'NPC':'Object'}</span><GamevalNames lookup={gameval} ids={[String(c.id)]} objectType={c.objectType}/></div><button type="button" disabled={selected(String(c.id))} onClick={()=>add([String(c.id)],c.objectType)}>{selected(String(c.id))?'Added':'+ Add'}</button><a href={c.source} target="_blank" rel="noreferrer">RuneLite source ↗</a></article>)}</div></div>
      <div hidden={method!=='wiki'} className="wiki-object-search"><p className="muted">Look for object and NPC pages linked to {draft.name}.</p><button type="button" disabled={wikiBusy} onClick={async()=>{setWikiBusy(true);try{setCandidates(await findEntranceCandidates(await loadParser(),draft.name));setWikiSearched(true);}catch(error){onError((error as Error).message);}finally{setWikiBusy(false);}}}>{wikiBusy?'Searching the wiki…':'Search the wiki'}</button>{wikiSearched&&!candidates.length&&<p className="muted">No IDs found. Try Nearby, or type an ID you know.</p>}
        {candidates.map((c,i)=><article className="object-result" key={i}>{c.objectType!=='NPC'&&c.ids.map((id:string)=><MoidThumbnail compact key={id} id={id}/>)}<div><strong>{c.title}</strong><span>{c.ids.join(', ')}</span><GamevalNames lookup={gameval} ids={c.ids} objectType={c.objectType}/></div><button type="button" onClick={()=>add(c.ids,c.objectType)}>+ Add IDs</button><a href={c.source} target="_blank" rel="noreferrer">Wiki revision {c.revision} ↗</a></article>)}</div>
    </section>
    <aside className="object-selection" aria-label="Chosen entrance"><div className="object-selection-heading"><span className="eyebrow">YOUR ENTRANCE</span><span className="object-selection-count" role="status">{entrance.ids.length} {entrance.ids.length===1?'ID':'IDs'}</span></div>
      <section className={`selected-entrance ${entrance.ids.length?'has-selection':''}`}>
        {entrance.ids.length?<div className="region-chips">{entrance.ids.map(id=><button type="button" key={id} aria-label={`Remove entrance ID ${id}`} onClick={()=>choose(entrance.ids.filter(n=>n!==id),entrance.kind)}>{id} ×</button>)}</div>:<p>Add the object or NPC players use to get in. Its location is added for you.</p>}
        {entrance.ids.length>0&&<div className="selected-gameval-names">{entrance.ids.map(id=><GamevalNames key={id} lookup={gameval} ids={[id]} objectType={gamevalType(entrance.kind)}/>)}</div>}
        <fieldset className="kind-choice"><legend>The IDs are</legend>{KIND_CHOICES.map(choice=><label key={choice.value} title={choice.description}><input type="radio" name={`kind-${draft.id}`} checked={entrance.kind===choice.value} onChange={()=>update({entrance:{...entrance,kind:choice.value as EntranceKind}})}/>{choice.label}</label>)}</fieldset>
      </section>
      <EntrancePortraits compactPicker selection={imageSelection} onSelect={onImageSelect} name={draft.name} ids={entrance.ids} objectType={gamevalType(entrance.kind)}/>
    </aside></div>
  </div>;
}
