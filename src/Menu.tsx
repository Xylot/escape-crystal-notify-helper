import { useEffect, useRef, useState, type ReactNode } from 'react';

export default function Menu({ label, trigger, children }: {
  label: string; trigger: ReactNode; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [open]);
  return <div className="tool-menu" ref={root} onKeyDown={e => {
    if (open && e.key === 'Escape') {
      setOpen(false);
      root.current?.querySelector('button')?.focus();
    }
  }}>
    <button aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen(!open)}>{trigger}</button>
    {open && <div className="tool-panel" onClick={e => {
      if ((e.target as HTMLElement).closest('button,a')) setOpen(false);
    }}>{children}</div>}
  </div>;
}
