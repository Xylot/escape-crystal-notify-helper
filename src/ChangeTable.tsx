import {useMemo,useState} from 'react';
import type {Section} from './AreaReview';
import type {Draft} from './types';
import {draftStates} from './core/pr-states.mjs';
import {comparisonRows} from './core/comparison.mjs';
import {Icon} from './Icons';

type Pair=ReturnType<typeof draftStates>;
type Row=ReturnType<typeof comparisonRows>[number];
const groups = [['details','Details'],['coverage','Coverage'],['entrance','Entrance']] as const;

export function DraftChanges({draft,onEdit}:{draft:Draft;onEdit?:(section:Section)=>void}){
  const pair=useMemo(()=>draftStates(draft),[draft]);
  return <ChangeTable pair={pair} onEdit={onEdit}/>;
}

function Value({row,side}:{row:Row;side:'from'|'to'}){
  const value=row[side];
  const subset=side==='from'?row.removed:row.added;
  if(value==null)return <span className="absent">Not set</span>;
  if(!subset.length&&!row.added.length&&!row.removed.length)return <>{value}</>;
  const highlight=new Set(subset);
  const tokens=value.split(', ');
  const content=tokens.map((v:string,i:number)=><span key={i}>{i?', ':''}{highlight.has(v)?<mark>{v}</mark>:v}</span>);
  if(tokens.length<=10)return <>{content}</>;
  return <>
    {!!subset.length&&<div className="id-changes">{side==='from'?'Removed':'Added'} · {subset.slice(0,12).join(', ')}{subset.length>12?' …':''}</div>}
    <details className="expanded-values">
      <summary>{tokens.length} total · {subset.length} {side==='from'?'removed':'added'}</summary>
      <div>{content}</div>
    </details>
  </>;
}

export function ChangeTable({pair,onEdit,prepared=false}:{pair:Pair;onEdit?:(section:Section)=>void;prepared?:boolean}){
  const [all,setAll]=useState(false);
  const rows=useMemo(()=>comparisonRows(pair),[pair]);
  const changed=rows.filter(row=>row.changed);
  const editing=!!pair.before&&!!pair.after;
  const visible=editing&&!all?changed:rows;
  const before=prepared?'PR base':'Original';
  const after=prepared?'Proposed':'Draft';
  return <div className="changes-panel">
    <div className="comparison-bar">
      <strong>{editing?(changed.length===1?'1 setting changed':changed.length+' settings changed'):pair.after?'New encounter':'Removed encounter'}</strong>
      {editing&&<div className="comparison-mode" role="group" aria-label="Settings shown">
        <button aria-pressed={!all} onClick={()=>setAll(false)}>Changes</button>
        <button aria-pressed={all} onClick={()=>setAll(true)}>All settings</button>
      </div>}
    </div>
    {!visible.length&&<p className="no-difference">No settings differ from the original. Choose All settings to inspect this encounter.</p>}
    {groups.map(([id,label])=>{
      const fields=visible.filter(row=>row.section===id);
      if(!fields.length)return null;
      return <section className="comparison-group" key={id}>
        <header><Icon name={id==='details'?'file':id==='coverage'?'map':'layers'} size={16}/><h4>{label}</h4>
          {onEdit&&<button onClick={()=>onEdit(id)}>Edit {label.toLowerCase()} <Icon name="arrow" size={14}/></button>}
        </header>
        <table aria-label={label+' comparison'}>
          <thead><tr><th>Setting</th>{pair.before&&<th>{before}</th>}{pair.after&&<th>{after}</th>}</tr></thead>
          <tbody>{fields.map(row=><tr key={row.label} className={row.changed?'different':''}>
            <th scope="row">{row.label}</th>
            {pair.before&&<td data-label={before} className="value-before"><Value row={row} side="from"/></td>}
            {pair.after&&<td data-label={after} className="value-after"><Value row={row} side="to"/></td>}
          </tr>)}</tbody>
        </table>
      </section>;
    })}
  </div>;
}
