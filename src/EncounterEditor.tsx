import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {MapPanels} from './MapTools';
import EditorHeader,{type Destination} from './EditorHeader';
import {BossImageSource,DungeonMapReference} from './BossPortrait';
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
type Action=(draft:Draft,evidence:Context)=>void;
export type EditNavigationGuard=((action:()=>void)=>void)|null;
type Props={
  initialStep:Destination;onStep:(step:Destination)=>void;boss:Boss;draft:Draft;snapshot:Snapshot;areas:Area[];storageError:boolean;saved:boolean;busy:string;
  onApply:(draft:Draft,context:Context)=>void;context:Context;update:(change:Partial<Draft>)=>void;
  onWorkspace:()=>void;backLabel:string;onBack:()=>void;onDiscard:()=>void;onUndo:()=>void;onRedo:()=>void;canUndo:boolean;canRedo:boolean;
  onLoad:()=>void;onError:(message:string)=>void;onExport:(kind:string,ids:string[])=>void;onCreatePR?:(ids:string[])=>void;
  registerGuard:(guard:EditNavigationGuard)=>void;onStartFresh:()=>void;
};
const LABELS:Record<Section,string>={details:'Details',coverage:'Coverage',entrance:'Entrance'};
type EntranceTab='layout'|'map'|'object'|'behaviour';
const ENTRANCE_TABS:{id:EntranceTab;label:string}[]=[{id:'layout',label:'Layout'},{id:'map',label:'Approach map'},{id:'object',label:'Object or NPC'},{id:'behaviour',label:'Warnings'}];
const pick=(draft:Draft,keys:string[])=>Object.fromEntries(keys.map(key=>[key,structuredClone((draft as any)[key])]));
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

