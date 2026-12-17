import {useState} from 'react';
import {parseIds} from './core/coordinates.mjs';
import {floorMode} from './core/questions.mjs';
import {entryId} from './core/drafts.mjs';
import {DeathChoice} from './DetailsQuestions';
import type {Boss,Draft} from './types';

type Edit=(change:Partial<Draft>)=>void;
const sorted=(values:number[])=>[...new Set(values)].sort((a,b)=>a-b);

/** Floor rules: every floor, one floor everywhere, or a floor per region. */
export function FloorRules({draft,update}:{draft:Draft;update:Edit}) {
  const mode=floorMode(draft);
  const setMode=(next:string)=>{
    if(next==='any')update({planeAll:null,planeByRegion:{}});
    if(next==='one')update({planeAll:draft.planeAll??0,planeByRegion:{}});
    if(next==='region')update({planeAll:null,planeByRegion:Object.fromEntries(draft.regions.map(r=>[String(r),draft.planeAll??0]))});
  };
  return <fieldset className="floor-rules"><legend>Floors</legend>
    <div className="floor-modes" role="radiogroup" aria-label="Which floors count">{[['any','Every floor'],['one','One floor'],['region','By region']].map(([value,label])=><button type="button" role="radio" aria-checked={mode===value} key={value} className={mode===value?'chosen':''} disabled={value==='region'&&!draft.regions.length} onClick={()=>setMode(value)}>{label}</button>)}</div>
    {mode==='one'&&<label className="field inline-field">Floor<select value={draft.planeAll??0} onChange={event=>update({planeAll:Number(event.target.value)})}>{[0,1,2,3].map(p=><option key={p}>{p}</option>)}</select></label>}
    {mode==='region'&&<div className="floor-table">{draft.regions.map(region=><label key={region} className="inline-field"><span>Region {region}</span><select value={draft.planeByRegion[String(region)]??''} onChange={event=>{const next={...draft.planeByRegion};if(event.target.value==='')delete next[String(region)];else next[String(region)]=Number(event.target.value);update({planeByRegion:next});}}><option value="">Any floor</option>{[0,1,2,3].map(p=><option key={p} value={p}>Floor {p}</option>)}</select></label>)}</div>}
    <p className="inspector-hint">{mode==='any'?'Counts on every floor of these regions.':mode==='one'?'Only counts on this floor, such as an arena above a safe area.':'Each region can count on its own floor.'}</p>
  </fieldset>;
}

