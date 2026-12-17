import {useEffect, type RefObject} from 'react';
import {Icon} from './Icons';

type Props = {
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (text: string) => void;
  drafts?: boolean;
  all?: boolean;
};

export default function CatalogSearch({inputRef, value, onChange, drafts, all}: Props) {
  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      const input = inputRef.current;
      if (!input || input.closest('[inert]') || event.defaultPrevented) return;
      if (event.key !== '/' || event.ctrlKey || event.altKey || event.metaKey) return;
      if ((event.target as HTMLElement)?.closest('input,select,textarea,[contenteditable],dialog,[role="dialog"]')) return;
      event.preventDefault();
      input.focus();
      input.select();
    }
    document.addEventListener('keydown', focusSearch);
    return () => document.removeEventListener('keydown', focusSearch);
  }, [inputRef]);

  const label = drafts ? 'Search drafts' : 'Search encounters';
  return <div className="lookup">
    <Icon name="search"/>
    <input ref={inputRef} aria-keyshortcuts="/" aria-label={label} type="search"
      placeholder={all ? 'Search library…' : label + '…'} value={value} onChange={e => onChange(e.target.value)}/>
    {value ? <button type="button" className="clear-search" aria-label={drafts ? 'Clear draft search' : 'Clear encounter search'}
      onClick={() => { onChange(''); inputRef.current?.focus(); }}><Icon name="close" size={16}/></button>
      : <kbd aria-hidden="true">/</kbd>}
  </div>;
}
