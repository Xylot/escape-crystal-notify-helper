import {useEffect,useMemo,useRef,useState} from 'react';
import EntranceLayoutCards from './LayoutDiagram';
import EntranceMap from './EntranceMap';
import EntranceDestinations from './EntranceDestinations';
import {useEntranceDestinations,useTransportRows} from './useTransports';
import {entrancesInto} from './core/transports.mjs';
import EntranceObjects from './EntranceObjects';
import EntranceBehaviour from './EntranceBehaviour';
import EntranceMapChoices,{type EntranceMapChoice} from './EntranceMapChoices';
import {Icon} from './Icons';
import {encounterLocations} from './core/encounter.mjs';
import {draftLayout,withLayout} from './core/drafts.mjs';
import {approachChange,suggestedEntranceChange,entranceArenaFallback} from './core/entrance-area.mjs';
import {loadRegionObjects} from './core/region-objects.mjs';
import {entranceMapSuggestions,uniqueEntranceMapChoices} from './core/entrance-map-suggestions.mjs';
import {outlineCoverage} from './core/map-outline.mjs';
import type {Boss,Draft,EntranceLayout,Location} from './types';
import './setup-flow.css';

type Edit=(change:Partial<Draft>)=>void;
type Props={boss:Boss;draft:Draft;update:Edit;onError:(message:string)=>void;onLoad:()=>void;loading?:boolean;
  context?:{arena?:Location;entrance?:Location;entranceImage?:string|null};onContext:(kind:'arena'|'entrance',location:Location)=>void;onImage:(id:string|null|undefined)=>void;onDone:()=>void;onSkip:()=>void};

export const ENTRANCE_QUESTIONS=[
  {id:'layout',label:'Layout',title:'How do players reach the area?',lead:'This decides where the crystal warns on the way in.'},
  {id:'instance',label:'Instance',title:'Is the fight in a private instance?',lead:'Instanced fights only warn inside the instance, not in the same regions outside it.'},
  {id:'where',label:'Approach map',title:'Where is the way in?',lead:'Pick a suggestion, or mark it on the map.'},
  {id:'object',label:'Object or NPC',title:'What do players use to get in?',lead:'Find the door, cave or NPC, then choose how it warns.'},
] as const;

