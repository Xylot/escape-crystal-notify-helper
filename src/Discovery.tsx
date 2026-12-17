import {Feedback} from './Feedback';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Boss, Draft } from './types';
import { Icon } from './Icons';
import Menu from './Menu';
import BossPortrait from './BossPortrait';
import { PAGE_SIZES, firstLimit, nextLimit } from './core/library-view.mjs';

type Props = {
  bosses: Boss[]; onSelect: (boss: Boss) => void; drafts: Record<string, Draft>;
  search: string; setSearch: (value: string) => void; filter: string; setFilter: (value: string) => void;
  category: string; setCategory: (value: string) => void; categories: string[];
  workspace:()=>void; onImport: () => void;
  total: number; unsupported: number; supportedCount: number; hiddenMatches:number;
  /** Encounters that match the search outside the current tab and collection. */
  otherMatches?: number;
  /** Encounters set aside as not planned, and how many of them still need coverage. */
  notPlanned: Set<string>; notPlannedCount: number; onToggleNotPlanned: (id: string) => void;
  /** Link a row to the plugin area that already covers it, or remove that link. */
  onLink: (boss: Boss) => void; onUnlink: (id: string) => void;
  /** Cards shown at a time (0 for all) and how many show now, kept while an area is open. */
  pageSize: number; setPageSize: (size: number) => void; limit: number; setLimit: (limit: number | ((limit: number) => number)) => void;
  sort: string; setSort: (sort: string) => void; layout: 'grid' | 'list'; setLayout: (layout: 'grid' | 'list') => void;
};
export default function Discovery(p: Props) {
  const { layout, setLayout, sort, setSort, limit, setLimit } = p;
  // A new search, tab, collection or order starts the list over; coming back from an area doesn't.
  const listKey = `${p.search}|${p.filter}|${p.category}|${sort}`, lastKey = useRef(listKey);
  useEffect(() => { if (lastKey.current !== listKey) { lastKey.current = listKey; setLimit(firstLimit(p.pageSize)); } }, [listKey]);
  const sorted = useMemo(() => [...p.bosses].sort((a, b) => sort === 'locations' ? b.maps.length - a.maps.length || a.name.localeCompare(b.name) : a.name.localeCompare(b.name)), [p.bosses, sort]);
  const core = p.filter === 'all' && !p.search.trim();
  const tabs = [['all', 'All encounters'], ['new', 'Needs coverage'], ['supported', 'Supported'], ['unresolved', 'Needs locations'], ['notPlanned', 'Not planned']];
  const collection=core&&p.category==='all'?'Core':p.category==='places'?'Places':p.category==='encounters'?'Bosses & raids':['full','all'].includes(p.category)?'':p.category;
  const [filtersOpen,setFiltersOpen]=useState(false);
  const controls = useRef<HTMLDivElement>(null);
  const lookup = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== '/' || event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented) return;
      if ((event.target as HTMLElement)?.closest('input,select,textarea,[contenteditable],dialog,[role="dialog"]')) return;
      if (lookup.current?.closest('[inert]')) return;
      event.preventDefault();
      lookup.current?.focus();
      lookup.current?.select();
    }
    document.addEventListener('keydown', focusSearch);
    return () => document.removeEventListener('keydown', focusSearch);
  }, []);
  const controlsKey = listKey + '|' + layout + '|' + p.pageSize;
  const previousControls = useRef(controlsKey);
  useEffect(() => {
    if (controlsKey === previousControls.current) return;
    previousControls.current = controlsKey;
    const bar = controls.current;
    if (bar && window.scrollY > bar.offsetTop) window.scrollTo({top: Math.max(0,bar.offsetTop - 72), behavior: 'instant'});
  }, [controlsKey]);
  const reset = () => { p.setSearch(''); p.setCategory('full'); p.setFilter('all'); };
  return <section className="atlas" aria-label="Encounter library">
    <header className="valley">
      <h1>Encounter library</h1>
        <div className="totals" aria-label="Library overview">
          <span><Icon name="layers"/><b>{p.total}</b> encounters</span>
          <span><Icon name="shield"/><b>{p.supportedCount}</b> supported</span>
          <span><Icon name="map"/><b>{p.unsupported}</b> need coverage</span>
        </div>
      <button onClick={p.onImport}><Icon name="plus"/>Add encounter</button>
    </header>
    <div id="encounters" className="catalog">
      <div ref={controls}>
      <div className="catalog-controls" data-expanded={filtersOpen}>
      <select className="mobile-coverage" aria-label="Filter by coverage" value={p.filter} onChange={e=>p.setFilter(e.target.value)}>
        {tabs.map(([value,label])=><option key={value} value={value}>{value==='all'?'All coverage statuses':label}</option>)}
      </select>
      <nav className="coverage-tabs" aria-label="Filter by coverage">
        {tabs.map(([value, label]) => <button key={value} aria-pressed={p.filter === value} onClick={() => p.setFilter(value)}>
          {label}{value === 'notPlanned' && p.notPlannedCount > 0 && ' (' + p.notPlannedCount + ')'}
        </button>)}
      </nav>
      <div className="filters">
        <label className="lookup"><Icon name="search"/>
          <input ref={lookup} aria-keyshortcuts="/" aria-label="Search encounters" type="search" placeholder="Search encounters…" value={p.search} onChange={e => p.setSearch(e.target.value)}/>
          {!p.search && <kbd aria-hidden="true">/</kbd>}
        </label>
        <button className="phone-filter" aria-label="Filters" aria-expanded={filtersOpen} onClick={()=>setFiltersOpen(v=>!v)}><Icon name="layers" size={16}/>Filters{!filtersOpen&&(!['all','full'].includes(p.category)||sort!=='name')?' •':''}</button>
        <select aria-label="Encounter category" value={!core && p.category === 'all' ? 'full' : p.category} onChange={e => p.setCategory(e.target.value)}>
          {core && <option value="all">Core encounters</option>}
          <option value="full">All categories</option>
          <option value="encounters">Bosses &amp; raids</option>
          <option value="places">Dungeons, minigames &amp; areas</option>
          {p.categories.map(c => <option key={c}>{c}</option>)}
        </select>
        <select aria-label="Sort encounters" value={sort} onChange={e => setSort(e.target.value)}>
          <option value="name">Name A–Z</option><option value="locations">Locations first</option>
        </select>
        <div className="layout-buttons" aria-label="Display layout">
          {(['grid','list'] as const).map(mode => <button key={mode} aria-label={mode === 'grid' ? 'Grid view' : 'List view'} aria-pressed={layout === mode} onClick={() => setLayout(mode)}><Icon name={mode}/></button>)}
        </div>
      </div>
      </div>
      <div className="match-count">
        <span role="status">{p.bosses.length + (p.bosses.length === 1 ? ' encounter' : ' encounters')}{collection&&<span className="phone-label"> · {collection}</span>}</span>
        {(p.search || !['all','full'].includes(p.category) || p.filter!=='all') &&
          <button className="clear-filters" onClick={()=>{p.setSearch('');p.setCategory('all');p.setFilter('all');}}>Clear filters <Icon name="close" size={14}/></button>}
        <select aria-label="Encounters shown at a time" value={p.pageSize} onChange={e => p.setPageSize(Number(e.target.value))}>
          {PAGE_SIZES.map(size => <option key={size} value={size}>{size ? 'Show ' + size : 'Show all'}</option>)}
        </select>
      </div>
      <div className={'entries ' + layout}>
        {sorted.slice(0, limit).map(b => {
          const supported = !!b.entry || !!b.supportedBy?.length;
          const saved = p.drafts[b.id], aside = p.notPlanned.has(b.id);
          const status = saved ? 'Draft saved' : b.linkedTo ? 'Covered by ' + b.supportedBy?.[0]?.name : supported ? 'Supported' : aside ? 'Not planned' : 'Needs coverage';
          return <article className="entry" key={b.id}>
            <button id={'encounter-' + b.id} className="entry-open" onClick={() => p.onSelect(b)}>
              <BossPortrait boss={b}/>
              <span className={'coverage ' + (saved ? 'saved' : supported ? 'covered' : aside ? 'aside' : '')}>
                <span className="dot"/>{status}
              </span>
              <span className="entry-info">
                <span>{b.wikiArea ?? b.categories?.[0] ?? 'Encounter'}{b.maps.length > 0 && ' · ' + b.maps.length + (b.maps.length === 1 ? ' location' : ' locations')}</span>
                <strong>{b.name}</strong>
              </span>
              <Icon name="arrow" size={18}/>
            </button>
            {(!supported || b.linkedTo) && <Menu label={'Actions for ' + b.name} trigger="•••">
              {b.linkedTo && <button onClick={() => p.onUnlink(b.id)}>Unlink</button>}
              {!supported && !aside && <button onClick={() => p.onLink(b)}>Covered by…</button>}
              {!supported && <button onClick={() => p.onToggleNotPlanned(b.id)}>{aside ? 'Restore' : 'Not planned'}</button>}
            </Menu>}
          </article>;
        })}
      </div>
      </div>
      {!p.bosses.length&&(
        !p.total?<Feedback icon="layers" title="The library is empty" detail="Open Workspace tools to sync the plugin and refresh the wiki, or add a page by name.">
          <button onClick={p.workspace}>Open workspace tools</button><button onClick={p.onImport}>Add from the wiki</button>
        </Feedback>
        :p.otherMatches?<Feedback icon="search" title="No matches in this view" detail={p.otherMatches+(p.otherMatches===1?' encounter matches':' encounters match')+' your search in the full library.'}>
          <button onClick={()=>{p.setCategory('all');p.setFilter('all')}}>Show in All encounters <Icon name="arrow" size={16}/></button>
        </Feedback>
        :p.hiddenMatches?<Feedback icon="search" title="Found in Not planned" detail="These encounters were set aside. Open the list to review or restore them.">
          <button onClick={()=>{p.setCategory('all');p.setFilter('notPlanned')}}>View not planned</button>
        </Feedback>
        :p.search.trim()?<Feedback icon="search" title={'No results for “'+p.search.trim()+'”'} detail="Try a shorter name or search the OSRS Wiki to add a missing encounter.">
          <button onClick={()=>{p.setSearch('');lookup.current?.focus()}}>Clear search</button>
          <button onClick={p.onImport}>Find on the wiki <Icon name="search" size={16}/></button>
        </Feedback>
        :p.filter==='notPlanned'&&!p.notPlannedCount?<Feedback title="Nothing set aside" detail="Choose Not planned from an encounter’s menu to move it here. You can restore it at any time.">
          <button onClick={reset}>Browse all encounters</button>
        </Feedback>
        :<Feedback icon="layers" title="No encounters in this view" detail="See all collections and coverage statuses together.">
          <button onClick={reset}>Browse all encounters</button>
          {!!p.notPlannedCount&&<button onClick={()=>{p.setCategory('all');p.setFilter('notPlanned')}}>View not planned</button>}
        </Feedback>
      )}
      {sorted.length > limit && <div className="more-results"><div className="load-more-actions"><button onClick={() => setLimit(n => nextLimit(n, p.pageSize))}>Show {p.pageSize ? `${Math.min(p.pageSize, sorted.length - limit)} more` : 'all'} <Icon name="plus" size={16}/></button>{p.pageSize !== 0 && <button className="all-results" onClick={() => setLimit(Infinity)}>Show all {sorted.length}</button>}</div><span>Showing {Math.min(limit, sorted.length)} of {sorted.length}</span></div>}
    </div><footer><a href={p.category==='Dungeons'?'https://oldschool.runescape.wiki/w/List_of_dungeons':p.category==='Areas'?'https://oldschool.runescape.wiki/w/Category:Locations':'https://oldschool.runescape.wiki/w/Boss'} target="_blank" rel="noreferrer">Encounter data, maps and portraits · OSRS Wiki <Icon name="external" size={12}/></a></footer>
  </section>;
}
