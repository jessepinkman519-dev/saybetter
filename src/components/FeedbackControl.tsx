import { useState, type FormEvent } from 'react';
import { Check, LoaderCircle, ThumbsDown, ThumbsUp, X } from 'lucide-react';

type Props = {
  source: 'ai' | 'builtin';
  target: string;
  category: string;
};

type Vote = 'up' | 'down';

export function FeedbackControl({ source, target, category }: Props) {
  const [vote, setVote] = useState<Vote | null>(null);
  const [feedbackId, setFeedbackId] = useState<number | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState('');
  const [noteSent, setNoteSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function postFeedback(body: Record<string, unknown>): Promise<{ id?: number } | null> {
    const response = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => null)) as { id?: number; error?: string } | null;
    if (!response.ok) throw new Error(data?.error || 'Could not save your feedback. Try again.');
    return data;
  }

  async function voteNow(choice: Vote) {
    if (sending || vote) return;
    setError(null);
    setSending(true);
    try {
      const data = await postFeedback({ helpful: choice === 'up', source, target, category });
      setVote(choice);
      setFeedbackId(typeof data?.id === 'number' ? data.id : null);
    } catch (voteError) {
      setError(voteError instanceof Error ? voteError.message : 'Could not save your vote. Try again.');
    } finally {
      setSending(false);
    }
  }

  async function submitNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = note.trim();
    if (!trimmed || !feedbackId || sending) return;
    setSending(true);
    setError(null);
    try {
      await postFeedback({ id: feedbackId, note: trimmed });
      setNoteSent(true);
      setNoteOpen(false);
      setNote('');
    } catch (noteError) {
      setError(noteError instanceof Error ? noteError.message : 'Could not save your note. Try again.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="feedback">
      <div className="feedback-main">
        <span className="feedback-label">Was this ask helpful?</span>
        <div className="feedback-buttons" role="group" aria-label="Rate the better ask">
          <button
            type="button"
            className={`feedback-btn${vote === 'up' ? ' is-picked' : ''}`}
            aria-pressed={vote === 'up'}
            disabled={vote !== null || sending}
            onClick={() => void voteNow('up')}
          >
            <ThumbsUp size={13} aria-hidden="true" /> Yes
          </button>
          <button
            type="button"
            className={`feedback-btn${vote === 'down' ? ' is-picked' : ''}`}
            aria-pressed={vote === 'down'}
            disabled={vote !== null || sending}
            onClick={() => void voteNow('down')}
          >
            <ThumbsDown size={13} aria-hidden="true" /> Not quite
          </button>
        </div>
        {sending && !vote && <LoaderCircle size={14} className="spin" aria-hidden="true" />}
        {vote && !noteOpen && !noteSent && (
          <button type="button" className="feedback-note-toggle" onClick={() => setNoteOpen(true)}>
            Add a note
          </button>
        )}
        {noteSent && (
          <span className="feedback-thanks">
            <Check size={13} aria-hidden="true" /> Thanks — noted.
          </span>
        )}
      </div>

      {vote && noteOpen && !noteSent && (
        <form className="feedback-note" onSubmit={(event) => void submitNote(event)}>
          <input
            type="text"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="What would make this ask better? (optional)"
            aria-label="Feedback note"
            maxLength={300}
            autoComplete="off"
          />
          <button type="submit" className="feedback-send" disabled={!note.trim() || !feedbackId || sending}>
            <Check size={13} aria-hidden="true" /> Send
          </button>
          <button
            type="button"
            className="feedback-close"
            onClick={() => {
              setNoteOpen(false);
              setError(null);
            }}
            aria-label="Cancel note"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </form>
      )}

      {error && (
        <p className="feedback-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
