import {moidImage} from './moid-images.mjs';
import {typeOf, coverageOnly} from './plugin/types.mjs';
import {cleanPetReference} from './item-icon.mjs';

export function encounterScope(boss) {
  const type=typeOf(boss);
  if(type==='DUNGEON')return 'dungeon';
  if(type==='MINIGAME')return 'minigame';
  if(type==='AREA')return 'area';
  if(type==='RAID')return 'raid';
  const category = (boss.categories ?? []).join(' ');
  if (/raid|Chambers of Xeric|Theatre of Blood|Tombs of Amascut/i.test(category) || /^(Chambers of Xeric|Theatre of Blood|Tombs of Amascut)$/i.test(boss.name)) return 'raid';
  if (/minigame/i.test(category)) return 'minigame';
  if (/dungeon/i.test(category)) return 'dungeon';
  if (/quest/i.test(category)) return 'quest';
  if (/event/i.test(category)) return 'event';
  return 'boss';
}

// Presentation metadata never enters the generated Java or proposal payload.
export function cleanPresentation(changes, input = {}) {
  const output = {}; let count = 0;
  for (const c of changes) {
    const item = input[c.id] ?? {}, scope = item.scope ?? encounterScope(c);
    if (!['boss','raid','minigame','dungeon','area','quest','event'].includes(scope)) throw new Error('Unsupported encounter category.');
    const ids = item.images ?? [],beforeIds=c.baseRaw?item.beforeImages??[]:[];
    const coverage=coverageOnly(c);
    for(const list of [ids,beforeIds])if (!Array.isArray(list) || list.length > 128 || list.some(id => typeof id !== 'string' || !/^\d{1,9}$/.test(id))) throw new Error('Invalid entrance model references.');
    count += ids.length+beforeIds.length;
    if (count > 256) throw new Error('Split contributions with more than 256 model images into smaller PRs.');
    if(coverage&&(ids.length||beforeIds.length))throw new Error('Dungeons, minigames and areas don’t have entrance model references.');
    const pet=coverage?undefined:cleanPetReference(item.pet);
    output[c.id] = {scope:coverage?encounterScope(c):scope, images: [...new Set(ids.map(id => moidImage(id).id))],...(c.baseRaw?{beforeImages:[...new Set(beforeIds.map(id=>moidImage(id).id))]}:{}),...(pet?{pet}:{})};
  }
  return output;
}

export function defaultPRText(changes, presentation, names = {}) {
  const scopes = [...new Set(changes.map(c => presentation[c.id].scope))];
  const scope = scopes.length === 1 ? scopes[0] : 'encounter';
  const allNew = changes.every(c => c.action === 'add'), allExisting = changes.every(c => c.action !== 'add');
  const action = allNew ? 'add' : allExisting ? 'update' : 'add and update';
  const list = changes.map(c => names[c.id] ?? c.fields?.name ?? c.id).join(', ');
  const descriptionNames=list.replace(/[\\`*_{}[\]<>()!#|]/g,'\\$&').replace(/[\r\n]+/g,' ');
  const title = `feat(${scope}): ${action} ${list}`;
  return {
    title: title.length <= 200 ? title : `feat(${scope}): ${action} ${changes.length} encounters`,
    introduction: `${allNew ? 'Adds' : allExisting ? 'Updates' : 'Adds and updates'} Escape Crystal coverage for ${descriptionNames}.`,
  };
}
