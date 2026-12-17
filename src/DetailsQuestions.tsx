import {useEffect,useRef,useState} from 'react';
import type {Boss,Draft} from './types';
import {CRYSTAL_LIMIT} from './core/plugin/layout.mjs';
import {DEATH_CHOICES,crystalLimitState,validCrystalLimit,validIcon,questConstant,questName} from './core/questions.mjs';
import {usePetLookup} from './usePetLookup';
import BossPortrait from './BossPortrait';
import {Icon} from './Icons';
import './setup-flow.css';
import './area-editor.css';

type Edit=(change:Partial<Draft>)=>void;

export function DeathChoice({value,onChoose}:{value:string|null;onChoose:(value:string)=>void}) {
  return <div className="setup-answers death-answers" role="radiogroup" aria-label="Who a death here matters for">
    {DEATH_CHOICES.map(choice=><button type="button" role="radio" aria-checked={value===choice.value} key={choice.value} className={`setup-answer ${value===choice.value?'is-chosen':''}`} onClick={()=>onChoose(choice.value)}>
      <span className="answer-mark"><Icon name="shield" size={25}/></span><span><strong>{choice.title}</strong><small>{choice.description}</small></span>
    </button>)}
  </div>;
}

/** The crystal limit: how long the crystal waits before teleporting. Empty uses the plugin's default. */
export function CrystalLimit({draft,update}:{draft:Draft;update:Edit}) {
  const state=crystalLimitState(draft);
  const value=draft.crystalLimit;
  const shown=value??CRYSTAL_LIMIT.fallback;
  const set=(next:number|null)=>update({crystalLimit:next});
  const adjust=(delta:number)=>set(Math.min(CRYSTAL_LIMIT.max,Math.max(CRYSTAL_LIMIT.min,Math.round(shown)+delta)));
  const valid=validCrystalLimit(value);
  if(!state.shown)return null;
  return <div className="crystal-limit">
    <div className="crystal-timer">
      <button type="button" className="timer-adjust" aria-label="Shorter crystal limit" disabled={shown<=CRYSTAL_LIMIT.min} onClick={()=>adjust(-1)}>−</button>
      <div className={`timer-face ${value==null?'is-default':''}`}>
        <svg viewBox="0 0 300 190" aria-hidden="true"><path className="crystal-fill" d="M42 1H258L299 42V148L258 189H42L1 148V42Z"/><path d="M42 1L58 18H242L258 1M299 42L282 58V132L299 148M258 189L242 172H58L42 189M1 148L18 132V58L1 42M58 18L18 58M242 18L282 58M282 132L242 172M58 172L18 132"/></svg>
        <label htmlFor={`limit-${draft.id}`}>Crystal limit</label>
        <input id={`limit-${draft.id}`} type="number" inputMode="numeric" min={CRYSTAL_LIMIT.min} max={CRYSTAL_LIMIT.max} step={1} value={value??''} placeholder={String(CRYSTAL_LIMIT.fallback)} onChange={event=>set(event.target.value===''?null:Number(event.target.value))} aria-describedby={`limit-help-${draft.id}`} aria-invalid={!valid}/>
        <span>seconds</span>
      </div>
      <button type="button" className="timer-adjust" aria-label="Longer crystal limit" disabled={shown>=CRYSTAL_LIMIT.max} onClick={()=>adjust(1)}>+</button>
    </div>
    <div className="timer-presets" aria-label="Common crystal limits">
      <button type="button" aria-pressed={value==null} onClick={()=>set(null)}>Default<span>{CRYSTAL_LIMIT.fallback} sec</span></button>
      {[2,3,5,10,30].map(seconds=><button type="button" key={seconds} aria-pressed={value===seconds} onClick={()=>set(seconds)}>{seconds}<span>sec</span></button>)}
    </div>
    <p id={`limit-help-${draft.id}`} className={valid?'setup-footnote':'setup-validation'}>{valid?(state.reason||'How long the crystal waits without input before it teleports you out. Leave empty for the plugin’s default.'):`Enter a whole number from ${CRYSTAL_LIMIT.min} to ${CRYSTAL_LIMIT.max}, or choose Default.`}</p>
  </div>;
}

/** The side panel icon, suggested from the encounter's pet. */
export function SidePanelIcon({boss,draft,update,autofill=true}:{boss:Boss;draft:Draft;update:Edit;autofill?:boolean}) {
  const {match,lookup,findPet,editIcon}=usePetLookup(boss,draft,update,autofill);
  const [editing,setEditing]=useState(false);
  const icon=draft.icon??'';
  const matched=!!match&&icon===match.itemId,valid=validIcon(draft.icon)&&!!draft.icon;
  return <div className="setup-pet">
    <div className={`pet-confirmation ${matched?'is-matched':''}`}>
      {matched?<BossPortrait boss={{...boss,wikiTitle:match!.name}}/>:<span className="pet-placeholder" aria-hidden="true"><Icon name={lookup.busy?'sync':'file'} size={42}/></span>}
      <div><span className="pet-match-label">{matched?<><Icon name="check" size={14}/> Pet found</>:lookup.busy?'Finding the pet…':icon?'Chosen icon':'Icon needed'}</span>
        <h3>{matched?match!.name:lookup.busy?'Checking the wiki':icon?'Custom icon':'Choose an icon'}</h3>
        {icon&&<p className="pet-item-id">{icon.startsWith('ItemID.')?icon:`Item ${icon}`}</p>}
        {matched&&<a href={match!.source} target="_blank" rel="noreferrer">View pet on the OSRS Wiki ↗</a>}</div>
    </div>
    {!lookup.busy&&!matched&&lookup.message&&<p className="setup-footnote" role="status">{match?'Your chosen item is kept.':lookup.message}</p>}
    <div className="pet-edit-toggle"><button type="button" aria-expanded={editing} aria-controls={`icon-edit-${draft.id}`} onClick={()=>setEditing(value=>!value)}>{editing?'Hide item ID':'Change item ID'}</button>{match&&!matched&&<button type="button" onClick={()=>update({icon:match.itemId})}>Use {match.name}</button>}{!match&&<button type="button" disabled={!!lookup.busy} onClick={()=>void findPet(true)}>{lookup.busy?'Looking up…':'Find the pet'}</button>}</div>
    {(editing||(!lookup.busy&&!valid))&&<div className="pet-id-editor" id={`icon-edit-${draft.id}`}><label className="field">Item ID<input value={icon} maxLength={160} placeholder="12345 or ItemID.PET_NAME" onChange={event=>editIcon(event.target.value)} aria-invalid={!!icon&&!validIcon(icon)}/></label><p>An inventory item ID or a RuneLite ItemID constant. For encounters without a pet, pick an item that represents it.</p>{!!icon&&!validIcon(icon)&&<p className="setup-validation">Enter an item ID or ItemID constant.</p>}</div>}
  </div>;
}