/** Suggested ways in: the wiki's entrance locations, entrance-like objects near the area, and transports into it. */
function useChoices(boss:Boss,draft:Draft,arena:Location|undefined){
  const [failed,setFailed]=useState(false),[attempt,retry]=useState(0);
  const locations=useMemo(()=>encounterLocations(boss).entrance as Location[],[boss]);
  const fallback=useMemo(()=>entranceArenaFallback(boss,draft,arena),[boss,draft.regions,draft.warnChunks,arena]);
  const [nearby,setNearby]=useState<Location[]>([]),[loading,setLoading]=useState(false),[objectData,setObjectData]=useState<unknown>(null);
  // Transports that land in the area show entrances outside its own regions, such as a dungeon's way down.
  const transports=useTransportRows(draft.regions.length>0);
  const into=useMemo(()=>transports?entrancesInto(transports,{regions:draft.regions,data:objectData}) as Location[]:[],[transports,draft.regions,objectData]);
  const key=JSON.stringify([boss.id,draft.regions,draft.warnChunks,draft.entrance?.ids]);
  useEffect(()=>{
    let active=true;setNearby([]);setFailed(false);setLoading(false);
    if(!draft.regions.length)return;
    setLoading(true);
    loadRegionObjects().then(data=>{if(active)setObjectData(data);if(active)setNearby(entranceMapSuggestions(data,{name:boss.name,regions:draft.regions,chunks:draft.warnChunks??[],plane:arena?.plane??0,selectedIds:draft.entrance?.ids??[],arena}));})
      .catch(()=>{if(active)setFailed(true);}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[key,attempt]);
  const choices=useMemo(()=>{
    const result:EntranceMapChoice[]=[];
    for(const location of [...(locations.length?locations:fallback?[fallback.location as Location]:[]),...nearby,...into]){
      try{
        const area=location.notificationChunks?{regions:[location.region],chunks:location.notificationChunks}:fallback&&location===fallback.location?fallback.coverage:location.outline?outlineCoverage(location.outline):{regions:[location.region],chunks:[]};
        result.push({location,...area,label:location.title});
      }catch{/* A broken outline can still be mapped by hand. */}
    }
    return uniqueEntranceMapChoices(result);
  },[locations,fallback,nearby,into]);
  return {choices,loading,failed,retry:()=>retry(n=>n+1)};
}

/** Once the entrance objects are chosen, where they lead. */
function ObjectDestinations({boss,draft}:{boss:Props['boss'];draft:Props['draft']}){
  return <EntranceDestinations draft={draft} destinations={useEntranceDestinations(boss,draft)}/>;
}

export default function EntranceStep(p:Props) {
  const {draft,update}=p;
  const reached=draft.entranceSetupProgress??0;
  const [cursor,setCursor]=useState(reached);
  const progress=Math.min(ENTRANCE_QUESTIONS.length-1,Math.max(0,cursor),reached);
  const question=ENTRANCE_QUESTIONS[progress];
  const layout=draftLayout(draft);
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus({preventScroll:true});},[progress]);
  const [view,setView]=useState<'choices'|'map'>('choices');
  const {choices,loading,failed,retry}=useChoices(p.boss,draft,p.context?.arena);
  function go(index:number,change?:Partial<Draft>){
    setCursor(index);
    if(change||index>reached)update({...change,entranceSetupProgress:Math.max(index,reached)});
  }
  function chooseLayout(next:EntranceLayout){setView('choices');go(1,{layoutChoice:next,entrance:withLayout(draft.entrance,next)});}
  function chooseMap(choice:EntranceMapChoice){
    update(approachChange(draft,{regions:choice.regions,chunks:choice.chunks}));
    p.onContext('entrance',{...choice.location,notificationChunks:choice.chunks});setView('map');
  }
  function useChoice(choice:EntranceMapChoice){
    try{
      const location={...choice.location,notificationChunks:choice.chunks},change=suggestedEntranceChange(draft,location);
      const inside=layout!=='inside'&&!change.entrance?.regions.length;
      setCursor(3);update({...change,...(inside?{layoutChoice:'inside' as const}:{}),entranceSetupProgress:3});p.onContext('entrance',location);
      if(inside)p.onError('These entrances stand in the area’s own regions, so the entrance is set up as inside the area. Choose another layout to mark a way in outside it.');
    }
    catch(error){p.onError((error as Error).message);}
  }
  return <div className="setup-flow entrance-setup-flow">
    <nav className="setup-track" aria-label="Entrance questions">{ENTRANCE_QUESTIONS.map((item,index)=><button type="button" key={item.id} disabled={index>(draft.entranceSetupProgress??0)} aria-current={progress===index?'step':undefined} className={index<(draft.entranceSetupProgress??0)?'answered':''} onClick={()=>go(index)}><span>{index<(draft.entranceSetupProgress??0)?<Icon name="check" size={13}/>:index+1}</span>{item.label}</button>)}</nav>
    <div className="setup-scene" key={`${progress}:${view}`}>
      <header className="setup-heading"><p>Question {progress+1} of {ENTRANCE_QUESTIONS.length}</p><h2 ref={heading} tabIndex={-1}>{question.title}</h2><p>{question.lead}</p></header>
      {question.id==='layout'&&<EntranceLayoutCards value={layout} onChoose={chooseLayout}/>}
      {question.id==='instance'&&<div className="setup-answers entrance-policy-answers">{[true,false].map(value=><button type="button" key={String(value)} aria-pressed={(draft.entranceSetupProgress??0)>1&&draft.onlyInInstance===value} className="setup-answer" onClick={()=>go(2,{onlyInInstance:value})}><strong>{value?'Yes, it’s instanced':'No, it’s shared'}</strong><small>{value?'Only warn inside the instance.':'Warn whenever a player is in the area’s regions.'}</small></button>)}</div>}
      {question.id==='where'&&failed&&<p role="alert" className="export-issue">Nearby entrance suggestions couldn’t load. You can still choose a location on the map. <button type="button" onClick={retry}>Retry suggestions</button></p>}
      {question.id==='where'&&loading&&!choices.length&&<p role="status">Checking the selected regions for entrances…</p>}
      {question.id==='where'&&(view==='choices'&&choices.length?<EntranceMapChoices draft={draft} choices={choices} loading={loading} onChoose={chooseMap} onManual={()=>setView('map')} onUse={useChoice} canUse quickReview={false}/>:<>
        <div className="entrance-flow-refresh">{choices.length>0&&<button type="button" onClick={()=>setView('choices')}>← Suggestions</button>}<button type="button" disabled={p.loading} onClick={p.onLoad}>{p.loading?'Loading locations…':'Refresh wiki locations'}</button></div>
        <EntranceMap boss={p.boss} draft={draft} update={update} onError={p.onError} onLoad={p.onLoad} loading={p.loading} context={p.context?.entrance} onContext={location=>p.onContext('entrance',location)}/>
        <div className="setup-actions"><button type="button" onClick={()=>go(1)}>← Back</button><button type="button" className="primary" disabled={layout!=='inside'&&!draft.entrance?.regions.length} onClick={()=>go(3)}>Choose object or NPC <Icon name="arrow" size={16}/></button></div>
      </>)}
      {question.id==='object'&&<>
        <EntranceObjects boss={p.boss} draft={draft} update={update} onError={p.onError} imageSelection={p.context?.entranceImage} onImageSelect={p.onImage}/>
        <ObjectDestinations boss={p.boss} draft={draft}/>
        <section className="behaviour-section"><h3>How it warns</h3><EntranceBehaviour draft={draft} update={update}/></section>
        <div className="setup-actions"><button type="button" onClick={()=>go(2)}>← Back</button><button type="button" className="primary" disabled={!draft.entrance?.ids.length} onClick={p.onDone}>Review <Icon name="arrow" size={16}/></button></div>
      </>}
      {question.id!=='object'&&question.id!=='where'&&<div className="setup-actions setup-choice-actions"><p>Choose an answer to continue</p>{progress>0&&<button type="button" onClick={()=>go(progress-1)}>← Back</button>}</div>}
      <p className="entrance-skip"><button type="button" className="text-button" onClick={p.onSkip}>{draft.entrance?'Remove the entrance and review':'No entrance · review the area only'}</button></p>
    </div>
  </div>;
}
