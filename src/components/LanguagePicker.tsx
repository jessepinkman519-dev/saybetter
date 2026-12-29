import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { LANGUAGES, type Language } from '../data/languages';

type Props = {
  value: string;
  onChange: (code: string) => void;
};

export function LanguagePicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const selected = LANGUAGES.find((language) => language.code === value) ?? LANGUAGES[0];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return LANGUAGES;
    return LANGUAGES.filter(
      (language) =>
        language.name.toLowerCase().includes(q) ||
        language.native.toLowerCase().includes(q) ||
        language.code.toLowerCase().includes(q),
    );
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => searchRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  const toggle = () => {
    setQuery('');
    setOpen((wasOpen) => !wasOpen);
  };

  const choose = (language: Language) => {
    onChange(language.code);
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <div className="lang-picker" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="lang-button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={listId}
        onClick={toggle}
      >
        <span>{selected.name}</span>
        <span className="lang-button-native">{selected.native}</span>
        <ChevronDown size={16} strokeWidth={2.4} aria-hidden="true" />
      </button>

      {open && (
        <div className="lang-menu" id={listId} role="dialog" aria-label="Choose target language">
          <div className="lang-search">
            <Search size={15} aria-hidden="true" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search languages…"
              aria-label="Search languages"
              autoComplete="off"
              spellCheck={false}
            />
            {query && (
              <button type="button" className="lang-search-clear" onClick={() => setQuery('')} aria-label="Clear language search">
                Clear
              </button>
            )}
          </div>
          <ul className="lang-list" role="listbox" aria-label="Languages">
            {filtered.map((language) => {
              const isSelected = language.code === selected.code;
              return (
                <li key={language.code} role="presentation">
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`lang-option${isSelected ? ' is-selected' : ''}`}
                    onClick={() => choose(language)}
                  >
                    <span className="lang-option-name">{language.name}</span>
                    <span className="lang-option-native" lang={language.code}>
                      {language.native}
                    </span>
                    {isSelected && <Check size={15} strokeWidth={2.6} aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
            {filtered.length === 0 && (
              <li className="lang-empty">
                <span>No language matches “{query.trim()}”.</span>
                <button type="button" onClick={() => setQuery('')}>
                  Show all
                </button>
              </li>
            )}
          </ul>
          <div className="lang-count">
            {filtered.length} of {LANGUAGES.length} languages
          </div>
        </div>
      )}
    </div>
  );
}
