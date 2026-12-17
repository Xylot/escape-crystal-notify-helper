import {coverageOnly} from './core/plugin/types.mjs';
import {itemIconId,itemIconName} from './core/item-icon.mjs';
import {stateLines} from './core/pr-states.mjs';
import {MoidThumbnail} from './EntrancePortraits';
import type {EvidenceImage} from './pr-screenshots';

const SUMMARY=['Name','Dangerous for','Only inside an instance','Crystal limit','Entrance'];
function StateSummary({state,models,sources,images,pet,submitted}:{submitted:boolean;state:any;models:string[];sources:string[];images:(EvidenceImage & {caption:string})[];pet?:any}){
  const lines:[string,string][]=stateLines(state),iconId=itemIconId(state.icon);
  return <>
    <dl className="pr-state-lines">{lines.filter(([label])=>SUMMARY.includes(label)).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {!coverageOnly(state)&&<>
      <h5>Side panel icon: {itemIconName(state.icon,pet)}</h5>
      {pet?.itemId===iconId&&<p><a href={`${pet.source}?oldid=${pet.revision}`} target="_blank" rel="noreferrer">Pet name and inventory ID · OSRS Wiki ↗</a></p>}
      {iconId?<img className="pr-pet-icon" src={`https://static.runelite.net/cache/item/icon/${iconId}.png`} alt={`Side panel icon for ${state.name}`}/>:<p>{state.icon?'No picture for this item constant.':'Not set.'}</p>}
      <h5>Entrance model</h5>
      {models.length?<div className="entrance-portraits">{models.map(id=><MoidThumbnail key={id} id={id}/>)}</div>:<p>No model picture chosen.</p>}
    </>}
    <h5>Region and chunk screenshots</h5>
    <div className="pr-images">{images.map(image=><figure key={image.id}><figcaption>{image.caption}</figcaption><img src={image.url} alt={state.name+', '+image.caption}/></figure>)}</div>
    {!images.length&&<p className="muted">{submitted?'See the pull request on GitHub for the submitted evidence.':'No screenshots to show for this state.'}</p>}
    <details className="pr-technical"><summary>Every setting</summary>
      <dl className="pr-state-lines">{[['Area ID',state.id],...lines.filter(([label])=>!SUMMARY.includes(label))].map(([label,value],i)=><div key={i}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {!!state.preserved?.length&&<pre>{state.preserved.join('\n')}</pre>}
      <h5>Wiki sources</h5><div className="pr-sources">{sources.map(source=><a key={source} href={source} target="_blank" rel="noreferrer">{decodeURIComponent(new URL(source).pathname.slice(3)).replaceAll('_',' ')} ↗</a>)}</div>
    </details>
  </>;
}

export function EncounterSummary({change,preview,images}:{change:any;preview:any;images:EvidenceImage[]}){
  const pair=preview.states?.[change.id],presentation=preview.presentation?.[change.id];
  function screenshots(phase:'before'|'after'){
    return images.flatMap(image=>{
      const panel=preview.evidence.panels.find((p:any)=>p.id===image.id&&p.bossId===change.id&&(!pair?.before||p.state===phase));
      if(!panel)return [];
      const regions=(panel.regions.length===1?'Region ':'Regions ')+panel.regions.join(', ');
      return [{...image,caption:[panel.label??panel.kind,'Floor '+panel.context.plane,regions].join(' · ')}];
    });
  }
  const render=(phase:'before'|'after')=>pair?.[phase]?<StateSummary submitted={!!preview.pr} state={pair[phase]} pet={presentation?.pet} models={(phase==='before'?presentation?.beforeImages:presentation?.images)??[]} sources={preview.evidence.sources[change.id]??[]} images={screenshots(phase)}/>:<p>Removed from the plugin.</p>;
  const name=pair?.after?.name??pair?.before?.name??change.id;
  return <article><h4>{name}<small> · {change.action==='add'?'new':change.action==='remove'?'removed':'changed'}</small></h4><h5>Proposed</h5>{render('after')}{pair?.before&&<details className="pr-before"><summary>Before</summary>{render('before')}</details>}</article>;
}
