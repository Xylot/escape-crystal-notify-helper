import {useLayoutEffect,useRef,useState} from 'react';
import BossPortrait,{BossImageSource,DungeonMapReference} from './BossPortrait';
import DetailsQuestions from './DetailsQuestions';
import CoverageMap from './CoverageMap';
import EntranceStep from './EntranceStep';
import AreaReview from './AreaReview';
import {CoveragePanel,SourcesPanel} from './Inspector';
import {Icon} from './Icons';
import {guidedSteps,stepDone} from './core/questions.mjs';
import {usesLocationMap,coverageOnly,areaType,typeOf} from './core/plugin/types.mjs';
import type {Area,Boss,Draft,Snapshot,Location,EvidenceContexts} from './types';

export type GuidedStep='details'|'coverage'|'entrance'|'review';
const STEP_TEXT:Record<GuidedStep,{label:string;description:string}>={
  details:{label:'Details',description:'Death rule, crystal limit, icon'},
  coverage:{label:'Coverage',description:'Where the area is'},
  entrance:{label:'Entrance',description:'How players get in'},
  review:{label:'Review & export',description:'Check and share'},
};

type Props={
  boss:Boss;draft:Draft;snapshot:Snapshot;areas:Area[];saved:boolean;busy:string;
  step:GuidedStep;setStep:(step:GuidedStep)=>void;update:(change:Partial<Draft>)=>void;
  onLoad:()=>void;onError:(message:string)=>void;onBack:()=>void;onDiscard:()=>void;
  onUndo:()=>void;onRedo:()=>void;canUndo:boolean;canRedo:boolean;
  context?:EvidenceContexts[string];onContext:(kind:'arena'|'entrance',location:Location)=>void;onImage:(id:string|null|undefined)=>void;
  onExport:(kind:string,ids:string[])=>void;onCreatePR?:(ids:string[])=>void;onSelect:(boss:Boss)=>void;bosses:Boss[];
};

