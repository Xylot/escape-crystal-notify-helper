import {itemIcon} from './core/item-icon.mjs';
import {useEffect,useRef,useState} from 'react';
import type {Boss,Draft} from './types';
import {loadParser} from './parser';
import {resolvePetIcon,canApplyPetLookup} from './core/pet-icons.mjs';
import {isEncounter} from './core/plugin/types.mjs';

type PetMatch={name:string;itemId:string;source:string};
/** Finds the encounter's pet on the wiki, to suggest its inventory item as the side panel icon. */
export function usePetLookup(boss:Boss,draft:Draft,update:(change:Partial<Draft>)=>void,autofill=true) {
  const latest=useRef({draft,update});latest.current={draft,update};
  const editRevision=useRef(0),request=useRef(0);
  const [match,setMatch]=useState<PetMatch|null>(null);
  const [lookup,setLookup]=useState<{busy?:boolean;message:string;source?:string}>({message:''});
  async function findPet(replace=false) {
    const serial=++request.current,revision=editRevision.current;
    setLookup({busy:true,message:'Looking up the pet’s item ID…'});
    try {
      const result=await resolvePetIcon(await loadParser(),boss.wikiTitle);
      if(serial!==request.current)return;
      if(result.status==='found'){
        setMatch({name:result.name,itemId:itemIcon(result.itemId),source:result.source!});
        if((autofill||replace)&&canApplyPetLookup(revision,editRevision.current,latest.current.draft.icon,replace))latest.current.update({icon:itemIcon(result.itemId)});
        setLookup({message:`Found ${result.name} · item ${result.itemId}`,source:result.source});
      }else setLookup({message:result.status==='ambiguous'?'Several pet items match this encounter. Enter an item ID.':'No pet was found for this encounter. Enter an item that represents it.'});
    }catch{if(serial===request.current)setLookup({message:'The wiki lookup is unavailable. Try again, or enter an item ID.'});}
  }
  useEffect(()=>{
    setMatch(null);
    if(!isEncounter(draft))return;
    void findPet();
    return()=>{request.current++;};
  },[draft.id,boss.wikiTitle,autofill]);
  const editIcon=(value:string)=>{editRevision.current++;update({icon:value.trim()||null});};
  return {match,lookup,findPet,editIcon};
}
