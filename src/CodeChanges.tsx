import {useMemo} from 'react';
import {reviewDiff} from './core/review-diff.mjs';
import {applyProposal} from './core/plugin/proposal.mjs';
import {AREAS_PATH} from './core/plugin/layout.mjs';
import {proposalPatch} from './core/patch.mjs';
import {draftProposal} from './core/drafts.mjs';
import {useExportOptions} from './useExportOptions';
import type {Draft, Snapshot} from './types';

export function DraftPatch({snapshot,drafts}:{snapshot:Snapshot;drafts:Draft[]}){
  const options=useExportOptions(snapshot);
  const result=useMemo(()=>{
    try{
      const source=snapshot.sources[AREAS_PATH];
      const {files}=applyProposal(source,draftProposal(snapshot,drafts),options);
      return {patch:proposalPatch({[AREAS_PATH]:source},files)};
    }catch(error){return {error:(error as Error).message};}
  },[snapshot,drafts,options]);
  if(result.error)return <p className="export-issue">{result.error}</p>;
  return <><p className="patch-base">Local plugin copy · {snapshot.baseCommit?.slice(0,7)}</p><CodeChanges patch={result.patch??''}/></>;
}

export function CodeChanges({patch}:{patch:string}){
  const files:{path:string;changes:{line:number;kind:string;text:string}[]}[]=useMemo(()=>reviewDiff(patch),[patch]);
  if(!files.length)return <p>No code changes.</p>;
  return <div className="pr-diff">{files.map(file=>{
    const additions=file.changes.filter(line=>line.kind==='added').length;
    return <section key={file.path}>
      <h4>{file.path}</h4>
      <p>{additions} {additions===1?'line':'lines'} added · {file.changes.length-additions} removed</p>
      <pre tabIndex={0}>{file.changes.map((line,index)=><span className={'diff-'+line.kind} key={index}>
        <span className="diff-line-number">{line.line}</span>{line.kind==='added'?'+':'−'} {line.text}
      </span>)}</pre>
    </section>;
  })}</div>;
}
