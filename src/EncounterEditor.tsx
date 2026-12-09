import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import BossPortrait,{BossImageSource,DungeonMapReference} from './BossPortrait';
import CoverageMap from './CoverageMap';
import EntranceMap from './EntranceMap';
import EntranceObjects from './EntranceObjects';
import EntranceBehaviour from './EntranceBehaviour';
import EntranceLayoutCards from './LayoutDiagram';
import OverviewMapSquares from './OverviewMapSquares';
import AreaReview,{Summary,type Section} from './AreaReview';
import {KeptRules,OverlapNotes,ReviewBanner} from './AreaRules';
import {CrystalLimit,DeathChoice,SidePanelIcon,SpecialRules} from './DetailsQuestions';
import {CoveragePanel,SourcesPanel} from './Inspector';
import {Icon} from './Icons';
import {SECTIONS,baseOf,changedSections,draftChange,draftLayout,mergeDraft,unchanged,withLayout} from './core/drafts.mjs';
import {validateChange} from './core/plugin/validate.mjs';
import {mergeEvidenceContext} from './core/encounter.mjs';
import {emptyEntrance} from './core/plugin/read.mjs';
import {usesLocationMap,isEncounter,authorsEntrance} from './core/plugin/types.mjs';
import type {Area,Boss,Draft,EvidenceContexts,Snapshot} from './types';
import './editing.css';

type Context=EvidenceContexts[string];
export type EditNavigationGuard=((action:()=>void)=>void)|null;
type Props={
  boss:Boss;draft:Draft;snapshot:Snapshot;areas:Area[];saved:boolean;busy:string;
  onApply:(draft:Draft,context:Context)=>void;context:Context;update:(change:Partial<Draft>)=>void;
  onBack:()=>void;onDiscard:()=>void;onUndo:()=>void;onRedo:()=>void;canUndo:boolean;canRedo:boolean;
  onLoad:()=>void;onError:(message:string)=>void;onExport:(kind:string,ids:string[])=>void;onCreatePR?:(ids:string[])=>void;
  registerGuard:(guard:EditNavigationGuard)=>void;onStartFresh:()=>void;
};
const LABELS:Record<Section,string>={details:'Details',coverage:'Coverage',entrance:'Entrance'};
type EntranceTab='layout'|'map'|'object'|'behaviour';
const ENTRANCE_TABS:{id:EntranceTab;label:string}[]=[{id:'layout',label:'Layout'},{id:'map',label:'Way in'},{id:'object',label:'Entrance'},{id:'behaviour',label:'How it warns'}];
const pick=(draft:Draft,keys:string[])=>Object.fromEntries(keys.map(key=>[key,structuredClone((draft as any)[key])]));
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

