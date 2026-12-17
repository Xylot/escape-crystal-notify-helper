import {activeSubmission,submissionScope,descriptionBody} from './core/submission.mjs';
import {ChangeTable,DraftChanges} from './ChangeTable';
import {CodeChanges} from './CodeChanges';
import {EncounterSummary} from './PRSummary';

import {prepareModels} from './pr-models';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Boss, Draft, EvidenceContexts } from './types';
import { encounterLocations } from './core/encounter.mjs';
import { draftChange, entryId } from './core/drafts.mjs';
import { entranceMapRegions } from './core/entrance-area.mjs';
import { cleanChanges, stableJSON } from './core/pr-evidence.mjs';
import { wikiUrl } from './core/wiki.mjs';
import { prJSON, signIn, signOut, PRFailure } from './pr-client';
import { renderEvidence, type EvidenceImage } from './pr-screenshots';
import { Icon } from './Icons';
import { PROPOSAL_VERSION } from './core/plugin/layout.mjs';
import { SCHEMA_HASH } from './core/plugin/proposal.mjs';


const HISTORY='escape-crystal-pr-history:v1';
const statusText:Record<string,string>={prepared:'Ready to create',working:'Finishing submission…','creating-fork':'Creating your fork…','uploading-screenshots':'Uploading screenshots…','committing-code':'Committing area changes…','creating-pr':'Creating your pull request…','updating-pr':'Updating your pull request…',complete:'Pull request created',closed:'Pull request closed',merged:'Pull request merged',retry:'Submission needs a retry'};
function remember(signature:string,record:any){try{const saved=JSON.parse(localStorage.getItem(HISTORY)||'{}');saved[signature]={id:record.id,revision:record.revision,pr:record.pr,status:record.status};localStorage.setItem(HISTORY,JSON.stringify(saved));}catch{/* Server status remains authoritative. */}}

