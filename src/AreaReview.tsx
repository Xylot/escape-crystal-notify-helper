import {DraftChanges} from './ChangeTable';
import {DraftPatch} from './CodeChanges';
import {useMemo,useState,useRef} from 'react';
import {entryId,exportProblem,exportWarnings,previewEntry} from './core/drafts.mjs';
import {useExportOptions} from './useExportOptions';
import {draftStates,stateLines,stateDifferences} from './core/pr-states.mjs';
import {coverageOnly} from './core/plugin/types.mjs';
import {pluginBlobUrl} from './core/plugin/layout.mjs';
import EntranceModelReferences from './EntranceModelReferences';
import {KeptRules,OverlapNotes} from './AreaRules';
import {SpecialRules} from './DetailsQuestions';
import {gamevalType} from './EntranceObjects';
import {Icon} from './Icons';
import type {Area,Draft,Snapshot} from './types';

export type Section='details'|'coverage'|'entrance';
const SECTION_OF:Record<string,Section>={'Name':'details','Dangerous for':'details','Side panel icon':'details','Crystal limit':'details','Teleport disabled':'details','Removed by quest':'details',
  'Only inside an instance':'coverage','Regions':'coverage','Warns only in chunks':'coverage','Never warns in chunks':'coverage','Floor rules':'coverage'};
const sectionOf=(label:string):Section=>SECTION_OF[label]??'entrance';
const TITLES:Record<Section,string>={details:'Details',coverage:'Coverage',entrance:'Entrance'};

/** Every setting in plain words, grouped by section, with what changed marked. */
export function Summary({draft,onEdit}:{draft:Draft;onEdit?:(section:Section)=>void}) {
  const {before,after}=useMemo(()=>draftStates(draft),[draft]);
  const lines=after?stateLines(after).filter(([label])=>label!=='Kept as written'):[];
  const changed=new Set(before&&after?stateDifferences(before,after).added.map(line=>line.slice(0,line.indexOf(':'))):[]);
  const old=new Map<string,string>(before?stateLines(before):[]);
  const sections=(coverageOnly(draft)?['coverage','details']:['details','coverage','entrance']) as Section[];
  return <div className="review-sections">{sections.map(section=>{
    const rows=lines.filter(([label])=>sectionOf(label)===section&&(!coverageOnly(draft)||!['Side panel icon','Crystal limit','Teleport disabled','Removed by quest'].includes(label)));
    if(!rows.length)return null;
    return <section key={section} className="review-summary-card"><div><Icon name={section==='details'?'file':section==='coverage'?'map':'layers'}/><h3>{TITLES[section]}</h3>{onEdit&&<button type="button" data-edit-section={section} onClick={()=>onEdit(section)}>Edit {TITLES[section].toLowerCase()}</button>}</div>
      <dl>{rows.map(([label,value])=><div key={label} className={changed.has(label)?'is-changed':''}><dt>{label}{changed.has(label)&&<span className="edit-change-label">Changed</span>}</dt><dd>{value}{changed.has(label)&&<small className="was">was {old.get(label)}</small>}</dd></div>)}</dl>
    </section>;
  })}</div>;
}

type Props={draft:Draft;snapshot:Snapshot;areas:Area[];saved:boolean;readOnly?:boolean;update:(change:Partial<Draft>)=>void;
  onEdit?:(section:Section)=>void;onExport:(kind:string,ids:string[])=>void;onCreatePR?:(ids:string[])=>void;entranceImage?:string|null};

export default function AreaReview({draft,snapshot,areas,saved,readOnly,update,onEdit,onExport,onCreatePR,entranceImage}:Props) {
  const exportCard=useRef<HTMLElement>(null);
  const [showCode,setShowCode]=useState(false);
  const options=useExportOptions(snapshot);
  const issue=useMemo(()=>exportProblem(snapshot,[draft],options),[snapshot,draft,options]);
  const warnings=useMemo(()=>issue?[]:exportWarnings(snapshot,[draft],options).filter((w:{id:string})=>w.id===entryId(draft)),[snapshot,draft,issue,options]);
  const preview=useMemo(()=>previewEntry(draft,options),[draft,options]);
  const blocked=readOnly||!!issue||!saved;
  return <div className="review-workspace"><div className="review-content">
    <div className="work-heading"><div><h2>Review changes</h2><p>{draft.baseRaw?'Compared with the plugin entry you started from.':'Check the settings for this new encounter.'}</p></div><span className={`review-readiness ${blocked?'pending':'ready'}`}><Icon name={blocked?'file':'check'} size={15}/>{readOnly?'Read only':!saved?'No changes yet':issue?'Needs attention':'Ready to export'}</span><button className="phone-export" onClick={()=>{exportCard.current?.focus({preventScroll:true});exportCard.current?.scrollIntoView({block:'start'})}}>Export options ↓</button></div>
    <DraftChanges draft={draft} onEdit={readOnly?undefined:onEdit}/>
    {!blocked&&<details className="review-code" onToggle={event=>setShowCode(event.currentTarget.open)}><summary>Preview patch</summary>{showCode&&<DraftPatch snapshot={snapshot} drafts={[draft]}/>}</details>}
    {!coverageOnly(draft)&&<details className="review-code"><summary>{readOnly?'View':'Edit'} special rules</summary><fieldset disabled={readOnly} className="authoring-fields"><SpecialRules draft={draft} update={update}/></fieldset></details>}
    {draft.entrance&&<EntranceModelReferences ids={draft.entrance.ids} objectType={gamevalType(draft.entrance.kind)} selection={entranceImage}/>}
    <KeptRules draft={draft}/>
    <OverlapNotes draft={draft} areas={areas}/>
    {warnings.map((w:{message:string},i:number)=><p className="warning" key={i}>{w.message}</p>)}
    <details className="review-code"><summary>Compare Java entries</summary>{draft.baseRaw&&<><h4>Original entry</h4><pre>{draft.baseRaw}</pre></>}<h4>Draft entry</h4><pre>{preview}</pre></details>
  </div>
  <aside ref={exportCard} tabIndex={-1} className="export-card"><span className="eyebrow">THIS ENCOUNTER ONLY</span><h2>{draft.name}</h2><p>Use Review changes <span className="wide-label">in the header</span><span className="phone-label">under More</span> to include other drafts.</p>
    {issue&&<div className="export-issue" role="status"><strong>Before you export</strong><p>{issue}</p>
      {!draft.regions.length && onEdit && !readOnly && <button onClick={()=>onEdit('coverage')}>Choose regions <Icon name="arrow" size={15}/></button>}
    </div>}
    {onCreatePR&&<button className="primary" disabled={blocked} onClick={()=>onCreatePR([draft.id])}>Preview pull request <Icon name="arrow" size={16}/></button>}
    <button className={onCreatePR?'':'primary'} disabled={blocked} onClick={()=>onExport('json',[draft.id])}><Icon name="file"/> Download proposal</button>
    <button disabled={blocked} onClick={()=>onExport('patch',[draft.id])}>Download patch</button>
    <button disabled={blocked} onClick={()=>onExport('copy',[draft.id])}>Copy proposal</button>
    <p className="export-note">Share the JSON proposal with a maintainer or download a patch to apply locally. Downloads stay on your device.</p>
    <a href={pluginBlobUrl('.github/workflows/content-proposal.yml')} target="_blank" rel="noreferrer">Open the maintainer workflow <Icon name="external" size={13}/></a>
  </aside></div>;
}