/** Teleport Disabled and the quest that ends this area. */
export function SpecialRules({draft,update}:{draft:Draft;update:Edit}) {
  const [quest,setQuest]=useState(draft.untilQuest?questName(draft.untilQuest):'');
  useEffect(()=>{setQuest(draft.untilQuest?questName(draft.untilQuest):'');},[draft.untilQuest]);
  const constant=questConstant(quest);
  return <div className="special-rules">
    <label className="switch-row"><input type="checkbox" checked={draft.teleportDisabled} onChange={event=>update({teleportDisabled:event.target.checked})}/><span><strong>Teleport Disabled</strong><small>The crystal can’t teleport out of this area, so it only warns.</small></span></label>
    <div className="quest-rule">
      <label className="field">Stops applying after a quest<input value={quest} placeholder="No quest" onChange={event=>setQuest(event.target.value)} onBlur={()=>update({untilQuest:questConstant(quest)})}/></label>
      <p className="muted">{quest.trim()?(constant?<>Saved as <code>{constant}</code>. Check the name against RuneLite’s quest list.</>:'Start with a letter.'):'Leave empty if the area is always dangerous.'}</p>
    </div>
  </div>;
}

const GUIDED=[
  {id:'death',label:'Death rule',title:'Who loses hardcore status here?',lead:'Choose who a death in this area matters for.'},
  {id:'limit',label:'Crystal limit',title:'How long should the crystal wait?',lead:'Seconds without input before the crystal teleports you out.'},
  {id:'icon',label:'Side panel icon',title:'Which icon represents it?',lead:'Shown next to the encounter in the plugin’s side panel.'},
] as const;

/** The details step of the guided flow, one question at a time. */
export default function DetailsQuestions({boss,draft,update,onContinue}:{boss:Boss;draft:Draft;update:Edit;onContinue:()=>void}) {
  // Revisiting an answer should not rewind the draft or add an undo entry.
  const reached=draft.setupProgress??0;
  const [cursor,setCursor]=useState(reached);
  const question=Math.min(GUIDED.length-1,Math.max(0,cursor),reached);
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus({preventScroll:true});},[question]);
  function next(change:Partial<Draft>={}){
    setCursor(question+1);
    if(question>=reached||Object.keys(change).length)update({...change,setupProgress:Math.max(reached,question+1)});
  }
  const current=GUIDED[question];
  return <div className="setup-flow">
    <nav className="setup-track" aria-label="Details questions">{GUIDED.map((item,index)=><button key={item.id} type="button" aria-current={question===index?'step':undefined} disabled={index>(draft.setupProgress??0)} onClick={()=>setCursor(index)} className={index<(draft.setupProgress??0)?'answered':''}><span>{index<(draft.setupProgress??0)?<Icon name="check" size={13}/>:index+1}</span>{item.label}</button>)}</nav>
    <div className="setup-scene" key={question}>
      <header className="setup-heading"><p>Question {question+1} of {GUIDED.length}</p><h2 ref={heading} tabIndex={-1}>{current.title}</h2><p>{current.lead}</p></header>
      {current.id==='death'&&<><DeathChoice value={(draft.setupProgress??0)>0?draft.deathType:null} onChoose={value=>next({deathType:value as Draft['deathType']})}/><div className="setup-actions setup-choice-actions"><p>Choose an answer to continue</p></div></>}
      {current.id==='limit'&&<form className="setup-time" onSubmit={event=>{event.preventDefault();if(validCrystalLimit(draft.crystalLimit))next();}}>
        <CrystalLimit draft={draft} update={update}/>
        <div className="setup-actions"><button type="button" onClick={()=>setCursor(0)}>← Back</button><button className="primary" type="submit" disabled={!validCrystalLimit(draft.crystalLimit)}>Continue <Icon name="arrow" size={16}/></button></div>
      </form>}
      {current.id==='icon'&&<><SidePanelIcon boss={boss} draft={draft} update={update}/>
        <div className="setup-actions"><button type="button" onClick={()=>setCursor(1)}>← Back</button><button type="button" className="primary" disabled={!draft.icon||!validIcon(draft.icon)} onClick={()=>{update({setupProgress:GUIDED.length});onContinue();}}>Confirm icon & continue <Icon name="arrow" size={16}/></button></div></>}
    </div>
  </div>;
}
