import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {LINKS_STORAGE,readLinks,applyLinks,linkSuggestions} from './core/area-links.mjs';
import LinkAreaDialog from './LinkAreaDialog';
import {inTab,readNotPlanned,readPageSize,firstLimit,NOT_PLANNED_STORAGE,PAGE_SIZE_STORAGE} from './core/library-view.mjs';
import AreaEditor,{type GuidedStep} from './AreaEditor';
import EncounterEditor,{type EditNavigationGuard} from './EncounterEditor';
import ReviewQueue from './ReviewQueue';
import PRComposer from './PRComposer';
import Discovery from './Discovery';
import {Crystal,Icon,type IconName} from './Icons';
import {PR_API,prJSON,finishRedirect} from './pr-client';
import {loadParser} from './parser';
import {EMPTY_SNAPSHOT,mergeSnapshots,pluginFetchedAt,wikiFetchedAt,snapshotAreas,areaSource} from './core/snapshot.mjs';
import {snapshotMapVersion,fetchWikiMapVersion,newestMapVersion} from './core/wiki-map-version.mjs';
import {noteWikiMapVersion} from './core/coordinates.mjs';
import {fetchDungeonCatalog,retainDungeonLocations} from './core/dungeons.mjs';
import {fetchLocationCatalog,distinctLocations} from './core/locations.mjs';
import {fetchBossCatalog} from './core/catalog.mjs';
import {createLibraryResolver,encounterExclusion,isSupported,inDefaultView,matchesQuery} from './core/library.mjs';
import {suggestedArenaRegions} from './core/encounter.mjs';
import {discardEncounter,discardEncounters} from './core/draft-workspace.mjs';
import {draftFromArea,newDraft,freshDraft,mergeDraft,unchanged,draftProposal,exportProblem} from './core/drafts.mjs';
import {migrateWorkspace} from './core/migrations/drafts-v1.mjs';
import {migrateAreaIds} from './core/migrations/area-ids.mjs';
import {guidedSteps} from './core/questions.mjs';
import {importWiki,extractWiki,wikiTitle} from './core/wiki.mjs';
import {markMovedLocations} from './core/layout-check.mjs';
import {tilePixels} from './tile-pixels';
import {latestCommit,fetchPluginSources} from './core/plugin/fetch.mjs';
import {applyProposal,SCHEMA_HASH} from './core/plugin/proposal.mjs';
import {loadExportOptions} from './useExportOptions';
import {proposalPatch} from './core/patch.mjs';
import {AREAS_PATH,PROPOSAL_VERSION,pluginBlobUrl} from './core/plugin/layout.mjs';
import {AREA_TYPES,areaId,areaType,coverageOnly,typeOf} from './core/plugin/types.mjs';
import type {Area,AreaType,Boss,Draft,Snapshot,EvidenceContexts,Location} from './types';