export function CoveragePanel({draft,update,showDeath=false,showName=false}:{draft:Draft;update:Edit;showDeath?:boolean;showName?:boolean}){
  const [manual,setManual]=useState(''),[error,setError]=useState('');
  const warn=draft.warnChunks?.length??0,exclude=draft.excludeChunks.length;
  return <div className="inspector-panel">
    <div className="inspector-heading"><h2>Coverage</h2><p>Choose which tiles and floors trigger a warning.</p></div>
    {showName&&<section className="inspector-card"><label className="field">Name<input value={draft.name} maxLength={160} onChange={event=>update({name:event.target.value})}/></label>{!draft.baseRaw&&<p className="inspector-hint">Plugin ID <code>{entryId(draft)}</code></p>}</section>}
    <section className="inspector-card"><div className="inspector-card-title"><h3>Regions</h3><span>{draft.regions.length}</span></div>
      <div className="region-chips">{draft.regions.map(id=><button type="button" key={id} onClick={()=>update({regions:draft.regions.filter(n=>n!==id)})} aria-label={`Remove region ${id}`}>{id} ×</button>)}{!draft.regions.length&&<p className="muted">Click a region on the map to add it.</p>}</div>
      <details className="inspector-disclosure"><summary>Add regions by ID</summary><form className="id-entry" onSubmit={event=>{event.preventDefault();try{update({regions:sorted([...draft.regions,...parseIds(manual)])});setManual('');setError('');}catch(e){setError((e as Error).message);}}}><input aria-label="Region IDs" placeholder="12682, 12938" value={manual} onChange={event=>setManual(event.target.value)}/><button>Add</button></form>{error&&<p role="alert" className="warning">{error}</p>}</details>
    </section>
    <section className="inspector-card chunk-summary"><div className="inspector-card-title"><h3>Chunks</h3></div>
      <p><span className="legend-swatch is-warn"/>{warn?`Warns only in ${warn} ${warn===1?'chunk':'chunks'}`:'Whole regions warn'}</p>
      <p><span className="legend-swatch is-exclude"/>{exclude?`Never warns in ${exclude} ${exclude===1?'chunk':'chunks'}`:'No chunks left out'}</p>
      <p className="inspector-hint">Each region contains 64 chunks of 8 × 8 tiles.</p>
    </section>
    <section className="inspector-card"><FloorRules draft={draft} update={update}/></section>
    <section className="inspector-card"><label className="switch-row"><input type="checkbox" checked={draft.onlyInInstance} onChange={event=>update({onlyInInstance:event.target.checked})}/><span><strong>Only inside an instance</strong><small>For fights in a private instance: the same regions outside it stay quiet.</small></span></label></section>
    {showDeath&&<section className="inspector-card compact-death"><h3>Who loses hardcore status here?</h3><DeathChoice value={draft.deathType} onChoose={value=>update({deathType:value as Draft['deathType']})}/></section>}
  </div>;
}

export function SourcesPanel({boss}:{boss:Boss}){
 return <div className="inspector-panel"><div className="inspector-heading"><h2>Wiki locations</h2><p>Where each suggested location came from.</p></div>{!boss.maps.length&&!boss.movedMaps?.length&&<div className="inspector-card"><p>No locations yet. Load wiki locations above the map.</p></div>}{boss.maps.map((p,i)=><details className="source-record" key={i}><summary><span className="source-kind">{p.role==='entrance'?'Entrance':'Area'}</span><strong>{p.title}</strong><span>Region {p.region} · {p.x}, {p.y}</span></summary><div className="source-record-body"><p>{p.caption||'No caption.'}</p><dl><dt>Floor</dt><dd>{p.plane??'Unknown'}</dd><dt>Map layer</dt><dd>{p.mapId??'Not given'}</dd><dt>Revision</dt><dd>{p.revision??'Not recorded'}</dd></dl><a href={p.source} target="_blank" rel="noreferrer">Open wiki source ↗</a></div></details>)}{!!boss.movedMaps?.length&&<details className="inspector-disclosure" open><summary>Not used: drawn away from their real position ({boss.movedMaps.length})</summary><p className="warning">The wiki draws these on a dungeon map that moves sections to fit them together, so their coordinates aren’t where they are in game. Check them in game and add their regions by hand.</p>{boss.movedMaps.map((p,i)=><details className="source-record" key={i}><summary><span className="source-kind">{p.role==='entrance'?'Entrance':'Area'}</span><strong>{p.title}</strong><span>Drawn in region {p.region} on map {p.tiles?.mapId??p.mapId}</span></summary><div className="source-record-body"><p>{p.caption||'No caption.'}</p><a href={p.source} target="_blank" rel="noreferrer">Open wiki source ↗</a></div></details>)}</details>}{!!boss.warnings.length&&<details className="inspector-disclosure"><summary>Import notes ({boss.warnings.length})</summary>{boss.warnings.map((w,i)=><p className="warning" key={i}>{w}</p>)}</details>}{!!boss.links.length&&<details className="inspector-disclosure"><summary>Related wiki pages</summary>{boss.links.slice(0,12).map(t=><a className="related" key={t} href={`https://oldschool.runescape.wiki/w/${encodeURIComponent(t.replaceAll(' ','_'))}`} target="_blank" rel="noreferrer">{t} ↗</a>)}</details>}</div>;
}
