import {useEffect,useRef,useState} from 'react';
import type {Draft} from './types';
import type {Destination} from './EditorHeader';

export type Activity=Record<string,{step?:Destination; edited?:number; visited?:number}>;
const key='escape-crystal-draft-activity:v1';

// Keep navigation out of proposal data, undo history and the large snapshot write.
export function useDraftActivity(drafts:Record<string,Draft>, ready:boolean, active:string|null, step:Destination){
  const [activity,setActivity]=useState<Activity>(()=>{
    try{return JSON.parse(localStorage.getItem(key)??'{}')??{}}catch{return {}}
  });
  const previous=useRef<Record<string,Draft>|null>(null);
  // A restored draft retains its place after discard and undo.
  const history=useRef(new WeakMap<Draft,Activity[string]>());
  useEffect(()=>{
    if(!ready)return;
    const before=previous.current;
    previous.current=drafts;
    const now=Date.now();
    const next:Activity={};
    for(const [id,draft] of Object.entries(drafts)){
      const restored=history.current.get(draft);
      const edited=before&&before[id]!==draft&&!restored;
      next[id]={...(restored??activity[id]),...(edited?{edited:now}:{}),...(active===id?{visited:now,step}:{})};
      history.current.set(draft,next[id]);
    }
    setActivity(next);
  },[ready,drafts,active,step]);
  useEffect(()=>{
    if(ready)try{localStorage.setItem(key,JSON.stringify(activity))}catch{/* The workspace has its own storage warning. */}
  },[ready,activity]);
  return activity;
}