/** The guided flow for a new area, or for setting up a supported one again. */
export default function AreaEditor(p:Props) {
  const {boss,draft}=p;
  const steps=guidedSteps(draft) as GuidedStep[];
  const step=steps.includes(p.step)?p.step:steps[0];
  const stage=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{stage.current?.scrollTo({top:0,behavior:'instant'});},[step]);
  const [sources,setSources]=useState(false);
  const fresh=draft.editFlow==='fresh';
  const sharedBy=!boss.entry&&boss.supportedBy?.length?boss.supportedBy:null;
  const readOnly=!!sharedBy;
  const index=steps.indexOf(step);
  const go=(next:GuidedStep)=>{if(next==='review'&&!p.saved&&!readOnly)p.update({});p.setStep(next);};
  return <section className={`authoring ${coverageOnly(draft)?'dungeon-authoring':''}`} aria-label="Area editor" data-step={step}>
    <div className="authoring-header"><div><button className="back-discovery" onClick={p.onBack}>← Library</button><div className="authoring-title"><BossPortrait boss={boss} compact/><div><span className="eyebrow">{fresh?'SETTING UP AGAIN':`NEW ${areaType(typeOf(draft))?.label.toUpperCase()}`}</span><h1>{draft.name}</h1></div><span className={`save-state ${p.saved?'is-saved':''}`}><Icon name={p.saved?'check':'file'} size={14}/>{p.saved?'Saved in this browser':'No changes yet'}</span></div></div>
      <div className="authoring-utilities"><button disabled={!p.canUndo} onClick={p.onUndo} aria-label="Undo">↶ Undo</button><button disabled={!p.canRedo} onClick={p.onRedo} aria-label="Redo">↷ Redo</button><button aria-pressed={sources} onClick={()=>setSources(v=>!v)}><Icon name="book" size={16}/> Sources <span className="count">{boss.maps.length}</span></button></div></div>
    {fresh&&<p className="fresh-edit-note">You’re setting this area up from empty answers. The review compares your answers with what the plugin has now.</p>}
    <nav className="authoring-steps" aria-label="Steps">{steps.map((id,i)=>{const done=id!=='review'&&stepDone(id,draft);return <button key={id} aria-current={step===id?'step':undefined} className={`${step===id?'current':''} ${done?'configured':''}`} onClick={()=>go(id)}><span className="step-number">{done?<Icon name="check" size={15}/>:i+1}</span><span><strong>{STEP_TEXT[id].label}</strong><small>{STEP_TEXT[id].description}</small></span>{i<steps.length-1&&<Icon name="arrow" size={16}/>}</button>;})}</nav>
    <div className="authoring-stage" ref={stage} key={step}>
      {sharedBy&&<div className="authoring-readonly"><Icon name="shield"/><div><strong>Another area already covers this.</strong><p>Open that area to change its coverage.</p>{sharedBy.map(s=>{const target=p.bosses.find(b=>b.id===s.id);return target&&<button key={s.id} onClick={()=>p.onSelect(target)}>Open {s.name} <Icon name="arrow" size={14}/></button>;})}</div></div>}
      {sources&&<section className="authoring-sources"><div className="source-drawer-heading"><strong>Wiki locations</strong><button onClick={()=>setSources(false)} aria-label="Close sources"><Icon name="close" size={16}/></button></div><BossImageSource title={boss.wikiTitle} dungeon={usesLocationMap(boss)}/><SourcesPanel boss={boss}/></section>}
      {step==='details'&&<fieldset disabled={readOnly} className="authoring-fields"><DetailsQuestions boss={boss} draft={draft} update={p.update} onContinue={()=>go('coverage')}/></fieldset>}
      {step==='coverage'&&<div className="authoring-body">
        <div className="authoring-map"><div className="work-heading"><div><h2>Where is the {coverageOnly(draft)?areaType(typeOf(draft))?.label.toLowerCase():'fight'}?</h2><p>Click regions to add them. Switch the brush to warn only in some chunks, or never in others.</p></div><button disabled={!!p.busy} onClick={p.onLoad}><Icon name="sync" size={14}/>{p.busy?'Loading…':boss.maps.length?'Refresh locations':'Load locations'}</button></div>
          <CoverageMap key={boss.id} boss={boss} draft={draft} update={p.update} onError={p.onError} onLoad={p.onLoad} loading={!!p.busy} context={p.context?.arena} onContext={location=>p.onContext('arena',location)}/></div>
        <aside className="authoring-inspector"><fieldset disabled={readOnly} className="authoring-fields"><CoveragePanel draft={draft} update={p.update} showDeath={coverageOnly(draft)} showName={coverageOnly(draft)}/>{usesLocationMap(boss)&&<DungeonMapReference title={boss.wikiTitle}/>}{p.saved&&<button className="discard-action" onClick={p.onDiscard}>Discard this draft</button>}</fieldset></aside>
      </div>}
      {step==='entrance'&&<fieldset disabled={readOnly} className="authoring-fields"><EntranceStep boss={boss} draft={draft} update={p.update} onError={p.onError} onLoad={p.onLoad} loading={!!p.busy} context={p.context} onContext={p.onContext} onImage={p.onImage} onDone={()=>go('review')} onSkip={()=>{p.update({entrance:null});go('review');}}/></fieldset>}
      {step==='review'&&<AreaReview draft={draft} snapshot={p.snapshot} areas={p.areas} saved={p.saved} readOnly={readOnly} update={p.update} onEdit={section=>go(steps.includes(section)?section:'coverage')} onExport={p.onExport} onCreatePR={p.onCreatePR} entranceImage={p.context?.entranceImage}/>}
    </div>
    <footer className="authoring-footer"><div><span className="dot mint-dot"/><span>{p.saved?'Your changes are saved in this browser.':'Changes save as you edit.'}</span></div><div>
      {index>0&&<button onClick={()=>go(steps[index-1])}>← Back</button>}
      {step==='coverage'&&<button className="primary" disabled={!draft.regions.length} onClick={()=>go(steps[index+1])}>{steps[index+1]==='entrance'?'Continue to the entrance':'Review & export'} <Icon name="arrow" size={16}/></button>}
      {step==='review'&&<button onClick={p.onBack}>Back to the library</button>}
    </div></footer>
  </section>;
}
