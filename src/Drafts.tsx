import {Feedback} from './Feedback';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {Boss,Draft,Snapshot} from './types';
import type {Destination} from './EditorHeader';
import type {Activity} from './useDraftActivity';
import {draftProgress,draftStatus} from './core/draft-progress.mjs';
import {exportProblem} from './core/drafts.mjs';
import {areaType} from './core/plugin/types.mjs';
import {useExportOptions} from './useExportOptions';
import {Icon} from './Icons';
import Menu from './Menu';
import BossPortrait from './BossPortrait';

type Props={
  drafts:Record<string,Draft>; bosses:Boss[]; activity:Activity; snapshot:Snapshot; storageError:boolean;
  open:(b:Boss,step:Destination)=>void; browse:()=>void; importWiki:()=>void;
  previous?:Record<string,Draft>; remove:(id:string)=>void; undo:()=>void; review:(id:string)=>void;
  search:string; setSearch:(value:string)=>void; status:string; setStatus:(value:string)=>void;
  sort:string; setSort:(value:string)=>void;
};
const label=(value:string)=>value[0].toUpperCase()+value.slice(1);
function editedAt(time?:number){
  if(!time)return 'No edit time recorded';
  const date=new Date(time);
  return date.toDateString()===new Date().toDateString()
    ?'Today, '+date.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})
    :date.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
}