const STORAGE='escape-crystal-editor:v2',LEGACY_STORAGE='escape-crystal-editor:v1';
const COLLECTIONS:[string,IconName][]=[['Slayer bosses','feather'],['World bosses','map'],['Wilderness bosses','swords'],['Instanced bosses','layers'],['Quest bosses','book'],['Event bosses','spark'],['Raids','swords'],['Dungeons','layers'],['Minigames','grid'],['Areas','compass']];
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
  const [active,setActive]=useState('BOSS_SHELLBANE_GRYPHON'),[search,setSearch]=useState(''),[filter,setFilter]=useState('new');
  const [view,setView]=useState('discover'),[help,setHelp]=useState(false);
  const [step,setStep]=useState<GuidedStep>('details'),[category,setCategory]=useState('all');
  const [notice,setNoticeState]=useState<{message:string}|null>(null);
  const setNotice=useCallback((message:string)=>setNoticeState(message?{message}:null),[]);
  useEffect(()=>{if(!notice)return;const timer=window.setTimeout(()=>setNoticeState(null),notice.message.length>140?12000:6000);return()=>window.clearTimeout(timer);},[notice]);
  const [busy,setBusy]=useState(''),[modal,setModal]=useState(false),[review,setReview]=useState(false);
  const [prIds,setPRIds]=useState<string[]|null>(null),[prEnabled,setPREnabled]=useState(false);
  const [evidenceContexts,setEvidenceContexts]=useState<EvidenceContexts>(()=>{try{return JSON.parse(localStorage.getItem('escape-crystal-evidence:v1')||'{}');}catch{return {};}});
  useEffect(()=>{try{localStorage.setItem('escape-crystal-evidence:v1',JSON.stringify(evidenceContexts));}catch{/* Contexts only help screenshots. */}},[evidenceContexts]);
  // The library keeps its place while an area is open: how many cards show, their order and layout, and the scroll position.
  const [notPlanned,setNotPlanned]=useState<string[]>(()=>readNotPlanned(localStorage));
  useEffect(()=>{try{localStorage.setItem(NOT_PLANNED_STORAGE,JSON.stringify(notPlanned));}catch{/* Only hides cards. */}},[notPlanned]);
  const [pageSize,setPageSizeState]=useState(()=>readPageSize(localStorage)),[libraryLimit,setLibraryLimit]=useState(()=>firstLimit(readPageSize(localStorage)));
  useEffect(()=>{try{localStorage.setItem(PAGE_SIZE_STORAGE,String(pageSize));}catch{/* Falls back to the default. */}},[pageSize]);
  const [librarySort,setLibrarySort]=useState('name'),[libraryLayout,setLibraryLayout]=useState<'grid'|'list'>('grid');
  const libraryScroll=useRef<number|null>(null);
  // A larger page size shows more at once; a smaller one keeps the cards already shown.
  function setPageSize(size:number){setPageSizeState(size);setLibraryLimit(limit=>Number.isFinite(limit)?Math.max(limit,firstLimit(size)):firstLimit(size));}
  const [links,setLinks]=useState<Record<string,string>>(()=>readLinks(localStorage)),[linkTarget,setLinkTarget]=useState<Boss|null>(null);
  useEffect(()=>{try{localStorage.setItem(LINKS_STORAGE,JSON.stringify(links));}catch{/* Only changes how rows read. */}},[links]);
  function linkArea(rowId:string,areaId:string|null){setLinks(current=>{const next={...current};if(areaId)next[rowId]=areaId;else delete next[rowId];return next;});}
  function toggleNotPlanned(id:string){setNotPlanned(ids=>ids.includes(id)?ids.filter(other=>other!==id):[...ids,id]);}
  useEffect(()=>{
    if(!PR_API)return;
    prJSON('/config').then(c=>{const current=c.enabled&&c.proposalVersion===PROPOSAL_VERSION&&c.schemaHash===SCHEMA_HASH;setPREnabled(current);if(c.enabled&&!current)setNotice('The pull request service runs a different helper version, so pull requests are off for now. Downloads still work.');}).catch(()=>{});
    finishRedirect().then(login=>{if(login){const ids=JSON.parse(sessionStorage.getItem('escape-crystal-pr-selection')||'[]');if(ids.length)setPRIds(ids);}}).catch(e=>setNotice(e.message));
  },[]);
  function openPR(ids:string[]){sessionStorage.setItem('escape-crystal-pr-selection',JSON.stringify(ids));setReview(false);setPRIds(ids);}
  const [importKind,setImportKind]=useState<AreaType>('BOSS');
  const [input,setInput]=useState(''),[paste,setPaste]=useState('');
  const [ready,setReady]=useState(false),[past,setPast]=useState<Workspace[]>([]),[future,setFuture]=useState<Workspace[]>([]);
  const [editorRevision,setEditorRevision]=useState(0);
  useEffect(()=>{
    if(!modal&&!review&&!help&&!prIds)return;
    const previous=document.activeElement as HTMLElement|null,overflow=document.body.style.overflow;document.body.style.overflow='hidden';
    const dialog=document.querySelector<HTMLElement>('[role="dialog"]');
    const focusable=()=>Array.from(dialog?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input,select,textarea,summary')??[]).filter(e=>e.getClientRects().length>0);
    focusable()[0]?.focus();
    const listener=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){setModal(false);setReview(false);setHelp(false);setPRIds(null);}
      if(event.key==='Tab'){const elements=focusable(),first=elements[0],last=elements.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}
    };
    document.addEventListener('keydown',listener);return()=>{document.removeEventListener('keydown',listener);document.body.style.overflow=overflow;previous?.focus();};
  },[modal,review,help,!!prIds]);
  useEffect(()=>{(async()=>{
    try{
      const r=await fetch(`${import.meta.env.BASE_URL}data/snapshot.json`);if(!r.ok)throw new Error('The published plugin and wiki data are unavailable.');
      const initial=migrateAreaIds({snapshot:await r.json()}).snapshot;
      const raw=localStorage.getItem(STORAGE);
      if(raw){
        const saved=migrateAreaIds(JSON.parse(raw));if(saved.version!==2)throw new Error('Saved drafts use a format this helper doesn’t know.');
        setSnapshot(mergeSnapshots(initial,saved.snapshot));setDrafts(saved.drafts??{});setImports(saved.imports??[]);return;
      }
      setSnapshot(initial);
      const legacy=localStorage.getItem(LEGACY_STORAGE);
      if(legacy){
        // Drafts from the previous helper move once; the old copy stays in storage untouched.
        const saved=JSON.parse(legacy),merged=mergeSnapshots(initial,saved.snapshot);
        const {drafts:migrated,notes}=migrateWorkspace(saved,snapshotAreas(merged)),moved=migrateAreaIds({drafts:migrated}).drafts;
        setSnapshot(merged);setDrafts(moved);setImports(migrateAreaIds({imports:(saved.imports??[]).map(legacyImport)}).imports);
        const count=Object.keys(moved).length;
        if(count||notes.length)setNotice(`Moved ${plural(count,'draft')} from the previous helper. Check each one before exporting.${notes.length?` ${notes.join(' ')}`:''}`);
      }
    }catch(e){setNotice(`Couldn’t load saved data: ${(e as Error).message}`);}finally{setReady(true);}
  })();},[]);
  useEffect(()=>{if(!ready)return;try{localStorage.setItem(STORAGE,JSON.stringify({version:2,drafts,imports,snapshot}));}catch{setNotice('Browser storage is full or unavailable. Download your proposal before leaving.');}},[drafts,imports,snapshot,ready]);

  // Before any map renders: tile URLs use the newest wiki map version known.
  useMemo(()=>noteWikiMapVersion(snapshotMapVersion(snapshot)),[snapshot]);
  const [areas,areaError]=useMemo<[Area[],string]>(()=>{try{return [snapshotAreas(snapshot),''];}catch(e){return [[],(e as Error).message];}},[snapshot.sources]);
  useEffect(()=>{if(areaError)setNotice(`The plugin’s area table couldn’t be read: ${areaError}. Sync the plugin, or reload once the helper is updated.`);},[areaError]);
  const resolveLibrary=useMemo(()=>{const listed=[...snapshot.candidates,...(snapshot.dungeons??[])];return createLibraryResolver([...listed,...distinctLocations(snapshot.locations,listed,areas)],imports,areas);},[snapshot.candidates,snapshot.dungeons,snapshot.locations,areas,imports]);
  const bosses=useMemo(()=>applyLinks(resolveLibrary(drafts) as Boss[],links,areas),[resolveLibrary,drafts,links,areas]);
  const boss=bosses.find(b=>b.id===active)??bosses[0];
  const draft=useMemo(()=>boss?drafts[boss.id]??draftOf(boss):null,[boss,drafts]);
  const supported=(b:Boss)=>isSupported(b);
  const unsupportedCount=bosses.filter(b=>!supported(b)).length;
  const categories=[...new Set(bosses.flatMap(b=>b.categories??[]))].sort();
  // A search or a collection reaches every row; otherwise the default view applies.
  const query=search.trim();
  const notPlannedIds=useMemo(()=>new Set(notPlanned),[notPlanned]);
  const filtered=bosses.filter(b=>(filter==='drafts'||filter==='notPlanned'||category!=='all'||!!query||inDefaultView(b))&&matchesQuery(b,query)&&(category==='all'||b.categories?.includes(category))&&inTab({filter,supported:supported(b),draft:!!drafts[b.id],hasMaps:!!b.maps.length,hasEntry:!!b.entry,notPlanned:notPlannedIds.has(b.id)}));
  const notPlannedCount=bosses.filter(b=>notPlannedIds.has(b.id)&&!supported(b)).length;
  // Not-planned encounters stay out of the "other tabs" count: All encounters doesn't show them.
  const otherMatches=query&&!filtered.length?bosses.filter(b=>matchesQuery(b,query)&&!(notPlannedIds.has(b.id)&&!supported(b))).length:0;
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
  function select(b:Boss){if(view==='discover')libraryScroll.current=window.scrollY;setView('editor');setActive(b.id);setStep(guidedSteps(b)[0] as GuidedStep);window.scrollTo({top:0});if(!b.entry&&!b.maps.length&&!b.locationsLoaded&&!busy)void loadLocations(b);}
  function openImport(){setImportKind(AREA_TYPES.find(t=>t.collection===category)?.type as AreaType??'BOSS');setInput('');setPaste('');setModal(true);}
  /** Back to the library where it was left, rather than its top. */
  function backToLibrary(){setView('discover');if(libraryScroll.current===null)window.scrollTo({top:0});}
  useLayoutEffect(()=>{if(view==='discover'&&libraryScroll.current!==null){window.scrollTo({top:libraryScroll.current});libraryScroll.current=null;}},[view]);
  function navigateLibrary(nextFilter='new'){libraryScroll.current=null;setView('discover');setFilter(nextFilter);setSearch('');setCategory('all');window.scrollTo({top:0});}
  async function run(label:string,fn:()=>Promise<void>){setBusy(label);setNotice('');try{await fn();}catch(e){setNotice((e as Error).message);}finally{setBusy('');}}
  async function sync(){await run('Syncing the plugin',async()=>{
    const get=async(url:string)=>{const r=await fetch(url,{signal:AbortSignal.timeout(20000)});if(r.status===404)return null;if(!r.ok)throw new Error(`GitHub returned ${r.status}. Your saved plugin copy and drafts are unchanged.`);return r;};
    const sha=await latestCommit(async(url:string)=>(await get(url))?.json());
    const plugin=await fetchPluginSources(async(url:string)=>(await get(url))?.text()??null,sha);
    const stale=Object.values(drafts).filter(d=>d.baseRaw&&!plugin.areas.some((a:Area)=>a.raw===d.baseRaw!.replaceAll('\r\n','\n'))).length;
    setSnapshot(s=>({...s,sources:plugin.sources,baseCommit:sha,pluginFetchedAt:new Date().toISOString(),warnings:plugin.problems}));
    setNotice(`Synced ${plural(plugin.areas.length,'area')} at ${sha.slice(0,7)}.${stale?` ${plural(stale,'draft')} started from an older entry; exports apply them on top of the new one and flag any clash.`:''}${plugin.problems.length?` ${plugin.problems.join(' ')}`:''}`);
  });}
  async function discover(){await run('Loading the wiki catalog',async()=>{
    // A failed location list keeps the previous one rather than losing the boss and dungeon refresh.
    const Parser=await loadParser(),[catalog,dungeonCatalog,locationCatalog,mapVersion]=await Promise.all([fetchBossCatalog(Parser),fetchDungeonCatalog(Parser),fetchLocationCatalog().catch(()=>null),fetchWikiMapVersion(async(url:string)=>(await fetch(url,{signal:AbortSignal.timeout(20000)})).json()).catch(()=>null)]),fetchedAt=new Date().toISOString();
    setSnapshot(s=>({...s,wikiFetchedAt:fetchedAt,wikiMapVersion:newestMapVersion(s.wikiMapVersion,mapVersion),dungeons:retainDungeonLocations(dungeonCatalog.dungeons,s.dungeons),locations:locationCatalog?retainDungeonLocations(locationCatalog.locations,s.locations):s.locations,candidates:catalog.bosses.map((b:Boss)=>{const previous=s.candidates.find(p=>p.wikiTitle===b.wikiTitle);return {...b,maps:previous?.maps??[],links:previous?.links??[],locationsLoaded:previous?.locationsLoaded??false};}),catalog:{source:catalog.source,revision:catalog.revision,count:catalog.bosses.length,fetchedAt}}));
    setNotice(`Loaded ${plural(catalog.bosses.length,'boss')}, ${plural(dungeonCatalog.dungeons.length,'dungeon')} and ${locationCatalog?plural(locationCatalog.locations.length,'area'):'no areas (Category:Locations didn’t load; kept the saved list)'} from the wiki.`);
  });}
  async function loadLocations(target:Boss|undefined=boss){if(!target)return;await run(`Loading ${target.name} locations`,async()=>{
    const result=await importWiki(await loadParser(),target.wikiTitle,target.locationTitles??[],!coverageOnly(target));
    const maps=await markMovedLocations(result.maps,tilePixels),moved=maps.filter((m:Location)=>m.moved).length;
    const next={...target,maps,links:result.links,warnings:result.warnings,locationsLoaded:true};
    setImports(v=>[...v.filter(b=>b.id!==target.id),next]);setNotice(`Found ${plural(maps.length-moved,'location')} for ${target.name}.${movedNote(moved)}`);
  });}
  async function doImport(){await run('Reading the wiki',async()=>{
    const title=wikiTitle(input),excluded=encounterExclusion({name:title});if(excluded)throw new Error(`${title} doesn’t need its own area: ${excluded}`);
    const Parser=await loadParser();
    const result=paste.trim()?extractWiki(Parser,{title,text:paste,revision:null}):await importWiki(Parser,title,[],!coverageOnly({type:importKind}));
    const resolved=encounterExclusion({name:result.title});if(resolved)throw new Error(`${result.title} doesn’t need its own area: ${resolved}`);
    const existing=bosses.find(b=>b.type===importKind&&(b.wikiTitle.toLowerCase()===result.title.toLowerCase()||b.name.toLowerCase()===result.title.toLowerCase()));
    const collection=areaType(importKind)?.collection;
    const maps=await markMovedLocations(result.maps,tilePixels),moved=maps.filter((m:Location)=>m.moved).length;
    const next:Boss={id:existing?.id??areaId(result.title,importKind),type:importKind,entry:null,categories:existing?.categories??(importKind==='BOSS'?[]:[collection!]),name:result.title,wikiTitle:result.title,regions:[],...result,maps};
    setImports(v=>[...v.filter(b=>b.id!==next.id),next]);setActive(next.id);setStep(guidedSteps(next)[0] as GuidedStep);setView('editor');setModal(false);
    setNotice(`Imported ${plural(next.maps.length-moved,'map location')}.${movedNote(moved)} ${coverageOnly(next)?'Choose the regions to include.':'Start with the details, then the area and its entrance.'}`);
  });}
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

  const blocked=modal||review||help||!!prIds||!!linkTarget;
  const existingEditor=!!draft?.baseRaw&&draft.editFlow!=='fresh';
  return <div className={`app-shell ${view==='editor'?'authoring-view':''}`} onClickCapture={event=>{
    const target=(event.target as HTMLElement).closest<HTMLElement>('button,a,summary');
    if(editGuard.current&&target?.closest('.topbar,.sidebar')){event.preventDefault();event.stopPropagation();editGuard.current(()=>{editGuard.current=null;target.click();});}
  }}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header className="topbar" inert={blocked}><a className="brand" href="#" onClick={e=>{e.preventDefault();navigateLibrary();}}><Crystal/><span>Escape Crystal<small>COMMUNITY CONTENT EDITOR</small></span></a><div className="breadcrumb"><Icon name="compass" size={16}/><span>Workspace</span><span className="breadcrumb-slash">/</span><strong>{view==='discover'?(filter==='drafts'?'My drafts':'Discover'):boss?.name??'Area'}</strong></div><div className="top-actions"><span className="local-save"><span className="dot mint-dot"/> Saved in this browser</span><button className="primary" disabled={changes.length===0} onClick={()=>setReview(true)}><Icon name="check" size={16}/> Review changes <span className="count">{changes.length}</span></button></div></header>
    <aside className="sidebar" inert={blocked}><div className="sidebar-section-label">WORKSPACE</div><nav className="main-nav" aria-label="Workspace"><button className={view==='discover'&&filter!=='drafts'?'chosen':''} onClick={()=>navigateLibrary()}><Icon name="compass"/> Discover <Icon name="arrow" size={14}/></button><button className={view==='discover'&&filter==='drafts'?'chosen':''} onClick={()=>navigateLibrary('drafts')}><Icon name="file"/> My drafts <span className="nav-count">{changes.length}</span></button><button aria-label="Add an area from the wiki" onClick={openImport}><Icon name="plus"/><span className="wide-label">Add from the wiki</span><span className="narrow-label">Add</span></button></nav>
      <details className="mobile-tools"><summary>Workspace tools</summary><div><button disabled={!!busy} onClick={sync}><Icon name="sync" size={15}/> Sync plugin</button><button disabled={!!busy} onClick={discover}><Icon name="book" size={15}/> Refresh wiki catalog</button><button onClick={()=>setHelp(true)}><Icon name="compass" size={15}/> How to contribute</button></div></details>
      <div className="sidebar-section-label">COLLECTIONS</div><nav className="collection-nav" aria-label="Collections">{COLLECTIONS.map(([label,icon])=><button key={label} className={view==='discover'&&category===label?'chosen':''} onClick={()=>{navigateLibrary(filter);setCategory(label);}}><Icon name={icon}/>{label.replace(' bosses','')}<span className="nav-count">{bosses.filter(b=>b.categories?.includes(label)).length}</span></button>)}</nav>
      <div className="sidebar-bottom"><div className="help-card"><Icon name="spark" size={23}/><h3>A way home starts with you.</h3><p>Your field notes can help protect the next adventurer.</p><button onClick={()=>setHelp(true)}>How to contribute <Icon name="arrow" size={14}/></button></div><div className="source-status"><span className={snapshot.baseCommit?'dot mint-dot':'dot gold'}/><strong>{snapshot.baseCommit?`Plugin · ${plural(areas.length,'area')}`:'No plugin copy yet'}</strong><small>Plugin · {pluginFetchedAt(snapshot)?new Date(pluginFetchedAt(snapshot)!).toLocaleDateString():'Not synced'}</small><small>Wiki · {wikiFetchedAt(snapshot)?new Date(wikiFetchedAt(snapshot)!).toLocaleDateString():'Not refreshed'}</small>{snapshot.warnings?.length>0&&<small className="source-warning" title={snapshot.warnings.join('\n')}>{plural(snapshot.warnings.length,'plugin note')}</small>}</div><button className="sync-button" disabled={!!busy} onClick={sync}><Icon name="sync" size={15}/> Sync plugin <span>{snapshot.baseCommit?.slice(0,7)}</span></button><button className="sync-button" disabled={!!busy} onClick={discover}><Icon name="book" size={15}/> Refresh wiki catalog</button><a className="sidebar-source" href={pluginBlobUrl()} target="_blank" rel="noreferrer">View the plugin’s area table <Icon name="external" size={12}/></a></div></aside>
    {notice&&<div className="notice" role="status">{notice.message}<button aria-label="Dismiss message" onClick={()=>setNotice('')}>×</button></div>}
    {busy&&<div className="busy" role="status">{busy}…</div>}
    <main inert={blocked} id="main-content" tabIndex={-1} className={`workspace ${view==='discover'?'discovery-workspace':'editor-workspace'}`}>
      {view==='discover'?<Discovery bosses={filtered} onSelect={select} drafts={drafts} search={search} setSearch={setSearch} filter={filter} setFilter={setFilter} category={category} setCategory={setCategory} categories={categories} onImport={openImport} notPlanned={notPlannedIds} notPlannedCount={notPlannedCount} onToggleNotPlanned={toggleNotPlanned} onLink={setLinkTarget} onUnlink={id=>{linkArea(id,null);setNotice('Unlinked. It needs coverage again.');}} pageSize={pageSize} setPageSize={setPageSize} limit={libraryLimit} setLimit={setLibraryLimit} sort={librarySort} setSort={setLibrarySort} layout={libraryLayout} setLayout={setLibraryLayout} total={bosses.length} unsupported={unsupportedCount} supportedCount={bosses.length-unsupportedCount} ready={ready} otherMatches={otherMatches}/>
      :boss&&draft&&existingEditor?<EncounterEditor key={`${boss.id}:${editorRevision}`} boss={boss} draft={draft} snapshot={snapshot} areas={areas} saved={!!drafts[boss.id]} busy={busy} onApply={applyEdit} update={update} context={evidenceContexts[boss.id]??{}} onBack={backToLibrary} onDiscard={()=>deleteDraft(boss.id)} canUndo={!!past.length} canRedo={!!future.length} onUndo={undo} onRedo={redo} onLoad={()=>loadLocations()} onError={setNotice} onCreatePR={prEnabled?openPR:undefined} onExport={exportData} registerGuard={registerEditGuard} onStartFresh={startFresh}/>
      :boss&&draft?<AreaEditor key={`${boss.id}:${editorRevision}`} boss={boss} draft={draft} snapshot={snapshot} areas={areas} saved={!!drafts[boss.id]} busy={busy} step={step} setStep={setStep} update={update} onLoad={()=>loadLocations()} onError={setNotice} onBack={backToLibrary} onDiscard={()=>deleteDraft(boss.id)} canUndo={!!past.length} canRedo={!!future.length} onUndo={undo} onRedo={redo} onCreatePR={prEnabled?openPR:undefined} context={evidenceContexts[boss.id]} onContext={saveContext} onImage={id=>setEvidenceContexts(previous=>({...previous,[boss.id]:{...previous[boss.id],entranceImage:id}}))} onExport={exportData} bosses={bosses} onSelect={select}/>
      :<p className="empty">Loading…</p>}
    </main>
    {help&&<div className="modal-backdrop"><section role="dialog" aria-modal="true" aria-labelledby="help-title" className="modal"><button className="close" onClick={()=>setHelp(false)} aria-label="Close guide">×</button><div className="eyebrow">THE CONTRIBUTOR’S FIELD GUIDE</div><h2 id="help-title">Give an area an escape plan.</h2><div className="guide-step"><Icon name="compass"/><div><h3>Find an area</h3><p>Pick a boss, raid, dungeon or minigame that needs coverage, or add a page from the OSRS Wiki.</p></div></div><div className="guide-step"><Icon name="map"/><div><h3>Mark it on the map</h3><p>Answer a few questions, choose the regions, then show how players get in. Check death rules and locations in game.</p></div></div><div className="guide-step"><Icon name="check"/><div><h3>Review and share</h3><p>Use Review changes to download a proposal or patch for the maintainer, or open a pull request.</p></div></div><p className="guide-note">Drafts stay in this browser. Download a proposal to keep a copy. Nothing is sent automatically.</p><button className="primary wide" onClick={()=>{setHelp(false);navigateLibrary();}}>Find an area <Icon name="arrow" size={16}/></button></section></div>}
    {modal&&<div className="modal-backdrop"><section role="dialog" aria-modal="true" aria-labelledby="import-title" className="modal"><button className="close" onClick={()=>setModal(false)} aria-label="Close">×</button><div className="eyebrow">ADD AN AREA</div><h2 id="import-title">Start from a wiki page</h2><p>The page’s maps become location suggestions.</p><label className="field">What is it?<select value={importKind} onChange={e=>setImportKind(e.target.value as AreaType)}>{AREA_TYPES.map(t=><option key={t.type} value={t.type}>{t.label}{t.authorEntrance?'':' · regions and chunks only'}</option>)}</select></label><label className="field">Wiki title or link<input autoFocus value={input} onChange={e=>setInput(e.target.value)} placeholder="Shellbane gryphon"/></label><details><summary>Paste the page’s wikitext instead</summary><p className="muted">Use this if your browser blocks requests to the wiki.</p><textarea aria-label="Wikitext" rows={8} value={paste} onChange={e=>setPaste(e.target.value)} placeholder="{{Map|x=3179|y=8876}}"/></details><button className="primary wide" disabled={!!busy||!input.trim()} onClick={doImport}>{busy||'Add area →'}</button></section></div>}
    {linkTarget&&<LinkAreaDialog row={linkTarget} areas={areas} suggestions={linkSuggestions(linkTarget,bosses,areas)} onClose={()=>setLinkTarget(null)} onLink={id=>{linkArea(linkTarget.id,id);setNotice(`Linked ${linkTarget.name} to ${areas.find(a=>a.id===id)?.name}. It now shows as supported.`);setLinkTarget(null);}}/>}
    {review&&<ReviewQueue onDelete={deleteDraft} onDeleteMany={deleteDrafts} onUndoDelete={undo} drafts={changes} snapshot={snapshot} onClose={()=>setReview(false)} onEdit={id=>{const target=bosses.find(b=>b.id===id);if(target){select(target);setStep('review');setReview(false);}}} onExport={exportData} onCreatePR={prEnabled?openPR:undefined}/>}
    {prIds&&ready&&<PRComposer drafts={changes.filter(d=>prIds.includes(d.id))} bosses={bosses} contexts={evidenceContexts} onClose={()=>setPRIds(null)}/>}
  </div>;
}
