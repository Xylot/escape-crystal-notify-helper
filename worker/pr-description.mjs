import {coverageOnly} from '../src/core/plugin/types.mjs';
import {itemIconId, itemIconName} from '../src/core/item-icon.mjs';
import {moidImage} from '../src/core/moid-images.mjs';
import {stateLines} from '../src/core/pr-states.mjs';

const md = value => String(value).replace(/[\\`*_{}[\]<>()!#|]/g, '\\$&').replace(/[\r\n]+/g, ' ');
const html = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** One state of one area, as Markdown for the PR description. */
export function stateBody(record, state, images) {
  let text = '';
  const lines = stateLines(state);
  const summary = ['Name', 'Dangerous for', 'Only inside an instance', 'Crystal limit', 'Entrance'];
  for (const [label, value] of lines.filter(([label]) => summary.includes(label))) text += `- ${label}: ${md(value)}\n`;
  if (!coverageOnly(state)) {
    const pet = record.presentation?.[state.id]?.pet, iconId = itemIconId(state.icon);
    text += `\n### Side panel icon: ${md(itemIconName(state.icon, pet))}\n\n`;
    text += iconId ? `![Side panel icon](https://static.runelite.net/cache/item/icon/${iconId}.png)\n\n` : state.icon ? 'Icon unavailable for this item constant.\n\n' : 'Not configured.\n\n';
    if (pet?.itemId === iconId) text += `[Pet name and inventory ID: OSRS Wiki](${pet.source}?oldid=${pet.revision})\n\n`;
    text += '### Entrance model\n\n';
    const models = record.presentation?.[state.id]?.images ?? [];
    for (const id of models) { const image = moidImage(id); text += `<a href="${image.source}"><img src="${image.url}" alt="Entrance model reference" width="180" /></a>\n`; }
    if (!models.length) text += 'No model reference selected.\n';
  }
  text += '\n### Region and chunk screenshots\n\n';
  for (const p of record.evidence.panels.filter(p => p.bossId === state.id)) text += `![${md(state.name)} ${md(p.label ?? p.kind)}](${images[p.id]})\n\n`;
  text += '<details>\n<summary>Every setting</summary>\n\n';
  text += `- Area ID: ${md(state.id)}\n`;
  for (const [label, value] of lines.filter(([label]) => !summary.includes(label))) text += `- ${label}: ${md(value)}\n`;
  if (state.preserved.length) text += '\nKept as written:\n\n<pre>' + html(state.preserved.join('\n')) + '</pre>\n';
  text += '\n### Wiki sources\n\n' + (record.evidence.sources[state.id] ?? []).map((url, i) => `- [Wiki source ${i + 1}](${url})`).join('\n');
  return text + '\n\n</details>';
}
