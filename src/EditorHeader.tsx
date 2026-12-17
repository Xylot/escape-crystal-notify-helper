import type { Boss } from './types';
import { Icon, type IconName } from './Icons';
import BossPortrait from './BossPortrait';
import type { Section } from './AreaReview';

export type Destination = 'overview' | Section | 'review';
const items: Record<Destination, [string, IconName]> = {
  overview: ['Overview', 'grid'],
  details: ['Details', 'file'],
  coverage: ['Coverage', 'map'],
  entrance: ['Entrance', 'layers'],
  review: ['Review', 'check'],
};

type Props = {
  onWorkspace:()=>void; boss: Boss; name: string; backLabel: string; onBack: () => void;
  onUndo: () => void; onRedo: () => void; canUndo: boolean; canRedo: boolean;
  sources: boolean; toggleSources: () => void;
  steps: Destination[]; active: Destination; onGo: (id: Destination) => void;
  status: string; storageError: boolean; dirty?: boolean; changed?: Section[]; complete?: Destination[];
};

export default function EditorHeader(p: Props) {
  return <header className="editor-bar">
    <div className="editor-identity">
      <button className="editor-return" onClick={p.onBack} aria-label={'Back to ' + p.backLabel}>
        <Icon name="arrow"/><span>{p.backLabel}</span>
      </button>
      <BossPortrait boss={p.boss} compact/>
      <div className="editor-name"><h1 title={p.name}>{p.name || p.boss.name}</h1>
      <span className="editor-status" data-pending={p.dirty||p.storageError} role="status">{p.status}</span></div>
      <div className="editor-tools">
        <button aria-label="Undo" title="Undo" disabled={!p.canUndo} onClick={p.onUndo}>↶</button>
        <button aria-label="Redo" title="Redo" disabled={!p.canRedo} onClick={p.onRedo}>↷</button>
        <button aria-label="Sources" title="Wiki sources" aria-expanded={p.sources} onClick={p.toggleSources}>
          <Icon name="book"/><span>Sources</span>
        </button>
        <button className="phone-more" aria-label="Workspace tools" title="Workspace tools" aria-haspopup="dialog" onClick={p.onWorkspace}>•••<span>More</span></button>
      </div>
    </div>
    <nav className="editor-nav" aria-label="Encounter sections">
      {p.steps.map((id,index) => {
        const [label,icon] = items[id];
        const pending = p.dirty && id === p.active;
        const changed = p.changed?.some(section => section === id);
        const done = p.complete?.includes(id);
        return <button key={id} aria-current={id === p.active ? 'step' : undefined}
          onClick={() => { if (id !== p.active) p.onGo(id); }}>
          {p.complete ? <span className="step-index" data-done={done}>
            {done ? <><Icon name="check" size={14}/><span className="sr-only">Complete</span></> : index + 1}
          </span> : <Icon name={icon}/>}
          {label}
          {(pending || changed) && <span className="change-mark" data-pending={pending}>
            <span className="sr-only">{pending ? 'Unapplied changes' : 'Changed'}</span>
          </span>}
        </button>;
      })}
    </nav>
  </header>;
}
