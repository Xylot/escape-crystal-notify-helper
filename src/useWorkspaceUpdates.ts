import {useState,type Dispatch,type SetStateAction} from 'react';
import {loadParser} from './parser';
import {fetchBossCatalog} from './core/catalog.mjs';
import {fetchLocationCatalog} from './core/locations.mjs';
import {fetchDungeonCatalog,retainDungeonLocations} from './core/dungeons.mjs';
import {fetchWikiMapVersion,newestMapVersion} from './core/wiki-map-version.mjs';
import {fetchPluginSources} from './core/plugin/fetch.mjs';
import {checkWiki,pluginHead,readJSON} from './core/workspace-updates.mjs';
import type {Snapshot} from './types';

type Source='plugin'|'wiki';
export type Report={state:'current'|'changed'|'failed'|'partial'; message:string; at:string};
export type Reports=Partial<Record<Source,Report>>;
export type Action=Source|'check';

export function useWorkspaceUpdates(snapshot:Snapshot,setSnapshot:Dispatch<SetStateAction<Snapshot>>,setBusy:(label:string)=>void,setNotice:(text:string)=>void){
  const [reports,setReports]=useState<Reports>({});
  const [running,setRunning]=useState<Action>();
  function report(source:Source,state:Report['state'],message:string){
    const at=new Date().toISOString();
    setReports(prev=>({...prev,[source]:{state,message,at}}));
  }

  async function check(source:Source){
    if(source==='plugin'){
      const sha=await pluginHead();
      if(sha!==snapshot.baseCommit)return report(source,'changed','GitHub is at '+sha.slice(0,7)+'. Sync to load that version.');
    }else{
      const changes=await checkWiki(snapshot);
      if(changes.length)return report(source,'changed','Changes found in the '+changes.join(', ')+'.');
    }
    report(source,'current',source==='plugin'?'The saved commit matches GitHub.':'The lists and map version match the wiki.');
  }

  async function sync(){
    const sha=await pluginHead();
    const plugin=await fetchPluginSources(async(url:string)=>{
      const r=await fetch(url,{signal:AbortSignal.timeout(20000)});
      if(r.status===404)return null;
      if(!r.ok)throw new Error('GitHub returned HTTP '+r.status+'.');
      return r.text();
    },sha);
    setSnapshot(s=>({...s,sources:plugin.sources,baseCommit:sha,pluginFetchedAt:new Date().toISOString(),warnings:plugin.problems}));
    report('plugin','current',sha===snapshot.baseCommit?'Synced. You already had this commit.':'Synced to '+sha.slice(0,7)+'.');
  }

  async function refresh(){
    const parser=await loadParser();
    const [catalog,dungeons,locations,mapVersion]=await Promise.all([
      fetchBossCatalog(parser),fetchDungeonCatalog(parser),fetchLocationCatalog().catch(()=>null),
      fetchWikiMapVersion(readJSON).catch(()=>null)
    ]);
    const fetchedAt=new Date().toISOString();
    const incomplete=[...(!locations?['locations']:[]),...(!mapVersion?['map version']:[])];
    setSnapshot(s=>({...s,wikiFetchedAt:fetchedAt,wikiIncomplete:incomplete,
      wikiMapVersion:newestMapVersion(s.wikiMapVersion,mapVersion),
      dungeons:retainDungeonLocations(dungeons.dungeons,s.dungeons),
      locations:locations?retainDungeonLocations(locations.locations,s.locations):s.locations,
      candidates:retainDungeonLocations(catalog.bosses,s.candidates),
      catalog:{source:catalog.source,revision:catalog.revision,count:catalog.bosses.length,fetchedAt}
    }));
    report('wiki',incomplete.length?'partial':'current',incomplete.length?'Updated the available lists.':'Refreshed the lists and map version.');
  }

  async function perform(action:Action){
    const checking=action==='check';
    setRunning(action);setNotice('');
    setBusy(checking?'Checking for updates':action==='plugin'?'Syncing the plugin':'Refreshing the wiki catalog');
    async function attempt(source:Source){
      try{
        if(checking)await check(source);
        else if(source==='plugin')await sync();
        else await refresh();
      }catch(error){
        const reason=error instanceof TypeError?'Could not connect to '+(source==='plugin'?'GitHub':'the wiki')+'.':(error as Error).message;
        report(source,'failed',reason+' Your saved copy is unchanged.');
      }
    }
    try{
      if(checking)await Promise.all([attempt('plugin'),attempt('wiki')]);
      else await attempt(action);
    }finally{setRunning(undefined);setBusy('')}
  }
  return {reports,running,perform};
}
