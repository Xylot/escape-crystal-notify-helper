import { useEffect, useMemo, useRef, useState } from 'react';
import { areaType } from './core/plugin/types.mjs';
import { bossKey } from './core/catalog.mjs';
import type { Area, Boss } from './types';

/** Choose the plugin area that already covers a library row, suggested areas first. */
export default function LinkAreaDialog({ row, areas, suggestions, onLink, onClose }: {
  row: Boss; areas: Area[]; suggestions: { area: Area; reason: string }[];
  onLink: (areaId: string) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => { search.current?.focus(); }, []);
  useEffect(() => { const close = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', close); return () => window.removeEventListener('keydown', close); }, [onClose]);
  const matches = useMemo(() => {
    const key = bossKey(query);
    return areas.filter(a => a.id !== row.id && (!key || bossKey(a.name).includes(key) || a.id.toLowerCase().includes(query.trim().toLowerCase())))
      .sort((a, b) => a.name.localeCompare(b.name)).slice(0, 60);
  }, [areas, query, row.id]);
  const choice = (area: Area, reason?: string) => <li key={area.id}><button onClick={() => onLink(area.id)}>
    <span><strong>{area.name}</strong><small>{areaType(area.type)?.label} · {area.id}{reason ? ` · ${reason}` : ''}</small></span><span className="link-choice-action">Link</span>
  </button></li>;
  return <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-labelledby="link-title" className="modal link-area-dialog">
    <button className="close" onClick={onClose} aria-label="Close">×</button>
    <div className="eyebrow">ALREADY COVERED</div><h2 id="link-title">Which area covers {row.name}?</h2>
    <p>Link it to the plugin area that already warns there. It then shows as supported in your library. The link is saved in this browser only.</p>
    {suggestions.length > 0 && !query && <><h3>Suggested</h3><ul className="link-choices">{suggestions.map(s => choice(s.area, s.reason))}</ul></>}
    <label className="field"><span>{suggestions.length && !query ? 'Or search every plugin area' : 'Search every plugin area'}</span><input ref={search} type="search" value={query} placeholder="Area name or ID…" onChange={e => setQuery(e.target.value)}/></label>
    {query && <ul className="link-choices">{matches.map(area => choice(area))}{!matches.length && <li className="muted">No plugin area matches.</li>}</ul>}
  </section></div>;
}