export default function PRComposer({drafts,bosses,contexts,onClose,onBack}:{onBack?:()=>void;drafts:Draft[];bosses:Boss[];contexts:EvidenceContexts;onClose:()=>void}){
  const [login,setLogin]=useState(''),[preview,setPreview]=useState<any>(null),[images,setImages]=useState<EvidenceImage[]>([]),[title,setTitle]=useState(''),[introduction,setIntroduction]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState('');
  const [tab,setTab]=useState('Changes');
  const mounted=useRef(true);
  const [confirm,setConfirm]=useState(false);
  const [submitting,setSubmitting]=useState(false);
  const [uncertain,setUncertain]=useState(false);
  const [sessionPending,setSessionPending]=useState(true);
  const [checked,setChecked]=useState('');
  const body=useRef<HTMLDivElement>(null);
  const headingRef=useRef<HTMLHeadingElement>(null);
  const complete=!!preview?.pr;
  const phase=complete?3:confirm?2:preview?1:0;
  const lastPhase=useRef(-1);
  useEffect(()=>{
    const pane=body.current;
    if(!pane)return;
    // On phones the account summary sits above the tabs. Keep the tabs in view.
    const main=pane.querySelector<HTMLElement>('.submit-main');
    if(lastPhase.current===phase&&main)main.scrollIntoView({block:'start',behavior:'instant'});
    else pane.scrollTo({top:0,behavior:'instant'});
    lastPhase.current=phase;
  },[tab,phase]);
  useEffect(()=>{headingRef.current?.focus({preventScroll:true})},[phase]);
  const input=useMemo(()=>{
    const evidence:Record<string,any>={},sources:Record<string,string[]>={};
    for(const d of drafts){const b=bosses.find(b=>b.id===d.id);if(!b)continue;const locations=encounterLocations(b),saved=contexts[d.id];
      const arena=saved?.arena??locations.arena[0],entrance=saved?.entrance??locations.entrance[0];
      const regions=entranceMapRegions(d);
      evidence[entryId(d)]={arena,entrance:entrance?{...entrance,plane:d.entrance?.plane??entrance.plane??0,region:regions[0]??entrance.region}:undefined};
      sources[entryId(d)]=[wikiUrl(b.wikiTitle)];
    }
    return {changes:cleanChanges(drafts.map(draftChange)),contexts:evidence,sources};
  },[drafts,bosses,contexts]);
  const signature=stableJSON({input,imageSelections:drafts.map(d=>contexts[d.id]?.entranceImage),categories:bosses.filter(b=>drafts.some(d=>d.id===b.id)).map(b=>[b.id,b.categories])});
  const previous=useMemo(()=>{
    try{return JSON.parse(localStorage.getItem(HISTORY)||'{}')[signature]}catch{return null}
  },[signature]);
  useEffect(()=>{
    let live=true;mounted.current=true;
    prJSON('/session').then(user=>{if(live)setLogin(user.login||'')}).catch(()=>{}).finally(()=>{if(live)setSessionPending(false)});
    return()=>{live=false;mounted.current=false};
  },[]);
  useEffect(()=>{setPreview(null);setImages([]);setError('');setConfirm(false);setUncertain(false);setChecked('');},[signature]);
  function handleError(e:unknown,networkMessage='Lost connection to the PR service.'){
    if(!mounted.current)return;
    setError(e instanceof TypeError&&e.message==='Failed to fetch'?networkMessage:(e as Error).message);
    if(e instanceof PRFailure&&e.status===401)setLogin('');
  }
  async function connect(redirect=false){setError('');setBusy('Connecting to GitHub…');try{setLogin(await signIn(redirect));}catch(e){handleError(e);}finally{if(mounted.current)setBusy('');}}
  async function prepare(){
    setError('');setImages([]);setChecked('');setConfirm(false);
    let lookingUpModels=true;
    try{
      setBusy('Finding entrance model variants…');
      const presentation=await prepareModels(drafts,bosses,contexts);
      lookingUpModels=false;
      if(!mounted.current)return;
      setBusy('Checking the latest plugin source…');
      const result=await prJSON('/prepare',{...input,presentation,proposalVersion:PROPOSAL_VERSION,schemaHash:SCHEMA_HASH});if(!mounted.current)return;
      setPreview(result);setTab(result.pr?'Status':'Changes');setUncertain(false);
      if(!preview||preview.pr||title===preview.title)setTitle(result.title);
      if(!preview||preview.pr||introduction===preview.introduction)setIntroduction(result.introduction);remember(signature,result);
      if(result.pr){setImages(publishedImages(result))}else{
        // An update reuses the screenshots that haven't changed and renders only the rest.
        const reused:Record<string,string>=result.reused??{};
        const next=await renderEvidence(result.evidence.panels.filter((p:any)=>!reused[p.id]),value=>{if(mounted.current)setBusy(value);});
        if(mounted.current)setImages(result.evidence.panels.map((p:any)=>reused[p.id]?{id:p.id,url:reused[p.id],png:''}:next.find(image=>image.id===p.id)).filter(Boolean) as EvidenceImage[]);
      }
    }catch(e){
      handleError(e,lookingUpModels?'Couldn’t load entrance model data. Check your connection and retry the preview.':undefined);
    }finally{if(mounted.current)setBusy('');}
  }
  function publishedImages(record:any):EvidenceImage[]{
    return record.evidence.panels.flatMap(({id}:{id:string})=>{
      const url=record.imageUrls?.[id]??images.find(image=>image.id===id)?.url??record.reused?.[id];
      return url?[{id,url,png:''}]:[];
    });
  }
  function accept(record:any){
    remember(signature,record);
    if(!mounted.current)return;
    setPreview(record);
    setUncertain(false);
    if(record.pr){
      setTab('Status');setConfirm(false);setImages(publishedImages(record));
    }else if(record.error)setError(record.error);
  }
  async function check(id:string){
    setError('');setBusy('Checking submission status…');
    try{
      const record=await prJSON('/submissions/'+encodeURIComponent(id));
      if(!mounted.current)return;
      if(!preview){setTitle(record.title);setIntroduction(record.introduction)}
      accept(record);
      setChecked(new Date().toLocaleTimeString());
    }catch(e){handleError(e)}finally{if(mounted.current)setBusy('')}
  }
  const scope=useMemo(()=>preview?submissionScope(preview,drafts.map(d=>entryId(d))):null,[preview,drafts]);
  const ready=!!scope&&images.length===scope.total;
  const working=activeSubmission(preview?.status);
  const canSend=confirm&&ready&&login&&title.trim()&&!busy&&!uncertain&&!working&&!complete;
  async function create(){
    if(!canSend)return;
    setSubmitting(true);setBusy('Starting submission…');setError('');setChecked('');
    remember(signature,{...preview,status:'working'});
    let pending=true;
    const path='/submissions/'+preview.id;
    const poll=window.setInterval(async()=>{
      if(!mounted.current){clearInterval(poll);return;}
      try{
        const result=await prJSON(path);
        if(pending&&mounted.current&&activeSubmission(result.status))setBusy(statusText[result.status]);
      }catch{/* The POST is authoritative. */}
    },2000);
    try{
      const result=await prJSON(path+'/submit',{title,introduction,images:images.filter(image=>image.png).map(({id,png})=>({id,png}))});
      accept(result);
    }catch(e){
      handleError(e);
      if(mounted.current)setUncertain(true);
    }finally{
      pending=false;clearInterval(poll);
      if(mounted.current){setSubmitting(false);setBusy('')}
    }
  }
  const merged=!!preview?.pr?.merged,closed=preview?.pr?.state==='closed'&&!merged;
  const update=preview?.updatePR;
  const tabs=[...(complete?['Status']:[]),'Changes','Evidence','Code','PR description'];
  const heading=submitting?(update?'Updating pull request #'+update.number:'Creating pull request'):complete?'Pull request #'+preview.pr.number+(merged?' merged':closed?' closed':' open')
    :!preview?'Prepare a pull request':update?'Update pull request #'+update.number:confirm?'Confirm pull request':'Review pull request';
  const action=preview?.status==='retry'?'Retry submission':update?'Update pull request #'+update.number:'Create pull request';
  const steps=['Prepare','Review','Confirm','Status'];
  const quantity=(n:number,word:string)=>n+' '+word+(n===1?'':'s');
  const names:{id:string;name:string;action:string;retained:boolean}[]=scope?.encounters??drafts.map(d=>({id:d.id,name:d.name,action:d.baseRaw?'edit':'add',retained:false}));
  const account=login&&<div className="submit-account"><span>Signed in as <strong>{login}</strong></span>
    <button disabled={!!busy} onClick={async()=>{
      try{await signOut()}catch(e){handleError(e)}finally{setLogin('');setPreview(null);setConfirm(false);setUncertain(false);setImages([])}
    }}>Sign out</button></div>;
  const description=preview&&<div className="description-preview">
    {!complete?<><label className="field">PR title<input value={title} maxLength={200} disabled={!!busy||working||uncertain} onChange={e=>setTitle(e.target.value)}/></label>
      <label className="field">Introduction<textarea rows={3} value={introduction} maxLength={6000} disabled={!!busy||working||uncertain} onChange={e=>setIntroduction(e.target.value)}/></label>
      <p>GitHub will show the introduction above the generated encounter details, sources and screenshots.</p></>:<h3>{preview.title}</h3>}
    <details open={!confirm}><summary>Generated Markdown</summary>
      {!complete&&<p>Screenshot placeholders become public links during submission.</p>}
      <pre>{descriptionBody(preview,introduction)}</pre></details>
  </div>;
  return <div className="modal-backdrop submit-backdrop">
    <section role="dialog" aria-modal="true" aria-labelledby="pr-title" className="modal pr-composer submission">
      <header className="submit-head">
        <button className="close" onClick={onClose} aria-label="Close pull request preview"><Icon name="close"/></button>
        <ol aria-label="Submission progress">{steps.map((name,i)=><li key={name} aria-current={i===phase?'step':undefined} data-done={i<phase}>
          <span>{i<phase?<Icon name="check" size={13}/>:i+1}</span>{name}
        </li>)}</ol>
        <h2 id="pr-title" ref={headingRef} tabIndex={-1} data-autofocus>{heading}</h2>
      </header>
      <div className="submit-body" ref={body}>
        <aside className="submit-summary">
          {account}
          {preview&&<div className="submit-target"><small>Target branch</small><strong>{preview.repo}</strong><code>{preview.branch} · {preview.baseSha.slice(0,7)}</code></div>}
          <div className="submit-included">
            <h3>{quantity(names.length,'encounter')}</h3>
            <ul>{names.map(row=><li key={row.id}><strong>{row.name}</strong>
              <span>{row.action==='add'?'New':row.action==='remove'?'Removed':'Edited'} · {row.retained?'From open PR':'Selected'}</span></li>)}</ul>
            {onBack&&!complete&&<button className="back-queue" disabled={!!busy} onClick={onBack}>← Change selection</button>}
          </div>
          {scope&&scope.files.length>0&&<div className="submit-files"><strong>{quantity(scope.files.length,'plugin file')}</strong>
            {scope.files.map(file=><span key={file} title={file}>{file.split('/').at(-1)}</span>)}</div>}
          {scope&&<div className="submit-shots"><strong>{quantity(scope.total,'screenshot')}</strong>
            <span>{complete?'Included with this revision':scope.uploads+' to upload · '+scope.reused+' reused'}</span></div>}
        </aside>
        <div className="submit-main">
          {!login&&!sessionPending&&<div className="submit-connect">
            <h3>Connect your GitHub account</h3><p>Authorize access to public repositories so the helper can prepare and submit your changes. Your credentials stay on the server.</p>
            <button className="primary" disabled={!!busy} onClick={()=>connect()}>Sign in with GitHub</button>
            <button disabled={!!busy} onClick={()=>connect(true)}>Continue in this tab</button>
          </div>}
          {!preview?<div className="local-pr-summary">
            <h3>What happens next</h3>
            <p>Preparing sends your selection and map references to the PR service. It checks the latest plugin code and looks for an open PR to update. You’ll review the result before anything is published to GitHub.</p>
            {login&&previous&&(previous.pr||previous.status!=='prepared')&&<button disabled={!!busy} onClick={()=>check(previous.id)}>Check previous submission{previous.pr?' #'+previous.pr.number:''}</button>}
            {drafts.map(d=><section key={d.id}><h4>{d.name}</h4><DraftChanges draft={d}/></section>)}
          </div>:<>
            {!complete&&scope&&scope.retained.length>0&&<p className="submit-retained"><strong>Also included from PR #{update?.number}</strong> · {scope.retained.map((row:{name:string})=>row.name).join(', ')}. Updating keeps these encounters in the same pull request.</p>}
            {preview.warnings?.map((w:string)=><p className="submit-retained" key={w}>{w}</p>)}
            {confirm&&!complete?<div className="submit-confirm">
              <h3>{update?'Update the existing PR':'Publish for review'}</h3>
              <p>{update?'This will commit the changes to your existing PR branch and replace its title, description and screenshot links. The discussion stays on the same PR.':'The helper will create or use your public fork, commit the code and screenshots on separate branches, and open a ready-for-review PR under your GitHub account.'}</p>
              <p>Maintainers can review and request changes. Nothing merges automatically. Submitting won’t delete your drafts.</p>
              {description}
            </div>:<>
              <nav className="pr-tabs" aria-label="Pull request preview">
                {tabs.map(label=><button key={label} aria-pressed={tab===label} onClick={()=>setTab(label)}>{label}</button>)}
              </nav>
              {complete&&tab==='Status'&&<div className="submit-receipt" data-closed={closed}>
                <h3>{preview.title}</h3>
                <p>{merged?'The maintainers merged this revision. Sync the plugin in Workspace before starting a follow-up edit.':closed?'This pull request closed without merging. Read the discussion before preparing a new PR from the saved drafts.':'This revision is open for review. Follow checks and comments on GitHub. If changes are requested, edit the saved drafts and prepare another preview to update this PR.'}</p>
                <a className="primary" href={preview.pr.url} target="_blank" rel="noreferrer">Open pull request <Icon name="external" size={16}/></a>
                <p>Preview the same selection again to find this submission.</p>
              </div>}
              {tab==='Changes'&&<div className="prepared-changes">
                <p>Compared with {preview.branch} at {preview.baseSha.slice(0,7)}. Check Evidence for maps and Code for the exact patch.</p>
                {preview.changes.map((change:any)=>{
                  const pair=preview.states?.[change.id];
                  return <section key={change.id}>
                    <div className="prepared-heading"><h3>{pair?.after?.name??pair?.before?.name??change.id}</h3></div>
                    <code>{change.id}</code>
                    {pair?<ChangeTable pair={pair} prepared/>:<p>Open Code to inspect this entry.</p>}
                  </section>;
                })}
              </div>}
              {tab==='Evidence'&&<div className="pr-summary">{preview.changes.map((c:any)=><EncounterSummary key={c.id} change={c} preview={preview} images={images}/>)}</div>}
              {tab==='Code'&&<CodeChanges patch={preview.patch}/>}
              {tab==='PR description'&&description}
            </>}
          </>}
        </div>
      </div>
      <footer className="submit-footer">
        {error&&<div role="alert" className="submit-error">{error}</div>}
        <div className="submit-hint" role="status">
          {busy?<><span className="loading-spinner"/>{busy}</>:sessionPending?'Checking GitHub sign-in…':!login?'Sign in to continue.':complete?(checked?'Status checked at '+checked:'Drafts kept.'):working||uncertain?'Check status before retrying. GitHub may still be processing this submission.':!preview?'Preparing a preview won’t publish a PR.':!ready?'Screenshots incomplete. Refresh the preview to continue.':confirm&&preview.status==='retry'?'Retry uses this submission and keeps any completed steps.':confirm?(!title.trim()?'Enter a PR title.':quantity(names.length,'encounter')+' · '+quantity(scope!.total,'screenshot')):'Review the changes, then confirm the title and introduction.'}
        </div>
        <div className="submit-buttons">
          {complete?<>{closed&&<button disabled={!!busy||!login} onClick={prepare}>Prepare a new PR</button>}
            <button disabled={!!busy||!login} onClick={()=>check(preview.id)}>Check GitHub status</button><button className="primary" onClick={onClose}>Done</button></>
          :!preview?login&&<button className="primary" disabled={!!busy||!drafts.length} onClick={prepare}>Prepare PR preview <Icon name="arrow" size={15}/></button>
          :submitting?<span>Closing won’t cancel submission.</span>:<>
            {confirm&&<button disabled={!!busy} onClick={()=>setConfirm(false)}>Back to review</button>}
            {(!confirm||!ready)&&<button disabled={!!busy||!login} onClick={prepare}>Refresh preview</button>}
            {working||uncertain?<button className="primary" disabled={!!busy||!login} onClick={()=>check(preview.id)}>Check status</button>
              :confirm?<button className="primary" disabled={!canSend} onClick={create}>{action}</button>
              :<button className="primary" disabled={!!busy||!ready||!login} onClick={()=>setConfirm(true)}>Continue to confirmation <Icon name="arrow" size={15}/></button>}
          </>}
        </div>
      </footer>
    </section>
  </div>;
}
