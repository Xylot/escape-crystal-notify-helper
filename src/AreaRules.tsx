import {useMemo} from 'react';
import {baseOf,draftModel} from './core/drafts.mjs';
import {overlaps} from './core/plugin/validate.mjs';
import {Icon} from './Icons';
import type {Area,Draft} from './types';

const DEATH:Record<string,string>={ALL_HARDCORE:'dangerous for every hardcore account',GROUP_HARDCORE_ONLY:'dangerous for hardcore groups only',SAFE:'safe'};

/** Rules the plugin has for this area that the helper keeps exactly as written. */
export function KeptRules({draft}:{draft:Draft}) {
  const base=baseOf(draft) as Area|null;
  if(!base)return null;
  const rules=[...base.rules,...(base.entrance?.rules??[])];
  const preserved=[...base.preserved,...(base.entrance?.preserved??[])];
  const locked=[...base.locked,...(base.entrance?.locked??[]).map(field=>`entrance ${field}`)];
  if(!rules.length&&!preserved.length&&!base.safeguard&&!locked.length)return null;
  return <section className="kept-rules" aria-labelledby={`kept-${draft.id}`}>
    <h3 id={`kept-${draft.id}`}><Icon name="shield" size={17}/> Kept as written</h3>
    <p>The plugin has rules here that the helper doesn’t edit. Your contribution keeps them unchanged.</p>
    {rules.length>0&&<ul className="rule-list">{rules.map((rule,i)=><li key={i}><strong>{rule.label}</strong><span>{rule.description??rule.text}</span></li>)}</ul>}
    {base.safeguard&&<p className="rule-note"><strong>Safeguard · {base.safeguard.name}</strong> Its lobby and entrance stay linked, so the entrance can’t be removed here.</p>}
    {locked.length>0&&<p className="rule-note"><strong>Written with shared constants:</strong> {locked.join(', ')}. Change these in the plugin source.</p>}
    {preserved.length>0&&<details className="inspector-disclosure"><summary>Source-only settings ({preserved.length})</summary><pre>{preserved.map(item=>item.text).join('\n')}</pre></details>}
  </section>;
}

/** Other areas sharing regions with this draft, and whether the plugin can tell them apart. */
export function OverlapNotes({draft,areas}:{draft:Draft;areas:Area[]}) {
  const found=useMemo(()=>{try{return overlaps({...draftModel(draft),rules:baseOf(draft)?.rules??[]},areas);}catch{return [];}},[draft,areas]);
  if(!found.length)return null;
  return <section className="overlap-notes" aria-label="Areas sharing regions">
    <h3><Icon name="layers" size={17}/> Shares regions with other areas</h3>
    <ul>{found.map(item=><li key={item.id} className={item.apart?'is-apart':'is-clash'}>
      <strong>{item.name}</strong> · regions {item.regions.join(', ')} · {DEATH[item.deathType]??item.deathType}
      <span>{item.apart?'Told apart by floors, chunks or instance.':'Not told apart. Use floors, chunks or an instance so each place belongs to one area.'}</span>
    </li>)}</ul>
  </section>;
}

/** Drafts carried over from the previous helper need a look before export. */
export function ReviewBanner({draft,onDone}:{draft:Draft;onDone:()=>void}) {
  if(!draft.needsReview)return null;
  return <div className="review-banner" role="status"><Icon name="sync" size={18}/><p><strong>Carried over from the previous helper.</strong> The plugin changed how areas are written. Check each section, then confirm.</p><button type="button" onClick={onDone}>Looks right</button></div>;
}
