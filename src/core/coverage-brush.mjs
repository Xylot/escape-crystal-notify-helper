import {chunkRegion} from './drafts.mjs';

// What one click on a chunk does to an area's coverage. Plugin semantics:
// once any warn chunks are set, only those chunks warn; excluded chunks never warn.

const sorted = values => [...new Set(values)].sort((a, b) => a - b);

/**
 * The change for clicking chunk `id` with the warn or exclude brush, or a
 * message saying why the click can't apply.
 * @param {import('../types').Draft} draft @param {'warn'|'exclude'} brush @param {number} id
 * @returns {Partial<import('../types').Draft>|string}
 */
export function brushChunk(draft, brush, id) {
  const region = chunkRegion(id), warn = draft.warnChunks ?? [], exclude = draft.excludeChunks ?? [];
  if (brush === 'warn') {
    const next = warn.includes(id) ? warn.filter(n => n !== id) : sorted([...warn, id]);
    return {warnChunks: next.length ? next : null, excludeChunks: exclude.filter(n => n !== id), regions: sorted([...draft.regions, region])};
  }
  if (!draft.regions.includes(region)) return `Add region ${region} before excluding chunks in it.`;
  const kept = warn.filter(n => n !== id);
  // With no warn chunks left the whole region would warn again: the opposite of excluding.
  if (draft.warnChunks && warn.includes(id) && !kept.length) return 'This is the only chunk that warns. Choose another chunk to warn first, or clear the chunks to warn in whole regions.';
  const next = exclude.includes(id) ? exclude.filter(n => n !== id) : sorted([...exclude, id]);
  return {excludeChunks: next, warnChunks: draft.warnChunks ? kept : null};
}

