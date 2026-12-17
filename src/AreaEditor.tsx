import {useLayoutEffect,useRef,useState} from 'react';
import {MapPanels} from './MapTools';
import EditorHeader from "./EditorHeader";
import {BossImageSource,DungeonMapReference} from './BossPortrait';
import DetailsQuestions from './DetailsQuestions';
import CoverageMap from './CoverageMap';
import EntranceStep from './EntranceStep';
import AreaReview from './AreaReview';
import {CoveragePanel,SourcesPanel} from './Inspector';
import {Icon} from './Icons';
import {guidedSteps,stepDone} from './core/questions.mjs';
import {usesLocationMap,coverageOnly} from './core/plugin/types.mjs';
import type {Area,Boss,Draft,Snapshot,Location,EvidenceContexts} from './types';

export type GuidedStep='details'|'coverage'|'entrance'|'review';

type Props={
  boss:Boss;draft:Draft;snapshot:Snapshot;areas:Area[];storageError:boolean;saved:boolean;busy:string;
  step:GuidedStep;setStep:(step:GuidedStep)=>void;update:(change:Partial<Draft>)=>void;
  onLoad:()=>void;onError:(message:string)=>void;onWorkspace:()=>void;backLabel:string;onBack:()=>void;onDiscard:()=>void;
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
  const saveMessage=readOnly?'Open the covering area to make changes.'
    :p.storageError?'Saving paused. Download your work before leaving.'
    :p.saved?'Your changes are saved in this browser.':'Changes save as you edit.';
  const index=steps.indexOf(step);
  const go=(next:GuidedStep)=>{setSources(false);if(next==='review'&&!p.saved&&!readOnly)p.update({});p.setStep(next);};
  return <section className={`authoring ${coverageOnly(draft)?'dungeon-authoring':''}`} aria-label="Area editor" data-step={step}>
    <EditorHeader onWorkspace={p.onWorkspace} boss={boss} name={draft.name} backLabel={p.backLabel} onBack={p.onBack}
      onUndo={p.onUndo} onRedo={p.onRedo} canUndo={p.canUndo} canRedo={p.canRedo}
      sources={sources} toggleSources={()=>{stage.current?.scrollTo({top:0});setSources(v=>!v)}}
      steps={steps} active={step} complete={steps.filter(id=>stepDone(id,draft))}
      onGo={id=>{if(id!=='overview')go(id);}}
      storageError={p.storageError} status={readOnly?'Covered elsewhere':p.saved?(p.storageError?'Draft in memory only':'Draft saved locally'):fresh?'New setup':'New encounter'}/>
    {fresh&&<p className="fresh-edit-note">Review will compare your new setup with the existing plugin settings.</p>}
    <div className="authoring-stage" ref={stage} key={step}>
      {sharedBy&&<div className="authoring-readonly"><Icon name="shield"/><div><strong>Another area already covers this.</strong><p>Open that area to change its coverage.</p>{sharedBy.map(s=>{const target=p.bosses.find(b=>b.id===s.id);return target&&<button key={s.id} onClick={()=>p.onSelect(target)}>Open {s.name} <Icon name="arrow" size={14}/></button>;})}</div></div>}
      {sources&&<section className="authoring-sources"><div className="source-drawer-heading"><strong>Wiki locations</strong><button onClick={()=>setSources(false)} aria-label="Close sources"><Icon name="close" size={16}/></button></div><BossImageSource title={boss.wikiTitle} dungeon={usesLocationMap(boss)}/><SourcesPanel boss={boss}/></section>}
      {step==='details'&&<fieldset disabled={readOnly} className="authoring-fields"><DetailsQuestions boss={boss} draft={draft} update={p.update} onContinue={()=>go('coverage')}/></fieldset>}
      {step==='coverage'&&<div className="authoring-body"><MapPanels count={draft.regions.length}/>
        <div className="authoring-map">
          <CoverageMap key={boss.id} boss={boss} draft={draft} update={p.update} onError={p.onError} onLoad={p.onLoad} loading={!!p.busy} context={p.context?.arena} onContext={location=>p.onContext('arena',location)}/></div>
        <aside className="authoring-inspector"><fieldset disabled={readOnly} className="authoring-fields"><CoveragePanel draft={draft} update={p.update} showDeath={coverageOnly(draft)} showName={coverageOnly(draft)}/>{usesLocationMap(boss)&&<DungeonMapReference title={boss.wikiTitle}/>}{p.saved&&<button className="discard-action" onClick={p.onDiscard}>Discard this draft</button>}</fieldset></aside>
      </div>}
      {step==='entrance'&&<fieldset disabled={readOnly} className="authoring-fields"><EntranceStep boss={boss} draft={draft} update={p.update} onError={p.onError} onLoad={p.onLoad} loading={!!p.busy} context={p.context} onContext={p.onContext} onImage={p.onImage} onDone={()=>go('review')} onSkip={()=>{p.update({entrance:null});go('review');}}/></fieldset>}
      {step==='review'&&<AreaReview draft={draft} snapshot={p.snapshot} areas={p.areas} saved={p.saved} readOnly={readOnly} update={p.update} onEdit={section=>go(steps.includes(section)?section:'coverage')} onExport={p.onExport} onCreatePR={p.onCreatePR} entranceImage={p.context?.entranceImage}/>}
    </div>
    {step!=='details'&&<footer className="authoring-footer"><div>{!readOnly&&!p.storageError&&<span className="dot mint-dot"/>}<span>{saveMessage}</span></div><div>
      {index>0&&<button onClick={()=>go(steps[index-1])}>← {steps[index-1]==='details'?'Details':steps[index-1]==='coverage'?'Coverage':'Entrance'}</button>}
      {step==='coverage'&&!readOnly&&!draft.regions.length&&<span role="status" className="coverage-hint">Select a region to continue</span>}
      {step==='coverage'&&!readOnly&&<button className="primary" disabled={!draft.regions.length} onClick={()=>go(steps[index+1])}>{steps[index+1]==='entrance'?'Continue to the entrance':'Review & export'} <Icon name="arrow" size={16}/></button>}
      {(step==='review'||readOnly)&&<button onClick={p.onBack}>Back to {p.backLabel}</button>}
    </div></footer>}
  </section>;
}
