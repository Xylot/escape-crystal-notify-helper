import {bossKey} from './catalog.mjs';
import {encounterExclusion} from './library.mjs';
import {wikiTitle} from './wiki.mjs';

export function importTitle(input) {
  const title = wikiTitle(input.trim().split('#')[0]).trim();
  if (!title || title.length > 250 || !bossKey(title)) throw new Error('Enter a wiki page name or article URL.');
  const reason = encounterExclusion({name:title});
  if (reason) throw new Error(title + ' doesn’t need its own area. ' + reason);
  return title;
}

export function samePage(row, title) {
  const key = bossKey(title);
  return !!key && [row.name, row.wikiTitle].some(name => name && bossKey(name) === key);
}

export function findPages(rows, title, type) {
  const key = bossKey(title);
  if (!key) return [];
  const ranked = [];
  for (const row of rows) {
    const score = Math.min(...[row.name, row.wikiTitle].filter(Boolean).map(name => {
      const value = bossKey(name);
      return value === key ? 0 : value.startsWith(key) ? 1 : value.includes(key) ? 2 : 3;
    }));
    if (score < 3) ranked.push({row, rank: score * 2 + Number(row.type !== type)});
  }
  return ranked.sort((a,b) => a.rank - b.rank).map(hit => hit.row);
}

export function suggestedType(rows, title, fallback) {
  const exact = rows.filter(row => samePage(row, title));
  return exact.find(row => row.type === fallback)?.type ?? exact[0]?.type ?? fallback;
}
