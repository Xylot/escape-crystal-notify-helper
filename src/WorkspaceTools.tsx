import {Icon} from './Icons';
import {pluginFetchedAt,wikiFetchedAt} from './core/snapshot.mjs';
import {pluginBlobUrl} from './core/plugin/layout.mjs';
import {draftConflicts} from './core/workspace-updates.mjs';
import type {Snapshot,Area,Draft} from './types';
import type {Action,Reports} from './useWorkspaceUpdates';

type Props={
  snapshot:Snapshot; areas:Area[]; drafts:Draft[]; ready:boolean; areaError:string;
  busy:string; running?:Action; reports:Reports; storageError:boolean; download:()=>void;
  editor:boolean; guide:()=>void; review:()=>void; reviewCount:number;
  perform:(action:Action)=>void; close:()=>void; add:()=>void; browse:()=>void; resume:()=>void;
};
function date(value?:string|null){
  if(!value||!Number.isFinite(Date.parse(value)))return 'Date unknown';
  return new Date(value).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
}

export default function WorkspaceTools(p:Props){
  const {snapshot:s,reports,running}=p;
  const conflicts:Draft[]=p.areaError||!s.baseCommit?[]:draftConflicts(p.drafts,p.areas);
  const disabled=!p.ready||!!p.busy;
  return <div className="modal-backdrop">
    <section className="modal workspace-tools" role="dialog" aria-modal="true" aria-labelledby="tools-title">
      <button className="close" aria-label="Close workspace tools" onClick={p.close}><Icon name="close"/></button>
      <header>
        <h2 id="tools-title">Workspace tools</h2>
        {p.editor&&<nav className="phone-shortcuts" aria-label="Editor shortcuts">
          <button onClick={p.browse}><Icon name="compass"/>Library</button>
          <button onClick={p.resume}><Icon name="file"/>My drafts</button>
          <button onClick={p.guide}><Icon name="book"/>Guide</button>
          <button onClick={p.review} disabled={!p.reviewCount}><Icon name="check"/>Review changes ({p.reviewCount})</button>
        </nav>}
        <div className="tools-check">
          <p>Check GitHub and the OSRS Wiki for updates. You choose what to sync.</p>
          <button className="primary" disabled={disabled} onClick={()=>p.perform('check')}><Icon name="sync" size={16}/>{running==='check'?'Checking…':'Check for updates'}</button>
        </div>
      </header>
      {p.storageError&&<div className="tools-warning" role="alert">
        <p>Saving is paused. Apply any open edits before downloading a copy of your drafts and library.</p>
        <button onClick={p.download}>Download workspace</button>
      </div>}
      <div className="tools-sources" aria-live="polite">
        {(['plugin','wiki'] as const).map(source=>{
          const plugin=source==='plugin', report=reports[source];
          const missing=plugin?!s.baseCommit||!!p.areaError||!p.areas.length:!s.catalog||!s.candidates.length;
          const incomplete=!plugin&&!!s.wikiIncomplete?.length;
          const active=running==='check'||running===source;
          const state=active?'working':!p.ready?'loading':report?.state==='failed'?'failed':missing?'missing':report?.state??(incomplete?'partial':'unknown');
          const status={working:running==='check'?'Checking…':plugin?'Syncing…':'Refreshing…',loading:'Loading…',failed:'Couldn’t verify',
            missing:'No usable copy',changed:'Update available',partial:'Partial refresh',current:'Up to date',unknown:'Not checked'}[state];
          return <article key={source} className="tools-source">
            <div className="tools-title">
              <Icon name={plugin?'shield':'book'} size={20}/>
              <h3>{plugin?'Plugin data':'Wiki catalog'}</h3>
              <span data-state={state}>{status}</span>
            </div>
            <p>{plugin?'Sync before exporting or after a pull request merges to compare drafts with the latest plugin areas.':'Refresh to find missing encounters and update the map version. Saved encounter maps stay unchanged.'}</p>
            <div className="tools-meta">
              <div>{plugin?<strong>{p.areas.length} plugin areas{s.baseCommit&&<> · <a href={pluginBlobUrl(undefined,s.baseCommit)} target="_blank" rel="noreferrer" title="View the saved plugin area table">{s.baseCommit.slice(0,7)} <Icon name="external" size={12}/></a></>}</strong>:
                <strong>{s.candidates.length} bosses &amp; raids · {s.dungeons?.length??0} dungeons · {(s.locations?.length??0).toLocaleString()} locations</strong>}
                <small>{missing?'':(incomplete?'Refresh attempted ':'Fetched ')+date(plugin?pluginFetchedAt(s):wikiFetchedAt(s))}</small>
              </div>
              <button disabled={disabled} onClick={()=>p.perform(source)}>{plugin?'Sync plugin':'Refresh wiki catalog'}</button>
            </div>
            {report&&!active&&<div className="tools-result" data-state={state}>
              <span>{report.message}</span><small>{report.state==='failed'?'Attempted':'Checked'} {date(report.at)}</small>
            </div>}
            {incomplete&&report?.state!=='current'&&<p className="tools-warning">Couldn’t refresh {s.wikiIncomplete!.join(' and ')}. Any previous values were kept. Try refreshing again.</p>}
            {plugin&&p.areaError&&<p className="tools-warning">{p.areaError}</p>}
            {plugin&&s.warnings?.map((warning,i)=><p key={i} className="tools-warning">{warning}</p>)}
            {plugin&&conflicts.length>0&&<p className="tools-warning">Check {conflicts.map(d=>d.name).join(', ')} before exporting. The saved plugin entries differ from where these drafts started.</p>}
          </article>;
        })}
      </div>
      <p className="tools-note"><Icon name="file" size={16}/>Sync and refresh keep your drafts. Use Review changes to check for conflicts.</p>
      <footer data-editor={p.editor}>
        <button onClick={p.browse}><Icon name="compass" size={16}/>Library</button>
        <button onClick={p.resume}><Icon name="file" size={16}/>My drafts</button>
        <button onClick={p.add}><Icon name="plus" size={16}/>Add from the wiki</button>
        <a href={pluginBlobUrl()} target="_blank" rel="noreferrer">Plugin area table <Icon name="external" size={14}/></a>
      </footer>
    </section>
  </div>;
}
