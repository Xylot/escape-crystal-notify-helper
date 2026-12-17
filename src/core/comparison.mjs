import {stateLines} from './pr-states.mjs';

const details = new Set(['Name','Dangerous for','Teleport disabled','Crystal limit','Side panel icon','Removed by quest']);
const coverage = new Set(['Only inside an instance','Regions','Warns only in chunks','Never warns in chunks','Floor rules']);
const lists = new Set(['Regions','Warns only in chunks','Never warns in chunks','Entrance regions','Entrance warns only in chunks','Detection chunks','Only while the player is in','Only while carrying','Entrance IDs']);

function settings(state) {
  const values = new Map();
  if (!state) return values;
  for (const [label,value] of stateLines(state)) {
    if (label === 'Kept as written') continue;
    if (label === 'Entrance') {
      const entrance = state.entrance;
      values.set('Entrance layout', entrance ? value.split(' · ')[0] : 'None');
      if (entrance) {
        values.set('Entrance type', entrance.kind.replaceAll('_',' ').toLowerCase());
        values.set('Entrance IDs', entrance.ids.join(', ') || 'None');
      }
    } else if (label === 'Removed by quest') {
      values.set(label,state.untilQuest ?? 'None');
    } else if (label === 'Entrance warns only in chunks' && state.entrance?.onlyEntranceWarns) {
      values.set(label,'Only the entrance warns');
    } else {
      values.set(label,value || 'None');
    }
  }
  return values;
}

// Iterate both sides so clearing an entrance also shows its removed settings.
// Keep the full lists and expose the precise subset that changed.
export function comparisonRows({before,after}) {
  const old = settings(before), next = settings(after);
  return [...new Set([...old.keys(),...next.keys()])].map(label=>{
    const from = old.get(label), to = next.get(label);
    const section = details.has(label)?'details':coverage.has(label)?'coverage':'entrance';
    const list = lists.has(label) && from && to && from!==to;
    const removed = new Set(list ? from.split(', ') : []);
    const added = new Set(list ? to.split(', ') : []);
    for(const id of removed) if(added.has(id)){removed.delete(id);added.delete(id);}
    return {label,section,from,to,changed:from!==to,removed:[...removed],added:[...added]};
  });
}
