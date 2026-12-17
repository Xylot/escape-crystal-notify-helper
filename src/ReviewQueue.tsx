import {Feedback} from './Feedback';
import { useState, useRef, useEffect, useMemo } from 'react';
import { Icon } from './Icons';
import { exportProblem, addedUpstream, changedSections } from './core/drafts.mjs';
import { useExportOptions } from './useExportOptions';
import { DraftChanges } from './ChangeTable';
import { DraftPatch } from './CodeChanges';
import { areaType } from './core/plugin/types.mjs';
import type { Draft, Snapshot } from './types';

export default function ReviewQueue({ notice,initialSelection,drafts, snapshot, onClose, onEdit, onExport, onCreatePR, onDelete, onDeleteMany, onUndoDelete }: {
  notice?:string; initialSelection?:string[]; onDelete:(id:string)=>void; onDeleteMany:(ids:string[])=>void; onUndoDelete:()=>void;
  drafts: Draft[]; snapshot: Snapshot; onClose: () => void;
  onCreatePR?: (ids:string[])=>void; onEdit: (id: string) => void; onExport: (kind: string, ids: string[]) => void;
}) {
  const options = useExportOptions(snapshot);
  const problems = useMemo(() => Object.fromEntries(drafts.map(d => [d.id, exportProblem(snapshot, [d], options)])), [drafts, snapshot, options]);
  const ready = () => drafts.filter(d => !problems[d.id] && !d.needsReview).map(d => d.id);
  const [selected, setSelected] = useState(()=>initialSelection??ready());
  const [code,setCode]=useState(false);
  const [expanded,setExpanded]=useState(()=>new Set(selected.length?selected.slice(0,1):drafts.slice(0,1).map(d=>d.id)));
  const [deleted,setDeleted]=useState<{ids:string[];name:string;wasSelected:string[]}|null>(null);
  const alreadyAdded = useMemo(() => addedUpstream(snapshot, drafts), [snapshot, drafts]);
  const undoButton=useRef<HTMLButtonElement>(null),restoreFocus=useRef<string|null>(null);
  useEffect(()=>{if(deleted)undoButton.current?.focus();else if(restoreFocus.current){document.getElementById('review-delete-'+restoreFocus.current)?.focus();restoreFocus.current=null;}},[deleted]);
  function remove(draft:Draft){
    setDeleted({ids:[draft.id],name:`draft for ${draft.name}`,wasSelected:selected.includes(draft.id)?[draft.id]:[]});
    setSelected(ids=>ids.filter(id=>id!==draft.id));onDelete(draft.id);
  }
  function removeAlreadyAdded(){
    const ids=alreadyAdded.map(d=>d.id);if(!ids.length)return;
    setDeleted({ids,name:ids.length===1?`draft for ${alreadyAdded[0].name}`:`${ids.length} drafts the plugin already has`,wasSelected:selected.filter(id=>ids.includes(id))});
    setSelected(current=>current.filter(id=>!ids.includes(id)));onDeleteMany(ids);
  }
  function undoDelete(){
    if(!deleted)return;restoreFocus.current=deleted.ids[0];onUndoDelete();if(deleted.wasSelected.length)setSelected(ids=>[...new Set([...ids,...deleted.wasSelected])]);setDeleted(null);
  }
  const changes = useMemo(()=>drafts.filter(d => selected.includes(d.id)),[drafts,selected]);
  const issue = useMemo(() => exportProblem(snapshot, changes, options), [snapshot,changes,options]);
  const ids=changes.map(d=>d.id);
  const added=changes.filter(d=>!d.baseRaw).length;
  return <div className="modal-backdrop"><section role="dialog" aria-modal="true" aria-labelledby="review-title" className="modal review-modal">
    <header className="queue-header">
      <button className="close" onClick={onClose} aria-label="Close review">×</button>
      <h2 id="review-title">Review & export</h2>
      <p>{initialSelection?'Check the selected drafts and add any others you want to include.':'Ready drafts start selected. Expand a draft to check its changes.'}</p>
      <div className="queue-controls">
        <div className="comparison-mode" role="group" aria-label="Preview format">
          <button aria-pressed={!code} onClick={()=>setCode(false)}>Drafts ({drafts.length})</button>
          <button aria-pressed={code} disabled={!changes.length||!!issue} onClick={()=>setCode(true)}>Selected patch</button>
        </div>
        {!code&&drafts.length>0&&<button disabled={!selected.length&&!ready().length} onClick={()=>setSelected(selected.length?[]:ready())}>{selected.length?'Clear selection':'Select ready drafts'}</button>}
      </div>
    </header>
    <div className="queue-body">
    {code?<DraftPatch snapshot={snapshot} drafts={changes}/>:<>
    {deleted&&<div className="queue-deletion"><span role="status">Deleted {deleted.name}.</span><button ref={undoButton} onClick={undoDelete}>Undo delete</button></div>}
    {alreadyAdded.length>0&&<div className="queue-already-added"><p><strong>{alreadyAdded.length===1?'1 new draft is':`${alreadyAdded.length} new drafts are`} already in the plugin.</strong> The plugin added {alreadyAdded.length===1?'this area':'these areas'} since you started, so {alreadyAdded.length===1?'it':'they'} can’t be exported as new: {alreadyAdded.map(d=>d.name).join(', ')}.</p><button onClick={removeAlreadyAdded}>Discard {alreadyAdded.length===1?'it':`all ${alreadyAdded.length}`}</button></div>}
    {!drafts.length&&<Feedback icon="file" title="No changes to review" detail="Open an encounter and apply a change. Come back here to compare it with the plugin before exporting."><button onClick={onClose}>Back to workspace</button></Feedback>}
    {drafts.map(d=>{
      const problem=problems[d.id], included=selected.includes(d.id), open=expanded.has(d.id);
      const summary=d.baseRaw?changedSections(d).map(name=>name[0].toUpperCase()+name.slice(1)).join(', '):'new encounter';
      return <article className="draft-comparison" key={d.id} data-included={included}>
        <div className="draft-heading">
          <input type="checkbox" aria-label={'Include '+d.name} checked={included} onChange={()=>setSelected(ids=>included?ids.filter(id=>id!==d.id):[...ids,d.id])}/>
          <button className="draft-toggle" aria-expanded={open} onClick={()=>setExpanded(current=>{
            const next=new Set(current);
            if(open)next.delete(d.id);else next.add(d.id);
            return next;
          })}>
            <span><strong>{d.name}</strong><small>{areaType(d.type)?.label} · {summary||'No changes'}</small></span>
            <Icon name="arrow" size={15}/>
          </button>
          <span className={'review-readiness '+(problem||d.needsReview?'pending':'ready')}>{problem?'Needs attention':d.needsReview?'Check draft':'Ready'}</span>
          <button onClick={()=>onEdit(d.id)}>{problem?'Fix':'Edit'}</button>
          <button id={'review-delete-'+d.id} className="delete-draft" aria-label={'Delete draft for '+d.name} onClick={()=>remove(d)}>Delete</button>
        </div>
        {problem&&<p className="export-issue">{problem}</p>}
        {open&&<DraftChanges draft={d}/>}
      </article>;
    })}
    </>}
    </div>
    {!!drafts.length&&<footer className="queue-footer">
      <div className="queue-selection" role="status"><strong>{changes.length} of {drafts.length} selected</strong>
        <span>{added} new · {changes.length-added} edited</span>
      </div>
      {notice&&<p className="export-feedback" role="status">{notice}</p>}
      {issue&&<p className="export-issue" role="status">{changes.length?issue:'Select a draft to preview or export its changes.'}</p>}
      <div className="queue-buttons">
        <button disabled={!!issue} onClick={()=>onExport('copy',ids)}>Copy proposal</button>
        <button disabled={!!issue} onClick={()=>onExport('patch',ids)}>Download patch</button>
        <button className={onCreatePR?'':'primary'} disabled={!!issue} onClick={()=>onExport('json',ids)}>Download proposal</button>
        {onCreatePR&&<button className="primary" disabled={!!issue} onClick={()=>onCreatePR(ids)}>Preview pull request <Icon name="arrow" size={16}/></button>}
      </div>
    </footer>}
  </section></div>;
}
