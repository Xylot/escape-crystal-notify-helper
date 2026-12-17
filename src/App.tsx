import {Advisory,Feedback,Launch,type LoadIssue} from './Feedback';
import {fetchLibrary,readWorkspace} from './core/workspace-load.mjs';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {LINKS_STORAGE,readLinks,applyLinks,linkSuggestions} from './core/area-links.mjs';
import LinkAreaDialog from './LinkAreaDialog';
import {inTab,readNotPlanned,readPageSize,firstLimit,NOT_PLANNED_STORAGE,PAGE_SIZE_STORAGE} from './core/library-view.mjs';
import AreaEditor,{type GuidedStep} from './AreaEditor';
import EncounterEditor,{type EditNavigationGuard} from './EncounterEditor';
import ReviewQueue from './ReviewQueue';
import PRComposer from './PRComposer';
import WorkspaceTools from './WorkspaceTools';
import {useWorkspaceUpdates} from './useWorkspaceUpdates';
import Guide from './Guide';
import Drafts from './Drafts';
import {useDraftActivity} from './useDraftActivity';
import {draftProgress} from './core/draft-progress.mjs';
import type {Destination} from './EditorHeader';
import Discovery from './Discovery';
import {Crystal,Icon} from './Icons';
import {PR_API,prJSON,finishRedirect} from './pr-client';
import {loadParser} from './parser';
import {EMPTY_SNAPSHOT,mergeSnapshots,snapshotAreas,areaSource} from './core/snapshot.mjs';
import {snapshotMapVersion} from './core/wiki-map-version.mjs';
import {noteWikiMapVersion} from './core/coordinates.mjs';
import {distinctLocations} from './core/locations.mjs';
import {createLibraryResolver,encounterExclusion,isSupported,inDefaultView,matchesQuery} from './core/library.mjs';
import {suggestedArenaRegions} from './core/encounter.mjs';
import {discardEncounter,discardEncounters} from './core/draft-workspace.mjs';
import {draftFromArea,newDraft,freshDraft,mergeDraft,unchanged,draftProposal,exportProblem} from './core/drafts.mjs';
import {migrateWorkspace} from './core/migrations/drafts-v1.mjs';
import {migrateAreaIds} from './core/migrations/area-ids.mjs';
import {guidedSteps} from './core/questions.mjs';
import {WikiImport} from './WikiImport';
import {importWiki} from './core/wiki.mjs';
import {markMovedLocations} from './core/layout-check.mjs';
import {tilePixels} from './tile-pixels';
import {applyProposal,SCHEMA_HASH} from './core/plugin/proposal.mjs';
import {loadExportOptions} from './useExportOptions';
import {proposalPatch} from './core/patch.mjs';
import {AREAS_PATH,PROPOSAL_VERSION} from './core/plugin/layout.mjs';
import {AREA_TYPES,coverageOnly,typeOf} from './core/plugin/types.mjs';
import type {Area,AreaType,Boss,Draft,Snapshot,EvidenceContexts,Location} from './types';

const libraryURL=import.meta.env.BASE_URL+'data/snapshot.json';
const preferences={getItem:(key:string)=>localStorage.getItem(key)};
const STORAGE='escape-crystal-editor:v2',LEGACY_STORAGE='escape-crystal-editor:v1';
const LEGACY_TYPES:Record<string,AreaType>={BOSSES:'BOSS',RAIDS:'RAID',DUNGEONS:'DUNGEON'};
type Workspace={drafts:Record<string,Draft>;evidenceContexts:EvidenceContexts};

