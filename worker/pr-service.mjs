import {stateBody} from './pr-description.mjs';
import {applyProposal, SCHEMA_HASH} from '../src/core/plugin/proposal.mjs';
import {PLUGIN_REPO, AREAS_PATH, FORMAT, PROPOSAL_VERSION} from '../src/core/plugin/layout.mjs';
import {proposalPatch} from '../src/core/patch.mjs';
import {exportOptions} from '../src/core/export-options.mjs';
import { cleanChanges, evidencePlan, panelLook, panelSize, RENDER_VERSION, stableJSON } from '../src/core/pr-evidence.mjs';
import {proposalStates} from '../src/core/pr-states.mjs';
import { digest, HttpError, validatePNG, validatePixels } from './security.mjs';
import { cleanPresentation, defaultPRText } from '../src/core/pr-presentation.mjs';
import { moidImage } from '../src/core/moid-images.mjs';

export function target(env){
  const repo=env.DEPLOYMENT_MODE==='test'?env.TEST_TARGET_REPO:PLUGIN_REPO;
  if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo??''))throw new HttpError(503,'Target repository is not configured.');
  return {repo,branch:env.BASE_BRANCH||'master'};
}
const md = value => String(value).replace(/[\\`*_{}[\]<>()!#|]/g,'\\$&').replace(/[\r\n]+/g,' ');
const validationBody=record=>`## Validation\n\nProposal fields, upstream conflicts and the area table rules were checked against \`${record.base.sha}\`. Screenshots show editor selections, not in-game verification. Plugin compilation and repository checks are left to the normal PR checks.\n\n<!-- escape-crystal-submission:${record.id} -->`;
const stateName=pair=>(pair.after??pair.before).name;
export function prBody(record,introduction,images){
  let text=`${introduction.trim()}\n\n`;
  for(const change of record.changes){
    const pair=record.states[change.id];
    text+=`## ${md(stateName(pair))}\n\n`;
    for(const phase of pair.before&&pair.after?['after','before']:[pair.after?'after':'before']){
      const state=pair[phase],label=phase==='before'?'Before':'After';
      const presentation=record.presentation?.[change.id];
      const scoped={...record,presentation:{[state.id]:{...presentation,images:phase==='before'?presentation?.beforeImages??[]:presentation?.images??[]}},
        evidence:{...record.evidence,panels:record.evidence.panels.filter(p=>p.bossId===state.id&&(!p.state||p.state===phase))}};
      const body=stateBody(scoped,state,images);
      if(pair.before&&pair.after)text+=`<details${phase==='after'?' open':''}>\n<summary>${label}</summary>\n\n${body}\n\n</details>\n\n`;
      else text+=(pair.after?'':'**Removed.**\n\n')+body+'\n\n';
    }
  }
  return text+validationBody(record);
}
const html=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function publicRecord(r){
  const images=Object.fromEntries(r.evidence.panels.map(p=>[p.id,r.evidenceCommit?`https://raw.githubusercontent.com/${r.fork}/${r.evidenceCommit}/${p.id}.png`:`evidence://${p.id}`]));
  return {id:r.id,revision:r.revision,repo:r.repo,branch:r.branch,baseSha:r.base.sha,patch:r.patch,changes:r.changes,states:r.states,warnings:r.warnings??[],evidence:r.evidence,presentation:r.presentation,...(r.pr&&r.evidenceCommit?{imageUrls:images}:{}),reused:Object.fromEntries(Object.entries(r.reuse??{}).map(([id,image])=>[id,image.url])),title:r.title,introduction:r.introduction,body:r.states&&r.changes.every(c=>c.action)?prBody(r,r.introduction,images):r.body??'',status:r.status,pr:r.pr??null,updatePR:r.update?.pr??null,error:r.error??null};
}

function prReference(pr){
  if(!['open','closed'].includes(pr.state))throw new HttpError(502,'Could not confirm the pull request status. Check GitHub and try again.');
  return {url:pr.html_url,number:pr.number,state:pr.state,merged:!!(pr.merged||pr.merged_at)};
}
const prStatus=pr=>pr.merged?'merged':pr.state==='closed'?'closed':'complete';
const canReplace=pr=>pr.state==='closed'&&!pr.merged;
export async function refreshPR(record,gh,store){
  if(!record.pr)return record;
  const pr=prReference(await gh.pullRequest(record.repo,record.pr.number)),status=prStatus(pr);
  if(JSON.stringify(record.pr)!==JSON.stringify(pr)||record.status!==status){record.pr=pr;record.status=status;record.error=null;await store.save(record);}
  return record;
}
export async function submissionStatus(id,owner,gh,store){
  const record=await store.get(id,owner);if(!record)throw new HttpError(404,'Submission not found.');
  return publicRecord(await refreshPR(record,gh,store));
}
async function submittedRecords(owner,revision,gh,store){
  const records=await store.submitted(owner,revision);
  for(const record of records)await refreshPR(record,gh,store);
  return records;
}

function proposalFor(baseCommit,changes){return {version:PROPOSAL_VERSION,format:FORMAT,schemaHash:SCHEMA_HASH,repository:PLUGIN_REPO,baseCommit,changes};}

export async function prepare(input,owner,gh,store,env){
  const {repo,branch}=target(env);
  if(input.proposalVersion!==PROPOSAL_VERSION||input.schemaHash!==SCHEMA_HASH)throw new HttpError(409,'This helper page is out of date. Reload it, then prepare the pull request again. Your drafts are kept.');
  let changes,update;
  try{changes=cleanChanges(input.changes);}catch(e){throw new HttpError(400,e.message);}
  const selected=new Set(changes.map(c=>c.id)),candidates=new Map();
  for(const old of await store.history(owner)){
    // Records from before proposal v5 describe the old plugin table and are never merged.
    if(old.repo!==repo||old.branch!==branch||old.changes.some(c=>!c.action)||!old.changes.some(c=>selected.has(c.id)))continue;
    await refreshPR(old,gh,store);
    if(old.pr.state!=='open'||old.pr.merged)continue;
    const headBranch=old.update?.headBranch??submissionBranches(old).code;
    const head=await gh.branchHead(old.fork,headBranch);
    // Several saved revisions can refer to one PR; use the one at its current head.
    const candidate={old,headBranch,head,matched:head===old.codeCommit};
    if(!candidates.has(old.pr.number)||candidate.matched)candidates.set(old.pr.number,candidate);
  }
  if(candidates.size>1)throw new HttpError(409,'These areas belong to more than one open PR. Update each PR separately.');
  const candidate=[...candidates.values()][0];
  if(candidate){
    const {old,headBranch,head,matched}=candidate;
    if(!matched)throw new HttpError(409,'The existing PR branch has changes made outside the helper. Review them on GitHub before updating.');
    changes=cleanChanges([...old.changes.filter(c=>!selected.has(c.id)),...changes]);
    const previousContexts=Object.fromEntries(Object.entries(old.evidence.contexts).map(([id,phases])=>[id,phases.after??phases]));
    input={...input,contexts:{...previousContexts,...input.contexts},sources:{...old.evidence.sources,...input.sources},presentation:{...old.presentation,...input.presentation}};
    update={pr:old.pr,fork:old.fork,headBranch,head,lockId:old.update?.lockId??old.id};
  }
  const base=await gh.upstream(repo,branch),sources=base.sources;
  let applied;
  try{applied=applyProposal(sources[AREAS_PATH],proposalFor(base.sha,changes),exportOptions(sources[AREAS_PATH]));}
  catch(e){throw new HttpError(409,e.message);}
  const afterFiles=applied.files;
  if(Object.entries(afterFiles).every(([path,text])=>text===sources[path]))throw new HttpError(409,'These settings already match the plugin. There are no changes to submit.');
  const states=proposalStates(changes,afterFiles[AREAS_PATH],sources[AREAS_PATH]);
  const evidence=evidencePlan(changes,states,input.contexts,input.sources);
  const presentation=cleanPresentation(changes,input.presentation);
  // Bump when generation changes so persisted previews cannot keep old output.
  const revision=await digest(stableJSON({generator:8,changes,evidence,presentation,repo,branch}));
  const submitted=await submittedRecords(owner,revision,gh,store);
  const blocking=submitted.find(r=>!canReplace(r.pr)&&(!update||r.codeCommit===update.head));if(blocking)return publicRecord(blocking);
  // Closed attempts keep their evidence and history. A deterministic new fingerprint
  // gives concurrent preparations one fresh submission, with separate branch names.
  const fingerprint=await digest(revision+base.sha+(update?.head??'')+submitted.map(r=>r.id).sort().join(',')),existing=await store.byFingerprint(owner,fingerprint);
  if(existing)return publicRecord(await refreshPR(existing,gh,store));
  const names=Object.fromEntries(Object.entries(states).map(([id,pair])=>[id,stateName(pair)]));
  const reuse=update?await reusableImages(candidate.old,evidence.panels,gh):{};
  const record={id:crypto.randomUUID(),branchPrefix:BRANCH_PREFIX,owner,revision,fingerprint,repo,branch,base,afterFiles,changes,states,warnings:applied.warnings.map(w=>w.message),evidence,renderVersion:RENDER_VERSION,...(Object.keys(reuse).length?{reuse}:{}),presentation,patch:proposalPatch(sources,afterFiles),...defaultPRText(changes,presentation,names),...(update?{update,title:candidate.old.title,introduction:candidate.old.introduction}:{}),status:'prepared'};
  return publicRecord(await store.create(record));
}

// An update only renders screenshots that changed. One that looks exactly like a
// screenshot of the PR it updates reuses that image, which is already in the fork.
async function reusableImages(old,panels,gh){
  if(old.renderVersion!==RENDER_VERSION||!old.evidenceCommit||!old.imageBlobs||!old.fork)return {};
  // The old evidence branch keeps those images; without it they may be gone.
  if(!await gh.optional(`/repos/${old.fork}/git/ref/heads/${submissionBranches(old).evidence}`))return {};
  const previous=new Map(old.evidence.panels.map(p=>[panelLook(p),p])),reuse={};
  for(const panel of panels){
    const prior=previous.get(panelLook(panel)),sha=prior&&old.imageBlobs[prior.id];
    if(sha)reuse[panel.id]={sha,url:`https://raw.githubusercontent.com/${old.fork}/${old.evidenceCommit}/${prior.id}.png`};
  }
  return reuse;
}

// Branches in the contributor's fork. Each submission records its prefix, so one
// prepared before the prefix changed keeps the branches it may already have.
export const BRANCH_PREFIX='crystal/';
const LEGACY_BRANCH_PREFIX='codex/';
export const submissionBranches=r=>{const prefix=r.branchPrefix??LEGACY_BRANCH_PREFIX;return {code:`${prefix}encounters-${r.id}`,evidence:`${prefix}evidence-${r.id}`};};

export async function submit(id,input,owner,login,gh,store){
  let r=await store.get(id,owner);if(!r)throw new HttpError(404,'Preview not found. Prepare your PR again.');
  if(r.pr)return publicRecord(await refreshPR(r,gh,store));
  if(!await store.lock(id))return {...publicRecord(r),status:'working'};
  let updateLocked=false;
  const save=async status=>{r.status=status;r.error=null;await store.save(r);};
  try{
    r=await store.get(id,owner);
    if(r.pr)return publicRecord(await refreshPR(r,gh,store));
    if(r.update){
      updateLocked=await store.lock(r.update.lockId);
      if(!updateLocked)return {...publicRecord(r),status:'working'};
      const live=await gh.pullRequest(r.repo,r.update.pr.number);
      if(live.state!=='open'||live.merged||live.merged_at)throw new HttpError(409,'This PR is no longer open. Prepare a new preview.');
      if(live.head?.repo&&(live.head.repo.full_name!==r.update.fork||live.head.ref!==r.update.headBranch||live.base.ref!==r.branch))throw new HttpError(409,'The PR target changed. Prepare a new preview.');
      const head=await gh.branchHead(r.update.fork,r.update.headBranch);
      if(head!==r.update.head&&head!==r.codeCommit)throw new HttpError(409,'The PR branch changed since preview. Prepare a fresh preview before updating.');
    }
    // Reconcile uncertain PR responses before rejecting a now-stale upstream preview.
    if(r.fork&&!r.update){const found=await gh.findPR(r.repo,`${login}:${submissionBranches(r).code}`,r.branch);if(found){r.pr=prReference(found);await save(prStatus(r.pr));return publicRecord(r);}}
    const blocking=(await submittedRecords(owner,r.revision,gh,store)).find(other=>other.id!==r.id&&!canReplace(other.pr)&&other.pr.number!==r.update?.pr.number);
    if(blocking)throw new HttpError(409,`Pull request #${blocking.pr.number} is ${blocking.pr.merged?'merged':'open'} for this draft revision. Refresh the preview to view it.`);
    if(!r.update){
      const ids=new Set(r.changes.map(c=>c.id));
      for(const other of await store.history(owner)){
        if(other.repo!==r.repo||other.branch!==r.branch||!other.changes.some(c=>ids.has(c.id)))continue;
        await refreshPR(other,gh,store);
        if(other.pr.state==='open'&&!other.pr.merged)throw new HttpError(409,`Pull request #${other.pr.number} is now open for this encounter. Prepare again to update it.`);
      }
    }
    const current=await gh.upstream(r.repo,r.branch);
    if(current.sha!==r.base.sha)throw new HttpError(409,'Upstream changed. Prepare and review a fresh preview before creating the PR.');
    if(typeof input.title!=='string'||!input.title.trim()||input.title.length>200||/[\r\n\x00-\x1f]/.test(input.title))throw new HttpError(400,'Enter a PR title of 1–200 characters.');
    if(typeof input.introduction!=='string'||input.introduction.length>6000)throw new HttpError(400,'Keep the introduction under 6,000 characters.');
    const rendered=r.evidence.panels.filter(p=>!r.reuse?.[p.id]);
    if(!Array.isArray(input.images)||input.images.length!==rendered.length)throw new HttpError(400,'Generate every screenshot before submitting.');
    const images=new Map();let bytes=0;
    for(const image of input.images){const p=rendered.find(p=>p.id===image.id);if(!p||images.has(image.id))throw new HttpError(400,'Unexpected or duplicate screenshot.');const decoded=validatePNG(image.png,panelSize(p));await validatePixels(decoded,panelSize(p));bytes+=decoded.length;images.set(image.id,image.png);}
    if(bytes>16000000)throw new HttpError(413,'Screenshots exceed 16 MB. Split this into smaller PRs.');
    const imageHash=await digest(stableJSON(input.images));
    if(r.imageHash&&r.imageHash!==imageHash)throw new HttpError(409,'The screenshot set changed after submission began. Restore the submitted preview or prepare a new draft revision.');
    r.imageHash=imageHash;r.title=input.title.trim();r.introduction=input.introduction;
    await save('creating-fork');
    if(!r.fork){r.fork=r.update?.fork??await gh.fork(r.repo,login);await store.save(r);}
    if(!await gh.optional(`/repos/${r.fork}/git/commits/${r.base.sha}`))throw new HttpError(425,'GitHub is still preparing your fork. Retry in a few seconds.');
    await save('uploading-screenshots');
    if(!r.evidenceCommit){
      const entries=[];
      r.imageBlobs??={};
      for(const panel of r.evidence.panels){if(!r.imageBlobs[panel.id]){r.imageBlobs[panel.id]=r.reuse?.[panel.id]?.sha??(await gh.blob(r.fork,images.get(panel.id),'base64')).sha;await store.save(r);}entries.push({path:`${panel.id}.png`,mode:'100644',type:'blob',sha:r.imageBlobs[panel.id]});}
      const manifest=await gh.blob(r.fork,JSON.stringify({submission:r.id,revision:r.revision,base:r.base.sha,evidence:r.evidence,presentation:r.presentation,states:r.states},null,2));
      entries.push({path:'manifest.json',mode:'100644',type:'blob',sha:manifest.sha});
      const tree=await gh.tree(r.fork,entries);r.evidenceCommit=(await gh.commit(r.fork,tree.sha,[],`Map evidence for ${r.title}`)).sha;await store.save(r);
    }
    await gh.ensureRef(r.fork,submissionBranches(r).evidence,r.evidenceCommit);
    await save('committing-code');
    if(!r.afterFiles||!r.base.sources)throw new HttpError(409,'This preview was made by an older helper. Prepare the pull request again.');
    if(!r.codeCommit){const entries=[];for(const [path,text] of Object.entries(r.afterFiles)){if(text===r.base.sources[path])continue;const blob=await gh.blob(r.fork,text);entries.push({path,mode:'100644',type:'blob',sha:blob.sha});}const tree=await gh.tree(r.fork,entries,r.base.tree);r.codeCommit=(await gh.commit(r.fork,tree.sha,r.update?[...new Set([r.update.head,r.base.sha])]:[r.base.sha],r.title)).sha;await store.save(r);}
    if(r.update){
      const live=await gh.pullRequest(r.repo,r.update.pr.number);
      if(live.state!=='open'||live.merged||live.merged_at)throw new HttpError(409,'This PR is no longer open. Prepare a new preview.');
      await gh.advanceRef(r.fork,r.update.headBranch,r.update.head,r.codeCommit);
      await save('updating-pr');
      const pr=await gh.updatePR(r.repo,r.update.pr.number,{title:r.title,body:publicRecord(r).body});
      r.pr=prReference(pr);await save(prStatus(r.pr));return publicRecord(r);
    }
    await gh.ensureRef(r.fork,submissionBranches(r).code,r.codeCommit);
    await save('creating-pr');
    const head=`${login}:${submissionBranches(r).code}`;
    let pr=await gh.findPR(r.repo,head,r.branch);
    if(!pr){try{pr=await gh.createPR(r.repo,{title:r.title,body:publicRecord(r).body,head,base:r.branch,draft:false});}catch(e){pr=await gh.findPR(r.repo,head,r.branch);if(!pr)throw e;}}
    r.pr=prReference(pr);await save(prStatus(r.pr));return publicRecord(r);
  }catch(e){r.status='retry';r.error=e.message;await store.save(r);throw e;}finally{if(updateLocked)await store.unlock(r.update.lockId);await store.unlock(id);}
}