export default function Drafts(p:Props){
  const options=useExportOptions(p.snapshot);
  const [discard,setDiscard]=useState<string>();
  const [removed,setRemoved]=useState<{id:string;name:string}>();
  const lookup=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    function focus(event:KeyboardEvent){
      if(event.key==='/'&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!lookup.current?.closest('[inert]')&&document.activeElement!==lookup.current){
        event.preventDefault();lookup.current?.focus();lookup.current?.select();
      }
    }
    document.addEventListener('keydown',focus);
    return ()=>document.removeEventListener('keydown',focus);
  },[]);
  const all=useMemo(()=>p.bosses.filter(b=>p.drafts[b.id]).map(b=>{
    const draft=p.drafts[b.id], activity=p.activity[b.id];
    const progress=draftProgress(draft,activity?.step);
    const problem=exportProblem(p.snapshot,[draft],options);
    const status=draftStatus(draft,problem);
    return {b,draft,name:draft.name||b.name,progress,problem,status,edited:activity?.edited,visited:activity?.visited??0};
  }),[p.bosses,p.drafts,p.snapshot,p.activity,options]);
  const latest=all.filter(r=>r.visited).sort((a,b)=>b.visited-a.visited)[0]??all.find(r=>r.status==='In progress')??all[0];
  const query=p.search.trim().toLowerCase();
  const rows=all.filter(r=>(p.status==='All drafts'||p.status===r.status)&&
    [r.name,r.b.name,r.b.wikiTitle,r.b.id,areaType(r.draft.type)?.label,...(r.b.categories??[])].some(text=>text?.toLowerCase().includes(query)))
    .sort((a,b)=>(p.sort==='recent'?(b.edited??0)-(a.edited??0):0)||a.name.localeCompare(b.name));
  const clear=()=>{p.setSearch('');p.setStatus('All drafts')};
  return <section className="atlas draft-desk" aria-label="My drafts">
    <header className="valley">
      <h1>My drafts</h1>
      <p>{p.storageError?'Keep this tab open until you download your work.':'Saved in this browser. Open any section to keep working.'}</p>
      {latest?<button onClick={()=>p.open(latest.b,latest.progress.resume)}>
        <span>Resume {latest.name} · {label(latest.progress.resume)}</span><Icon name="arrow" size={17}/>
      </button>:null}
    </header>
    <div className="catalog">
      {removed&&p.previous?.[removed.id]&&!p.drafts[removed.id]&&<div className="draft-undo" role="status">Discarded {removed.name}. <button onClick={()=>{p.undo();setRemoved(undefined)}}>Undo</button></div>}
      {all.length>0&&<>
        <nav className="coverage-tabs" aria-label="Draft status">{['All drafts','In progress','Needs review','Ready'].map(tab=>
          <button key={tab} aria-pressed={tab===p.status} onClick={()=>p.setStatus(tab)}>{tab} <span>{tab==='All drafts'?all.length:all.filter(r=>r.status===tab).length}</span></button>)}</nav>
        <div className="filters">
          <label className="lookup"><Icon name="search"/><input ref={lookup} aria-keyshortcuts="/" type="search" aria-label="Search drafts" placeholder="Search drafts…" value={p.search} onChange={e=>p.setSearch(e.target.value)}/>{!p.search&&<kbd>/</kbd>}</label>
          <select aria-label="Sort drafts" value={p.sort} onChange={e=>p.setSort(e.target.value)}><option value="recent">Recently edited</option><option value="name">Name A–Z</option></select>
        </div>
        <div className="draft-list">
          {rows.map(({b,draft,name,progress,problem,status,edited})=><article className="draft-row" key={b.id}>
            <button id={'encounter-'+b.id} className="draft-name" onClick={()=>p.open(b,progress.resume)}>
              <BossPortrait boss={b} compact/>
              <span><small>{draft.baseRaw?'Edit':'New'} · {areaType(draft.type)?.label}</small><strong>{name}</strong>
              <small title={edited?new Date(edited).toLocaleString():undefined}>{editedAt(edited)}</small></span>
            </button>
            <div className="draft-steps">
              <small>{progress.editing?'Changed sections':'Setup progress'}</small>
              <div>{(progress.steps as Destination[]).map(id=>{
                const marked=progress.marked.includes(id);
                return <button key={id} data-marked={marked} aria-label={label(id)+' for '+name+(marked?(progress.editing?', changed':', complete'):'')} onClick={()=>p.open(b,id)}>
                  {marked?<Icon name="check" size={14}/>:<i/>}{label(id)}</button>;
              })}</div>
            </div>
            <button className="draft-state" data-status={status} onClick={()=>p.open(b,status==='In progress'?draftProgress(draft,undefined).resume:'review')}>
              <span>{status}</span><small>{status==='Ready'?'View changes':draft.needsReview?'Check saved settings':status==='In progress'?'Finish setup':'Check issues'} <Icon name="arrow" size={13}/></small>
            </button>
            <div className="draft-actions">
              <button className="draft-resume" aria-label={'Resume '+name+' at '+label(progress.resume)} onClick={()=>p.open(b,progress.resume)}>{label(progress.resume)} <Icon name="arrow" size={15}/></button>
              <Menu label={'Actions for '+name} trigger="•••">
                <button onClick={()=>p.review(b.id)}>Review &amp; export</button>
                <button onClick={()=>setDiscard(b.id)}>Discard draft…</button>
              </Menu>
            </div>
            {status==='Needs review'&&problem&&<div className="draft-problem">{problem}</div>}
            {discard===b.id&&<div className="draft-confirm">Discard the saved changes for {name}?
              <button autoFocus onClick={()=>setDiscard(undefined)}>Cancel</button>
              <button onClick={()=>{p.remove(b.id);setRemoved({id:b.id,name});setDiscard(undefined)}}>Discard draft</button>
            </div>}
          </article>)}
        </div>
      </>}
      {!all.length?<Feedback icon="file" title="No drafts yet" detail="Open an encounter and apply your first change, or add a wiki page to start a new encounter.">
        <button onClick={p.browse}>Choose an encounter <Icon name="arrow" size={16}/></button>
        <button onClick={p.importWiki}>Add from the wiki</button>
      </Feedback>:!rows.length&&<Feedback icon="search" title={query?'No matching drafts':'No drafts here'} detail={query?'Try another name or show drafts across all statuses.':'Your drafts are in other stages. Show them all to pick up where you left off.'}>
        <button onClick={clear}>Show all drafts</button>
      </Feedback>}
    </div>
  </section>;
}