function draftOf(b:Boss):Draft{return b.entry?draftFromArea(b.entry):newDraft({id:b.id,type:b.type,name:b.name,regions:suggestedArenaRegions(b)});}
function saveFile(name:string,text:string,type='text/plain'){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
/** A wiki import saved by the previous helper, as a library row. */
function legacyImport(row:any):Boss{const {raw:_raw,regionType,optionalArgs:_args,deathType:_death,...rest}=row;return {...rest,type:LEGACY_TYPES[regionType]??typeOf(row),entry:null,regions:rest.regions??[],maps:rest.maps??[],links:rest.links??[],warnings:rest.warnings??[]};}
const plural=(n:number,word:string)=>`${n} ${word}${n===1?'':'s'}`;
const movedNote=(n:number)=>n?` ${n===1?'One more location is':`${n} more locations are`} drawn away from ${n===1?'its':'their'} real position on the wiki’s map, so the editor leaves ${n===1?'it':'them'} out; Sources lists ${n===1?'it':'them'}.`:'';

export default function App() {
  const editGuard=useRef<EditNavigationGuard>(null);
  const registerEditGuard=useCallback((guard:EditNavigationGuard)=>{editGuard.current=guard;},[]);
  const [snapshot,setSnapshot]=useState<Snapshot>(EMPTY_SNAPSHOT as Snapshot),[drafts,setDrafts]=useState<Record<string,Draft>>({}),[imports,setImports]=useState<Boss[]>([]);
  const [active,setActive]=useState('BOSS_SHELLBANE_GRYPHON'),[search,setSearch]=useState(''),[filter,setFilter]=useState('all');
  const [view,setView]=useState('discover'),[help,setHelp]=useState(false);
  const [step,setStep]=useState<Destination>('details'),[category,setCategory]=useState('all');
  const [notice,setNoticeState]=useState<{message:string}|null>(null);
  const setNotice=useCallback((message:string)=>setNoticeState(message?{message}:null),[]);
  useEffect(()=>{if(!notice)return;const timer=window.setTimeout(()=>setNoticeState(null),notice.message.length>140?12000:6000);return()=>window.clearTimeout(timer);},[notice]);
  const [busy,setBusy]=useState(''),[modal,setModal]=useState(false),[review,setReview]=useState(false);
  const [importType,setImportType]=useState<AreaType>('BOSS');
  const [toolsOpen,setToolsOpen]=useState(false),[storageError,setStorageError]=useState(false);
  const updates=useWorkspaceUpdates(snapshot,setSnapshot,setBusy,setNotice);
  const attention=Object.values(updates.reports).some(r=>r.state!=='current')||!!(snapshot.wikiIncomplete?.length&&updates.reports.wiki?.state!=='current');
  const previousUpdate=useRef(updates.running);
  useEffect(()=>{
    const finished=previousUpdate.current;
    previousUpdate.current=updates.running;
    if(finished&&!updates.running&&!toolsOpen){
      const result=finished==='check'?Object.values(updates.reports):[updates.reports[finished]];
      setNotice(result.map(report=>report?.message).join(' ')+' See Workspace tools for details.');
    }
  },[updates.running,updates.reports,toolsOpen,setNotice]);
  function leaveTools(action:()=>void){
    setToolsOpen(false);
    if(editGuard.current)editGuard.current(action);else action();
  }
  const [queueSelection,setQueueSelection]=useState<string[]|undefined>();
  const [prIds,setPRIds]=useState<string[]|null>(null),[prEnabled,setPREnabled]=useState(false);
  const [evidenceContexts,setEvidenceContexts]=useState<EvidenceContexts>(()=>{try{return JSON.parse(localStorage.getItem('escape-crystal-evidence:v1')||'{}');}catch{return {};}});
  // The library keeps its place while an area is open: how many cards show, their order and layout, and the scroll position.
  const [notPlanned,setNotPlanned]=useState<string[]>(()=>readNotPlanned(preferences));
  useEffect(()=>{try{localStorage.setItem(NOT_PLANNED_STORAGE,JSON.stringify(notPlanned));}catch{/* Only hides cards. */}},[notPlanned]);
  const [pageSize,setPageSizeState]=useState(()=>readPageSize(preferences)),[libraryLimit,setLibraryLimit]=useState(()=>firstLimit(readPageSize(preferences)));
  useEffect(()=>{try{localStorage.setItem(PAGE_SIZE_STORAGE,String(pageSize));}catch{/* Falls back to the default. */}},[pageSize]);
  const [librarySort,setLibrarySort]=useState('name');
  const [libraryLayout,setLibraryLayout]=useState<'grid'|'list'>(()=>{
    try{return localStorage.getItem('escape-crystal-layout:v1')==='grid'?'grid':'list';}
    catch{return 'list';}
  });
  useEffect(()=>{try{localStorage.setItem('escape-crystal-layout:v1',libraryLayout);}catch{/* Session only. */}},[libraryLayout]);
  const returnFocus=useRef<string|null>(null);
  const libraryScroll=useRef<number|null>(null);
  // Changing page size starts a new page.
  function setPageSize(size:number){setPageSizeState(size);setLibraryLimit(firstLimit(size));}
  const [links,setLinks]=useState<Record<string,string>>(()=>readLinks(preferences)),[linkTarget,setLinkTarget]=useState<Boss|null>(null);
  useEffect(()=>{try{localStorage.setItem(LINKS_STORAGE,JSON.stringify(links));}catch{/* Only changes how rows read. */}},[links]);
  function linkArea(rowId:string,areaId:string|null){setLinks(current=>{const next={...current};if(areaId)next[rowId]=areaId;else delete next[rowId];return next;});}
  function toggleNotPlanned(id:string){setNotPlanned(ids=>ids.includes(id)?ids.filter(other=>other!==id):[...ids,id]);}
  useEffect(()=>{
    if(!PR_API)return;
    prJSON('/config').then(c=>{const current=c.enabled&&c.proposalVersion===PROPOSAL_VERSION&&c.schemaHash===SCHEMA_HASH;setPREnabled(current);if(c.enabled&&!current)setNotice('The pull request service runs a different helper version, so pull requests are off for now. Downloads still work.');}).catch(()=>{});
    finishRedirect().then(login=>{if(login){const ids=JSON.parse(sessionStorage.getItem('escape-crystal-pr-selection')||'[]');if(ids.length)setPRIds(ids);}}).catch(e=>setNotice(e.message));
  },[]);
  function openPR(ids:string[]){setNotice('');setQueueSelection(review?ids:undefined);sessionStorage.setItem('escape-crystal-pr-selection',JSON.stringify(ids));setReview(false);setPRIds(ids);}
  const [ready,setReady]=useState(false),[past,setPast]=useState<Workspace[]>([]),[future,setFuture]=useState<Workspace[]>([]);
  const [issue,setIssue]=useState<LoadIssue>(),[attempt,setAttempt]=useState(0);
  const [temporary,setTemporary]=useState(false);
  const [cached,setCached]=useState(false),[checking,setChecking]=useState(false);
  const locationRequest=useRef(0);
  const [locationTask,setLocationTask]=useState<{id:string;failed:boolean}>();
  useEffect(()=>{if(!ready||temporary)return;try{localStorage.setItem('escape-crystal-evidence:v1',JSON.stringify(evidenceContexts));}catch{/* Contexts only help screenshots. */}},[ready,temporary,evidenceContexts]);
  const activity=useDraftActivity(drafts,ready&&!temporary,view==='editor'?active:null,step);
  const [draftStatus,setDraftStatus]=useState('All drafts'),[draftSort,setDraftSort]=useState('recent');
  const [editorRevision,setEditorRevision]=useState(0);
  const blocked=toolsOpen||modal||review||help||!!prIds||!!linkTarget;
  const opener=useRef<HTMLElement|null>(null);
  // Keep the original trigger when switching directly between dialogs.
  useLayoutEffect(()=>{
    if(!blocked){
      if(opener.current?.isConnected)opener.current.focus({preventScroll:true});
      opener.current=null;
      return;
    }
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return ()=>{document.body.style.overflow=overflow;};
  },[blocked]);
  useEffect(()=>{
    if(!blocked)return;
    const dialog=document.querySelector<HTMLElement>('.modal-backdrop [role="dialog"]');
    if(!dialog)return;
    const focusable=()=>Array.from(dialog.querySelectorAll<HTMLElement>('button,a[href],input,select,textarea,summary,[tabindex]'))
      .filter(e=>e.tabIndex>=0&&!e.matches(':disabled')&&e.getClientRects().length>0);
    (dialog.querySelector<HTMLElement>('[data-autofocus]')??focusable()[0])?.focus();
    const listener=(event:KeyboardEvent)=>{
      if(event.defaultPrevented)return;
      if(event.key==='Escape'){
        event.preventDefault();
        setToolsOpen(false);setModal(false);setReview(false);setHelp(false);setPRIds(null);setLinkTarget(null);
      }
      if(event.key!=='Tab')return;
      const elements=focusable(),first=elements[0],last=elements.at(-1);
      const active=document.activeElement;
      if(!dialog.contains(active)||active===(event.shiftKey?first:last)){
        event.preventDefault();
        (event.shiftKey?last:first)?.focus();
      }
    };
    document.addEventListener('keydown',listener);
    return ()=>document.removeEventListener('keydown',listener);
  },[blocked,toolsOpen,modal,review,help,!!prIds,!!linkTarget]);

  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    async function open(){
      const published=await fetchLibrary(libraryURL,signal).catch(()=>null);
      if(signal.aborted)return;
      let raw:string|null=null;
      try{
        raw=temporary?null:localStorage.getItem(STORAGE);
        const saved=raw===null?null:readWorkspace(raw);
        const initial=published??saved?.snapshot;
        if(!initial){setIssue({source:'library'});return;}
        setCached(!published);
        if(saved){
          setSnapshot(published?mergeSnapshots(initial,saved.snapshot):initial);
          setDrafts(saved.drafts);setImports(saved.imports);
        }else{
          setSnapshot(initial);
          const legacy=temporary?null:localStorage.getItem(LEGACY_STORAGE);
          if(legacy){
            raw=legacy;
            // Drafts from the previous helper move once; the old copy stays in storage untouched.
            const saved=JSON.parse(legacy),merged=mergeSnapshots(initial,saved.snapshot);
            const {drafts:migrated,notes}=migrateWorkspace(saved,snapshotAreas(merged)),moved=migrateAreaIds({drafts:migrated}).drafts;
            setSnapshot(merged);setDrafts(moved);setImports(migrateAreaIds({imports:(saved.imports??[]).map(legacyImport)}).imports);
            const count=Object.keys(moved).length;
            if(count||notes.length)setNotice(`Moved ${plural(count,'draft')} from the previous helper. Check each one before exporting.${notes.length?` ${notes.join(' ')}`:''}`);
          }
        }
        setReady(true);
      }catch{setIssue({source:'storage',raw});}
    }
    void open();
    return ()=>controller.abort();
  },[attempt,temporary]);
  async function reconnect(){
    setChecking(true);
    try{
      const published=await fetchLibrary(libraryURL,new AbortController().signal);
      setSnapshot(current=>mergeSnapshots(published,current));
      setCached(false);setNotice('Library checked. Your drafts are unchanged.');
    }catch{setNotice('Still unavailable. You can keep using the saved library.');}
    finally{setChecking(false);}
  }
  function downloadWorkspace(){
    saveFile('escape-crystal-workspace.json',JSON.stringify({version:2,drafts,imports,snapshot}),'application/json');
  }
  const saveWorkspace=useCallback((retry=false)=>{
    if(!ready||temporary)return;
    try{
      localStorage.setItem(STORAGE,JSON.stringify({version:2,drafts,imports,snapshot}));
      setStorageError(false);
      if(retry)setNotice('Workspace saved in this browser.');
    }catch{
      setStorageError(true);
      if(retry)setNotice('Still unable to save. Download the workspace to keep a copy.');
    }
  },[drafts,imports,snapshot,ready,temporary,setNotice]);
  useEffect(()=>saveWorkspace(),[saveWorkspace]);
  // Before any map renders: tile URLs use the newest wiki map version known.
  useMemo(()=>noteWikiMapVersion(snapshotMapVersion(snapshot)),[snapshot]);
  const [areas,areaError]=useMemo<[Area[],string]>(()=>{try{return [snapshotAreas(snapshot),''];}catch(e){return [[],(e as Error).message];}},[snapshot.sources]);
  const candidates=useMemo(()=>{const listed=[...snapshot.candidates,...(snapshot.dungeons??[])];return [...listed,...distinctLocations(snapshot.locations,listed,areas)];},[snapshot.candidates,snapshot.dungeons,snapshot.locations,areas]);
  const resolveLibrary=useMemo(()=>createLibraryResolver(candidates,imports,areas),[candidates,imports,areas]);
  const bosses=useMemo(()=>applyLinks(resolveLibrary(drafts) as Boss[],links,areas),[resolveLibrary,drafts,links,areas]);
  const boss=bosses.find(b=>b.id===active)??(view==='discover'?bosses[0]:undefined);
  const draft=useMemo(()=>boss?drafts[boss.id]??draftOf(boss):null,[boss,drafts]);
  const supported=(b:Boss)=>isSupported(b);
  const unsupportedCount=bosses.filter(b=>!supported(b)).length;
  const categories=[...new Set(bosses.flatMap(b=>b.categories??[]))].sort();
  // Start with core encounters. Searches and specific coverage tabs reach the full catalog.
  const query=search.trim();
  const notPlannedIds=useMemo(()=>new Set(notPlanned),[notPlanned]);
  const filtered=bosses.filter(b=>(filter!=='all'||category!=='all'||!!query||inDefaultView(b))&&matchesQuery(b,query)&&(category==='all'||category==='full'||(category==='encounters'&&!coverageOnly(b))||(category==='places'&&coverageOnly(b))||b.categories?.includes(category))&&inTab({filter,supported:supported(b),draft:!!drafts[b.id],hasMaps:!!b.maps.length,hasEntry:!!b.entry,notPlanned:notPlannedIds.has(b.id)}));
  const notPlannedCount=bosses.filter(b=>notPlannedIds.has(b.id)&&!supported(b)).length;
  // Not-planned encounters stay out of the "other tabs" count: the full catalog hides them.
  const otherMatches=query&&!filtered.length?bosses.filter(b=>matchesQuery(b,query)&&!(notPlannedIds.has(b.id)&&!supported(b))).length:0;
  const hiddenMatches=query&&!filtered.length?bosses.filter(b=>matchesQuery(b,query)&&notPlannedIds.has(b.id)&&!supported(b)).length:0;
  const changes=Object.values(drafts).filter(d=>!encounterExclusion(d));

  const workspace=():Workspace=>({drafts,evidenceContexts});
  function restore(next:Workspace){
    setDrafts(next.drafts);setEvidenceContexts(next.evidenceContexts);
    setEditorRevision(value=>value+1);
    if(boss&&!next.drafts[boss.id]&&!boss.entry)setStep(guidedSteps(boss)[0] as GuidedStep);
  }
  function commit(next:Record<string,Draft>,contexts=evidenceContexts){setPast(p=>[...p.slice(-49),workspace()]);setFuture([]);setDrafts(next);setEvidenceContexts(contexts);}
  function applyEdit(next:Draft,context:EvidenceContexts[string]){
    const nextDrafts={...drafts};
    if(unchanged(next))delete nextDrafts[next.id];else nextDrafts[next.id]=next;
    const contexts={...evidenceContexts,[next.id]:context};
    if(JSON.stringify(nextDrafts)!==JSON.stringify(drafts)||JSON.stringify(contexts)!==JSON.stringify(evidenceContexts))commit(nextDrafts,contexts);
  }
  function update(partial:Partial<Draft>){
    if(!draft||!boss)return;
    if(!boss.entry&&boss.supportedBy?.length&&!drafts[boss.id]){setNotice('Another area already covers this. Open that area to change its coverage.');return;}
    const next=mergeDraft(draft,partial) as Draft;
    if(next.baseRaw&&next.editFlow!=='fresh'&&unchanged(next)){if(drafts[boss.id]){const rest={...drafts};delete rest[boss.id];commit(rest);}return;}
    commit({...drafts,[boss.id]:next});
  }
  function saveContext(kind:'arena'|'entrance',location:Location){if(!boss)return;setEvidenceContexts(previous=>JSON.stringify(previous[boss.id]?.[kind])===JSON.stringify(location)?previous:{...previous,[boss.id]:{...previous[boss.id],[kind]:location}});}
  function startFresh(){
    if(!boss)return;
    const contexts={...evidenceContexts};delete contexts[boss.id];
    commit({...drafts,[boss.id]:freshDraft(boss,drafts[boss.id]) as Draft},contexts);
    setEditorRevision(value=>value+1);setStep(guidedSteps(boss)[0] as GuidedStep);
    if(!boss.maps.length&&!boss.locationsLoaded&&!busy)void loadLocations(boss);
  }
  function deleteDraft(id:string){const next=discardEncounter(workspace(),id);commit(next.drafts,next.evidenceContexts);restore(next);}
  function deleteDrafts(ids:string[]){const next=discardEncounters(workspace(),ids);commit(next.drafts,next.evidenceContexts);restore(next);}
  function undo(){if(!past.length)return;setFuture(f=>[workspace(),...f]);restore(past.at(-1)!);setPast(p=>p.slice(0,-1));}
  function redo(){if(!future.length)return;setPast(p=>[...p.slice(-49),workspace()]);restore(future[0]);setFuture(f=>f.slice(1));}
  function select(b:Boss,destination?:Destination){
    if(view==='discover'){libraryScroll.current=window.scrollY;returnFocus.current=b.id;}
    const saved=drafts[b.id];
    const start=saved?draftProgress(saved,activity[b.id]?.step).resume
      :b.entry?'overview':guidedSteps(b)[0] as GuidedStep;
    setView('editor');setActive(b.id);setStep(destination??start);
    window.scrollTo({top:0});
    if(!b.entry&&!b.maps.length&&!b.locationsLoaded&&!busy)void loadLocations(b);
  }
  function openImport(){setImportType(category==='places'?'DUNGEON':AREA_TYPES.find(t=>t.collection===category)?.type as AreaType??'BOSS');setModal(true);}
  /** Back to the library where it was left, rather than its top. */
  function backToLibrary(){setView('discover');if(libraryScroll.current===null)window.scrollTo({top:0});}
  useLayoutEffect(()=>{
    if(view!=='discover')return;
    if(libraryScroll.current!==null){
      window.scrollTo({top:libraryScroll.current,behavior:'instant'});
      libraryScroll.current=null;
    }
    if(returnFocus.current){
      document.getElementById('encounter-'+returnFocus.current)?.focus({preventScroll:true});
      returnFocus.current=null;
    }
  },[view,filter==='drafts']);
  const lastLibrary=useRef({filter:'all',search:'',category:'all',limit:firstLimit(pageSize),scroll:0});
  function navigateLibrary(destination='library'){
    const toDrafts=destination==='drafts';
    if(toDrafts!==(filter==='drafts'))returnFocus.current=null;
    if(toDrafts && filter!=='drafts'){
      lastLibrary.current={filter,search,category,limit:libraryLimit,scroll:libraryScroll.current??window.scrollY};
      setFilter('drafts');setDraftStatus('All drafts');setSearch('');setCategory('all');setLibraryLimit(firstLimit(pageSize));
      libraryScroll.current=0;
    }else if(!toDrafts && filter==='drafts'){
      const last=lastLibrary.current;
      setFilter(last.filter);setSearch(last.search);setCategory(last.category);setLibraryLimit(last.limit);
      libraryScroll.current=last.scroll;
    }else if(view==='discover'){
      window.scrollTo({top:0});
    }
    setView('discover');
  }
  async function loadLocations(target:Boss|undefined=boss){
    if(!target)return;
    const request=++locationRequest.current;
    setLocationTask({id:target.id,failed:false});
    try{
      const result=await importWiki(await loadParser(),target.wikiTitle,target.locationTitles??[],!coverageOnly(target));
      const maps=await markMovedLocations(result.maps,tilePixels),moved=maps.filter((m:Location)=>m.moved).length;
      if(request!==locationRequest.current)return;
      const next={...target,maps,links:result.links,warnings:result.warnings,locationsLoaded:true};
      setImports(v=>[...v.filter(b=>b.id!==target.id),next]);setNotice(`Found ${plural(maps.length-moved,'location')} for ${target.name}.${movedNote(moved)}`);
      setLocationTask(task=>task?.id===target.id?undefined:task);
    }catch{if(request===locationRequest.current)setLocationTask(task=>task?.id===target.id?{id:target.id,failed:true}:task);}
  }
  function addImport(next:Boss){
    const moved=next.maps.filter(m=>m.moved).length;
    setImports(v=>[...v.filter(b=>b.id!==next.id),next]);
    setModal(false);select(next);
    if(!filtered.some(b=>b.id===next.id)){setSearch(next.name);setFilter(notPlannedIds.has(next.id)?'notPlanned':'all');setCategory('all');libraryScroll.current=0;}
    setNotice(`Imported ${plural(next.maps.length-moved,'map location')}.${movedNote(moved)} ${coverageOnly(next)?'Choose the regions to include.':'Start with the details, then the area and its entrance.'}`);
  }
  async function exportData(kind:string,ids?:string[]){try{
    const selected=ids?changes.filter(c=>ids.includes(c.id)):changes;
    // The same ID handling as the PR worker, so a patch matches the PR it stands in for.
    const options=(await loadExportOptions()).exportOptions(areaSource(snapshot));
    const problem=exportProblem(snapshot,selected,options);if(problem)throw new Error(problem);
    const proposal=draftProposal(snapshot,selected);
    if(kind==='json'){saveFile('escape-crystal-proposal.json',JSON.stringify(proposal,null,2),'application/json');setNotice(`Downloaded a proposal with ${plural(proposal.changes.length,'area')}.`);}
    if(kind==='patch'){const {files}=applyProposal(areaSource(snapshot),proposal,options);saveFile('escape-crystal.patch',proposalPatch({[AREAS_PATH]:areaSource(snapshot)},files),'text/x-diff');setNotice('Downloaded the patch.');}
    if(kind==='copy')navigator.clipboard.writeText(JSON.stringify(proposal)).then(()=>setNotice('Copied the proposal. Paste it into the plugin’s contribution workflow.')).catch(()=>setNotice('The clipboard isn’t available. Download the proposal instead.'));
  }catch(e){setNotice((e as Error).message);}}

  if(!ready)return <Launch issue={issue} retry={()=>{setIssue(undefined);setAttempt(n=>n+1)}}
    backup={()=>saveFile('escape-crystal-recovery.json',issue?.raw??'','application/json')}
    temporary={()=>{setIssue(undefined);setTemporary(true);setStorageError(true)}}/>;
  const locations=view==='editor'&&locationTask?.id===active?locationTask:undefined;
  const existingEditor=!!draft?.baseRaw&&draft.editFlow!=='fresh';
  return <div className={`app-shell ${view==='editor'?'authoring-view':'library-view'}`} onClickCapture={event=>{
    const target=(event.target as HTMLElement).closest<HTMLElement>('button,a,summary');
    if(!blocked&&target){
      opener.current=target.closest('.tool-menu')?.querySelector('button')??target;
    }
    if(editGuard.current&&target?.closest('.masthead')&&!target.matches('[data-guide],[data-workspace]')){event.preventDefault();event.stopPropagation();editGuard.current(()=>{editGuard.current=null;target.click();});}
  }}>
    <a inert={blocked} className="skip-link" href="#main-content">Skip to content</a>
    <header className="masthead" inert={blocked}>
      <a className="wordmark" href="#" onClick={e=>{e.preventDefault();navigateLibrary();}}><Crystal/><span>Escape Crystal</span></a>
      <nav aria-label="Workspace">
        <button aria-pressed={view==='discover'&&filter!=='drafts'} onClick={()=>navigateLibrary()}><Icon name="compass"/>Library</button>
        <button aria-pressed={view==='discover'&&filter==='drafts'} onClick={()=>navigateLibrary('drafts')}><Icon name="file"/>My drafts</button>
        <button className="phone-add" onClick={openImport} aria-label="Add encounter"><Icon name="plus"/>Add</button>
        <button data-guide onClick={()=>setHelp(true)}><Icon name="book"/>Guide</button>
        <button className="phone-tools" data-workspace aria-label="Workspace tools" data-attention={attention||storageError} onClick={()=>setToolsOpen(true)}><Icon name="sync"/>Tools</button>
      </nav>
      <div className="mast-tools">
        <span className="save-note" data-error={storageError}>{storageError?'Saving paused':'Saved locally'}</span>
        <button className="workspace-trigger" data-workspace data-attention={attention||storageError} aria-label="Workspace tools" title="Workspace tools" aria-haspopup="dialog" onClick={()=>setToolsOpen(true)}>
          <Icon name="sync"/><span>Workspace</span>
        </button>
        <button className="review-button" disabled={!changes.length} onClick={()=>{setQueueSelection(undefined);setReview(true);}}>Review changes <span>{changes.length}</span></button>
      </div>
    </header>
    {notice&&!blocked&&<div className="notice" role="status">{notice.message}<button aria-label="Dismiss message" onClick={()=>setNotice('')}>×</button></div>}
    {busy&&!toolsOpen&&<div className="busy" role="status">{busy}…</div>}
    <div className="advisories" inert={blocked}>
      {storageError&&<Advisory warning title={temporary?'Temporary session':'Changes aren’t saving'} detail={temporary?'Local saving is off. Download your work before leaving.':'Allow site storage or free up space, then retry before closing this tab.'}>
        {!temporary&&<button onClick={()=>saveWorkspace(true)}>Retry saving</button>}
        <button onClick={downloadWorkspace}>Download workspace</button>
      </Advisory>}
      {areaError&&<Advisory warning title="Plugin areas couldn’t load." detail="Coverage may be incomplete. Sync the plugin before reviewing changes.">
        <button onClick={()=>setToolsOpen(true)}>Open workspace tools</button>
      </Advisory>}
      {cached&&<Advisory title={checking?'Checking for updates…':'Using the saved library'} detail={checking?'You can keep editing.':'The published copy couldn’t load. Some encounters may be out of date.'}>
        <button disabled={checking||!!busy} onClick={reconnect}>Retry connection</button>
      </Advisory>}
      {locations&&!locations.failed&&step!=='coverage'&&step!=='entrance'&&<Advisory title="Finding wiki locations…" detail="You can keep editing while the map loads."/>}
      {locations?.failed&&<Advisory warning title="Wiki locations didn’t load." detail="Your selections are unchanged. Use Jump on the map to enter a region ID or coordinates.">
        <button onClick={()=>loadLocations()}>Retry locations</button><button onClick={()=>setLocationTask(undefined)}>Dismiss</button>
      </Advisory>}
    </div>
    <main inert={blocked} id="main-content" tabIndex={-1} className={`workspace ${view==='discover'?'discovery-workspace':'editor-workspace'}`}>
      {view==='discover'&&filter==='drafts'?<Drafts storageError={storageError} drafts={drafts} bosses={bosses} activity={activity} snapshot={snapshot}
        open={select} browse={()=>navigateLibrary()} importWiki={openImport} previous={past.at(-1)?.drafts} remove={deleteDraft} undo={undo}
        review={id=>{setQueueSelection([id]);setReview(true)}} search={search} setSearch={setSearch}
        status={draftStatus} setStatus={setDraftStatus} sort={draftSort} setSort={setDraftSort}/>
      :view==='discover'?<Discovery storageError={storageError} hiddenMatches={hiddenMatches} workspace={()=>setToolsOpen(true)} bosses={filtered} onSelect={select} drafts={drafts} search={search} setSearch={setSearch} filter={filter} setFilter={setFilter} category={category} setCategory={setCategory} categories={categories} onImport={openImport} notPlanned={notPlannedIds} notPlannedCount={notPlannedCount} onToggleNotPlanned={toggleNotPlanned} onLink={setLinkTarget} onUnlink={id=>{linkArea(id,null);setNotice('Unlinked. It needs coverage again.');}} pageSize={pageSize} setPageSize={setPageSize} limit={libraryLimit} setLimit={setLibraryLimit} sort={librarySort} setSort={setLibrarySort} layout={libraryLayout} setLayout={setLibraryLayout} total={bosses.length} unsupported={unsupportedCount} supportedCount={bosses.length-unsupportedCount} otherMatches={otherMatches}/>
      :boss&&draft&&existingEditor?<EncounterEditor initialStep={step} onStep={setStep} key={`${boss.id}:${editorRevision}`} boss={boss} draft={draft} snapshot={snapshot} areas={areas} saved={!!drafts[boss.id]} storageError={storageError} busy={locations&&!locations.failed?'locations':''} onApply={applyEdit} update={update} context={evidenceContexts[boss.id]??{}} onWorkspace={()=>setToolsOpen(true)} backLabel={filter==='drafts'?'My drafts':'Library'} onBack={backToLibrary} onDiscard={()=>deleteDraft(boss.id)} canUndo={!!past.length} canRedo={!!future.length} onUndo={undo} onRedo={redo} onLoad={()=>loadLocations()} onError={setNotice} onCreatePR={prEnabled?openPR:undefined} onExport={exportData} registerGuard={registerEditGuard} onStartFresh={startFresh}/>
      :boss&&draft?<AreaEditor key={`${boss.id}:${editorRevision}`} boss={boss} draft={draft} snapshot={snapshot} areas={areas} saved={!!drafts[boss.id]} storageError={storageError} busy={locations&&!locations.failed?'locations':''} step={step==='overview'?'coverage':step} setStep={setStep} update={update} onLoad={()=>loadLocations()} onError={setNotice} onWorkspace={()=>setToolsOpen(true)} backLabel={filter==='drafts'?'My drafts':'Library'} onBack={backToLibrary} onDiscard={()=>deleteDraft(boss.id)} canUndo={!!past.length} canRedo={!!future.length} onUndo={undo} onRedo={redo} onCreatePR={prEnabled?openPR:undefined} context={evidenceContexts[boss.id]} onContext={saveContext} onImage={id=>setEvidenceContexts(previous=>({...previous,[boss.id]:{...previous[boss.id],entranceImage:id}}))} onExport={exportData} bosses={bosses} onSelect={select}/>
      :<Feedback title="Encounter unavailable" detail="This entry is no longer in your library. Choose another encounter to continue."><button onClick={()=>navigateLibrary()}>Back to library</button></Feedback>}
    </main>
    {toolsOpen&&<WorkspaceTools download={downloadWorkspace} snapshot={snapshot} areas={areas} drafts={changes} areaError={areaError} ready={ready} storageError={storageError}
      busy={busy} {...updates} editor={view==='editor'} reviewCount={changes.length}
      guide={()=>{setToolsOpen(false);setHelp(true)}} review={()=>leaveTools(()=>{setQueueSelection(undefined);setReview(true)})} close={()=>setToolsOpen(false)} add={()=>leaveTools(openImport)}
      browse={()=>leaveTools(()=>navigateLibrary())} resume={()=>leaveTools(()=>navigateLibrary('drafts'))}
      perform={action=>{
        if(action==='check'||!editGuard.current)void updates.perform(action);
        else leaveTools(()=>{setToolsOpen(true);void updates.perform(action)});
      }}/>}
    {help&&<Guide storageError={storageError} close={()=>setHelp(false)} step={view==='editor'?step:undefined}
      encounter={view==='editor'?draft?.name||boss?.name:undefined}
      coverageOnly={view==='editor'&&!!draft&&coverageOnly(draft)}
      path={view==='editor'?(existingEditor?'existing':coverageOnly(draft)?'places':'encounters')
        :filter==='supported'?'existing':category==='places'||['Areas','Dungeons','Minigames'].includes(category)?'places':'encounters'}
      browse={path=>{
        setHelp(false);navigateLibrary();setSearch('');setFilter(path==='existing'?'supported':'new');
        setCategory(path==='existing'?'all':path);setLibraryLimit(firstLimit(pageSize));libraryScroll.current=0;returnFocus.current=null;
      }}
      importWiki={path=>{setHelp(false);setImportType(path==='places'?'DUNGEON':'BOSS');setModal(true)}} drafts={()=>{setHelp(false);navigateLibrary('drafts')}}/>}
    {modal&&<WikiImport initial={view==='discover'&&filter!=='drafts'?search:''} initialKind={importType}
      bosses={bosses} drafts={drafts} hidden={notPlannedIds} close={()=>setModal(false)} open={b=>{setModal(false);select(b)}} add={addImport}
      resolve={next=>createLibraryResolver(candidates,[...imports.filter(b=>b.id!==next.id),next],areas)(drafts).find((b:Boss)=>b.id===next.id)}/> }
    {linkTarget&&<LinkAreaDialog row={linkTarget} areas={areas} suggestions={linkSuggestions(linkTarget,bosses,areas)} onClose={()=>setLinkTarget(null)} onLink={id=>{linkArea(linkTarget.id,id);setNotice(`Linked ${linkTarget.name} to ${areas.find(a=>a.id===id)?.name}. It now shows as supported.`);setLinkTarget(null);}}/>}
    {review&&<ReviewQueue notice={notice?.message} initialSelection={queueSelection} onDelete={deleteDraft} onDeleteMany={deleteDrafts} onUndoDelete={undo} drafts={changes} snapshot={snapshot} onClose={()=>setReview(false)} onEdit={id=>{const target=bosses.find(b=>b.id===id);if(target){select(target);setEditorRevision(value=>value+1);setStep('review');setReview(false);}}} onExport={exportData} onCreatePR={prEnabled?openPR:undefined}/>}
    {prIds&&ready&&<PRComposer onBack={queueSelection?()=>{setPRIds(null);setReview(true);}:undefined} drafts={changes.filter(d=>prIds.includes(d.id))} bosses={bosses} contexts={evidenceContexts} onClose={()=>setPRIds(null)}/>}
  </div>;
}
