import {useEffect, useRef, useState} from 'react';
import {Icon} from './Icons';
import {loadParser} from './parser';
import {tilePixels} from './tile-pixels';
import {api, extractWiki, importWiki, wikiUrl} from './core/wiki.mjs';
import {findPages, importTitle, samePage, suggestedType} from './core/wiki-import.mjs';
import {markMovedLocations} from './core/layout-check.mjs';
import {inDefaultView, isSupported} from './core/library.mjs';
import {AREA_TYPES, areaId, areaType, coverageOnly} from './core/plugin/types.mjs';
import type {AreaType, Boss, Draft} from './types';

type Props = {
  initial:string; initialKind:AreaType; bosses:Boss[]; drafts:Record<string,Draft>; hidden:Set<string>;
  resolve:(next:Boss)=>Boss|undefined;
  close:()=>void; open:(row:Boss)=>void; add:(row:Boss)=>void;
};

export function WikiImport({initial,initialKind,bosses,drafts,hidden,resolve,close,open,add}:Props){
  const [input,setInput]=useState(initial);
  const [chosen,setKind]=useState<AreaType>();
  const [manual,setManual]=useState(false);
  const [source,setSource]=useState('');
  const [hits,setHits]=useState<string[]|null>(null);
  const [preview,setPreview]=useState<{row:Boss; existing?:Boss}|null>(null);
  const [busy,setBusy]=useState('');
  const retry=useRef<(()=>void)|null>(null);
  const [error,setError]=useState('');
  const request=useRef(0);
  const field=useRef<HTMLInputElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    if(preview) heading.current?.focus();
    else if(document.activeElement?.closest('[role=dialog]')||document.activeElement===document.body) field.current?.focus();
    return ()=>{request.current++};
  },[preview,manual]);

  let title='',problem='';
  try {title=importTitle(input)} catch(e){problem=(e as Error).message}
  const link=/^https?:/i.test(input.trim());
  const matches:Boss[]=title?findPages(bosses,title,chosen??initialKind):[];
  const kind:AreaType=chosen??suggestedType(matches,title,initialKind);
  const suggestions=bosses.filter(b=>b.type===kind&&!isSupported(b)&&!drafts[b.id]&&!hidden.has(b.id));
  const existingFor=(name:string,type:AreaType)=>bosses.find(b=>b.type===type&&samePage(b,name));
  const wikiRows=hits?.map(name=>({name,match:existingFor(name,chosen??suggestedType(bosses,name,kind))}));
  const rows=input.trim()?matches.filter(b=>!wikiRows?.some(hit=>hit.match===b))
    :[...suggestions.filter(inDefaultView),...suggestions.filter(b=>!inDefaultView(b))];
  const status=(b:Boss)=>drafts[b.id]?'Saved draft':isSupported(b)?'Covered':hidden.has(b.id)?'Not planned':b.locationsLoaded?'Imported':'Needs coverage';

  function reset(){
    request.current++;retry.current=null;
    setBusy('');setError('');setHits(null);
  }
  async function run(label:string,task:()=>Promise<()=>void>){
    const token=++request.current;
    retry.current=null;
    setBusy(label);setError('');
    try {
      const apply=await task();
      if(token===request.current)apply();
    } catch(e){
      if(token!==request.current)return;
      const message=(e as Error).message;
      if(!manual&&(message==='Failed to fetch'||/network|timed? ?out|wiki request failed|load failed/i.test(message))){
        retry.current=()=>void run(label,task);
        setError('Couldn’t reach the wiki. Check your connection or paste the article’s source.');
      }else setError(message);
    } finally {
      if(token===request.current)setBusy('');
    }
  }
  function search(){
    if(!title)return setError(problem);
    if(manual&&!source.trim())return setError('Paste wiki source to preview it.');
    if(link||manual)return read(title,kind);
    void run('Searching the OSRS Wiki…',async()=>{
      const data=await api({action:'query',list:'search',srsearch:title,srlimit:'8',srnamespace:'0',srprop:'',formatversion:'2'});
      const pages=data.query.search.map((hit:{title:string})=>hit.title);
      return ()=>setHits(pages);
    });
  }
  function read(name:string,type:AreaType){
    if(!name)return setError(problem);
    void run('Reading locations from '+name+'…',async()=>{
      const page=importTitle(name);
      const known=existingFor(page,type);
      const Parser=await loadParser();
      const result=manual?extractWiki(Parser,{title:page,text:source,revision:null})
        :await importWiki(Parser,page,known?.locationTitles??[],!coverageOnly({type}));
      const resolved=importTitle(result.title);
      const existing=existingFor(resolved,type)??known;
      if(!chosen&&!existing){
        const detected=suggestedType(bosses,resolved,type);
        if(detected!==type){
          return ()=>{setInput(resolved);setHits(null);setError('This page matches a '+areaType(detected)?.label.toLowerCase()+' in the library. Review the match below or choose another type.')};
        }
      }
      const id=existing?.id??areaId(resolved,type);
      if(!existing&&bosses.some(b=>b.id===id))throw new Error('Another encounter already uses '+id+'. Open it from the library to review its coverage.');
      const maps=await markMovedLocations(result.maps,tilePixels);
      const row:Boss={...result,id,type,entry:null,name:resolved,wikiTitle:resolved,regions:[],maps,locationsLoaded:true,
        categories:existing?.categories??(type==='BOSS'?[]:[areaType(type)!.collection])};
      const target=resolve(row);
      if(!target)throw new Error('This page cannot be added separately. For a raid boss, look up the raid itself.');
      const saved=bosses.find(b=>b.id===target.id)??existing;
      return ()=>setPreview({row,existing:saved});
    });
  }
  function resultRow(name:string,b?:Boss){
    const type=b?.type??kind;
    const direct=b&&(drafts[b.id]||isSupported(b)||b.locationsLoaded||b.maps.length>0);
    return <button type="button" className="wi-result" key={name+(b?.id??"")} disabled={!!busy}
      onClick={()=>direct?open(b):read(b?.wikiTitle||name,type)}>
      <span className="wi-icon"><Icon name={direct?'file':b?'compass':'book'} size={18}/></span>
      <span><strong>{name}</strong><small>{b?areaType(type)?.label+' · '+status(b):'OSRS Wiki'}</small></span>
      <span>{direct?'Open':'Preview'} <Icon name="arrow" size={15}/></span>
    </button>;
  }
  const row=preview?.row,existing=preview?.existing;
  const direct=existing&&(drafts[existing.id]||isSupported(existing)||(!manual&&existing.locationsLoaded));
  const maps=row?.maps.filter(m=>!m.moved)??[];
  const moved=(row?.maps.length??0)-maps.length;
  return <div className="modal-backdrop wiki-backdrop">
    <section role="dialog" aria-modal="true" aria-labelledby="import-title" className="modal wiki-import" data-finding={!row}>
      <button className="close" onClick={close} aria-label="Close import"><Icon name="close" size={18}/></button>
      <div className="wi-kicker"><Icon name="book" size={17}/> OSRS Wiki <span>/</span> {row?'Review import':'Import'}</div>
      <h2 id="import-title" tabIndex={-1} ref={heading}>{row?.name??'Add an encounter'}</h2>
      {!row?<form onSubmit={e=>{e.preventDefault();search()}}>
        <div className="wi-modes">{['Find a page','Paste wikitext'].map((label,i)=><button type="button" key={label}
          aria-pressed={manual===!!i} onClick={()=>{reset();setManual(!!i)}}>{label}</button>)}</div>
        <div className="wi-search">
          <label><Icon name="search" size={18}/><input type="search" aria-label="Wiki page name or URL" ref={field} data-autofocus required
            placeholder="Encounter name or wiki URL" value={input} onChange={e=>{reset();setInput(e.target.value)}}/></label>
          {!manual&&<button className="primary" disabled={!input.trim()||!!busy}>{link?'Preview page':'Search wiki'}</button>}
        </div>
        <div className="wi-options">
          <label>Import as <select value={kind} onChange={e=>{request.current++;setBusy('');setError('');setKind(e.target.value as AreaType)}}>
            {AREA_TYPES.map(t=><option key={t.type} value={t.type}>{t.label}</option>)}
          </select></label>
          {!manual&&!link&&title&&<button type="button" disabled={!!busy} onClick={()=>read(title,kind)}>Preview exact title <Icon name="arrow" size={14}/></button>}
        </div>
        {manual&&<><label className="wi-source">Page source<textarea required rows={7} value={source} onChange={e=>{reset();setSource(e.target.value)}} placeholder="Paste the wiki page’s source, including any {{Map}} templates."/></label>
          <button className="primary" disabled={!source.trim()||!input.trim()||!!busy}>Preview wikitext <Icon name="arrow" size={16}/></button></>}
        {busy&&<div role="status">{busy} <button type="button" onClick={reset}>Cancel</button></div>}
        {(error||(input.trim()&&problem))&&<div role="alert">{error||problem}
          {error&&retry.current&&<div className="wi-recovery">
            <button type="button" onClick={()=>retry.current?.()}>Try again</button>
            <button type="button" onClick={()=>{reset();setManual(true)}}>Use wikitext</button>
          </div>}
        </div>}
        {!manual&&(!input.trim()||!problem)&&<div className="wi-list" key={input+kind+!!hits} aria-label="Encounter results">
          {hits&&<><h3>Wiki results · {hits.length}</h3>
            {wikiRows?.map(({name,match})=>resultRow(name,match))}
            {!hits.length&&<p>No wiki results. Try a shorter name or paste the article URL. <button type="button" onClick={()=>{field.current?.focus();field.current?.select()}}>Edit search</button></p>}</>}
          {(!hits||rows.length>0)&&<h3>{input.trim()?'In your library · '+rows.length:'Suggested encounters'}</h3>}
          {rows.slice(0,input.trim()?30:5).map(b=>resultRow(b.name,b))}
          {!rows.length&&!hits&&!busy&&!error&&<p>{input.trim()?'No library matches. Search the wiki or preview the page directly.':'No suggestions for this type. Search by name or paste a wiki URL.'}</p>}
          {input.trim()&&rows.length>30&&<p>Showing the first 30 matches. Type more to narrow the list.</p>}
        </div>}
      </form>:<>
        <div className="wi-meta">{areaType(row.type)?.label} · {manual?'Pasted wikitext':'Wiki article'}
          <a href={wikiUrl(row.wikiTitle)} target="_blank" rel="noreferrer">View wiki <Icon name="external" size={14}/></a></div>
        <div className="wi-list">
          {existing&&<div className="wi-info">{existing.name} · {status(existing)}. {direct?'Open the existing encounter to keep its saved data.':'These suggestions will be added to the existing library entry.'}</div>}
          {!direct&&<>
            <h3>Suggested locations · {maps.length}</h3>
            {!maps.length&&<p>No usable maps found. You can select coverage manually in the editor.</p>}
            {maps.map((m,i)=><div className="wi-location" key={i}><Icon name="map" size={19}/><span>
              <strong>{m.caption||m.title||row.name}</strong><small>Region {m.region} · ({m.x}, {m.y}){m.plane!=null?' · Plane '+m.plane:''}</small></span>
              <small>{m.role}</small></div>)}
            {moved>0&&<p>Skipped {moved} misplaced map {moved===1?'marker':'markers'}. See Sources in the editor.</p>}
            {row.warnings.map((warning,i)=><p className="wi-warning" key={i}>{warning}</p>)}
          </>}
        </div>
        <footer><button onClick={()=>setPreview(null)}>{manual?'Edit source':'Back to search'}</button>
          <button className="primary" onClick={()=>direct?open(existing):add(row)}>{direct?'Open existing':existing?'Use suggestions':'Add & open'} <Icon name="arrow" size={16}/></button>
        </footer>
      </>}
    </section>
  </div>;

}