/** Change one section of an area the plugin already has. Everything else stays as written. */
export default function EncounterEditor(p:Props) {
  const base=useMemo(()=>baseOf(p.draft) as Area|null,[p.draft.baseRaw]);
  const sections=(authorsEntrance(p.draft)?['details','coverage','entrance']:['coverage','details']) as Section[];
  const [section,setSection]=useState<Section|null>(null);
  const [working,setWorking]=useState<Draft|null>(null);
  const [context,setContext]=useState<Context>({}),[startContext,setStartContext]=useState<Context>({});
  const [contextEdited,setContextEdited]=useState(false);
  const mapTouched=useRef(false);
  const [tab,setTab]=useState<EntranceTab>('layout');
  const [review,setReview]=useState(false),[sources,setSources]=useState(false);
  const [error,setError]=useState(''),[status,setStatus]=useState('');
  const [pending,setPending]=useState<(()=>void)|null>(null);
  const heading=useRef<HTMLHeadingElement>(null),dialog=useRef<HTMLDialogElement>(null),root=useRef<HTMLElement>(null),returnTo=useRef<Section|null>(null);
  const changed=changedSections(p.draft) as Section[];
  const dirty=!!section&&!!working&&(!same(pick(working,SECTIONS[section]),pick(p.draft,SECTIONS[section]))||contextEdited&&!same(context,startContext));

  useLayoutEffect(()=>{p.registerGuard(dirty?action=>setPending(()=>action):null);return()=>p.registerGuard(null);},[dirty,p.registerGuard]);
  useEffect(()=>{if(!dirty)return;const stop=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',stop);return()=>window.removeEventListener('beforeunload',stop);},[dirty]);
  useEffect(()=>{if(pending)dialog.current?.showModal();else dialog.current?.close();},[pending]);
  useLayoutEffect(()=>{if(section||review)heading.current?.focus();else if(returnTo.current)root.current?.querySelector<HTMLButtonElement>(`[data-edit-section="${returnTo.current}"]`)?.focus();},[section,review]);

  function open(next:Section){
    returnTo.current=next;setWorking(structuredClone(p.draft));
    setContext(structuredClone(p.context));setStartContext(structuredClone(p.context));setContextEdited(false);mapTouched.current=false;
    setSection(next);setError('');setStatus('');setTab('layout');setReview(false);
  }
  const update=(change:Partial<Draft>)=>{setError('');setWorking(previous=>previous?mergeDraft(previous,change) as Draft:previous);};
  const cancel=()=>{setSection(null);setWorking(null);setError('');};
  function restore(){if(!section||!base)return;setWorking(previous=>previous?{...previous,...pick({...p.draft,...base} as Draft,SECTIONS[section])}:previous);setContext(structuredClone(startContext));setContextEdited(false);}
  function apply(){
    if(!working||!section)return true;
    if(!dirty){cancel();return true;}
    const next={...p.draft,...pick(working,SECTIONS[section])} as Draft;
    try{
      if(!unchanged(next))validateChange(draftChange(next));
      p.onApply(next,context);setStatus(`${LABELS[section]} saved in this browser.`);cancel();return true;
    }catch(e){setError((e as Error).message.replace(/^[A-Z0-9_]+: /,''));return false;}
  }
  function resolvePending(save:boolean){if(save&&!apply()){setPending(null);return;}const action=pending;setPending(null);cancel();action?.();}
  const navigate=(action:()=>void)=>{if(dirty)setPending(()=>action);else action();};
  const saveContext=(kind:'arena'|'entrance',location:NonNullable<Context['arena']>)=>{setContext(previous=>mergeEvidenceContext(previous,kind,location));if(mapTouched.current)setContextEdited(true);};
  const touch={onPointerDownCapture:()=>{mapTouched.current=true;},onKeyDownCapture:()=>{mapTouched.current=true;}};
  const layout=working?draftLayout(working):null;
  const hasSafeguard=!!base?.safeguard;

  return <section ref={root} className="encounter-edit" aria-label="Edit area">
    <header className="edit-header">
      <button className="back-discovery" onClick={()=>navigate(p.onBack)}>← Library</button>
      <div className="edit-identity"><BossPortrait boss={p.boss} compact/><div><span className="eyebrow">IN THE PLUGIN</span><h1>{p.draft.name}</h1></div><span className="edit-save-state"><Icon name={p.saved?'file':'shield'} size={16}/>{p.saved?'Draft saved in this browser':'Matches the plugin'}</span></div>
      <div className="edit-toolbar"><p>Choose what to change. Everything else stays exactly as written.</p><div><button disabled={!p.canUndo||!!section} onClick={p.onUndo}>↶ Undo</button><button disabled={!p.canRedo||!!section} onClick={p.onRedo}>↷ Redo</button><button aria-pressed={sources} onClick={()=>setSources(v=>!v)}><Icon name="book" size={16}/> Sources</button></div></div>
    </header>
    <ReviewBanner draft={p.draft} onDone={()=>p.update({needsReview:false})}/>
    {sources&&<div className="edit-sources"><BossImageSource title={p.boss.wikiTitle} dungeon={usesLocationMap(p.boss)}/><SourcesPanel boss={p.boss}/><button disabled={!!p.busy} onClick={p.onLoad}>{p.busy?'Loading…':'Refresh wiki locations'}</button></div>}
    <p className="sr-only" role="status">{status}</p>
    {section&&working?<div className="edit-session">
      <div className="edit-section-heading"><div><span className="eyebrow">{LABELS[section].toUpperCase()}</span><h2 ref={heading} tabIndex={-1}>Edit {LABELS[section].toLowerCase()}</h2><p>Changes stay here until you apply them.</p></div><span className="edit-session-state">{dirty?'Not applied yet':'No changes yet'}</span></div>
      {section==='details'&&<div className="edit-details-form">
        <label className="field">Name<input value={working.name} maxLength={160} onChange={event=>update({name:event.target.value})}/></label>
        <fieldset><legend>Who loses hardcore status here?</legend><DeathChoice value={working.deathType} onChoose={value=>update({deathType:value as Draft['deathType']})}/></fieldset>
        {isEncounter(working)&&<><fieldset><legend>Crystal limit</legend><CrystalLimit draft={working} update={update}/></fieldset>
          <fieldset><legend>Side panel icon</legend><SidePanelIcon boss={p.boss} draft={working} update={update} autofill={false}/></fieldset>
          <fieldset><legend>Special rules</legend><SpecialRules draft={working} update={update}/></fieldset></>}
      </div>}
      {section==='coverage'&&<div className="edit-map-layout" {...touch}><CoverageMap boss={p.boss} draft={working} update={update} onError={p.onError} onLoad={p.onLoad} loading={!!p.busy} context={context.arena} onContext={location=>saveContext('arena',location)}/><aside><CoveragePanel draft={working} update={update}/>{usesLocationMap(p.boss)&&<DungeonMapReference title={p.boss.wikiTitle}/>}</aside></div>}
      {section==='entrance'&&(!working.entrance?<div className="edit-add-entrance"><p>This area has no entrance. Add one so the crystal can warn before players go in.</p><button className="primary" onClick={()=>{update({entrance:emptyEntrance()});setTab('layout');}}>Add an entrance</button></div>:<>
        <nav className="edit-entrance-tabs" role="tablist" aria-label="Entrance settings">{ENTRANCE_TABS.map(item=><button key={item.id} role="tab" aria-selected={tab===item.id} onClick={()=>setTab(item.id)}>{item.label}</button>)}</nav>
        {tab==='layout'&&<div className="edit-tab-panel" role="tabpanel"><EntranceLayoutCards value={layout} onChoose={next=>update({layoutChoice:next,entrance:withLayout(working.entrance,next,next==='inside'?[]:(base?.entrance?.regions??[]).filter(r=>!working.regions.includes(r)))})}/></div>}
        {tab==='map'&&<div className="edit-map-layout" {...touch}><EntranceMap boss={p.boss} draft={working} update={update} onError={p.onError} onLoad={p.onLoad} loading={!!p.busy} context={context.entrance} onContext={location=>saveContext('entrance',location)}/><aside className="edit-area-fields"><h3>The way in</h3><p>{layout==='inside'?'The entrance stands inside the area, so only its detection chunks are set here.':layout==='lobby'?'The lobby is safe: only the entrance itself warns.':'Being anywhere on the way in warns, unless you limit it to some chunks.'}</p><label className="switch-row"><input type="checkbox" checked={working.onlyInInstance} onChange={event=>update({onlyInInstance:event.target.checked})}/><span><strong>Fight is in an instance</strong><small>Only warn inside the instance.</small></span></label></aside></div>}
        {tab==='object'&&<EntranceObjects boss={p.boss} draft={working} update={update} onError={p.onError} imageSelection={context.entranceImage} onImageSelect={id=>{setContext(v=>({...v,entranceImage:id}));setContextEdited(true);}}/>}
        {tab==='behaviour'&&<div className="edit-tab-panel" role="tabpanel"><EntranceBehaviour draft={working} update={update}/></div>}
        <p className="edit-entrance-remove">{hasSafeguard?<span className="muted">This entrance belongs to the {base!.safeguard!.name} safeguard, so it can’t be removed here.</span>:<button className="text-button" onClick={()=>update({entrance:null})}>Remove the entrance</button>}</p>
      </>)}
      {error&&<p className="warning edit-error" role="alert">{error}</p>}
      <footer className="edit-session-footer"><div><button className="text-button" onClick={restore}>Restore the plugin’s settings</button></div><div><button onClick={cancel}>Cancel</button><button className="primary" disabled={!dirty} onClick={apply}>Apply changes <Icon name="check" size={16}/></button></div></footer>
    </div>:review?<>
      <div className="edit-overview-heading"><div><h2 ref={heading} tabIndex={-1}>Review your changes</h2><p>Check the changed settings, then export.</p></div><button onClick={()=>setReview(false)}>Back to overview</button></div>
      <AreaReview draft={p.draft} snapshot={p.snapshot} areas={p.areas} saved={p.saved} update={p.update} onEdit={section=>{setReview(false);open(section);}} onExport={p.onExport} onCreatePR={p.onCreatePR} entranceImage={p.context.entranceImage}/>
    </>:<>
      <div className="edit-fresh-option"><div><strong>Set it up again?</strong><p>Answer the guided questions from empty. Your answers still update this entry, and Undo brings back your draft.</p></div><button onClick={()=>navigate(p.onStartFresh)}>Start from empty <Icon name="arrow" size={14}/></button></div>
      <div className="edit-overview-heading"><div><h2 ref={heading} tabIndex={-1}>Overview</h2><p>{changed.length?`${changed.length} ${changed.length===1?'section differs':'sections differ'} from the plugin.`:'Pick the section you want to change.'}</p></div></div>
      <div className="edit-overview-layout"><div className="edit-records">
        <div className="overview-maps"><OverviewMapSquares regions={p.draft.regions} chunks={p.draft.warnChunks??undefined} locations={p.boss.maps} context={p.context.arena} label="Coverage"/>
          {!!p.draft.entrance?.regions.length&&<OverviewMapSquares regions={p.draft.entrance.regions} chunks={p.draft.entrance.warnChunks??undefined} locations={p.boss.maps.filter(m=>m.role==='entrance')} areaLocations={p.boss.maps} context={p.context.entrance} label="Way in"/>}</div>
        <Summary draft={p.draft} onEdit={open}/>
        {authorsEntrance(p.draft)&&!p.draft.entrance&&<div className="edit-add-entrance"><p>No entrance yet.</p><button data-edit-section="entrance" onClick={()=>open('entrance')}>Add an entrance <Icon name="arrow" size={14}/></button></div>}
        <KeptRules draft={p.draft}/><OverlapNotes draft={p.draft} areas={p.areas}/>
      </div>
      <aside className="edit-review-card"><span className="eyebrow">YOUR CONTRIBUTION</span><h3>{changed.length?`${changed.length} ${changed.length===1?'section':'sections'} changed`:'No changes yet'}</h3><p>Applied changes are saved in this browser. Review them before sharing.</p>
        <button className="primary" disabled={!p.saved||!changed.length} onClick={()=>setReview(true)}>Review changes <Icon name="arrow" size={16}/></button>
        {p.saved&&<button className="text-button" onClick={()=>{p.onDiscard();setStatus('Draft discarded. The plugin’s settings are back.');}}>Discard this draft</button>}<small>Nothing is sent automatically.</small></aside></div>
    </>}
    <dialog className="modal edit-navigation-dialog" ref={dialog} aria-labelledby="edit-leave-title" onCancel={event=>{event.preventDefault();setPending(null);}}><h2 id="edit-leave-title">Keep your changes?</h2><p>This section has changes you haven’t applied.</p><div><button onClick={()=>setPending(null)} autoFocus>Keep editing</button><button onClick={()=>resolvePending(false)}>Discard changes</button><button className="primary" onClick={()=>resolvePending(true)}>Apply changes</button></div></dialog>
  </section>;
}
