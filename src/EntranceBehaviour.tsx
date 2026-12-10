import {useEffect,useState} from 'react';
import {parseIds} from './core/coordinates.mjs';
import {itemIcon,itemIconId,itemIconName} from './core/item-icon.mjs';
import {emptyEntrance} from './core/plugin/read.mjs';
import {DIRECTION_CHOICES,directionText} from './core/questions.mjs';
import {Icon} from './Icons';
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

/** The items the player must carry for the entrance to count, such as the full dark totem Skotizo's altar needs. */
function ItemList({value,onChange}:{value:string[];onChange:(value:string[])=>void}) {
  const [text,setText]=useState(''),[error,setError]=useState('');
  const add=()=>{
    const typed=text.trim();
    if(!typed)return;
    try{
      // A bare constant name is taken as an ItemID constant.
      const item=itemIcon(/^[A-Z][A-Z0-9_]*$/.test(typed)?`ItemID.${typed}`:typed);
      if(item.startsWith('ItemID.')&&!itemIconId(item))throw new Error(`RuneLite has no item called ${item}.`);
      if(value.includes(item))throw new Error(`${itemIconName(item)} is already needed.`);
      onChange([...value,item]);setText('');setError('');
    }catch(e){setError((e as Error).message);}
  };
  return <fieldset className="item-conditions"><legend>Only while the player carries</legend>
    {value.length?<ul className="item-condition-list">{value.map(item=><li key={item}>
      <span><strong>{itemIconName(item)}</strong><code>{item}</code></span>
      <button type="button" className="item-condition-remove" aria-label={`Stop needing ${itemIconName(item)}`} onClick={()=>onChange(value.filter(other=>other!==item))}><Icon name="close" size={14}/></button>
    </li>)}</ul>:<p className="inspector-hint">No item needed.</p>}
    <div className="item-condition-add">
      <label className="field">Item<input value={text} placeholder="19685 or ItemID.CATA_TOTEM" aria-invalid={!!error} onChange={event=>{setText(event.target.value);setError('');}} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();add();}}}/></label>
      <button type="button" disabled={!text.trim()} onClick={add}><Icon name="plus" size={14}/> Add item</button>
    </div>
    {error&&<p className="warning" role="alert">{error}</p>}
    <p className="inspector-hint">The entrance only warns while the player has every one of these in their inventory or worn. Use it for an entrance that only starts the encounter with an item.</p>
  </fieldset>;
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
      <ItemList value={entrance.carrying??[]} onChange={carrying=>edit({carrying})}/>
    </details>
  </div>;
}
