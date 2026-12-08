import {useEffect,useState} from 'react';
import {AREAS_PATH} from './core/plugin/layout.mjs';

type Options={entranceId?:(id:string,kind:string)=>string;resolveId?:unknown};
type Module=typeof import('./core/export-options.mjs');
let loading:Promise<Module>|null=null;

/** The shared export options module. Its ID tables are large, so it loads on first use. */
export function loadExportOptions(){
  loading??=import('./core/export-options.mjs').catch(error=>{loading=null;throw error;});
  return loading;
}

/**
 * The ID handling the PR worker uses, once loaded: numeric entrance IDs written
 * as constants, and the shared-entrance check seeing through them. Until then
 * the checks run without it, and the result settles a moment later.
 */
export function useExportOptions(snapshot:{sources?:Record<string,string>}):Options{
  const source=snapshot.sources?.[AREAS_PATH]??null;
  const [module,setModule]=useState<Module|null>(null);
  useEffect(()=>{let live=true;loadExportOptions().then(m=>{if(live)setModule(m);}).catch(()=>{});return()=>{live=false;};},[]);
  return module&&source?module.exportOptions(source) as Options:{};
}
