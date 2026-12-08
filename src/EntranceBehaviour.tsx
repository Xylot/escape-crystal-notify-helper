import {useEffect,useState} from 'react';
import {parseIds} from './core/coordinates.mjs';
import {emptyEntrance} from './core/plugin/read.mjs';
import {DIRECTION_CHOICES,directionText} from './core/questions.mjs';
import type {AreaEntrance,Draft} from './types';

type Edit=(change:Partial<Draft>)=>void;

/** Which side of the entrance counts as inside, as a compass. */
export function DirectionCompass({value,onChange}:{value:string|null;onChange:(value:string|null)=>void}) {
  const base=value?.replace(/_INCLUSIVE$/,'')??null,inclusive=!!value?.endsWith('_INCLUSIVE');
  const set=(direction:string|null,withTile=inclusive)=>onChange(direction?`${direction}${withTile?'_INCLUSIVE':''}`:null);
  return <fieldset className="direction-compass"><legend>Which side is inside?</legend>
    <div className="compass" role="radiogroup" aria-label="Inside direction">
      {DIRECTION_CHOICES.map(choice=><button type="button" role="radio" aria-checked={base===choice.value} aria-label={choice.label} key={choice.value} className={`compass-point is-${choice.short.toLowerCase()} ${base===choice.value?'chosen':''}`} onClick={()=>set(base===choice.value?null:choice.value)}>{choice.short}</button>)}
      <button type="button" role="radio" aria-checked={!base} className={`compass-center ${!base?'chosen':''}`} onClick={()=>set(null)}>Any</button>
    </div>
    <label className="switch-row"><input type="checkbox" checked={inclusive} disabled={!base} onChange={event=>set(base,event.target.checked)}/><span><strong>Count the entrance’s own tile</strong><small>Standing on the entrance already counts as inside.</small></span></label>
    <p className="inspector-hint">{directionText(value)}</p>
  </fieldset>;
}

function RegionList({value,onChange}:{value:number[]|null;onChange:(value:number[]|null)=>void}) {
  const [text,setText]=useState(value?.join(', ')??''),[error,setError]=useState('');
  useEffect(()=>{setText(value?.join(', ')??'');},[value]);
  return <><label className="field">Only while the player is in regions<input value={text} placeholder="Anywhere" onChange={event=>setText(event.target.value)} onBlur={()=>{try{const ids=text.trim()?parseIds(text):[];onChange(ids.length?ids:null);setError('');}catch(e){setError((e as Error).message);}}}/></label>{error&&<p className="warning" role="alert">{error}</p>}</>;
}

/** How the entrance warns: menu order, text, direction and floor. */
export default function EntranceBehaviour({draft,update}:{draft:Draft;update:Edit}) {
  const entrance=draft.entrance??emptyEntrance();
  const edit=(change:Partial<AreaEntrance>)=>update({entrance:{...entrance,...change}});
  return <div className="entrance-behaviour">
    <fieldset className="priority-choice"><legend>When the crystal isn’t ready, what does a left-click do?</legend>
      <div className="setup-answers entrance-answers">{[[false,'Warning first','Right-click to enter. Players read the reminder before going in.','entrance-deprioritized.png'],[true,'Enter first','Left-click still enters. Use this where a slow entry is dangerous, such as the Wilderness.','entrance-prioritized.png']].map(([value,title,description,file])=><button type="button" key={String(value)} aria-pressed={entrance.prioritized===value} className={`setup-answer entrance-answer ${entrance.prioritized===value?'is-chosen':''}`} onClick={()=>edit({prioritized:value as boolean})}>
        <span className="entrance-preview"><img src={`${import.meta.env.BASE_URL}images/${file}`} alt="" width={value?693:537} height={value?731:487}/></span>
        <span className="entrance-answer-caption"><span><strong>{title as string}</strong><small>{description as string}</small></span></span>
      </button>)}</div>
    </fieldset>
    <div className="behaviour-toggles">
      <label className="switch-row"><input type="checkbox" checked={entrance.overlayText} onChange={event=>edit({overlayText:event.target.checked})}/><span><strong>Warning text under the entrance</strong><small>Shows a short warning on the object itself, not just the highlight.</small></span></label>
      <label className="switch-row"><input type="checkbox" checked={entrance.sharedText} onChange={event=>edit({sharedText:event.target.checked})}/><span><strong>One warning for side-by-side objects</strong><small>For double doors and wide gates: one label instead of one per object.</small></span></label>
    </div>
    <DirectionCompass value={entrance.direction} onChange={direction=>edit({direction})}/>
    <details className="inspector-disclosure"><summary>Where the entrance counts</summary>
      <label className="field">Entrance floor<select value={entrance.plane??''} onChange={event=>edit({plane:event.target.value===''?null:Number(event.target.value)})}><option value="">Any floor</option>{[0,1,2,3].map(p=><option key={p} value={p}>Floor {p}</option>)}</select></label>
      <RegionList value={entrance.onlyInRegions} onChange={onlyInRegions=>edit({onlyInRegions})}/>
      <p className="inspector-hint">Use these when the same object appears elsewhere and shouldn’t warn there.</p>
    </details>
  </div>;
}
