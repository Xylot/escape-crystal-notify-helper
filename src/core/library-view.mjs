// How the library chooses and pages its cards: the coverage tabs, the
// encounters set aside as not planned, and how many cards show at a time.

export const NOT_PLANNED_STORAGE = 'escape-crystal-not-planned:v1';
export const PAGE_SIZE_STORAGE = 'escape-crystal-library-page:v1';
/** Cards shown at a time; 0 shows every match. */
export const PAGE_SIZES = [24, 48, 96, 0];
export const DEFAULT_PAGE_SIZE = 24;

/**
 * True when an encounter belongs in this tab. An encounter set aside as not
 * planned shows only in the Not planned tab and, while it has a draft, in My
 * drafts; once the plugin supports it, it shows as usual again.
 * @param {{filter: string, supported: boolean, draft: boolean, hasMaps: boolean, hasEntry: boolean, notPlanned: boolean}} state
 */
export function inTab({filter, supported, draft, hasMaps, hasEntry, notPlanned}) {
  const setAside = notPlanned && !supported;
  if (filter === 'notPlanned') return setAside;
  if (filter === 'drafts') return draft;
  if (setAside) return false;
  if (filter === 'supported') return supported;
  if (filter === 'new') return !supported;
  if (filter === 'unresolved') return !hasMaps && !hasEntry;
  return true;
}

/** The saved list of not-planned encounter IDs, or none. */
/** @param {Pick<Storage, 'getItem'>} storage @returns {string[]} */
export function readNotPlanned(storage) {
  try {
    const value = JSON.parse(storage.getItem(NOT_PLANNED_STORAGE) || '[]');
    return Array.isArray(value) ? value.filter(id => typeof id === 'string') : [];
  } catch { return []; }
}

/** The saved number of cards to show at a time, or the default. */
/** @param {Pick<Storage, 'getItem'>} storage @returns {number} */
export function readPageSize(storage) {
  try {
    const value = Number(storage.getItem(PAGE_SIZE_STORAGE));
    return PAGE_SIZES.includes(value) && storage.getItem(PAGE_SIZE_STORAGE) !== null ? value : DEFAULT_PAGE_SIZE;
  } catch { return DEFAULT_PAGE_SIZE; }
}

/** How many cards to show when the list starts over: every match for a page size of 0. */
/** @param {number} pageSize */
export const firstLimit = pageSize => pageSize === 0 ? Infinity : pageSize;
/** How many cards to show after one more page. */
/** @param {number} limit @param {number} pageSize */
export const nextLimit = (limit, pageSize) => limit + firstLimit(pageSize);