/** Change one section of an area the plugin already has. Everything else stays as written. */
export default function EncounterEditor(p:Props) {
  const base=useMemo(()=>baseOf(p.draft) as Area|null,[p.draft.baseRaw]);
  const sections=(authorsEntrance(p.draft)?['details','coverage','entrance']:['coverage','details']) as Section[];
  const [fromReview,setFromReview]=useState(false);
  const initial=sections.includes(p.initialStep as Section)?p.initialStep as Section:null;
  const [section,setSection]=useState<Section|null>(initial);
  const [working,setWorking]=useState<Draft|null>(()=>initial?structuredClone(p.draft):null);
  const [context,setContext]=useState<Context>(()=>structuredClone(p.context)),[startContext,setStartContext]=useState<Context>(()=>structuredClone(p.context));
  const [contextEdited,setContextEdited]=useState(false);
  const mapTouched=useRef(false);
  const [tab,setTab]=useState<EntranceTab>('layout');
  const [review,setReview]=useState(p.initialStep==='review'),[sources,setSources]=useState(false);
  const [error,setError]=useState(''),[status,setStatus]=useState('');
  const [pending,setPending]=useState<Action|null>(null);
  const heading=useRef<HTMLHeadingElement>(null),dialog=useRef<HTMLDialogElement>(null),root=useRef<HTMLElement>(null);
  useEffect(()=>{p.onStep(section??(review?'review':'overview'))},[section,review,p.onStep]);
  const changed=changedSections(p.draft) as Section[];
  const incompleteApproach=section==='entrance'&&!!working?.entrance&&draftLayout(working)!=='inside'&&!working.entrance.regions.length;
  const dirty=!!section&&!!working&&(incompleteApproach||!same(pick(working,SECTIONS[section]),pick(p.draft,SECTIONS[section]))||contextEdited&&!same(context,startContext));

  useLayoutEffect(()=>{p.registerGuard(dirty?action=>setPending(()=>action):null);return()=>p.registerGuard(null);},[dirty,p.registerGuard]);
  useEffect(()=>{if(!dirty)return;const stop=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',stop);return()=>window.removeEventListener('beforeunload',stop);},[dirty]);
  useLayoutEffect(()=>{if(pending)dialog.current?.showModal();else dialog.current?.close();},[pending]);
  useLayoutEffect(()=>{
    root.current?.scrollTo({top:0,behavior:'instant'});
    heading.current?.focus({preventScroll:true});
  },[section,review]);
  useLayoutEffect(()=>{if(error)root.current?.querySelector<HTMLElement>('.edit-error')?.focus();},[error]);

  function open(next:Section,draft=p.draft,evidence=p.context){
    setWorking(structuredClone(draft));
    setContext(structuredClone(evidence));setStartContext(structuredClone(evidence));setContextEdited(false);mapTouched.current=false;
    setSection(next);setError('');setStatus('');setTab('layout');setReview(false);
  }
  const update=(change:Partial<Draft>)=>{setError('');setWorking(previous=>previous?mergeDraft(previous,change) as Draft:previous);};
  const cancel=()=>{setSection(null);setWorking(null);setError('');};
  function restore(){if(!section||!base)return;setWorking(previous=>previous?{...previous,...pick({...p.draft,...base} as Draft,SECTIONS[section]),...(section==='entrance'?{layoutChoice:undefined}:{})}:previous);setContext(structuredClone(startContext));setContextEdited(false);}
  function apply():Draft|null{
    if(!working||!section)return p.draft;
    if(!dirty){cancel();return p.draft;}
    if(incompleteApproach){
      setTab('map');setError('Select a region outside the area on the approach map, or choose the inside layout.');
      return null;
    }
    const next={...p.draft,...pick(working,SECTIONS[section])} as Draft;
    try{
      if(!unchanged(next))validateChange(draftChange(next));
      p.onApply(next,context);setStatus(`${LABELS[section]} changes applied.`);cancel();return next;
    }catch(e){setError((e as Error).message.replace(/^[A-Z0-9_]+: /,''));return null;}
  }
  function resolvePending(save:boolean){
    const action=pending;
    setPending(null);
    const draft=save?apply():p.draft;
    if(!draft)return;
    cancel();
    // React batches the parent update. Open the destination with the just-applied values.
    action?.(draft,save?context:p.context);
  }
  function navigate(action:Action){
    if(dirty)setPending(()=>action);
    else action(p.draft,p.context);
  }
  function go(next:Destination){
    const origin=review||(!!section&&fromReview);
    navigate((draft,evidence)=>{
      setSources(false);
      if(next==='overview'||next==='review'){
        cancel();
        setReview(next==='review');
      }else {setFromReview(origin);open(next,draft,evidence);}
    });
  }
  const saveContext=(kind:'arena'|'entrance',location:NonNullable<Context['arena']>)=>{setContext(previous=>mergeEvidenceContext(previous,kind,location));if(mapTouched.current)setContextEdited(true);};
  const touch={onPointerDownCapture:()=>{mapTouched.current=true;},onKeyDownCapture:()=>{mapTouched.current=true;}};
  const layout=working?draftLayout(working):null;
  const nextTab=section==='entrance'&&working?.entrance?ENTRANCE_TABS[ENTRANCE_TABS.findIndex(t=>t.id===tab)+1]:undefined;
  function switchTab(next:EntranceTab){
    setTab(next);
    root.current?.scrollTo({top:0,behavior:'instant'});
  }
  const nextSection=section?sections[sections.indexOf(section)+1]:undefined;
  const hasSafeguard=!!base?.safeguard;

  return <section ref={root} className="encounter-edit" aria-label="Edit area">
    <EditorHeader onWorkspace={p.onWorkspace} boss={p.boss} name={p.draft.name} backLabel={p.backLabel} onBack={()=>navigate(p.onBack)}
      onUndo={p.onUndo} onRedo={p.onRedo} canUndo={p.canUndo&&!section} canRedo={p.canRedo&&!section}
      sources={sources} toggleSources={()=>{root.current?.scrollTo({top:0});setSources(v=>!v);}}
      steps={['overview',...sections,'review']} active={section??(review?'review':'overview')} onGo={go}
      dirty={dirty} storageError={p.storageError} changed={changed} status={dirty?'Unapplied changes':p.saved?(p.storageError?'Draft in memory only':'Draft saved locally'):'Matches plugin'}/>
    <ReviewBanner draft={p.draft} onDone={()=>p.update({needsReview:false})}/>
    {sources&&<div className="edit-sources"><BossImageSource title={p.boss.wikiTitle} dungeon={usesLocationMap(p.boss)}/><SourcesPanel boss={p.boss}/><button disabled={!!p.busy} onClick={p.onLoad}>{p.busy?'Loading…':'Refresh wiki locations'}</button></div>}
    <p className="sr-only" role="status">{status}</p>
    {section&&working?<div className="edit-session">
      <div className={section==='coverage'||section==='entrance'&&working.entrance?'sr-only':'edit-section-heading'}><h2 ref={heading} tabIndex={-1}>{LABELS[section]}</h2>
        <span className="edit-session-state">{dirty?'Apply to save this section to your draft.':'Edit settings, then apply your changes.'}</span>
      </div>
      {section==='details'&&<div className="edit-details-form">
        <label className="field">Name<input value={working.name} maxLength={160} onChange={event=>update({name:event.target.value})}/></label>
        <fieldset><legend>Who loses hardcore status here?</legend><DeathChoice value={working.deathType} onChoose={value=>update({deathType:value as Draft['deathType']})}/></fieldset>
        {isEncounter(working)&&<><fieldset><legend>Teleport delay</legend><CrystalLimit draft={working} update={update}/></fieldset>
          <fieldset><legend>Side panel icon</legend><SidePanelIcon boss={p.boss} draft={working} update={update} autofill={false}/></fieldset>
          <fieldset><legend>Special rules</legend><SpecialRules draft={working} update={update}/></fieldset></>}
      </div>}
      {section==='coverage'&&<div className="edit-map-layout" {...touch}><MapPanels count={working.regions.length}/><CoverageMap boss={p.boss} draft={working} update={update} onError={p.onError} onLoad={p.onLoad} loading={!!p.busy} context={context.arena} onContext={location=>saveContext('arena',location)}/><aside><CoveragePanel draft={working} update={update}/>{usesLocationMap(p.boss)&&<DungeonMapReference title={p.boss.wikiTitle}/>}</aside></div>}
      {section==='entrance'&&(!working.entrance?<div className="edit-add-entrance"><p>This area has no entrance. Add one so the crystal can warn before players go in.</p><button className="primary" onClick={()=>{update({entrance:emptyEntrance()});setTab('layout');}}>Add an entrance</button></div>:<>
        <nav className="edit-entrance-tabs" role="tablist" aria-label="Entrance settings">{ENTRANCE_TABS.map(item=><button key={item.id} role="tab" aria-selected={tab===item.id} onClick={()=>switchTab(item.id)}>{item.label}</button>)}</nav>
        {tab==='layout'&&<div className="edit-tab-panel" role="tabpanel"><EntranceLayoutCards value={layout} onChoose={next=>update({layoutChoice:next,entrance:withLayout(working.entrance,next,next==='inside'?[]:(base?.entrance?.regions??[]).filter(r=>!working.regions.includes(r)))})}/></div>}
        {tab==='map'&&<div className="edit-map-layout" {...touch}><MapPanels entrance/><EntranceMap boss={p.boss} draft={working} update={update} onError={p.onError} onLoad={p.onLoad} loading={!!p.busy} context={context.entrance} onContext={location=>saveContext('entrance',location)}/><aside className="edit-area-fields"><h3>{layout==='inside'?'Inside the area':layout==='lobby'?'Safe lobby':'Dangerous approach'}</h3><p>{layout==='inside'?'The entrance stands inside the area, so only its detection chunks are set here.':layout==='lobby'?'The lobby is safe: only the entrance itself warns.':'Being anywhere on the way in warns, unless you limit it to some chunks.'}</p><dl className="approach-summary">
          {layout!=='inside'&&<><dt>Approach regions</dt><dd>{working.entrance.regions.join(', ')||'Select a region'}</dd></>}
          {layout==='dangerous'&&<><dt>Warning chunks</dt><dd>{working.entrance.warnChunks?.length||'Whole regions'}</dd></>}
          <dt>Detection chunks</dt><dd>{working.entrance.foundInChunks?.length||'No limit'}</dd>
          <dt>Objects or NPCs</dt><dd>{working.entrance.ids.length||'None selected'}</dd>
        </dl>
        <button onClick={()=>go('coverage')}>Edit instance rule in Coverage <Icon name="arrow" size={14}/></button></aside></div>}
        {tab==='object'&&<EntranceObjects boss={p.boss} draft={working} update={update} onError={p.onError} imageSelection={context.entranceImage} onImageSelect={id=>{setContext(v=>({...v,entranceImage:id}));setContextEdited(true);}}/>}
        {tab==='behaviour'&&<div className="edit-tab-panel" role="tabpanel"><EntranceBehaviour draft={working} update={update}/></div>}
        <p className="edit-entrance-remove">{hasSafeguard?<span className="muted">This entrance belongs to the {base!.safeguard!.name} safeguard, so it can’t be removed here.</span>:<button className="text-button" onClick={()=>update({entrance:null})}>Remove the entrance</button>}</p>
      </>)}
      {error&&<p tabIndex={-1} className="warning edit-error" role="alert">{error}</p>}
      <footer className="edit-session-footer">
        <div>{(changed.includes(section)||dirty)&&<button className="text-button" onClick={restore}><span className="wide-label">Reset section to plugin</span><span className="phone-label">Reset</span></button>}</div>
        <div>
          <button onClick={()=>{cancel();setReview(fromReview);}}>{dirty?'Cancel':fromReview?'Back to review':'Overview'}</button>
          {nextTab&&<button className={dirty?'':'primary'} onClick={()=>switchTab(nextTab.id)}>{nextTab.label} <Icon name="arrow" size={16}/></button>}
          {dirty?<button className="primary" onClick={()=>{if(apply())setReview(fromReview);}}>Apply changes <Icon name="check" size={16}/></button>
            :!fromReview&&!nextTab&&<button className="primary" onClick={()=>go(nextSection??'review')}>
              {nextSection?LABELS[nextSection]:'Review'} <Icon name="arrow" size={16}/>
            </button>}
        </div>
      </footer>
    </div>:review?<>
      <h2 ref={heading} className="sr-only" tabIndex={-1}>Review your changes</h2>
      <AreaReview draft={p.draft} snapshot={p.snapshot} areas={p.areas} saved={p.saved} update={p.update} onEdit={go} onExport={p.onExport} onCreatePR={p.onCreatePR} entranceImage={p.context.entranceImage}/>
    </>:<>
      <div className="edit-overview-heading"><div><h2 ref={heading} tabIndex={-1}>Overview</h2><p>{changed.length?`${changed.length} ${changed.length===1?'section differs':'sections differ'} from the plugin.`:'Choose a section above or edit its settings below.'}</p></div></div>
      <div className="edit-overview-layout"><div className="edit-records">
        <Summary draft={p.draft} onEdit={go}/>
        <div className="overview-maps"><OverviewMapSquares regions={p.draft.regions} chunks={p.draft.warnChunks??undefined} locations={p.boss.maps} context={p.context.arena} label="Coverage"/>
          {!!p.draft.entrance?.regions.length&&<OverviewMapSquares regions={p.draft.entrance.regions} chunks={p.draft.entrance.warnChunks??undefined} locations={p.boss.maps.filter(m=>m.role==='entrance')} areaLocations={p.boss.maps} context={p.context.entrance} label="Way in"/>}</div>
        {authorsEntrance(p.draft)&&!p.draft.entrance&&<div className="edit-add-entrance"><p>No entrance yet.</p><button data-edit-section="entrance" onClick={()=>go('entrance')}>Add an entrance <Icon name="arrow" size={14}/></button></div>}
        <KeptRules draft={p.draft}/><OverlapNotes draft={p.draft} areas={p.areas}/>
      </div>
      <aside className="edit-review-card"><span className="eyebrow">YOUR CONTRIBUTION</span><h3>{changed.length?`${changed.length} ${changed.length===1?'section':'sections'} changed`:'No changes yet'}</h3><div className="change-links">{sections.map(id=><button key={id} onClick={()=>go(id)}>{LABELS[id]}<span>{changed.includes(id)?'Changed':'Edit'}</span></button>)}</div>
        <button className="primary" disabled={!p.saved||!changed.length} onClick={()=>setReview(true)}>Review changes <Icon name="arrow" size={16}/></button>
        {p.saved&&<button className="text-button" onClick={()=>{p.onDiscard();setStatus('Draft discarded. The plugin’s settings are back.');}}>Discard this draft</button>}<small>Nothing is sent automatically.</small>
        <details className="restart"><summary>Set up from scratch</summary>
          <p>Start with empty answers for this entry. Undo restores your draft.</p>
          <button onClick={()=>navigate(p.onStartFresh)}>Start from empty <Icon name="arrow" size={14}/></button>
        </details>
      </aside></div>
    </>}
    <dialog className="modal edit-navigation-dialog" ref={dialog} aria-labelledby="edit-leave-title" onCancel={event=>{event.preventDefault();setPending(null);}}><h2 id="edit-leave-title">Keep your changes?</h2><p>This section has changes you haven’t applied.</p><div><button onClick={()=>setPending(null)} autoFocus>Keep editing</button><button onClick={()=>resolvePending(false)}>Discard changes</button><button className="primary" onClick={()=>resolvePending(true)}>Apply changes</button></div></dialog>
  </section>;
}
