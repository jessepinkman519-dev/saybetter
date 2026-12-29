import { useEffect, useRef } from 'react';
import { History, Trash2, X } from 'lucide-react';
import { findLanguage } from '../data/languages';
import { TONES } from '../lib/coach';
import { timeAgo, type HistoryItem } from '../lib/history';

type Props = {
  open: boolean;
  items: HistoryItem[];
  onPick: (item: HistoryItem) => void;
  onClear: () => void;
  onClose: () => void;
};

export function RecentModal({ open, items, onPick, onClear, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => closeRef.current?.focus(), 40);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(timer);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="how-modal recent-modal" role="dialog" aria-modal="true" aria-labelledby="recent-title">
        <div className="how-head">
          <div>
            <span className="eyebrow">Saved in this browser</span>
            <h2 id="recent-title">Recent asks</h2>
          </div>
          <button ref={closeRef} type="button" className="icon-btn how-close" onClick={onClose} aria-label="Close recent asks">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {items.length === 0 ? (
          <div className="recent-empty">
            <p>No recent asks yet. Speak or type a request, and it will show up here.</p>
          </div>
        ) : (
          <div className="recent-list">
            {items.map((item) => (
              <button
                key={`${item.target}|${item.text}`}
                type="button"
                className="recent-item"
                onClick={() => onPick(item)}
              >
                <span className="recent-item-text">{item.text}</span>
                <span className="recent-item-meta">
                  <History size={11} aria-hidden="true" />
                  {findLanguage(item.target).name} · {TONES.find((tone) => tone.value === item.tone)?.label ?? 'Clear'} ·{' '}
                  {timeAgo(item.at)}
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="recent-foot">
          <p className="recent-hint">Only this browser keeps these. Nothing is sent to a server.</p>
          {items.length > 0 && (
            <button type="button" className="recent-clear" onClick={onClear}>
              <Trash2 size={13} aria-hidden="true" /> Clear all
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
