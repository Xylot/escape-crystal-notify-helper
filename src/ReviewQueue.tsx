import { useState, useRef, useEffect, useMemo } from 'react';
import { Icon } from './Icons';
import { exportProblem, addedUpstream } from './core/drafts.mjs';
import { useExportOptions } from './useExportOptions';
import { DEATH_CHOICES } from './core/questions.mjs';
import { areaType } from './core/plugin/types.mjs';
import type { Draft, Snapshot } from './types';

export default function ReviewQueue({ drafts, snapshot, onClose, onEdit, onExport, onCreatePR, onDelete, onDeleteMany, onUndoDelete }: {
  onDelete:(id:string)=>void; onDeleteMany:(ids:string[])=>void; onUndoDelete:()=>void;
  drafts: Draft[]; snapshot: Snapshot; onClose: () => void;
  onCreatePR?: (ids:string[])=>void; onEdit: (id: string) => void; onExport: (kind: string, ids: string[]) => void;
}) {
  const options = useExportOptions(snapshot);
  const problems = useMemo(() => Object.fromEntries(drafts.map(d => [d.id, exportProblem(snapshot, [d], options)])), [drafts, snapshot, options]);
  const ready = () => drafts.filter(d => !problems[d.id] && !d.needsReview).map(d => d.id);
  const [selected, setSelected] = useState(ready);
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
  const changes = drafts.filter(d => selected.includes(d.id));
  const issue = useMemo(() => exportProblem(snapshot, changes, options), [snapshot, selected.join(), drafts, options]);
  return <div className="modal-backdrop"><section role="dialog" aria-modal="true" aria-labelledby="review-title" className="modal review-modal">
    <button className="close" onClick={onClose} aria-label="Close review">×</button><div className="eyebrow">YOUR CONTRIBUTIONS</div><h2 id="review-title">Export your drafts</h2><p>Choose the areas to include. Ready drafts are selected for you.</p>
    {deleted&&<div className="queue-deletion"><span role="status">Deleted {deleted.name}.</span><button ref={undoButton} onClick={undoDelete}>Undo delete</button></div>}
    {alreadyAdded.length>0&&<div className="queue-already-added"><p><strong>{alreadyAdded.length===1?'1 new draft is':`${alreadyAdded.length} new drafts are`} already in the plugin.</strong> The plugin added {alreadyAdded.length===1?'this area':'these areas'} since you started, so {alreadyAdded.length===1?'it':'they'} can’t be exported as new: {alreadyAdded.map(d=>d.name).join(', ')}.</p><button onClick={removeAlreadyAdded}>Discard {alreadyAdded.length===1?'it':`all ${alreadyAdded.length}`}</button></div>}
    {!drafts.length && <div className="library-empty"><Icon name="file" size={30}/><h3>No drafts yet</h3><p>Open an area and change something to start a contribution.</p><button onClick={onClose}>Back to workspace</button></div>}
    <div className="export-queue">{drafts.map(d => { const problem = problems[d.id]; return <article className="queue-item" key={d.id}><label><input type="checkbox" checked={selected.includes(d.id)} onChange={e => setSelected(ids => e.target.checked ? [...ids, d.id] : ids.filter(id => id !== d.id))}/><span><strong>{d.name}</strong><small>{areaType(d.type)?.label} · {d.baseRaw ? 'changes' : 'new'} · {d.regions.length} region{d.regions.length === 1 ? '' : 's'} · {DEATH_CHOICES.find(c => c.value === d.deathType)?.title}</small></span></label><span className={`review-readiness ${problem || d.needsReview ? 'pending' : 'ready'}`}>{problem ? 'Needs attention' : d.needsReview ? 'Check carried-over draft' : 'Ready'}</span><div className="queue-item-actions"><button onClick={() => onEdit(d.id)}>{problem ? 'Finish review' : 'Edit'}</button><button id={`review-delete-${d.id}`} className="delete-draft" aria-label={`Delete draft for ${d.name}`} onClick={()=>remove(d)}>Delete</button></div>{problem && <p>{problem}</p>}</article>; })}</div>
    {drafts.length > 0 && <><div className="queue-total"><strong>{changes.length} selected</strong><button onClick={() => setSelected(ready())}>Select ready drafts</button></div>{issue && <p className="export-issue" role="status">{issue}</p>}<div className="export-actions">{onCreatePR&&<button className="primary" disabled={!!issue} onClick={()=>onCreatePR(selected)}>Review pull request</button>}<button className="primary" disabled={!!issue} onClick={() => onExport('json', selected)}>Download proposal</button><button disabled={!!issue} onClick={() => onExport('patch', selected)}>Download patch</button><button disabled={!!issue} onClick={() => onExport('copy', selected)}>Copy proposal</button></div><p className="muted">Exports contain only the selected areas. Nothing is submitted automatically.</p></>}
  </section></div>;
}
